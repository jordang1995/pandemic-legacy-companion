// Physical-board movement observations: generate legal options from the recorded
// board and apply the selected move, payment and action cost in one commit.
import * as E from "./engine";
import * as T from "./actions";
import * as H from "./buildings";
import * as R from "./boardState";
import * as B from "./cubes";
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
const role=(g:E.Game,p:number,name:string)=>E.getCharacterAssignments(g)[p]?.trim().toLowerCase()===name;
export function canDirectPawns(g:E.Game){return !!g.guide&&movementSettings(g).dispatcher&&role(g,g.guide.player,"dispatcher");}
export function movablePlayers(g:E.Game):number[]{
  if(!g.guide)return [];
  return canDirectPawns(g)?g.config.players.map((_,i)=>i):[g.guide.player];
}
const thresholdReached=(threshold:number,panic:number)=>threshold>0&&panic>=threshold;
export function movementOptions(g:E.Game,player:number):MovementOption[]{
  const actor=g.guide?.player,from=g.boardState?.locations[player];
  if(actor===undefined||!from||!movablePlayers(g).includes(player))return [];
  const settings=movementSettings(g);
  const held=g.hands[actor].filter(id=>g.config.cities.some(c=>c.id===id));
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
    if(canDirectPawns(g)&&g.boardState!.locations.some((id,i)=>i!==player&&id===city.id))add("rendezvous",city.id);
  }
  return options;
}
export function applyMovement(g:E.Game,choice:Pick<MovementOption,"method"|"player"|"from"|"to">,cards:string[],permission=false){
  E.assert(T.canRecordActions(g),"Movement requires an active action phase.");
  const actor=g.guide!.player;
  E.assert(choice.player===actor||permission,"Confirm the other player's permission before moving their pawn.");
  const option=movementOptions(g,choice.player).find(o=>o.method===choice.method&&o.from===choice.from&&o.to===choice.to);
  E.assert(option,"That movement is no longer legal on the recorded board.");
  E.assert(cards.length===option.cardCount&&new Set(cards).size===cards.length&&cards.every(id=>option.eligibleCards.includes(id)),"Choose the required distinct city cards from the active player's hand.");
  T.performAction(g,option.cost,next=>{
    for(const id of cards)E.moveHand(next,actor,id,"discard");
    R.setPlayerLocation(next,option.player,option.to);
    const removed:MovementResult["removed"]=[];
    const medic=movementSettings(next).medicArrival&&role(next,option.player,"medic");
    const checkMedic=medic&&(!B.reliableCubes(next)||E.COLORS.some(c=>next.boardState!.diseases[c]===null));
    const curedBefore=E.COLORS.filter(c=>next.boardState!.diseases[c]==="cured");
    if(medic&&B.reliableCubes(next)){
      for(const color of E.COLORS){
        if(next.boardState!.diseases[color]!=="cured")continue;
        const count=B.cubeCount(next,option.to,color);
        if(count){B.setCubeCount(next,option.to,color,0);removed.push({color,count});}
      }
    }
    delete next.guide!.lastJourney;
    delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:option.method,player:option.player,from:option.from,to:option.to,cards:[...cards],removed,checkMedic,...eradicationReceipt(next,curedBefore)};
  });
}
/** Ordinary construction uses the active pawn and the recorded station pool.
 * Other building types remain manual until their actual rules are supplied. */
