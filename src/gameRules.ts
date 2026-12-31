// Atomic gameplay rules and their effects. The planner queries these rules;
// the live action engine revalidates and executes them. Manual corrections
// deliberately use the lower-level observation APIs instead.
import * as E from "./engine";
import * as T from "./actions";
import * as H from "./buildings";
import * as R from "./boardState";
import * as B from "./cubes";
import {modifiersFor} from "./characterModifiers";
import {neighbors} from "./connections";

export const MOVEMENT_METHODS = ["road","direct","charter","shuttle","rendezvous"] as const;
export type MovementMethod = typeof MOVEMENT_METHODS[number];
export type TravelMethod=MovementMethod|"build"|"treat"|"share"|"cure";
export const MOVEMENT_LABELS:Record<TravelMethod,string>={
  road:"Drive / ferry",direct:"Direct flight",charter:"Charter flight",shuttle:"Shuttle flight",rendezvous:"Meet another pawn",build:"Build research station",treat:"Treat disease",share:"Share city card",cure:"Discover cure",
};
export type MovementSettings = {
  flightBlockAt:number; roadCardAt:number; roadSecondCardAt:number;
  dispatcher:boolean; medicArrival:boolean;
  buildBlockAt?:number; buildRequiresCityCard?:boolean;
  treatCubesPerAction?:number; treatCuredAll?:boolean; treatMedicAll?:boolean;
  shareRequiresCityCard?:boolean; researcherShareAny?:boolean;
  cureCardsRequired?:number; cureCardsByColor?:Partial<Record<E.Color,number>>; scientistCureDiscount?:number; cureRequiresStation?:boolean; medicCureRemoval?:boolean;
};
export const defaultMovementSettings=():MovementSettings=>({flightBlockAt:2,roadCardAt:4,roadSecondCardAt:5,dispatcher:true,medicArrival:true,buildBlockAt:2,buildRequiresCityCard:true,treatCubesPerAction:1,treatCuredAll:true,treatMedicAll:true,shareRequiresCityCard:true,researcherShareAny:true,cureCardsRequired:5,cureCardsByColor:{},scientistCureDiscount:1,cureRequiresStation:true,medicCureRemoval:true});
export function movementSettings(g:E.Game):MovementSettings { return {...defaultMovementSettings(),...g.config.movementSettings}; }
export function validateMovementSettings(s:MovementSettings|undefined){
  if(s===undefined)return;
  E.assert(s&&[s.flightBlockAt,s.roadCardAt,s.roadSecondCardAt,s.buildBlockAt??2].every(n=>Number.isInteger(n)&&n>=0&&n<=99)&&
    (!s.roadCardAt||!s.roadSecondCardAt||s.roadSecondCardAt>=s.roadCardAt)&&typeof s.dispatcher==="boolean"&&typeof s.medicArrival==="boolean"&&(s.buildRequiresCityCard===undefined||typeof s.buildRequiresCityCard==="boolean")&&
    Number.isInteger(s.treatCubesPerAction??1)&&(s.treatCubesPerAction??1)>=1&&(s.treatCubesPerAction??1)<=99&&
    (s.treatCuredAll===undefined||typeof s.treatCuredAll==="boolean")&&(s.treatMedicAll===undefined||typeof s.treatMedicAll==="boolean")&&
    (s.shareRequiresCityCard===undefined||typeof s.shareRequiresCityCard==="boolean")&&(s.researcherShareAny===undefined||typeof s.researcherShareAny==="boolean"),
    "Invalid movement rules. Panic thresholds must be 0–99; the second road-card threshold cannot be lower than the first.");
  const validCureCount=(n:number)=>Number.isInteger(n)&&n>=1&&n<=99;
  E.assert(validCureCount(s.cureCardsRequired??5)&&Number.isInteger(s.scientistCureDiscount??1)&&(s.scientistCureDiscount??1)>=0&&(s.scientistCureDiscount??1)<=99&&
    (s.cureCardsByColor===undefined||(s.cureCardsByColor&&typeof s.cureCardsByColor==="object"&&!Array.isArray(s.cureCardsByColor)&&Object.entries(s.cureCardsByColor).every(([color,n])=>E.COLORS.includes(color as E.Color)&&validCureCount(n))))&&
    (s.cureRequiresStation===undefined||typeof s.cureRequiresStation==="boolean")&&(s.medicCureRemoval===undefined||typeof s.medicCureRemoval==="boolean"),"Invalid cure rules. Card requirements must be 1–99 and Scientist discount 0–99.");
}
export type MovementOption={method:MovementMethod;player:number;from:string;to:string;cost:1;cardCount:number;eligibleCards:string[]};
export type Treatment={color:E.Color;before:number;after:number};
export type Share={giver:number;receiver:number;card:string;city:string};
export type CureRemoval={city:string;count:number};
export type MovementResult={cureColor?:E.Color;cureRemovals?:CureRemoval[];cureManualMedicCities?:string[];share?:Share;treatment?:Treatment;eradicated?:E.Color[];method:TravelMethod;relocateFrom?:string;player:number;from:string;to:string;cards:string[];removed:{color:E.Color;count:number}[];checkMedic:boolean};
export function canDirectPawns(g:E.Game){return !!g.guide&&!!modifiersFor(g,g.guide.player).directOtherPawns;}
export function movablePlayers(g:E.Game):number[]{
  if(!g.guide)return [];
  return canDirectPawns(g)?g.config.players.map((_,i)=>i):[g.guide.player];
}
/** Character and card predicates are also used by the UI and planner. */
export function canShareAnyCityCard(g:E.Game,giver:number) {
  const rules=movementSettings(g);
  return rules.shareRequiresCityCard===false||!!modifiersFor(g,giver).shareAnyCityCard;
}
export function heldCityCards(g:E.Game,player:number,color?:E.Color):string[] {
  return (g.hands[player]??[]).filter(id=>g.config.cities.some(c=>c.id===id&&(color===undefined||c.color===color)));
}
export function validCardPayment(cards:string[],count:number,eligibleCards:string[]) {
  return cards.length===count&&new Set(cards).size===cards.length&&cards.every(id=>eligibleCards.includes(id));
}
export function discardCards(g:E.Game,player:number,cards:string[]) {
  for(const id of cards)E.moveHand(g,player,id,"discard");
}

