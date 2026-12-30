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
export const MOVEMENT_LABELS:Record<MovementMethod,string>={
  road:"Drive / ferry",direct:"Direct flight",charter:"Charter flight",shuttle:"Shuttle flight",rendezvous:"Meet another pawn",
};
export type MovementSettings = {
  flightBlockAt:number; roadCardAt:number; roadSecondCardAt:number;
  dispatcher:boolean; medicArrival:boolean;
};
export const defaultMovementSettings=():MovementSettings=>({flightBlockAt:2,roadCardAt:4,roadSecondCardAt:5,dispatcher:true,medicArrival:true});
export function movementSettings(g:E.Game):MovementSettings { return g.config.movementSettings??defaultMovementSettings(); }
export function validateMovementSettings(s:MovementSettings|undefined){
  if(s===undefined)return;
  E.assert(s&&[s.flightBlockAt,s.roadCardAt,s.roadSecondCardAt].every(n=>Number.isInteger(n)&&n>=0&&n<=99)&&
    (!s.roadCardAt||!s.roadSecondCardAt||s.roadSecondCardAt>=s.roadCardAt)&&typeof s.dispatcher==="boolean"&&typeof s.medicArrival==="boolean",
    "Invalid movement rules. Panic thresholds must be 0–99; the second road-card threshold cannot be lower than the first.");
}
export type MovementOption={method:MovementMethod;player:number;from:string;to:string;cost:1;cardCount:number;eligibleCards:string[]};
export type MovementResult={method:MovementMethod;player:number;from:string;to:string;cards:string[];removed:{color:E.Color;count:number}[];checkMedic:boolean};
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
    if(medic&&B.reliableCubes(next)){
      for(const color of E.COLORS){
        if(next.boardState!.diseases[color]!=="cured")continue;
        const count=B.cubeCount(next,option.to,color);
        if(count){B.setCubeCount(next,option.to,color,0);removed.push({color,count});}
      }
    }
    next.guide!.lastMovement={method:option.method,player:option.player,from:option.from,to:option.to,cards:[...cards],removed,checkMedic};
  });
}
export function validateLastMovement(g:E.Game){
  const m=g.guide?.lastMovement;
  if(m===undefined)return;
  const ids=new Set(g.config.cities.map(c=>c.id));
  E.assert(m&&MOVEMENT_METHODS.includes(m.method)&&Number.isInteger(m.player)&&m.player>=0&&m.player<g.config.players.length&&ids.has(m.from)&&ids.has(m.to)&&m.from!==m.to&&
    Array.isArray(m.cards)&&m.cards.every(c=>ids.has(c))&&new Set(m.cards).size===m.cards.length&&Array.isArray(m.removed)&&m.removed.every(r=>E.COLORS.includes(r.color)&&Number.isInteger(r.count)&&r.count>0)&&typeof m.checkMedic==="boolean",
    "Invalid recorded movement.");
}
