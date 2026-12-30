// Bounded multi-action route search and execution. Atomic action legality and
// effects live in gameRules, shared with event playback and UI previews.
import * as E from "./engine";
import * as T from "./actions";
import * as B from "./cubes";
import * as H from "./buildings";
import {neighbors} from "./connections";
import {moveHeldCard} from "./handState";
import { movementSettings, movablePlayers, movementOptions, buildOptions, cureOptions,
  cureCardsRequired, shareOptions, treatmentAfter, medicArrivalPreview,
  applyActionStep,
  type MovementStep, type MovementResult, type BuildOption, type Share, type Treatment } from "./gameRules";
export * from "./gameRules";

function routeHands(hands:string[][],player:number,steps:MovementStep[]):string[][]{
  if(!steps.some(s=>s.share||s.cards.length))return hands;
  const next=hands.map(h=>[...h]);
  for(const step of steps){
    if(step.share){const {giver,receiver,card}=step.share;moveHeldCard(next,giver,card,receiver);}
    for(const card of step.cards)moveHeldCard(next,player,card);
  }
  return next;
}
// Project only the mutable subsets required by onward option generation.
function projectBuild(g:E.Game,option:BuildOption):E.Game {
  const after={...g,buildings:structuredClone(g.buildings!),hands:routeHands(g.hands,option.player,[{...option,cards:option.eligibleCards}])};
  H.placeBuilding(after,H.RESEARCH_STATION,option.to,option.relocateFrom);
  return after;
}
const usefulShares=(steps:MovementStep[])=>steps.every(s=>!s.share||steps.some(other=>other.cards.includes(s.share!.card)));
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
  const medicSites=new Set(g.config.cities.filter(c=>medicArrivalPreview(g,player,c.id).removed.length>0).map(c=>c.id));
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
            const after=projectBuild(view,option);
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
        const after=projectBuild(view,option);
        for(const shuttle of movementOptions(after,player).filter(o=>o.method==="shuttle"&&o.to!==origin&&!state.steps.some(s=>s.to===o.to))){
          const build:MovementStep={method:"build",player,from:state.city,to:state.city,cards:option.eligibleCards,...(option.relocateFrom?{relocateFrom:option.relocateFrom}:{})};
          add(state,[build,{method:"shuttle",player,from:state.city,to:shuttle.to,cards:[]}],after.buildings);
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
  const arrivals=new Map(g.config.cities.map(c=>[c.id,medicArrivalPreview(g,player,c.id).removed]));
  let attempts=0,limited=search.limited;
  outer: for(const [city,routes] of search.destinations){
    for(const color of E.COLORS){
      const before=B.cubeCount(g,city,color),status=g.boardState.diseases[color];
      if(!before||status==null||status==="eradicated")continue;
      const candidates:{plan:TreatmentJourney;spent:Set<string>;cleared:Set<string>;relocations:Set<string>}[]=[];
      for(const route of routes){
        const steps=[...route.steps];
        const visited=new Set(steps.filter(s=>s.method!=="build"&&s.method!=="share").map(s=>s.to));
        const arrival=visited.has(city)&&arrivals.get(city)!.some(r=>r.color===color);
        let after=arrival?0:before;
        const spent=new Set(route.cards),cleared=new Set<string>();
        for(const id of visited)for(const {color:c} of arrivals.get(id)??[]){if(id!==city||c!==color)cleared.add(id+":"+c);}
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
    applyActionStep(game,step,permission);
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