/** Preview and execution share precisely the same automatic arrival rule.
 * Unknown/untracked cube or disease state stays a physical-board reminder. */
export function medicArrivalPreview(g:E.Game,player:number,city:string) {
  const medic=!!modifiersFor(g,player).removeCuredOnArrival;
  const reliable=B.reliableCubes(g);
  const checkMedic=medic&&(!reliable||!g.boardState||E.COLORS.some(c=>g.boardState!.diseases[c]===null));
  const removed=medic&&reliable?E.COLORS.flatMap(color=>{
    const count=g.boardState?.diseases[color]==="cured"?B.cubeCount(g,city,color):0;
    return count?[{color,count}]:[];
  }):[];
  return {removed,checkMedic};
}
/** Arrival as a board effect, independent of how the move was paid for.
 * A manual location correction must still use setPlayerLocation directly. */
export function arrivePawn(g:E.Game,player:number,city:string) {
  const receipt=medicArrivalPreview(g,player,city);
  const curedBefore=E.COLORS.filter(c=>g.boardState?.diseases[c]==="cured");
  R.setPlayerLocation(g,player,city);
  for(const {color,count} of receipt.removed)B.changeCubeCount(g,city,color,-count);
  return {...receipt,...eradicationReceipt(g,curedBefore)};
}
/** One receipt path for every paid action; the effect itself determines no
 * action cost, allowing events to use it independently. */
