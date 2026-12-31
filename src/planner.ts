// One bounded search for travel and all destination-based action goals.
// Atomic legality and effects are supplied by gameRules; execution revalidates
// each step against the real evolving game in movement.ts.
import * as E from "./engine";
import * as T from "./actions";
import * as B from "./cubes";
import * as H from "./buildings";
import {moveHeldCard} from "./handState";
import {requiresCureStation,movablePlayers,movementOptions,buildOptions,cureOptions,
  cureCardsRequired,shareOptions,treatmentAfter,medicArrivalPreview,
  type MovementStep,type BuildOption,type Share,type Treatment} from "./gameRules";

export type Journey={player:number;from:string;to:string;steps:MovementStep[];cost:number;cards:string[]};
export type CureJourney=Journey&{color:E.Color};
export type SharingJourney=Journey&{share:Share};
export type TreatmentJourney=Journey&Treatment;
type Goals={travel:Journey;build:Journey;cure:CureJourney;share:SharingJourney;treat:TreatmentJourney};
export type ActionGoal=keyof Goals;
type Search<P extends Journey>={destinations:Map<string,P[]>;limited:boolean};
export type JourneySearch=Search<Journey>;
export type TreatmentSearch=Search<TreatmentJourney>;
export const JOURNEY_SEARCH_LIMIT=12000;

function routeHands(hands:string[][],actor:number,steps:MovementStep[]):string[][]{
  if(!steps.some(s=>s.share||s.cards.length))return hands;
  const next=hands.map(h=>[...h]);
  for(const step of steps){
    if(step.share){const {giver,receiver,card}=step.share;moveHeldCard(next,giver,card,receiver);}
    for(const card of step.cards)moveHeldCard(next,actor,card);
  }
  return next;
}
function buildStep(option:BuildOption):MovementStep{
  return {method:"build",player:option.player,from:option.from,to:option.to,cards:option.eligibleCards,
    ...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})};
}
function projectBuild(g:E.Game,option:BuildOption):E.Game {
  const after={...g,buildings:structuredClone(g.buildings!),hands:routeHands(g.hands,option.player,[buildStep(option)])};
  H.placeBuilding(after,H.RESEARCH_STATION,option.to,option.relocateFrom);
  return after;
}
function* payments(cards:string[],count:number,start=0,chosen:string[]=[]):Generator<string[]>{
  if(count===0){yield chosen;return;}
  for(let i=start;i<=cards.length-count;i++)yield* payments(cards,count-1,i+1,[...chosen,cards[i]]);
}
const usefulShares=(steps:MovementStep[])=>steps.every(s=>!s.share||steps.some(other=>other.cards.includes(s.share!.card)));
const stationKey=(buildings:E.Game["buildings"])=>JSON.stringify(buildings?.placements.filter(p=>p.type===H.RESEARCH_STATION).map(p=>[p.city,p.count]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))??[]);
const transferKey=(steps:MovementStep[])=>JSON.stringify(steps.flatMap(s=>s.share?[JSON.stringify(s.share)]:[]).sort());
const clearedKey=(city:string,color:E.Color)=>JSON.stringify([city,color]);
const subset=(a:Set<string>,b:Set<string>)=>[...a].every(c=>b.has(c));
type Comparison={cost:number;spent:Set<string>;cleared:Set<string>;requirements:Set<string>};
function noWorse(a:Comparison,b:Comparison){
  return a.cost<=b.cost&&subset(a.spent,b.spent)&&subset(b.cleared,a.cleared)&&subset(a.requirements,b.requirements);
}
function strictlyBetter(a:Comparison,b:Comparison){
  return (a.cost<b.cost||a.spent.size<b.spent.size)&&noWorse(a,b);
}
type RouteState=Comparison&{hands:string[][];transferKey:string;city:string;steps:MovementStep[];active:boolean;buildings:E.Game["buildings"];stationKey:string};
type Context={game:E.Game;player:number;actor:number;origin:string;remaining:number;arrivals:Map<string,{color:E.Color;count:number}[]>};
type Completion={suffix:MovementStep[];group:unknown[];detail?:{color:E.Color}|{share:Share}|Treatment;ignoreClearance?:string};
type GoalSpec={minActions:number;reserve:number;available?:(g:E.Game,player:number)=>boolean;finish:(ctx:Context,state:RouteState,view:E.Game)=>Iterable<Completion>};

