// A turn's observed action budget. Explicit tracked actions can use the same
// cost reservation and mutation path as the temporary manual counter.
import {modifiersFor} from "./characterModifiers";
import type { Game } from "./engine";
import { assertCubeReady } from "./cubes";
import { outcome } from "./objectives";

export const DEFAULT_ACTIONS_PER_TURN = 4;
export const MAX_ACTION_COUNT = 999;
export type ActionBudget = { spent: number | null; bonus: number };
const validCount = (n:unknown):n is number => Number.isSafeInteger(n) && Number(n)>=0 && Number(n)<=MAX_ACTION_COUNT;
function requireValid(condition:unknown,message:string):asserts condition {
  if(!condition)throw Error(message);
}
export const baseActions = (g:Game) => (g.config.actionsPerTurn ?? DEFAULT_ACTIONS_PER_TURN)+(g.guide?modifiersFor(g,g.guide.player).extraActions??0:0);
export function validateActionsPerTurn(value:unknown) {
  requireValid(value===undefined||validCount(value),"Enter a whole number of actions per turn between 0 and 999.");
}
export const newActionBudget = ():ActionBudget => ({spent:0,bonus:0});
export function actionSummary(g:Game) {
  if(!g.guide||g.guide.paused)return undefined;
  const budget=g.guide.actionBudget;
  const base=baseActions(g),bonus=budget?.bonus??0,spent=budget?.spent??null;
  return {base,bonus,spent,total:base+bonus,remaining:spent===null?null:base+bonus-spent};
}
export function validateActionBudget(g:Game) {
  validateActionsPerTurn(g.config.actionsPerTurn);
  if(g.guide?.actionBudget===undefined)return;
  const b=g.guide.actionBudget;
  requireValid(b&&validCount(b.bonus)&&(b.spent===null||(validCount(b.spent)&&b.spent<=baseActions(g)+b.bonus))&&baseActions(g)+b.bonus<=MAX_ACTION_COUNT,"Invalid saved turn action budget.");
}
function requireActionPhase(g:Game) {
  assertCubeReady(g);
  requireValid(g.ready&&g.guide&&!g.guide.paused&&g.guide.phase==="actions"&&!g.pending&&!g.pendingEvent&&!outcome(g),"Actions can only be recorded during the active action phase.");
  return g.guide;
}
const overHandLimit=(g:Game)=>g.hands.some(h=>h.length>(g.guide?.handLimit??g.config.handLimit??7));
export function canRecordActions(g:Game) {
  return !!(g.ready&&g.guide&&!g.guide.paused&&g.guide.phase==="actions"&&!g.pending&&!g.pendingEvent&&!g.cubes?.needsReview&&!g.cubes?.pendingOutbreak&&!outcome(g)&&!overHandLimit(g));
}
/** Validate the cost before applying effects. Call inside the existing
 * transactional commit to save effects and cost together in one undo entry. */
export function performAction(g:Game,cost:number,effect?:(next:Game)=>void) {
  const guide=requireActionPhase(g);
  requireValid(!overHandLimit(g),"Resolve hands above the selected hand limit before taking another action.");
  requireValid(validCount(cost),"Enter a nonnegative whole action cost.");
  const b=guide.actionBudget;
  requireValid(cost===0||(b&&b.spent!==null),"Record the current action count first.");
  requireValid(cost===0||cost<=baseActions(g)+b!.bonus-b!.spent!,"Not enough actions remaining.");
  if(cost>0)b!.spent!+=cost;
  effect?.(g);
}
export function restoreAction(g:Game) {
  const guide=requireActionPhase(g),b=guide.actionBudget;
  requireValid(b&&b.spent!==null&&b.spent>0,"No spent action to restore.");
  b.spent--;
}
export function correctActionBudget(g:Game,spent:number,bonus:number) {
  const guide=requireActionPhase(g);
  requireValid(validCount(spent)&&validCount(bonus)&&baseActions(g)+bonus<=MAX_ACTION_COUNT&&spent<=baseActions(g)+bonus,"Action counts must fit the available turn budget.");
  guide.actionBudget={spent,bonus};
}
/** Bonuses belong to the current guided turn, not to the event card's owner
 * and never to the next turn. If the old count is unknown, preserve that fact.
 * Late bonuses are recorded but do not reopen an already finished phase. */
export function grantBonusActions(g:Game,amount:number):boolean {
  requireValid(validCount(amount),"Enter a valid action bonus.");
  if(!g.ready||!g.guide||g.guide.paused)return false;
  const b=g.guide.actionBudget??{spent:null,bonus:0};
  requireValid(baseActions(g)+b.bonus+amount<=MAX_ACTION_COUNT,"Action budget exceeds the allowed maximum.");
  g.guide.actionBudget={...b,bonus:b.bonus+amount};
  return true;
}
export function changeBonusActions(g:Game,delta:number) {
  const guide=requireActionPhase(g),b=guide.actionBudget;
  requireValid(b&&b.spent!==null&&Number.isInteger(delta),"Record the current action count first.");
  correctActionBudget(g,b.spent,b.bonus+delta);
}