function recordAction(g:E.Game,step:Pick<MovementStep,"method"|"player"|"from"|"to"|"cards">,effect:(g:E.Game)=>Partial<MovementResult>) {
  T.performAction(g,1,next=>{
    const receipt=effect(next);
    delete next.guide!.lastJourney;
    delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:step.method,player:step.player,from:step.from,to:step.to,cards:[...step.cards],removed:[],checkMedic:false,...receipt};
  });
}
const thresholdReached=(threshold:number,panic:number)=>threshold>0&&panic>=threshold;
export function movementOptions(g:E.Game,player:number):MovementOption[]{
  const actor=g.guide?.player,from=g.boardState?.locations[player];
  if(actor===undefined||!from||!movablePlayers(g).includes(player))return [];
  const settings=movementSettings(g);
  const held=heldCityCards(g,actor);
  const adjacent=new Set(neighbors(g.config.connections,from));
  const station=(id:string)=>H.buildingCount(g,H.RESEARCH_STATION,id)>0;
  const flightAllowed=(id:string)=>{
    const panic=g.boardState!.panic[id];
    return settings.flightBlockAt===0||(typeof panic==="number"&&!thresholdReached(settings.flightBlockAt,panic));
  };
  const options:MovementOption[]=[];
  const add=(method:MovementMethod,to:string,cardCount=0,eligibleCards:string[]=[])=>{
    if(eligibleCards.length>=cardCount)options.push({method,player,from,to,cost:1,cardCount,eligibleCards});
  };
  for(const city of g.config.cities){
    if(city.id===from)continue;
    const panic=g.boardState!.panic[city.id];
    if(adjacent.has(city.id)&&((typeof panic==="number")||(!settings.roadCardAt&&!settings.roadSecondCardAt))){
      const cost=Number(thresholdReached(settings.roadCardAt,panic??0))+Number(thresholdReached(settings.roadSecondCardAt,panic??0));
      add("road",city.id,cost,cost?held.filter(id=>g.config.cities.find(c=>c.id===id)?.color===city.color):[]);
    }
    if(flightAllowed(from)&&flightAllowed(city.id)){
      if(held.includes(city.id))add("direct",city.id,1,[city.id]);
      if(held.includes(from))add("charter",city.id,1,[from]);
      // An out-of-date station observation must not make a closed city usable.
      if(station(from)&&station(city.id))add("shuttle",city.id);
    }
    if(modifiersFor(g,actor).rendezvous&&g.boardState!.locations.some((id,i)=>i!==player&&id===city.id))add("rendezvous",city.id);
  }
  return options;
}
export function applyMovement(g:E.Game,choice:Pick<MovementOption,"method"|"player"|"from"|"to">,cards:string[],permission=false){
  E.assert(T.canRecordActions(g),"Movement requires an active action phase.");
  const actor=g.guide!.player;
  E.assert(choice.player===actor||permission,"Confirm the other player's permission before moving their pawn.");
  const option=movementOptions(g,choice.player).find(o=>o.method===choice.method&&o.from===choice.from&&o.to===choice.to);
  E.assert(option,"That movement is no longer legal on the recorded board.");
  E.assert(validCardPayment(cards,option.cardCount,option.eligibleCards),"Choose the required distinct city cards from the active player's hand.");
  recordAction(g,{...option,cards},next=>{
    discardCards(next,actor,cards);
    return arrivePawn(next,option.player,option.to);
  });
}
/** Ordinary construction uses the active pawn and the recorded station pool.
 * Other building types remain manual until their actual rules are supplied. */