function* cures(view:E.Game,player:number,prefix:MovementStep[]):Generator<Completion>{
  for(const option of cureOptions(view,player)){
    for(const cards of payments(option.eligibleCards,option.cardCount)){
      yield {suffix:[...prefix,{method:"cure",player,from:option.city,to:option.city,cards,cureColor:option.color}],
        group:[option.color],detail:{color:option.color}};
    }
  }
}
const goals:Record<ActionGoal,GoalSpec>={
  travel:{minActions:2,reserve:0,*finish(_ctx,state){
    if(state.steps.length)yield {suffix:[],group:[state.stationKey,state.transferKey]};
  }},
  build:{minActions:1,reserve:1,available:g=>!!g.buildings&&!!g.config.buildingSettings?.types.some(t=>t.id===H.RESEARCH_STATION&&t.supply>0),
    *finish(ctx,_state,view){
      for(const option of buildOptions(view,ctx.player))yield {suffix:[buildStep(option)],group:[option.relocateFrom??null]};
    }},
  cure:{minActions:1,reserve:1,available:(g,player)=>!!g.boardState&&E.COLORS.some(color=>g.boardState!.diseases[color]==="uncured"&&
      g.hands.flat().filter(id=>g.config.cities.some(c=>c.id===id&&c.color===color)).length>=cureCardsRequired(g,player,color)),
    *finish(ctx,state,view){
      yield* cures(view,ctx.player,[]);
      if(state.cost+2<=ctx.remaining&&requiresCureStation(ctx.game,ctx.player)){
        for(const option of buildOptions(view,ctx.player))yield* cures(projectBuild(view,option),ctx.player,[buildStep(option)]);
      }
    }},
  share:{minActions:1,reserve:1,*finish(ctx,state,view){
    for(const share of shareOptions(view))yield {suffix:[{method:"share",player:ctx.player,from:state.city,to:state.city,cards:[],share}],
      group:[share],detail:{share}};
  }},
  treat:{minActions:1,reserve:0,available:g=>B.reliableCubes(g),
    *finish(ctx,state){
      const {game,player,remaining}=ctx,city=state.city;
      for(const color of E.COLORS){
        const before=B.cubeCount(game,city,color),status=game.boardState!.diseases[color];
        if(!before||status==null||status==="eradicated")continue;
        const key=clearedKey(city,color);
        if(state.cleared.has(key)){
          yield {suffix:[],group:[color,0],detail:{color,before,after:0},ignoreClearance:key};continue;
        }
        const suffix:MovementStep[]=[];
        let after=before;
        while(after>0&&state.cost+suffix.length<remaining){
          const next=treatmentAfter(game,player,color,after);
          if(next===undefined)break;
          suffix.push({method:"treat",player,from:city,to:city,cards:[],treatment:{color,before:after,after:next}});
          after=next;
          yield {suffix:[...suffix],group:[color,after],detail:{color,before,after},ignoreClearance:key};
        }
      }
    }},
};

type Candidate=Comparison&{route:Journey;state:RouteState};
const relocations=(steps:MovementStep[])=>steps.flatMap(s=>s.relocateFrom?[JSON.stringify(["relocate",s.relocateFrom])]:[]);
function candidateRequirements(kind:ActionGoal,steps:MovementStep[]){
  return new Set(kind==="travel"?[]:kind==="share"?
    [...relocations(steps),...steps.filter(s=>s.method==="build"||s.method==="share").map(s=>JSON.stringify(s))]:relocations(steps));
}

/** Shared breadth-first search: legal prefixes, terminal actions, and their
 * alternatives all draw from one bounded budget. Retain distinct card payments,
 * relocation choices, and beneficial incidental effects instead of comparing
 * only the numerical action and card counts. */
