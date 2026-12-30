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
    delete next.guide!.lastJourney;
    delete next.guide!.journeyInterrupted;
    next.guide!.lastMovement={method:option.method,player:option.player,from:option.from,to:option.to,cards:[...cards],removed,checkMedic};
  });
}
export type MovementStep=Pick<MovementOption,"method"|"player"|"from"|"to">&{cards:string[]};
export type Journey={player:number;from:string;to:string;steps:MovementStep[];cost:number;cards:string[]};
export type JourneySearch={destinations:Map<string,Journey[]>;limited:boolean};
export const JOURNEY_SEARCH_LIMIT=12000;

function* payments(cards:string[],count:number,start=0,chosen:string[]=[]):Generator<string[]>{
  if(count===0){yield chosen;return;}
  for(let i=start;i<=cards.length-count;i++)yield* payments(cards,count-1,i+1,[...chosen,cards[i]]);
}
type RouteState={city:string;spent:Set<string>;cleared:Set<string>;steps:MovementStep[];active:boolean};
const subset=(a:Set<string>,b:Set<string>)=>[...a].every(c=>b.has(c));

/** Breadth-first search over the recorded pawn location and still-held cards.
 * A cheaper state with a subset of spent cards can perform every onward move
 * of a more expensive state. Keep one representative of equivalent states;
 * preserve distinct card sets and materially different Medic arrivals, even
 * when they have the same numeric cost. */
export function journeyOptions(g:E.Game,player:number):JourneySearch{
  const destinations=new Map<string,Journey[]>();
  const actor=g.guide?.player,origin=g.boardState?.locations[player],remaining=T.actionSummary(g)?.remaining??0;
  if(actor===undefined||!origin||remaining<2||!T.canRecordActions(g)||!movablePlayers(g).includes(player))return {destinations,limited:false};
  const medicSites=new Set<string>();
  if(movementSettings(g).medicArrival&&role(g,player,"medic")&&B.reliableCubes(g)){
    for(const c of g.config.cities)if(E.COLORS.some(color=>g.boardState!.diseases[color]==="cured"&&B.cubeCount(g,c.id,color)>0))medicSites.add(c.id);
  }
  const initial:RouteState={city:origin,spent:new Set(),cleared:new Set(),steps:[],active:true};
  const byCity=new Map<string,RouteState[]>([[origin,[initial]]]);
  const queue=[initial];
  let attempts=0,limited=false;
  search: for(let i=0;i<queue.length;i++){
    const state=queue[i];
    if(!state.active||state.steps.length>=remaining)continue;
    // Only location and the active hand affect future movement legality.
    // Cube/disease consequences are simulated when previewing/executing a route.
    const view:E.Game={...g,hands:g.hands.map((hand,p)=>p===actor?hand.filter(id=>!state.spent.has(id)):hand),
      boardState:{...g.boardState!,locations:g.boardState!.locations.map((id,p)=>p===player?state.city:id)}};
    for(const option of movementOptions(view,player)){
      for(const cards of payments(option.eligibleCards,option.cardCount)){
        if(++attempts>JOURNEY_SEARCH_LIMIT){limited=true;break search;}
        const spent=new Set([...state.spent,...cards]),cost=state.steps.length+1;
        const cleared=new Set(state.cleared);
        if(medicSites.has(option.to))cleared.add(option.to);
        const previous=byCity.get(option.to)??[];
        if(previous.some(p=>p.active&&p.steps.length<=cost&&subset(p.spent,spent)&&subset(cleared,p.cleared)))continue;
        const step:MovementStep={method:option.method,player,from:state.city,to:option.to,cards};
        const next:RouteState={city:option.to,spent,cleared,steps:[...state.steps,step],active:true};
        for(const p of previous)if(p.active&&cost<=p.steps.length&&subset(spent,p.spent)&&subset(p.cleared,cleared))p.active=false;
        byCity.set(option.to,[...previous.filter(p=>p.active),next]);
        queue.push(next);
      }
    }
  }
  for(const [city,states] of byCity){
    const routes=states.filter(s=>s.active&&s.steps.length>=2).map(s=>({player,from:origin,to:city,steps:s.steps,cost:s.steps.length,cards:s.steps.flatMap(step=>step.cards)}));
    routes.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length);
    if(routes.length)destinations.set(city,routes);
  }
  return {destinations,limited};
}

/** Revalidate every hop against the evolving state before publishing any
 * change. All consequences and card payments form a single undo entry. */
export function simulateJourney(g:E.Game,steps:MovementStep[],permission=false,interrupt?:(g:E.Game)=>boolean):{game:E.Game;results:MovementResult[]}{
  E.assert(steps.length>=2,"Choose a journey with at least two moves.");
  E.assert(T.canRecordActions(g),"Movement requires an active action phase.");
  E.assert(steps.length<=(T.actionSummary(g)?.remaining??0),"Not enough actions remaining.");
  E.assert(steps.every((s,i)=>s.player===steps[0].player&&(i===0||s.from===steps[i-1].to)),"A journey must move one pawn along consecutive cities.");
  const game=structuredClone(g),results:MovementResult[]=[];
  for(const step of steps){
    applyMovement(game,step,step.cards,permission);
    results.push(game.guide!.lastMovement!);
    if(results.length<steps.length&&interrupt?.(game)){
      game.guide!.journeyInterrupted=true;
      break;
    }
  }
  game.guide!.lastJourney=results;
  return {game,results};
}
export function applyJourney(g:E.Game,steps:MovementStep[],permission=false,interrupt?:(g:E.Game)=>boolean){
  Object.assign(g,simulateJourney(g,steps,permission,interrupt).game);
}
export function validateLastMovement(g:E.Game){
  const m=g.guide?.lastMovement,journey=g.guide?.lastJourney;
  const ids=new Set(g.config.cities.map(c=>c.id));
  const valid=(m:MovementResult)=>m&&MOVEMENT_METHODS.includes(m.method)&&Number.isInteger(m.player)&&m.player>=0&&m.player<g.config.players.length&&ids.has(m.from)&&ids.has(m.to)&&m.from!==m.to&&
    Array.isArray(m.cards)&&m.cards.every(c=>ids.has(c))&&new Set(m.cards).size===m.cards.length&&Array.isArray(m.removed)&&m.removed.every(r=>r&&E.COLORS.includes(r.color)&&Number.isInteger(r.count)&&r.count>0)&&typeof m.checkMedic==="boolean";
  if(m!==undefined)E.assert(valid(m),"Invalid recorded movement.");
  E.assert(g.guide?.journeyInterrupted===undefined||(g.guide.journeyInterrupted===true&&journey!==undefined),"Invalid journey interruption.");
  if(journey!==undefined)E.assert(Array.isArray(journey)&&journey.length>=(g.guide?.journeyInterrupted?1:2)&&journey.length<=T.MAX_ACTION_COUNT&&journey.every((step,i)=>valid(step)&&step.player===journey[0].player&&(i===0||step.from===journey[i-1].to))&&
    new Set(journey.flatMap(step=>step.cards)).size===journey.flatMap(step=>step.cards).length&&m&&journey.at(-1)!.from===m.from&&journey.at(-1)!.to===m.to&&journey.at(-1)!.player===m.player&&journey.at(-1)!.method===m.method,"Invalid recorded journey.");
}