export type BuildOption={method:"build";player:number;from:string;to:string;cost:1;cardCount:number;eligibleCards:string[];relocateFrom?:string};
export function buildOptions(g:E.Game,player:number):BuildOption[]{
  if(g.guide?.player!==player)return [];
  const city=g.boardState?.locations[player];
  if(!city||!H.canReceiveBuilding(g,H.RESEARCH_STATION,city))return [];
  const settings=movementSettings(g),panic=g.boardState!.panic[city];
  const threshold=settings.buildBlockAt??2;
  if(threshold!==0&&(panic===null||panic===undefined||panic>=threshold))return [];
  const cards=settings.buildRequiresCityCard!==false?[city]:[];
  if(cards.some(id=>!g.hands[player].includes(id)))return [];
  const option:BuildOption={method:"build",player,from:city,to:city,cost:1,cardCount:cards.length,eligibleCards:cards};
  return H.availableCount(g,H.RESEARCH_STATION)>0?[option]:H.buildingOrigins(g,H.RESEARCH_STATION,city).map(relocateFrom=>({...option,relocateFrom}));
}
export function applyBuild(g:E.Game,choice:Pick<BuildOption,"player"|"from"|"to"|"relocateFrom">,cards:string[]){
  E.assert(T.canRecordActions(g),"Construction requires an active action phase.");
  const option=buildOptions(g,choice.player).find(o=>o.from===choice.from&&o.to===choice.to&&o.relocateFrom===choice.relocateFrom);
  E.assert(option,"That construction is no longer legal on the recorded board.");
  E.assert(cards.length===option.cardCount&&cards.every((id,i)=>id===option.eligibleCards[i]),"Discard the required city card.");
  T.performAction(g,1,next=>{
    H.placeBuilding(next,H.RESEARCH_STATION,option.to,option.relocateFrom);
    for(const id of cards)E.moveHand(next,option.player,id,"discard");
    delete next.guide!.lastJourney;
    delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:"build",player:option.player,from:option.from,to:option.to,cards:[...cards],removed:[],checkMedic:false,...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})};
  });
}
function eradicationReceipt(g:E.Game,curedBefore:E.Color[]){
  const eradicated=curedBefore.filter(c=>g.boardState?.diseases[c]==="eradicated");
  return eradicated.length?{eradicated}:{};
}
function treatmentAfter(g:E.Game,player:number,color:E.Color,before:number):number|undefined{
  const status=g.boardState?.diseases[color],settings=movementSettings(g);
  if(status==null||status==="eradicated"||before<=0)return undefined;
  return (status==="cured"&&settings.treatCuredAll!==false)||(role(g,player,"medic")&&settings.treatMedicAll!==false)?0:Math.max(0,before-(settings.treatCubesPerAction??1));
}
export function applyTreat(g:E.Game,step:MovementStep){
  E.assert(T.canRecordActions(g)&&B.reliableCubes(g),"Treatment requires verified cube counts during the active action phase.");
  E.assert(step.method==="treat"&&g.guide?.player===step.player&&g.boardState?.locations[step.player]===step.from&&step.from===step.to&&step.cards.length===0&&step.relocateFrom===undefined,"Treat only at the active player's current location.");
  const tr=step.treatment;
  E.assert(tr&&E.COLORS.includes(tr.color)&&Number.isInteger(tr.before)&&Number.isInteger(tr.after)&&tr.after>=0&&tr.before>tr.after&&tr.before===B.cubeCount(g,step.to,tr.color)&&tr.after===treatmentAfter(g,step.player,tr.color,tr.before),"That treatment is no longer legal on the recorded board.");
  T.performAction(g,1,next=>{
    const curedBefore=E.COLORS.filter(c=>next.boardState!.diseases[c]==="cured");
    B.setCubeCount(next,step.to,tr.color,tr.after);
    delete next.guide!.lastJourney;delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:"treat",player:step.player,from:step.from,to:step.to,cards:[],removed:[{color:tr.color,count:tr.before-tr.after}],checkMedic:false,treatment:{...tr},...eradicationReceipt(next,curedBefore)};
  });
}
/** One city card between colocated players; the active player must be
 * involved, and only the giver's Researcher ability changes the card rule. */