export function planActions<K extends ActionGoal>(g:E.Game,player:number,kind:K,limit=JOURNEY_SEARCH_LIMIT):Search<Goals[K]>{
  const destinations=new Map<string,Goals[K][]>(),goal=goals[kind];
  const actor=g.guide?.player,origin=g.boardState?.locations[player],remaining=T.actionSummary(g)?.remaining??0;
  if(actor===undefined||!origin||remaining<goal.minActions||!T.canRecordActions(g)||!movablePlayers(g).includes(player)||
    (kind!=="travel"&&actor!==player)||goal.available?.(g,player)===false)return {destinations,limited:false};
  const arrivals=new Map(g.config.cities.map(c=>[c.id,medicArrivalPreview(g,player,c.id).removed]));
  const ctx:Context={game:g,player,actor,origin,remaining,arrivals};
  const initial:RouteState={hands:g.hands,transferKey:transferKey([]),city:origin,spent:new Set(),cleared:new Set(),requirements:new Set(),cost:0,steps:[],active:true,buildings:g.buildings,stationKey:stationKey(g.buildings)};
  const byCity=new Map<string,RouteState[]>([[origin,[initial]]]),queue:RouteState[][]=[[initial]];
  const candidates=new Map<string,Candidate[]>();
  const maxPrefix=remaining-goal.reserve;
  let attempts=0,limited=false;
  const take=()=>{if(attempts>=limit){limited=true;return false;}attempts++;return true;};
  const add=(state:RouteState,steps:MovementStep[],buildings=state.buildings)=>{
    if(!take())return false;
    const cost=state.cost+steps.length,city=steps.at(-1)!.to;
    const spent=new Set([...state.spent,...steps.flatMap(s=>s.cards)]),cleared=new Set(state.cleared);
    const allSteps=[...state.steps,...steps],hands=routeHands(state.hands,actor,steps);
    for(const step of steps)if(step.method!=="build"&&step.method!=="share")
      for(const {color} of arrivals.get(step.to)??[])cleared.add(clearedKey(step.to,color));
    const next:RouteState={city,hands,transferKey:transferKey(allSteps),spent,cleared,cost,steps:allSteps,active:true,buildings,
      stationKey:buildings===state.buildings?state.stationKey:stationKey(buildings),requirements:new Set(relocations(allSteps))};
    const previous=byCity.get(city)??[];
    const comparable=(p:RouteState)=>p.active&&p.stationKey===next.stationKey&&p.transferKey===next.transferKey;
    if(previous.some(p=>comparable(p)&&noWorse(p,next)))return true;
    for(const p of previous)if(comparable(p)&&noWorse(next,p))p.active=false;
    byCity.set(city,[...previous.filter(p=>p.active),next]);
    (queue[cost]??=[]).push(next);
    return true;
  };
  const complete=(state:RouteState,completion:Completion)=>{
    if(!take())return false;
    const steps=[...state.steps,...completion.suffix],cost=steps.length;
    if(!cost||cost>remaining||!usefulShares(kind==="share"?steps.slice(0,-1):steps))return true;
    const cards=steps.flatMap(s=>s.cards),cleared=new Set(state.cleared);
    if(completion.ignoreClearance)cleared.delete(completion.ignoreClearance);
    const route:Journey={player,from:origin,to:state.city,steps,cost,cards,...completion.detail};
    const candidate:Candidate={route,state,cost,spent:new Set(cards),cleared,requirements:candidateRequirements(kind,steps)};
    const key=JSON.stringify([state.city,...completion.group]),previous=candidates.get(key)??[];
    if(previous.some(p=>strictlyBetter(p,candidate)))return true;
    candidates.set(key,[...previous.filter(p=>!strictlyBetter(candidate,p)),candidate]);
    return true;
  };
  search:for(let depth=0;depth<=maxPrefix&&depth<queue.length;depth++){
    for(const state of queue[depth]??[]){
      if(!state.active)continue;
      const view:E.Game={...g,buildings:state.buildings,hands:state.hands,
        boardState:{...g.boardState!,locations:g.boardState!.locations.map((id,p)=>p===player?state.city:id)}};
      for(const completion of goal.finish(ctx,state,view))if(!complete(state,completion))break search;
      if(depth>=maxPrefix)continue;
      // Receiving may enable an onward action. Unrelated transfers or
      // arbitrary discards are never inserted into a proposed plan.
      if(depth+1<remaining&&view.hands[actor].length<g.guide!.handLimit){
        for(const share of shareOptions(view).filter(s=>s.receiver===actor)){
          if(!add(state,[{method:"share",player,from:state.city,to:state.city,cards:[],share}]))break search;
        }
      }
      for(const option of movementOptions(view,player)){
        for(const cards of payments(option.eligibleCards,option.cardCount)){
          if(!add(state,[{method:option.method,player,from:state.city,to:option.to,cards}]))break search;
        }
      }
      // Build only when it enables an immediate shuttle, not a purposeless
      // construction detour. Terminal build/cure goals handle their own builds.
      if(depth+2>maxPrefix||H.buildingCount(view,H.RESEARCH_STATION,state.city)>0)continue;
      for(const option of buildOptions(view,player)){
        const after=projectBuild(view,option);
        for(const shuttle of movementOptions(after,player).filter(o=>o.method==="shuttle"&&o.to!==origin&&!state.steps.some(s=>s.to===o.to))){
          if(!add(state,[buildStep(option),{method:"shuttle",player,from:state.city,to:shuttle.to,cards:[]}],after.buildings))break search;
        }
      }
    }
  }
  for(const plans of candidates.values()){
    for(const {route,state} of plans){
      // Travel's single-step options already have their own UI. They still
      // participate in dominance so redundant longer plans aren't displayed.
      if(kind==="travel"&&(!state.active||route.cost<2||route.to===origin))continue;
      if((kind==="share"||kind==="treat")&&!state.active)continue;
      const list=destinations.get(route.to)??[];
      list.push(route as Goals[K]);destinations.set(route.to,list);
    }
  }
  for(const plans of destinations.values())plans.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length||
    (kind==="treat"?(a as TreatmentJourney).after-(b as TreatmentJourney).after:0));
  return {destinations,limited};
}