export type BuildOption={method:"build";player:number;from:string;to:string;cost:1;cardCount:number;eligibleCards:string[];relocateFrom?:string};
export const requiresBuildCityCard=(g:E.Game,player:number)=>movementSettings(g).buildRequiresCityCard!==false&&!modifiersFor(g,player).buildWithoutCityCard;
export const requiresCureStation=(g:E.Game,player:number)=>movementSettings(g).cureRequiresStation!==false&&!modifiersFor(g,player).cureWithoutStation;
export function buildOptions(g:E.Game,player:number):BuildOption[]{
  if(g.guide?.player!==player)return [];
  const city=g.boardState?.locations[player];
  if(!city||!H.canReceiveBuilding(g,H.RESEARCH_STATION,city))return [];
  const settings=movementSettings(g),panic=g.boardState!.panic[city];
  const threshold=settings.buildBlockAt??2;
  if(threshold!==0&&(panic===null||panic===undefined||panic>=threshold))return [];
  const cards=requiresBuildCityCard(g,player)?[city]:[];
  if(cards.some(id=>!g.hands[player].includes(id)))return [];
  const option:BuildOption={method:"build",player,from:city,to:city,cost:1,cardCount:cards.length,eligibleCards:cards};
  return H.availableCount(g,H.RESEARCH_STATION)>0?[option]:H.buildingOrigins(g,H.RESEARCH_STATION,city).map(relocateFrom=>({...option,relocateFrom}));
}
export function applyBuild(g:E.Game,choice:Pick<BuildOption,"player"|"from"|"to"|"relocateFrom">,cards:string[]){
  E.assert(T.canRecordActions(g),"Construction requires an active action phase.");
  const option=buildOptions(g,choice.player).find(o=>o.from===choice.from&&o.to===choice.to&&o.relocateFrom===choice.relocateFrom);
  E.assert(option,"That construction is no longer legal on the recorded board.");
  E.assert(validCardPayment(cards,option.cardCount,option.eligibleCards),"Discard the required city card.");
  recordAction(g,{...option,cards},next=>{
    H.placeBuilding(next,H.RESEARCH_STATION,option.to,option.relocateFrom);
    discardCards(next,option.player,cards);
    return option.relocateFrom?{relocateFrom:option.relocateFrom}:{};
  });
}
function eradicationReceipt(g:E.Game,curedBefore:E.Color[]){
  const eradicated=curedBefore.filter(c=>g.boardState?.diseases[c]==="eradicated");
  return eradicated.length?{eradicated}:{};
}
export function treatmentAfter(g:E.Game,player:number,color:E.Color,before:number):number|undefined{
  const status=g.boardState?.diseases[color],settings=movementSettings(g);
  if(status==null||status==="eradicated"||before<=0)return undefined;
  return (status==="cured"&&settings.treatCuredAll!==false)||modifiersFor(g,player).treatAll?0:Math.max(0,before-(settings.treatCubesPerAction??1));
}
export function applyTreat(g:E.Game,step:MovementStep){
  E.assert(T.canRecordActions(g)&&B.reliableCubes(g),"Treatment requires verified cube counts during the active action phase.");
  E.assert(step.method==="treat"&&g.guide?.player===step.player&&g.boardState?.locations[step.player]===step.from&&step.from===step.to&&step.cards.length===0&&step.relocateFrom===undefined,"Treat only at the active player's current location.");
  const tr=step.treatment;
  E.assert(tr&&E.COLORS.includes(tr.color)&&Number.isInteger(tr.before)&&Number.isInteger(tr.after)&&tr.after>=0&&tr.before>tr.after&&tr.before===B.cubeCount(g,step.to,tr.color)&&tr.after===treatmentAfter(g,step.player,tr.color,tr.before),"That treatment is no longer legal on the recorded board.");
  recordAction(g,step,next=>{
    const curedBefore=E.COLORS.filter(c=>next.boardState!.diseases[c]==="cured");
    B.changeCubeCount(next,step.to,tr.color,tr.after-tr.before);
    return {removed:[{color:tr.color,count:tr.before-tr.after}],treatment:{...tr},...eradicationReceipt(next,curedBefore)};
  });
}
/** One city card between colocated players; the active player must be
 * involved, and only the giver's Researcher ability changes the card rule. */