export function shareOptions(g:E.Game):Share[]{
  const actor=g.guide?.player,city=actor===undefined?null:g.boardState?.locations[actor];
  if(actor===undefined||!city)return [];
  const rules=movementSettings(g),options:Share[]=[];
  for(const [other,location] of g.boardState!.locations.entries()){
    if(other===actor||location!==city)continue;
    for(const [giver,receiver] of [[actor,other],[other,actor]]){
      const any=rules.shareRequiresCityCard===false||(rules.researcherShareAny!==false&&role(g,giver,"researcher"));
      for(const card of g.hands[giver])if((any||card===city)&&g.config.cities.some(c=>c.id===card))options.push({giver,receiver,card,city});
    }
  }
  return options;
}
export function applyShare(g:E.Game,step:MovementStep,permission=false){
  const transfer=step.share;
  E.assert(T.canRecordActions(g)&&step.method==="share"&&step.from===step.to&&g.boardState?.locations[step.player]===step.from&&step.cards.length===0&&transfer&&
    (step.player===g.guide!.player||(permission&&movablePlayers(g).includes(step.player)))&&
    shareOptions(g).some(o=>o.card===transfer.card&&o.giver===transfer.giver&&o.receiver===transfer.receiver&&o.city===transfer.city),"That card share is no longer legal on the recorded board.");
  T.performAction(g,1,next=>{
    E.moveHand(next,transfer.giver,transfer.card,transfer.receiver);
    delete next.guide!.lastJourney;delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:"share",player:step.player,from:step.from,to:step.to,cards:[],removed:[],checkMedic:false,share:{...transfer}};
  });
}
/** Cure payments are selected from the active player's *current* hand,
 * including cards received in earlier steps of a combined plan. */
export function cureCardsRequired(g:E.Game,player:number,color:E.Color){
  const rules=movementSettings(g);
  return Math.max(1,(rules.cureCardsByColor?.[color]??rules.cureCardsRequired??5)-(role(g,player,"scientist")?(rules.scientistCureDiscount??1):0));
}
export function cureOptions(g:E.Game,player:number){
  const city=g.boardState?.locations[player];
  if(g.guide?.player!==player||!city||(movementSettings(g).cureRequiresStation!==false&&H.buildingCount(g,H.RESEARCH_STATION,city)===0))return [];
  return E.COLORS.flatMap(color=>{
    if(g.boardState!.diseases[color]!=="uncured")return [];
    const cardCount=cureCardsRequired(g,player,color);
    const eligibleCards=g.hands[player].filter(id=>g.config.cities.some(c=>c.id===id&&c.color===color));
    return eligibleCards.length>=cardCount?[{color,city,cardCount,eligibleCards}]:[];
  });
}
export function applyCure(g:E.Game,step:MovementStep){
  E.assert(T.canRecordActions(g)&&step.method==="cure"&&step.from===step.to&&g.boardState?.locations[step.player]===step.from&&!step.share&&!step.treatment&&!step.relocateFrom,"Curing requires the active action phase and the active player's location.");
  const option=cureOptions(g,step.player).find(o=>o.color===step.cureColor&&o.city===step.to);
  E.assert(option,"That cure is no longer legal on the recorded board.");
  E.assert(step.cards.length===option.cardCount&&new Set(step.cards).size===step.cards.length&&step.cards.every(c=>option.eligibleCards.includes(c)),"Choose the exact required distinct city cards of the disease color.");
  T.performAction(g,1,next=>{
    const color=option.color,curedBefore=[...E.COLORS.filter(c=>next.boardState!.diseases[c]==="cured"),color];
    const medicCities=movementSettings(next).medicCureRemoval!==false?[...new Set(next.boardState!.locations.flatMap((id,p)=>id&&role(next,p,"medic")?[id]:[]))]:[];
    const cureRemovals:CureRemoval[]=[];
    for(const id of step.cards)E.moveHand(next,step.player,id,"discard");
    R.setDiseaseState(next,color,"cured");
    if(B.reliableCubes(next))for(const city of medicCities){
      const count=B.cubeCount(next,city,color);
      if(count){B.setCubeCount(next,city,color,0);cureRemovals.push({city,count});}
    }
    delete next.guide!.lastJourney;delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:"cure",player:step.player,from:step.from,to:step.to,cards:[...step.cards],removed:[],checkMedic:false,cureColor:color,cureRemovals,cureManualMedicCities:B.reliableCubes(next)?[]:medicCities,...eradicationReceipt(next,curedBefore)};
  });
}
function routeHands(hands:string[][],player:number,steps:MovementStep[]):string[][]{
  if(!steps.some(s=>s.share||s.cards.length))return hands;
  const next=hands.map(h=>[...h]);
  for(const step of steps){
    if(step.share){const {giver,receiver,card}=step.share;next[giver]=next[giver].filter(id=>id!==card);next[receiver].push(card);}
    for(const card of step.cards)next[player]=next[player].filter(id=>id!==card);
  }
  return next;
}
const usefulShares=(steps:MovementStep[])=>steps.every(s=>!s.share||steps.some(other=>other.cards.includes(s.share!.card)));
export type MovementStep={method:TravelMethod;cureColor?:E.Color;share?:Share;treatment?:Treatment;player:number;from:string;to:string;cards:string[];relocateFrom?:string};
export type Journey={player:number;from:string;to:string;steps:MovementStep[];cost:number;cards:string[]};
export type JourneySearch={destinations:Map<string,Journey[]>;limited:boolean};
export const JOURNEY_SEARCH_LIMIT=12000;