export const journeyOptions=(g:E.Game,player:number)=>planActions(g,player,"travel");
export const buildJourneyOptions=(g:E.Game,player:number)=>planActions(g,player,"build");
export const cureJourneyOptions=(g:E.Game,player:number)=>planActions(g,player,"cure");
export const sharingJourneyOptions=(g:E.Game,player:number)=>planActions(g,player,"share");
export const treatmentJourneyOptions=(g:E.Game,player:number)=>planActions(g,player,"treat");

/** The complete destination view for a map: use the same legal one-step
 * options and bounded multi-action search as the turn's travel panel. */
export function mapTravelOptions(g:E.Game,player:number):JourneySearch{
  const remaining=T.actionSummary(g)?.remaining??0;
  if(!T.canRecordActions(g)||remaining<1||!movablePlayers(g).includes(player))return {destinations:new Map(),limited:false};
  const search=journeyOptions(g,player);
  const destinations=new Map<string,Journey[]>();
  const direct=movementOptions(g,player);
  for(const o of direct){
    // Avoid offering a charter payment when that very destination has a
    // free one-action route; the same card can still charter elsewhere.
    if(o.method==="charter"&&direct.some(other=>other.to===o.to&&other.cardCount===0))continue;
    for(const cards of payments(o.eligibleCards,o.cardCount)){
      const steps:MovementStep[]=[{method:o.method,player:o.player,from:o.from,to:o.to,cards}];
      const route:Journey={player:o.player,from:o.from,to:o.to,steps,cost:o.cost,cards};
      destinations.set(o.to,[...(destinations.get(o.to)??[]),route]);
    }
  }
  for(const [id,routes] of search.destinations)destinations.set(id,[...(destinations.get(id)??[]),...routes]);
  for(const routes of destinations.values())routes.sort((a,b)=>a.cost-b.cost||a.cards.length-b.cards.length);
  return {destinations,limited:search.limited};
}
