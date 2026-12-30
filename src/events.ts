// Records event use and effects that the companion can actually observe.
// Event effects update tracked state without charging the current action budget.
import * as E from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
import { lossReasons } from "./loss";
import {grantBonusActions} from "./actions";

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
export function eventUnavailable(g: E.Game, event: HeldEvent): string | undefined {
  if (!g.ready) return "Finish setup first.";
  if (lossReasons(g).length) return "The game has ended.";
  if (g.pendingEvent) return "Finish the current event first.";
  if (!g.hands[event.player]?.includes(event.card.id) || !g.config.events.some(c => c.id === event.card.id)) return "This event is no longer in that player's hand.";
  if (g.cubes?.pendingOutbreak) return "Choose the next chained outbreak first.";
  if (g.cubes?.needsReview) return "Finish reconciling the current infection first.";
  if (g.pending && !(g.intensifying && event.card.name === "Resilient Population"))
    return "Finish resolving the drawn epidemic. Only Resilient Population has a recorded exception at the infect/intensify boundary.";
  switch (event.card.name) {
    case "One Quiet Night": return g.skip ? "An infection phase skip is already pending." : undefined;
    case "Resilient Population": return g.infectionDiscard.length === 0 ? "There are no infection discard cards to remove." : undefined;
    case "Forecast": return E.infectionCount(g) === 0 ? "There are no infection cards to reveal." : undefined;
    case "Flexible Aid Package": return !g.hands[event.player].some(id => g.config.cities.some(c => c.id === id)) ? "This player has no city cards to spend." : undefined;
    case "Government Grant": return g.buildings && H.eligibleBuildingCities(g,H.RESEARCH_STATION).length===0 ? "No eligible research station destination is recorded." : undefined;
    case "Remote Treatment": return g.cubes && B.CUBE_COLORS.every(color => B.usedCubes(g,color) === 0) ? "No cubes are recorded on the board." : undefined;
  }
}
export function playEvent(g: E.Game, player: number, id: string, input: EventInput = {}) {
  const card = g.config.events.find(c => c.id === id);
  E.assert(card,"Choose a held event.");
  const unavailable = eventUnavailable(g,{player,card});
  E.assert(!unavailable,unavailable ?? "Event cannot be played.");
  switch (card.name) {
    case "One Quiet Night":
      E.setSkip(g);
      break;
    case "Resilient Population":
      E.assert(input.infectionCard,"Choose one infection discard card.");
      E.removeInfectionDiscard(g,input.infectionCard);
      break;
    case "Forecast": {
      const count = Math.min(6,E.infectionCount(g));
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
    case "Borrowed Time":
      grantBonusActions(g,2);
      break;
    case "Flexible Aid Package": {
      const ids = input.cityCards ?? [];
      E.assert(ids.length >= 1 && ids.length <= 3 && new Set(ids).size === ids.length && ids.every(city => g.hands[player].includes(city) && g.config.cities.some(c => c.id === city)), "Choose one to three city cards from the event owner's hand.");
      for (const city of ids) E.moveHand(g,player,city,"discard");
      grantBonusActions(g,ids.length);
      break;
    }
    case "Airlift":
      if(g.boardState) {
        E.assert(input.movePlayer!==undefined && input.moveCity && g.boardState.locations[input.movePlayer]!==input.moveCity,"Choose a pawn and a different destination.");
        R.setPlayerLocation(g,input.movePlayer,input.moveCity);
      }
      break;
    case "Government Grant":
      if (g.buildings) {
        E.assert(input.buildingCity,"Choose a city for the research station.");
        E.assert(input.buildingEligibleConfirmed,"Confirm that the physical card permits this city.");
        H.placeBuilding(g,H.RESEARCH_STATION,input.buildingCity,input.buildingFrom);
      }
      break;
    case "Remote Treatment":
      if (g.cubes) {
        const available = B.CUBE_COLORS.reduce((count,color) => count+B.usedCubes(g,color),0);
        const removals = input.cubes ?? [];
        E.assert(removals.length === Math.min(2,available) && removals.length > 0, "Choose the cubes removed from the physical board.");
        for (const {city,color} of removals) B.changeCubeCount(g,city,color,-1);
      }
      break;
    // For untracked physical effects, confirmation records only the spend.
  }
  E.moveHand(g,player,id,"discard");
}
export function finishForecast(g: E.Game, reordered: string[]) {
  const event = g.pendingEvent;
  E.assert(event?.kind === "forecast","No event reorder is pending.");
  E.revealTop(g,event.observed,reordered);
  delete g.pendingEvent;
}