function* payments(cards:string[],count:number,start=0,chosen:string[]=[]):Generator<string[]>{
  if(count===0){yield chosen;return;}
  for(let i=start;i<=cards.length-count;i++)yield* payments(cards,count-1,i+1,[...chosen,cards[i]]);
}
type RouteState={hands:string[][];transferKey:string;city:string;spent:Set<string>;cleared:Set<string>;steps:MovementStep[];active:boolean;buildings:E.Game["buildings"];stationKey:string};
const stationKey=(buildings:E.Game["buildings"])=>JSON.stringify(buildings?.placements.filter(p=>p.type===H.RESEARCH_STATION).map(p=>[p.city,p.count]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))??[]);
const subset=(a:Set<string>,b:Set<string>)=>[...a].every(c=>b.has(c));

/** Breadth-first search over the recorded pawn location and still-held cards.
 * A cheaper state with a subset of spent cards can perform every onward move
 * of a more expensive state. Keep one representative of equivalent states;
 * preserve distinct card sets and materially different Medic arrivals, even
 * when they have the same numeric cost. */
export function journeyOptions(g:E.Game,player:number):JourneySearch{
  return searchRoutes(g,player,"travel");
}
export function buildJourneyOptions(g:E.Game,player:number):JourneySearch{
  return searchRoutes(g,player,"build");
}
function searchRoutes(g:E.Game,player:number,goal:"travel"|"build"|"treat"|"share"|"cure"):JourneySearch{
  const destinations=new Map<string,Journey[]>();
  const buildCandidates=new Map<string,{route:Journey;spent:Set<string>;cleared:Set<string>;relocations:Set<string>}[]>();
  const actor=g.guide?.player,origin=g.boardState?.locations[player],remaining=T.actionSummary(g)?.remaining??0;
  if(actor===undefined||!origin||remaining<(goal==="travel"?2:1)||!T.canRecordActions(g)||!movablePlayers(g).includes(player)||(goal!=="travel"&&actor!==player))return {destinations,limited:false};
  if(goal==="build"&&(!g.buildings||!g.config.buildingSettings?.types.some(t=>t.id===H.RESEARCH_STATION&&t.supply>0)))return {destinations,limited:false};
  const cureCandidates=new Map<string,{route:Journey;spent:Set<string>;cleared:Set<string>;relocations:Set<string>}[]>();
  const medicSites=new Set<string>();
  if(movementSettings(g).medicArrival&&role(g,player,"medic")&&B.reliableCubes(g)){
    for(const c of g.config.cities)if(E.COLORS.some(color=>g.boardState!.diseases[color]==="cured"&&B.cubeCount(g,c.id,color)>0))medicSites.add(c.id);
  }
  const initial:RouteState={hands:g.hands,transferKey:"",city:origin,spent:new Set(),cleared:new Set(),steps:[],active:true,buildings:g.buildings,stationKey:stationKey(g.buildings)};
  const byCity=new Map<string,RouteState[]>([[origin,[initial]]]);
  const queue:RouteState[][]=[[initial]];
  let attempts=0,limited=false;
  const add=(state:RouteState,steps:MovementStep[],buildings=state.buildings)=>{
    if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;return;}
    const cost=state.steps.length+steps.length,city=steps.at(-1)!.to;
    const spent=new Set([...state.spent,...steps.flatMap(s=>s.cards)]),cleared=new Set(state.cleared),key=buildings===state.buildings?state.stationKey:stationKey(buildings);
    const allSteps=[...state.steps,...steps],hands=routeHands(state.hands,actor,steps),transferKey=allSteps.flatMap(s=>s.share?[s.share.card+":"+s.share.giver]:[]).sort().join("|");
    for(const step of steps)if(step.method!=="build"&&step.method!=="share"&&medicSites.has(step.to))cleared.add(step.to);
    const previous=byCity.get(city)??[];
    if(previous.some(p=>p.active&&p.stationKey===key&&p.transferKey===transferKey&&p.steps.length<=cost&&subset(p.spent,spent)&&subset(cleared,p.cleared)))return;
    const next:RouteState={city,hands,transferKey,spent,cleared,steps:allSteps,active:true,buildings,stationKey:key};
    for(const p of previous)if(p.active&&p.stationKey===key&&p.transferKey===transferKey&&cost<=p.steps.length&&subset(spent,p.spent)&&subset(p.cleared,cleared))p.active=false;
    byCity.set(city,[...previous.filter(p=>p.active),next]);
    (queue[cost]??=[]).push(next);
  };
  search: for(let depth=0;depth<remaining&&depth<queue.length;depth++){
    for(const state of queue[depth]??[]){
      if(!state.active)continue;
      const view:E.Game={...g,buildings:state.buildings,hands:state.hands,
        boardState:{...g.boardState!,locations:g.boardState!.locations.map((id,p)=>p===player?state.city:id)}};
      if(goal==="cure"){
        const addCures=(at:E.Game,prefix:MovementStep[])=>{
          for(const option of cureOptions(at,player)){
            for(const cards of payments(option.eligibleCards,option.cardCount)){
              if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;return;}
              const steps:MovementStep[]=[...state.steps,...prefix,{method:"cure",player,from:state.city,to:state.city,cards,cureColor:option.color}];
              if(!usefulShares(steps))continue;
              const route:Journey={player,from:origin,to:state.city,steps,cost:steps.length,cards:steps.flatMap(s=>s.cards)};
              const key=state.city+":"+option.color,plans=cureCandidates.get(key)??[];
              plans.push({route,spent:new Set(route.cards),cleared:state.cleared,relocations:new Set(steps.flatMap(s=>s.relocateFrom?[s.relocateFrom]:[]))});
              cureCandidates.set(key,plans);
            }
          }
        };
        addCures(view,[]);
        if(limited)break search;
        if(depth+2<=remaining&&movementSettings(g).cureRequiresStation!==false){
          for(const option of buildOptions(view,player)){
            const buildings=structuredClone(view.buildings!);
            const after:E.Game={...view,buildings,hands:view.hands.map((hand,p)=>p===actor?hand.filter(id=>!option.eligibleCards.includes(id)):hand)};
            H.placeBuilding(after,H.RESEARCH_STATION,option.to,option.relocateFrom);
            addCures(after,[{method:"build",player,from:state.city,to:state.city,cards:option.eligibleCards,...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})}]);
            if(limited)break search;
          }
        }
        if(depth+1>=remaining)continue;
      }
      if(goal==="build"){
        for(const option of buildOptions(view,player)){
          if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;break search;}
          const step:MovementStep={method:"build",player,from:state.city,to:state.city,cards:option.eligibleCards,...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})};
          const steps=[...state.steps,step],route:Journey={player,from:origin,to:state.city,steps,cost:steps.length,cards:steps.flatMap(s=>s.cards)};
          if(!usefulShares(steps))continue;
          const plans=buildCandidates.get(state.city)??[];
          plans.push({route,spent:new Set(route.cards),cleared:state.cleared,relocations:new Set(steps.flatMap(s=>s.relocateFrom?[s.relocateFrom]:[]))});
          buildCandidates.set(state.city,plans);
        }
        // Reserve one action for construction, and never spend the final
        // action just reaching a city where a station cannot yet be placed.
        if(depth+1>=remaining)continue;
      }
      // Only receiving can enable another action. Giving is a separate
      // sharing goal; do not invent unrelated hand transfers or discards.
      if(depth+1<remaining&&view.hands[actor].length<g.guide!.handLimit){
        for(const share of shareOptions(view).filter(s=>s.receiver===actor)){
          add(state,[{method:"share",player,from:state.city,to:state.city,cards:[],share}]);
          if(limited)break search;
        }
      }
      for(const option of movementOptions(view,player)){
        for(const cards of payments(option.eligibleCards,option.cardCount)){
          add(state,[{method:option.method,player,from:state.city,to:option.to,cards}]);
          if(limited)break search;
        }
      }
      // A station is useful for travel when followed by a shuttle. Expand that
      // pair together, not arbitrary construction detours with no travel benefit.
      if(depth+2+((goal==="build"||goal==="cure")?1:0)>remaining||H.buildingCount(view,H.RESEARCH_STATION,state.city)>0)continue;
      for(const option of buildOptions(view,player)){
        const buildings=structuredClone(view.buildings!);
        const after:E.Game={...view,buildings,hands:view.hands.map((hand,p)=>p===actor?hand.filter(id=>!option.eligibleCards.includes(id)):hand)};
        H.placeBuilding(after,H.RESEARCH_STATION,option.to,option.relocateFrom);
        for(const shuttle of movementOptions(after,player).filter(o=>o.method==="shuttle"&&o.to!==origin&&!state.steps.some(s=>s.to===o.to))){
          const build:MovementStep={method:"build",player,from:state.city,to:state.city,cards:option.eligibleCards,...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})};
          add(state,[build,{method:"shuttle",player,from:state.city,to:shuttle.to,cards:[]}],buildings);
          if(limited)break search;
        }
      }
    }
  }
  if(goal==="cure"){
    for(const plans of cureCandidates.values()){
      const kept=plans.filter(p=>!plans.some(q=>q.route.cost<=p.route.cost&&q.spent.size<=p.spent.size&&
        (q.route.cost<p.route.cost||q.spent.size<p.spent.size)&&subset(q.spent,p.spent)&&subset(p.cleared,q.cleared)&&subset(q.relocations,p.relocations)));
      if(kept.length){const city=kept[0].route.to;destinations.set(city,[...(destinations.get(city)??[]),...kept.map(p=>p.route)]);}
    }
    for(const plans of destinations.values())plans.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length);
    return {destinations,limited};
  }
  if(goal==="build"){
    // Construction targets are a single-station goal. An incidental extra
    // station is not a reason to list a strictly more expensive route to it.
    // Preserve different payments, final relocation choices, and Medic
    // effects; never prefer a plan that requires additional relocations.
    for(const [city,plans] of buildCandidates){
      plans.sort((a,b)=>a.route.cost-b.route.cost||a.spent.size-b.spent.size);
      const kept=plans.filter(p=>!plans.some(q=>
        q.route.cost<=p.route.cost&&q.spent.size<=p.spent.size&&
        (q.route.cost<p.route.cost||q.spent.size<p.spent.size)&&
        q.route.steps.at(-1)!.relocateFrom===p.route.steps.at(-1)!.relocateFrom&&
        subset(q.spent,p.spent)&&subset(p.cleared,q.cleared)&&subset(q.relocations,p.relocations)));
      if(kept.length)destinations.set(city,kept.map(p=>p.route));
    }
    return {destinations,limited};
  }
  for(const [city,states] of byCity){
    if(city===origin&&goal==="travel")continue;
    const routes=states.filter(s=>s.active&&(goal==="treat"||goal==="share"||s.steps.length>=2)&&(goal==="share"||usefulShares(s.steps))).map(s=>({player,from:origin,to:city,steps:s.steps,cost:s.steps.length,cards:s.steps.flatMap(step=>step.cards)}));
    routes.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length);
    if(routes.length)destinations.set(city,routes);
  }
  return {destinations,limited};
}