export function shareOptions(g:E.Game):Share[]{
  const actor=g.guide?.player,city=actor===undefined?null:g.boardState?.locations[actor];
  if(actor===undefined||!city)return [];
  const options:Share[]=[];
  for(const [other,location] of g.boardState!.locations.entries()){
    if(other===actor||location!==city)continue;
    for(const [giver,receiver] of [[actor,other],[other,actor]]){
      const any=canShareAnyCityCard(g,giver);
      for(const card of heldCityCards(g,giver))if(any||card===city)options.push({giver,receiver,card,city});
    }
  }
  return options;
}
export function applyShare(g:E.Game,step:MovementStep,permission=false){
  const transfer=step.share;
  E.assert(T.canRecordActions(g)&&step.method==="share"&&step.from===step.to&&g.boardState?.locations[step.player]===step.from&&step.cards.length===0&&transfer&&
    (step.player===g.guide!.player||(permission&&movablePlayers(g).includes(step.player)))&&
    shareOptions(g).some(o=>o.card===transfer.card&&o.giver===transfer.giver&&o.receiver===transfer.receiver&&o.city===transfer.city),"That card share is no longer legal on the recorded board.");
  recordAction(g,step,next=>{
    E.moveHand(next,transfer.giver,transfer.card,transfer.receiver);
    return {share:{...transfer}};
  });
}
/** Cure payments are selected from the active player's *current* hand,
 * including cards received in earlier steps of a combined plan. */
export function cureCardsRequired(g:E.Game,player:number,color:E.Color){
  const rules=movementSettings(g);
  return Math.max(1,(rules.cureCardsByColor?.[color]??rules.cureCardsRequired??5)-(modifiersFor(g,player).cureCardDiscount??0));
}
export function cureOptions(g:E.Game,player:number){
  const city=g.boardState?.locations[player];
  if(g.guide?.player!==player||!city||(requiresCureStation(g,player)&&H.buildingCount(g,H.RESEARCH_STATION,city)===0))return [];
  return E.COLORS.flatMap(color=>{
    if(g.boardState!.diseases[color]!=="uncured")return [];
    const cardCount=cureCardsRequired(g,player,color);
    const eligibleCards=heldCityCards(g,player,color);
    return eligibleCards.length>=cardCount?[{color,city,cardCount,eligibleCards}]:[];
  });
}
/** Cure marker and automatic removal at any Medic's recorded location. */
export function discoverCure(g:E.Game,color:E.Color) {
  const curedBefore=[...E.COLORS.filter(c=>g.boardState!.diseases[c]==="cured"),color];
  const medicCities=[...new Set(g.boardState!.locations.flatMap((id,p)=>id&&modifiersFor(g,p).removeOnCure?[id]:[]))];
  const cureRemovals:CureRemoval[]=[];
  R.setDiseaseState(g,color,"cured");
  const reliable=B.reliableCubes(g);
  if(reliable)for(const city of medicCities){
    const count=B.cubeCount(g,city,color);
    if(count){B.changeCubeCount(g,city,color,-count);cureRemovals.push({city,count});}
  }
  return {cureColor:color,cureRemovals,cureManualMedicCities:reliable?[]:medicCities,...eradicationReceipt(g,curedBefore)};
}
export function applyCure(g:E.Game,step:MovementStep){
  E.assert(T.canRecordActions(g)&&step.method==="cure"&&step.from===step.to&&g.boardState?.locations[step.player]===step.from&&!step.share&&!step.treatment&&!step.relocateFrom,"Curing requires the active action phase and the active player's location.");
  const option=cureOptions(g,step.player).find(o=>o.color===step.cureColor&&o.city===step.to);
  E.assert(option,"That cure is no longer legal on the recorded board.");
  E.assert(validCardPayment(step.cards,option.cardCount,option.eligibleCards),"Choose the exact required distinct city cards of the disease color.");
  recordAction(g,step,next=>{
    discardCards(next,step.player,step.cards);
    return discoverCure(next,option.color);
  });
}
export type MovementStep={method:TravelMethod;cureColor?:E.Color;share?:Share;treatment?:Treatment;player:number;from:string;to:string;cards:string[];relocateFrom?:string};

/** Dispatch a planned step through the same checked action entry points. */
export function applyActionStep(g:E.Game,step:MovementStep,permission=false) {
  switch(step.method){
    case "build": return applyBuild(g,step,step.cards);
    case "treat": return applyTreat(g,step);
    case "share": return applyShare(g,step,permission);
    case "cure": return applyCure(g,step);
    default: return applyMovement(g,{...step,method:step.method},step.cards,permission);
  }
}

