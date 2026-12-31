// Records event use and effects that the companion can actually observe.
// Event effects update tracked state without charging the current action budget.
import * as E from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import {arrivePawn, discardCards, heldCityCards, validCardPayment} from "./gameRules";
import { outcome } from "./objectives";
import {grantBonusActions,actionSummary,MAX_ACTION_COUNT} from "./actions";
import {resolveEventEffect,type EventEffect} from "./eventDefinitions";

export type HeldEvent = {player: number; card: E.Card};
export type CubeRemoval = {city: string; color: E.Color};
export type EventInput = {
  infectionCard?: string;
  cityCards?: string[];
  cubes?: CubeRemoval[];
  observed?: string[];
  reordered?: string[];
  movePlayer?: number;
  moveCity?: string;
  buildingCity?: string;
  buildingFrom?: string;
  buildingEligibleConfirmed?: boolean;
};
export function heldEvents(g: E.Game): HeldEvent[] {
  return g.hands.flatMap((hand,player) => g.config.events.filter(card => hand.includes(card.id)).map(card => ({player,card})));
}
export const eventEffect=(g:E.Game,event:HeldEvent)=>resolveEventEffect(g.config,event.card.name);
export const availableCubeCount=(g:E.Game)=>B.CUBE_COLORS.reduce((n,color)=>n+B.usedCubes(g,color),0);
export const reorderCount=(g:E.Game,effect:EventEffect)=>Math.min(effect.amount??1,E.infectionCount(g));
export const removalCount=(g:E.Game,effect:EventEffect)=>Math.min(effect.amount??1,availableCubeCount(g));
export function buildingDestinations(g:E.Game,effect:EventEffect){
  return H.eligibleBuildingCities(g,H.RESEARCH_STATION).filter(c=>{
    const panic=g.boardState?.panic[c.id],limit=effect.panicLimit??0;
    return !limit||panic==null||panic<limit;
  });
}
export function eventUnavailable(g: E.Game, event: HeldEvent): string | undefined {
  if (!g.ready) return "Finish setup first.";
  if (outcome(g)) return "The game has ended.";
  if (g.pendingEvent) return "Finish the current event first.";
  if (!g.hands[event.player]?.includes(event.card.id) || !g.config.events.some(c => c.id === event.card.id)) return "This event is no longer in that player's hand.";
  if (g.cubes?.pendingOutbreak) return "Choose the next chained outbreak first.";
  if (g.cubes?.needsReview) return "Finish reconciling the current infection first.";
  const effect=eventEffect(g,event);
  if(g.pending&&!(g.intensifying&&effect.infectIntensify))
    return "Finish resolving the drawn epidemic. This event is not enabled at the infect/intensify boundary.";
  if(effect.actionsOnly&&g.guide&&!g.guide.paused&&g.guide.phase!=="actions")
    return "This event is limited to the action phase.";
  const remaining=actionSummary(g);
  if(effect.kind==="bonus"&&remaining&&remaining.total+(effect.amount??1)>MAX_ACTION_COUNT)return "The bonus would exceed the action budget limit.";
  if(effect.kind==="discardForBonus"&&remaining&&remaining.total>=MAX_ACTION_COUNT)return "The action budget cannot accept a bonus.";
  switch (effect.kind) {
    case "skip": return g.skip ? "An infection phase skip is already pending." : undefined;
    case "removeInfection": return g.infectionDiscard.length === 0 ? "There are no infection discard cards to remove." : undefined;
    case "reorder": return E.infectionCount(g) === 0 ? "There are no infection cards to reveal." : undefined;
    case "discardForBonus": return !heldCityCards(g,event.player).length ? "This player has no city cards to spend." : undefined;
    case "build": return g.buildings && buildingDestinations(g,effect).length===0 ? "No eligible research station destination is recorded." : undefined;
    case "removeCubes": return g.cubes && B.CUBE_COLORS.every(color => B.usedCubes(g,color) === 0) ? "No cubes are recorded on the board." : undefined;
  }
}
function prepareEvent(g: E.Game, player: number, id: string, input: EventInput) {
  const card = g.config.events.find(c => c.id === id);
  E.assert(card,"Choose a held event.");
  const unavailable = eventUnavailable(g,{player,card});
  E.assert(!unavailable,unavailable ?? "Event cannot be played.");
  const effect=resolveEventEffect(g.config,card.name);
  // Validate and execute on a working copy: even direct API callers never
  // lose cards or partially apply a failed multi-target event.
  const next=structuredClone(g);
  applyEffect(next,player,id,effect,input);
  E.moveHand(next,player,id,"discard");
  return next;
}
export function playEvent(g:E.Game,player:number,id:string,input:EventInput={}){
  Object.assign(g,prepareEvent(g,player,id,input));
}
export function eventInputError(g:E.Game,player:number,id:string,input:EventInput):string|undefined {
  try{prepareEvent(g,player,id,input);return undefined;}
  catch(error){return error instanceof Error?error.message:"Invalid event input.";}
}
function applyEffect(g:E.Game,player:number,id:string,effect:EventEffect,input:EventInput){
  switch (effect.kind) {
    case "skip":
      E.setSkip(g);
      break;
    case "removeInfection":
      E.assert(input.infectionCard,"Choose one infection discard card.");
      E.removeInfectionDiscard(g,input.infectionCard);
      break;
    case "reorder": {
      const count = reorderCount(g,effect);
      if (E.isDigitalInfection(g)) {
        // Spend and reveal in the same commit. The reorder remains a persisted
        // blocking task, so closing/reloading cannot reveal cards for free.
        const observed = E.revealDigitalTop(g,count);
        g.pendingEvent = {kind:"forecast",player,card:id,observed};
      } else {
        E.assert(input.observed?.length === count && input.reordered,"Record the physical top cards before applying the new order.");
        E.revealTop(g,input.observed,input.reordered);
      }
      break;
    }
    case "bonus":
      grantBonusActions(g,effect.amount??1);
      break;
    case "discardForBonus": {
      const ids = input.cityCards ?? [];
      E.assert(ids.length >= 1 && ids.length <= (effect.amount??1) && validCardPayment(ids,ids.length,heldCityCards(g,player)), "Choose the required distinct city cards from the event owner's hand.");
      discardCards(g,player,ids);
      grantBonusActions(g,ids.length);
      break;
    }
    case "move":
      if(g.boardState) {
        E.assert(input.movePlayer!==undefined && input.moveCity && g.boardState.locations[input.movePlayer]!==input.moveCity,"Choose a pawn and a different destination.");
        arrivePawn(g,input.movePlayer,input.moveCity);
      }
      break;
    case "build":
      if (g.buildings) {
        E.assert(input.buildingCity,"Choose a city for the research station.");
        E.assert(input.buildingEligibleConfirmed,"Confirm that the physical card permits this city.");
        const panic=g.boardState?.panic[input.buildingCity];
        E.assert(!effect.panicLimit||panic==null||panic<effect.panicLimit,"Construction is blocked by the configured panic limit.");
        H.placeBuilding(g,H.RESEARCH_STATION,input.buildingCity,input.buildingFrom);
      }
      break;
    case "removeCubes":
      if (g.cubes) {
        const removals = input.cubes ?? [];
        E.assert(removals.length === removalCount(g,effect) && removals.length > 0, "Choose the cubes removed from the physical board.");
        for (const {city,color} of removals) B.changeCubeCount(g,city,color,-1);
      }
      break;
    // For untracked physical effects, confirmation records only the spend.
  }
}
export function finishForecast(g: E.Game, reordered: string[]) {
  const event = g.pendingEvent;
  E.assert(event?.kind === "forecast","No event reorder is pending.");
  E.revealTop(g,event.observed,reordered);
  delete g.pendingEvent;
}