export type CureJourney=Journey&{color:E.Color};
export function cureJourneyOptions(g:E.Game,player:number):{destinations:Map<string,CureJourney[]>;limited:boolean}{
  const destinations=new Map<string,CureJourney[]>();
  if(g.guide?.player!==player||!g.boardState)return {destinations,limited:false};
  // Do not search the board if even pooling all known hands cannot pay a cure.
  if(!E.COLORS.some(color=>g.boardState!.diseases[color]==="uncured"&&g.hands.flat().filter(id=>g.config.cities.some(c=>c.id===id&&c.color===color)).length>=cureCardsRequired(g,player,color)))return {destinations,limited:false};
  const search=searchRoutes(g,player,"cure");
  for(const [city,routes] of search.destinations)destinations.set(city,routes.map(r=>({...r,color:r.steps.at(-1)!.cureColor!})));
  return {destinations,limited:search.limited};
}

export type SharingJourney=Journey&{share:Share};
export function sharingJourneyOptions(g:E.Game,player:number):{destinations:Map<string,SharingJourney[]>;limited:boolean}{
  const destinations=new Map<string,SharingJourney[]>(),remaining=T.actionSummary(g)?.remaining??0;
  if(g.guide?.player!==player||!g.boardState)return {destinations,limited:false};
  const search=searchRoutes(g,player,"share");
  let limited=search.limited,attempts=0;
  outer:for(const [city,routes] of search.destinations){
    const candidates:SharingJourney[]=[];
    for(const route of routes){
      if(route.cost>=remaining||!usefulShares(route.steps))continue;
      const view:E.Game={...g,hands:routeHands(g.hands,player,route.steps),boardState:{...g.boardState,locations:g.boardState.locations.map((id,p)=>p===player?city:id)}};
      for(const share of shareOptions(view)){
        if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;break outer;}
        const steps:MovementStep[]=[...route.steps,{method:"share",player,from:city,to:city,cards:[],share}];
        candidates.push({...route,steps,cost:steps.length,share});
      }
    }
    const kept=candidates.filter(p=>!candidates.some(q=>JSON.stringify(p.share)===JSON.stringify(q.share)&&q.cost<=p.cost&&q.cards.length<=p.cards.length&&(q.cost<p.cost||q.cards.length<p.cards.length)&&q.cards.every(c=>p.cards.includes(c))&&q.steps.every(s=>s.method!=="build"&&s.method!=="share"||p.steps.some(t=>JSON.stringify(s)===JSON.stringify(t)))));
    if(kept.length)destinations.set(city,kept.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length));
  }
  return {destinations,limited};
}

