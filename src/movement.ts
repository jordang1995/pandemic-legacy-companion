// Public gameplay action API: shared atomic rules, goal-based planning, and
// transactional execution of the selected action sequence.
import {outcome} from "./objectives";
import * as E from "./engine";
import * as T from "./actions";
import * as H from "./buildings";
import {neighbors} from "./connections";
import {applyActionStep,type MovementStep,type MovementResult} from "./gameRules";
export * from "./gameRules";
export * from "./planner";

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
    if(results.length<steps.length&&(E.excessHands(game).length||outcome(game)||interrupt?.(game))){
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