export function validateLastMovement(g:E.Game){
  const m=g.guide?.lastMovement,journey=g.guide?.lastJourney;
  const ids=new Set(g.config.cities.map(c=>c.id));
  const valid=(m:MovementResult)=>m&&(m.method==="build"||m.method==="treat"||m.method==="share"||m.method==="cure"||MOVEMENT_METHODS.includes(m.method))&&Number.isInteger(m.player)&&m.player>=0&&m.player<g.config.players.length&&ids.has(m.from)&&ids.has(m.to)&&(m.method==="build"||m.method==="treat"||m.method==="share"||m.method==="cure"?m.from===m.to:m.from!==m.to)&&
    (m.relocateFrom===undefined||(m.method==="build"&&ids.has(m.relocateFrom)&&m.relocateFrom!==m.to))&&
    Array.isArray(m.cards)&&m.cards.every(c=>ids.has(c))&&new Set(m.cards).size===m.cards.length&&Array.isArray(m.removed)&&m.removed.every(r=>r&&E.COLORS.includes(r.color)&&Number.isInteger(r.count)&&r.count>0)&&typeof m.checkMedic==="boolean"&&
    (m.eradicated===undefined||(Array.isArray(m.eradicated)&&m.eradicated.every(c=>E.COLORS.includes(c))&&new Set(m.eradicated).size===m.eradicated.length))&&
    (m.method==="treat"?!!m.treatment&&E.COLORS.includes(m.treatment.color)&&Number.isInteger(m.treatment.before)&&Number.isInteger(m.treatment.after)&&m.treatment.after>=0&&m.treatment.before>m.treatment.after&&m.cards.length===0&&m.removed.length===1&&m.removed[0].color===m.treatment.color&&m.removed[0].count===m.treatment.before-m.treatment.after:m.treatment===undefined)&&
    (m.method==="cure"?!!m.cureColor&&E.COLORS.includes(m.cureColor)&&m.cards.length>0&&m.cards.every(id=>g.config.cities.some(c=>c.id===id&&c.color===m.cureColor))&&
      Array.isArray(m.cureRemovals)&&m.cureRemovals.every(r=>r&&ids.has(r.city)&&Number.isInteger(r.count)&&r.count>0)&&Array.isArray(m.cureManualMedicCities)&&m.cureManualMedicCities.every(id=>ids.has(id)):m.cureColor===undefined&&m.cureRemovals===undefined&&m.cureManualMedicCities===undefined)&&
    (m.method==="share"?!!m.share&&Number.isInteger(m.share.giver)&&Number.isInteger(m.share.receiver)&&m.share.giver>=0&&m.share.receiver>=0&&m.share.giver<g.hands.length&&m.share.receiver<g.hands.length&&m.share.giver!==m.share.receiver&&ids.has(m.share.card)&&ids.has(m.share.city)&&m.cards.length===0&&m.removed.length===0:m.share===undefined);
  if(m!==undefined)E.assert(valid(m),"Invalid recorded movement.");
  E.assert(g.guide?.journeyInterrupted===undefined||(g.guide.journeyInterrupted===true&&journey!==undefined),"Invalid journey interruption.");
  if(journey!==undefined)E.assert(Array.isArray(journey)&&journey.length>=(g.guide?.journeyInterrupted?1:2)&&journey.length<=T.MAX_ACTION_COUNT&&journey.every((step,i)=>valid(step)&&step.player===journey[0].player&&(i===0||step.from===journey[i-1].to))&&
    new Set(journey.flatMap(step=>step.cards)).size===journey.flatMap(step=>step.cards).length&&m&&journey.at(-1)!.from===m.from&&journey.at(-1)!.to===m.to&&journey.at(-1)!.player===m.player&&journey.at(-1)!.method===m.method,"Invalid recorded journey.");
}