export type TreatmentJourney=Journey&Treatment;
export type TreatmentSearch={destinations:Map<string,TreatmentJourney[]>;limited:boolean};
/** Plans target one disease at a time, with every achievable removal amount.
 * Cured cubes removed for free by Medic arrival count toward the goal. */
export function treatmentJourneyOptions(g:E.Game,player:number):TreatmentSearch{
  const destinations=new Map<string,TreatmentJourney[]>(),remaining=T.actionSummary(g)?.remaining??0;
  if(!B.reliableCubes(g)||!g.boardState||g.guide?.player!==player)return {destinations,limited:false};
  const search=searchRoutes(g,player,"treat");
  const medicArrival=role(g,player,"medic")&&movementSettings(g).medicArrival;
  let attempts=0,limited=search.limited;
  outer: for(const [city,routes] of search.destinations){
    for(const color of E.COLORS){
      const before=B.cubeCount(g,city,color),status=g.boardState.diseases[color];
      if(!before||status==null||status==="eradicated")continue;
      const candidates:{plan:TreatmentJourney;spent:Set<string>;cleared:Set<string>;relocations:Set<string>}[]=[];
      for(const route of routes){
        const steps=[...route.steps];
        const visited=new Set(steps.filter(s=>s.method!=="build"&&s.method!=="share").map(s=>s.to));
        const arrival=medicArrival&&status==="cured"&&visited.has(city);
        let after=arrival?0:before;
        const spent=new Set(route.cards),cleared=new Set<string>();
        if(medicArrival)for(const id of visited)for(const c of E.COLORS)if(g.boardState.diseases[c]==="cured"&&B.cubeCount(g,id,c)>0){if(id!==city||c!==color)cleared.add(id+":"+c);}
        const relocations=new Set(steps.flatMap(s=>s.relocateFrom?[s.relocateFrom]:[]));
        const add=()=>{
          if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;return false;}
          candidates.push({plan:{...route,steps:[...steps],cost:steps.length,color,before,after},spent,cleared,relocations});return true;
        };
        if(arrival){if(!add())break outer;continue;}
        while(after>0&&steps.length<remaining){
          const next=treatmentAfter(g,player,color,after);
          if(next===undefined)break;
          steps.push({method:"treat",player,from:city,to:city,cards:[],treatment:{color,before:after,after:next}});
          after=next;if(!add())break outer;
        }
      }
      const kept=candidates.filter(p=>!candidates.some(q=>q.plan.after===p.plan.after&&
        q.plan.cost<=p.plan.cost&&q.spent.size<=p.spent.size&&(q.plan.cost<p.plan.cost||q.spent.size<p.spent.size)&&
        subset(q.spent,p.spent)&&subset(p.cleared,q.cleared)&&subset(q.relocations,p.relocations)));
      if(kept.length)destinations.set(city,[...(destinations.get(city)??[]),...kept.map(p=>p.plan)]);
    }
  }
  for(const plans of destinations.values())plans.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length||a.after-b.after);
  return {destinations,limited};
}

