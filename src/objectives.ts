// User-defined objectives only. Nothing is inferred from unrevealed campaign
// content. Definitions live in a profile/campaign or the current game; manual
// completion lives in the undoable game state.
import type { Game } from "./engine";
import { matchesTrigger, validTrigger, matchesCondition, lossReasons, type Trigger } from "./conditions";

export type Objective = { id:string; title:string; required:boolean; notify:boolean; trigger:Trigger };
export type ObjectiveSettings = { objectives:Objective[]; requiredCount:number|null };
export const defaultObjectiveSettings=():ObjectiveSettings=>({objectives:[],requiredCount:null});
export function validObjectives(s:ObjectiveSettings):boolean {
  return !!s && Array.isArray(s.objectives) && s.objectives.every(o=>
    !!o && typeof o.id==="string" && !!o.id.trim() && typeof o.title==="string" && !!o.title.trim()
    && typeof o.required==="boolean" && typeof o.notify==="boolean" && validTrigger(o.trigger)
    // Outcome/objective observations cannot depend on themselves.
    && (o.trigger.kind==="manual" || o.trigger.conditions.every(c=>
      c.kind!=="objective-complete" && !(c.kind==="fact" && ["win","objective"].includes(c.value))
      && !(c.kind==="metric" && c.metric==="completedObjectives"))))
    && new Set(s.objectives.map(o=>o.id)).size===s.objectives.length
    && (s.requiredCount===null || Number.isSafeInteger(s.requiredCount) && s.requiredCount>=1 && s.requiredCount<=s.objectives.length);
}
export function settings(g:Game):ObjectiveSettings {return g.config.objectiveSettings??defaultObjectiveSettings();}
export function validateObjectiveState(g:Game) {
  const s=settings(g),ids=g.manualObjectives;
  if((g.config.objectiveSettings!==undefined&&!validObjectives(g.config.objectiveSettings)) || !validObjectives(s) || (ids!==undefined && (!Array.isArray(ids)||new Set(ids).size!==ids.length||
    !ids.every(id=>s.objectives.some(o=>o.id===id&&o.trigger.kind==="manual"))))) throw Error("Invalid objective data.");
}
export function objectiveComplete(g:Game,o:Objective):boolean {
  return g.ready && (o.trigger.kind==="manual" ? !!g.manualObjectives?.includes(o.id) : matchesTrigger(o.trigger,g));
}
export function objectiveProgress(g:Game,o:Objective) {
  const complete=objectiveComplete(g,o);
  const conditions=o.trigger.kind==="manual"?[]:o.trigger.conditions.map(c=>g.ready&&matchesCondition(c,g));
  return {complete,conditions};
}
export function summary(g:Game) {
  const s=settings(g),complete=s.objectives.filter(o=>objectiveComplete(g,o));
  return {total:s.objectives.length,completed:complete.length,mandatoryRemaining:s.objectives.filter(o=>o.required&&!complete.includes(o)).length,requiredCount:s.requiredCount};
}
/** No automatic victory before setup or in unresolved board/event transactions.
 * Loss wins ties, independently of notification preferences. */
export function victory(g:Game):boolean {
  const s=settings(g);
  if(s.requiredCount===null)return false;
  if(!g.ready||g.pendingEvent||g.pending||g.intensifying||(!g.guide?.paused&&g.guide?.phase==="draw"&&g.guide.drawn===1)||g.cubes?.needsReview||g.cubes?.pendingOutbreak||lossReasons(g).length) return false;
  const p=summary(g);
  return p.completed>=s.requiredCount&&p.mandatoryRemaining===0;
}
export function outcome(g:Game):"win"|"loss"|undefined {
  return lossReasons(g).length?"loss":victory(g)?"win":undefined;
}
export function replaceObjectives(g:Game,s:ObjectiveSettings) {
  if(!validObjectives(s))throw Error("Choose valid objectives and a reachable required count. Objective triggers cannot refer to victory or objective completion.");
  g.config.objectiveSettings=structuredClone(s);
  g.manualObjectives=(g.manualObjectives??[]).filter(id=>s.objectives.some(o=>o.id===id&&o.trigger.kind==="manual"));
}
export function setManualObjective(g:Game,id:string,complete:boolean) {
  if(!g.ready||!settings(g).objectives.some(o=>o.id===id&&o.trigger.kind==="manual"))throw Error("Choose a manual objective in a started game.");
  g.manualObjectives=[...(g.manualObjectives??[]).filter(x=>x!==id),...(complete?[id]:[])];
}