/** Shortest distance in recorded undirected road links, not a legal route
 * cost. Exclude the site itself; no inferred or straight-line distances. */
export function stationDistances(g:E.Game,city:string):{city:string;links:number|null}[]{
  const distances=new Map<string,number>([[city,0]]),queue=[city];
  for(let i=0;i<queue.length;i++){
    const from=queue[i],d=distances.get(from)!;
    for(const to of neighbors(g.config.connections,from))if(!distances.has(to)){
      distances.set(to,d+1);queue.push(to);
    }
  }
  return [...new Set(g.buildings?.placements.filter(p=>p.type===H.RESEARCH_STATION&&p.count>0&&p.city!==city).map(p=>p.city)??[])]
    .map(id=>({city:id,links:distances.get(id)??null}))
    .sort((a,b)=>(a.links??Infinity)-(b.links??Infinity)||g.config.cities.findIndex(c=>c.id===a.city)-g.config.cities.findIndex(c=>c.id===b.city));
}

/** Revalidate every hop against the evolving state before publishing any
 * change. All consequences and card payments form a single undo entry. */
export function simulateJourney(g:E.Game,steps:MovementStep[],permission=false,interrupt?:(g:E.Game)=>boolean):{game:E.Game;results:MovementResult[]}{
  E.assert(steps.length>=1,"Choose at least one action.");
  E.assert(T.canRecordActions(g),"Movement requires an active action phase.");
  E.assert(steps.length<=(T.actionSummary(g)?.remaining??0),"Not enough actions remaining.");
  E.assert(steps.every((s,i)=>s.player===steps[0].player&&(i===0||s.from===steps[i-1].to)),"A journey must move one pawn along consecutive cities.");
  const game=structuredClone(g),results:MovementResult[]=[];
  for(const step of steps){
    if(step.method==="build")applyBuild(game,step,step.cards);
    else if(step.method==="treat")applyTreat(game,step);
    else if(step.method==="share")applyShare(game,step,permission);
    else if(step.method==="cure")applyCure(game,step);
    else applyMovement(game,{...step,method:step.method},step.cards,permission);
    results.push(game.guide!.lastMovement!);
    if(results.length<steps.length&&(E.excessHands(game).length||interrupt?.(game))){
      game.guide!.journeyInterrupted=true;
      break;
    }
  }
  if(results.length>=2||game.guide!.journeyInterrupted)game.guide!.lastJourney=results;
  return {game,results};
}
export function applyJourney(g:E.Game,steps:MovementStep[],permission=false,interrupt?:(g:E.Game)=>boolean){
  Object.assign(g,simulateJourney(g,steps,permission,interrupt).game);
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
