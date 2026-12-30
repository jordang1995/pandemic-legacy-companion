// Alerts are evaluated from public observations only, never concealed deck order.
// Definitions and acknowledgement progress are separate from deck undo snapshots.
import type { Color, Game, SetupStep, TurnPhase } from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import {DISEASE_STATES,type DiseaseStatus} from "./boardState";
import { lossReasons } from "./loss";
import {actionSummary} from "./actions";
import { SYSTEM_NOTIFICATIONS, systemKeys, notificationSettings, type SystemNotificationKey, type NotificationSettings } from "./notificationSettings";

export const ALERT_STORAGE_KEY = "deck-companion-alerts-v1";

export const LIFECYCLE_OPTIONS = [
  ["before-setup", "Before setup begins"],
  ["setup", "During setup"],
  ["playing", "Game started"],
] as const;
export const PHASE_OPTIONS = [
  ["actions", "Player actions"],
  ["draw", "Player draws"],
  ["epidemic", "Epidemic resolution pending"],
  ["intensify", "Epidemic shuffle pending"],
  ["hand", "Hand review"],
  ["infection", "Regular infections"],
  ["complete", "End of turn"],
  ["paused", "Guidance paused"],
] as const;

export const METRICS = {
  turn: {
    label: "Turn number",
    read: (g: Game) =>
      g.guide && !g.guide.paused ? g.guide.number : undefined,
  },
  player: {
    label: "Current player number (player list order)",
    read: (g: Game) =>
      g.guide && !g.guide.paused ? g.guide.player + 1 : undefined,
  },
  actionsSpent: {
    label:"Actions spent this turn",
    read:(g:Game)=>actionSummary(g)?.spent??undefined,
  },
  actionsRemaining: {
    label:"Actions remaining in action phase",
    read:(g:Game)=>g.guide?.phase==="actions"?actionSummary(g)?.remaining??undefined:undefined,
  },
  bonusActions: {
    label:"Bonus actions this turn",
    read:(g:Game)=>g.guide?.actionBudget?.spent!=null?actionSummary(g)?.bonus:undefined,
  },
  playerDrawn: {
    label: "Player cards drawn since setup",
    read: (g: Game) => (g.ready ? g.playerDrawn : undefined),
  },
  playerRemaining: {
    label: "Player cards remaining",
    read: (g: Game) =>
      g.ready ? g.piles.reduce((n, p) => n + p.remaining, 0) : undefined,
  },
  turnDrawn: {
    label: "Player cards drawn this turn",
    read: (g: Game) => (g.guide && !g.guide.paused ? g.guide.drawn : undefined),
  },
  epidemics: {
    label: "Epidemics drawn",
    read: (g: Game) => (g.ready ? g.epidemics : undefined),
  },
  epidemicsResolved: {
    label: "Epidemics fully resolved",
    read: (g: Game) => (g.ready ? g.epidemics - g.pending : undefined),
  },
  pending: {
    label: "Pending epidemics",
    read: (g: Game) => (g.ready ? g.pending : undefined),
  },
  infectionRate: {
    label: "Infection rate",
    read: (g: Game) => g.config.rates[g.rateIndex],
  },
  infectionRateStep: {
    label: "Infection rate marker position (1–6)",
    read: (g: Game) => g.rateIndex + 1,
  },
  infectionRemaining: {
    label: "Infection cards remaining",
    read: (g: Game) => g.layers.reduce((n, l) => n + l.cards.length, 0),
  },
  infectionDiscard: {
    label: "Infection cards in discard",
    read: (g: Game) => g.infectionDiscard.length,
  },
  infectionRemoved: {
    label: "Infection cards removed",
    read: (g: Game) => g.infectionRemoved.length,
  },
  initialDrawn: {
    label: "Initial infection cards recorded",
    read: (g: Game) => g.initialDrawn,
  },
  turnInfected: {
    label: "Regular infections recorded this turn",
    read: (g: Game) =>
      g.guide && !g.guide.paused ? g.guide.infected : undefined,
  },
  largestHand: {
    label: "Largest player hand",
    read: (g: Game) => Math.max(...g.hands.map((h) => h.length)),
  },
  excessHands: {
    label: "Players above hand limit",
    read: (g: Game) =>
      g.hands.filter(
        (h) => h.length > (g.guide?.handLimit ?? g.config.handLimit ?? 7),
      ).length,
  },
  setupConfirmed: {
    label: "Setup steps confirmed",
    read: (g: Game) =>
      !g.ready ? (g.setup?.confirmed.length ?? 0) : undefined,
  },
  players: {
    label: "Number of players",
    read: (g: Game) => g.config.players.length,
  },
  outbreaks: {
    label: "Outbreak marker count",
    read: B.outbreakCount,
  },
  cubesOnBoard: {
    label: "Total cubes on board",
    read: (g: Game) =>
      B.reliableCubes(g)
        ? B.CUBE_COLORS.reduce((n, c) => n + B.usedCubes(g, c), 0)
        : undefined,
  },
  occupiedCities: {
    label: "Cities with cubes",
    read: (g: Game) =>
      B.reliableCubes(g) ? Object.keys(g.cubes!.cities).length : undefined,
  },
  blueSupply: {
    label: "Blue cubes remaining",
    read: (g: Game) =>
      B.reliableCubes(g) ? B.remainingCubes(g, "Blue") : undefined,
  },
  yellowSupply: {
    label: "Yellow cubes remaining",
    read: (g: Game) =>
      B.reliableCubes(g) ? B.remainingCubes(g, "Yellow") : undefined,
  },
  blackSupply: {
    label: "Black cubes remaining",
    read: (g: Game) =>
      B.reliableCubes(g) ? B.remainingCubes(g, "Black") : undefined,
  },
  redSupply: {
    label: "Red cubes remaining",
    read: (g: Game) =>
      B.reliableCubes(g) ? B.remainingCubes(g, "Red") : undefined,
  },
  buildingsOnBoard: {
    label: "Total buildings constructed",
    read: (g:Game) => g.buildings ? g.buildings.placements.reduce((n,p)=>n+p.count,0) : undefined,
  },
  citiesWithBuildings: {
    label: "Cities with buildings",
    read: (g:Game) => g.buildings ? new Set(g.buildings.placements.map(p=>p.city)).size : undefined,
  },
  curedDiseases: {
    label: "Diseases cured (including eradicated)",
    read: (g:Game) => g.boardState && Object.values(g.boardState.diseases).every(s=>s!==null) ? Object.values(g.boardState.diseases).filter(s=>s==="cured"||s==="eradicated").length : undefined,
  },
  eradicatedDiseases: {
    label: "Diseases eradicated",
    read: (g:Game) => g.boardState && Object.values(g.boardState.diseases).every(s=>s!==null) ? Object.values(g.boardState.diseases).filter(s=>s==="eradicated").length : undefined,
  },
  highestPanic: {
    label: "Highest city panic level",
    read: (g:Game) => g.boardState && !g.cubes?.needsReview && !g.cubes?.pendingOutbreak && Object.values(g.boardState.panic).every(n=>n!==null) ? Math.max(...Object.values(g.boardState.panic).map(n=>n!)) : undefined,
  },
  fundedEvents: {
    label: "Funded events selected",
    read: (g: Game) => g.config.events.length,
  },
} satisfies Record<
  string,
  { label: string; read: (g: Game) => number | undefined }
>;

export const ALERT_SETUP_STEPS: Record<SetupStep, string> = {
  board: "Prepare board",
  "special-rules": "Special rules",
  markers: "Starting markers",
  players: "Players and characters",
  "infection-deck": "Prepare infection deck",
  "initial-infections": "Initial infections",
  "player-deck": "Prepare player deck",
  "starting-hands": "Starting hands",
  "epidemic-piles": "Prepare epidemic piles",
  "turn-order": "Turn order",
};

export const CARD_LOCATIONS = [
  ["hand", "Any player's hand"],
  ["player-discard", "Player discard"],
  ["player-removed", "Player removed cards"],
  ["infection-discard", "Infection discard"],
  ["infection-removed", "Infection removed cards"],
] as const;
export const COMPARISONS = [
  ["atLeast", "At least"],
  ["equals", "Exactly"],
  ["atMost", "At most"],
] as const;
export const BUILDING_SCOPES = [["built","Constructed"],["available","Available in pool"],["city","In a city"]] as const;
export type Condition =
  | { kind: "player-location"; player: number; city: string }
  | { kind: "disease-state"; color: Color; state: DiseaseStatus }
  | { kind: "city-panic"; name: string; comparison: (typeof COMPARISONS)[number][0]; value: number }
  | { kind: "fact"; value: SystemNotificationKey }
  | { kind: "stage"; value: (typeof LIFECYCLE_OPTIONS)[number][0] }
  | { kind: "phase"; value: TurnPhase | "epidemic" | "intensify" | "paused" }
  | { kind: "setup"; step: SetupStep; status: "next" | "confirmed" }
  | { kind: "card"; name: string; location: (typeof CARD_LOCATIONS)[number][0] }
  | {
      kind: "city-cubes";
      name: string;
      color: Color;
      comparison: (typeof COMPARISONS)[number][0];
      value: number;
    }
  | {
      kind: "building-count";
      name: string;
      scope: (typeof BUILDING_SCOPES)[number][0];
      city?: string;
      comparison: (typeof COMPARISONS)[number][0];
      value: number;
    }
  | {
      kind: "metric";
      metric: keyof typeof METRICS;
      comparison: (typeof COMPARISONS)[number][0];
      value: number;
    };
export type Trigger =
  | { kind: "manual" }
  | { kind: "all" | "any"; conditions: Condition[] };
export type AlertDefinition = {
  id: string;
  title: string;
  message: string;
  trigger: Trigger;
};
export type CustomAlert = AlertDefinition & { lifetime: "game" | "reusable" };
type Progress = { manual: string[]; acknowledged: string[] };
export type AlertStore = {
  version: 1;
  campaign: Progress;
  custom: CustomAlert[];
  personal: Progress;
  system?: Progress;
};
export type ActiveAlert = {
  source: "campaign" | "custom" | "system";
  definition: AlertDefinition;
};

const emptyProgress = (): Progress => ({ manual: [], acknowledged: [] });
export const freshAlerts = (): AlertStore => ({
  version: 1,
  campaign: emptyProgress(),
  custom: [],
  personal: emptyProgress(),
  system: emptyProgress(),
});

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid alert data.");
}
function validCondition(c: Condition): boolean {
  if (!c || typeof c !== "object") return false;
  switch (c.kind) {
    case "fact":
      return systemKeys.includes(c.value);
    case "stage":
      return LIFECYCLE_OPTIONS.some(([key]) => key === c.value);
    case "phase":
      return PHASE_OPTIONS.some(([key]) => key === c.value);
    case "setup":
      return (
        Object.hasOwn(ALERT_SETUP_STEPS, c.step) &&
        ["next", "confirmed"].includes(c.status)
      );
    case "card":
      return (
        typeof c.name === "string" &&
        c.name.trim().length > 0 &&
        CARD_LOCATIONS.some(([key]) => key === c.location)
      );
    case "city-cubes":
      return (
        typeof c.name === "string" &&
        c.name.trim().length > 0 &&
        B.CUBE_COLORS.includes(c.color) &&
        COMPARISONS.some(([key]) => key === c.comparison) &&
        Number.isSafeInteger(c.value) &&
        c.value >= 0
      );
    case "player-location": return Number.isInteger(c.player)&&c.player>=1&&c.player<=4&&typeof c.city==="string"&&!!c.city.trim();
    case "disease-state": return B.CUBE_COLORS.includes(c.color)&&DISEASE_STATES.includes(c.state);
    case "city-panic": return typeof c.name==="string"&&!!c.name.trim()&&COMPARISONS.some(([key])=>key===c.comparison)&&Number.isSafeInteger(c.value)&&c.value>=0;
    case "building-count":
      return typeof c.name === "string" && !!c.name.trim() &&
        BUILDING_SCOPES.some(([key])=>key===c.scope) &&
        (c.scope!=="city"||(typeof c.city==="string"&&!!c.city.trim())) &&
        COMPARISONS.some(([key])=>key===c.comparison) &&
        Number.isSafeInteger(c.value)&&c.value>=0;
    case "metric":
      return (
        Object.hasOwn(METRICS, c.metric) &&
        COMPARISONS.some(([key]) => key === c.comparison) &&
        Number.isSafeInteger(c.value) &&
        c.value >= 0
      );
    default:
      return false;
  }
}
export function validateDefinition(d: AlertDefinition) {
  requireValid(
    d &&
      typeof d.id === "string" &&
      d.id.trim() &&
      typeof d.title === "string" &&
      d.title.trim() &&
      typeof d.message === "string" &&
      d.message.trim() &&
      d.trigger,
  );
  requireValid(
    d.trigger.kind === "manual" ||
      ((d.trigger.kind === "all" || d.trigger.kind === "any") &&
        Array.isArray(d.trigger.conditions) &&
        d.trigger.conditions.length > 0 &&
        d.trigger.conditions.every(validCondition)),
  );
}
function validProgress(p: Progress): boolean {
  return (
    !!p &&
    [p.manual, p.acknowledged].every(
      (list) =>
        Array.isArray(list) &&
        list.every((id) => typeof id === "string") &&
        new Set(list).size === list.length,
    )
  );
}
export function restoreAlerts(raw: string): AlertStore {
  const store = JSON.parse(raw) as AlertStore;
  requireValid(
    store &&
      store.version === 1 &&
      validProgress(store.campaign) &&
      validProgress(store.personal) &&
      (store.system === undefined || validProgress(store.system)) &&
      Array.isArray(store.custom),
  );
  for (const d of store.custom) {
    validateDefinition(d);
    requireValid(d.lifetime === "game" || d.lifetime === "reusable");
  }
  requireValid(
    new Set(store.custom.map((d) => d.id)).size === store.custom.length,
  );
  requireValid(
    [...store.personal.manual, ...store.personal.acknowledged].every((id) =>
      store.custom.some((d) => d.id === id),
    ),
  );
  store.system ??= emptyProgress();
  return store;
}
export function matchesCondition(c: Condition, g?: Game): boolean {
  if (c.kind === "stage")
    return c.value === (!g ? "before-setup" : g.ready ? "playing" : "setup");
  if (!g) return false;
  if (c.kind === "fact") return systemFact(c.value, g);
  if (c.kind === "setup") {
    if (g.ready) return false;
    const confirmed = g.setup?.confirmed ?? [];
    if (c.status === "confirmed") return confirmed.includes(c.step);
    const first = Object.keys(ALERT_SETUP_STEPS).find(step => !confirmed.includes(step as SetupStep));
    // Markers are now part of the board step. Preserve old campaign
    // "next" conditions at the combined board/marker preparation boundary.
    if (c.step === "markers" && !confirmed.includes("markers") && !confirmed.includes("board")) return true;
    if (c.step === "markers" && !confirmed.includes("markers") && first === "special-rules") return true;
    return first === c.step;
  }
  if (c.kind === "phase") {
    if (!g.ready) return false;
    if (c.value === "epidemic") return g.pending > 0;
    if (c.value === "intensify") return g.intensifying;
    if (c.value === "paused") return !!g.guide?.paused;
    return !!g.guide && !g.guide.paused && g.guide.phase === c.value;
  }
  if (c.kind === "card") {
    const card = [...g.config.cities, ...g.config.events].find(
      (card) => card.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
    );
    if (!card) return false;
    const ids =
      c.location === "hand"
        ? g.hands.flat()
        : c.location === "player-discard"
          ? g.playerDiscard
          : c.location === "player-removed"
            ? g.playerRemoved
            : c.location === "infection-discard"
              ? g.infectionDiscard
              : g.infectionRemoved;
    return ids.includes(card.id);
  }
  if(c.kind==="disease-state") return g.boardState?.diseases[c.color]===c.state;
  if(c.kind==="player-location") {
    const city=g.config.cities.find(city=>city.name.trim().toLowerCase()===c.city.trim().toLowerCase());
    return !!city&&g.boardState?.locations[c.player-1]===city.id;
  }
  const city =
    (c.kind === "city-cubes"||c.kind==="city-panic") &&
    g.config.cities.find(
      (city) => city.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
    );
  const buildingType = c.kind==="building-count" && g.buildings && g.config.buildingSettings?.types.find(t=>t.name.trim().toLowerCase()===c.name.trim().toLowerCase());
  const buildingCity = c.kind==="building-count" && c.scope==="city" && g.config.cities.find(city=>city.name.trim().toLowerCase()===c.city?.trim().toLowerCase());
  const value =
    c.kind === "city-panic" ? (city && !g.cubes?.needsReview && !g.cubes?.pendingOutbreak ? g.boardState?.panic[city.id]??undefined : undefined) :
    c.kind === "building-count"
      ? buildingType ? c.scope==="built" ? H.builtCount(g,buildingType.id) : c.scope==="available" ? H.availableCount(g,buildingType.id) : buildingCity ? H.buildingCount(g,buildingType.id,buildingCity.id) : undefined : undefined
      : c.kind === "city-cubes"
      ? city && B.reliableCubes(g)
        ? B.cubeCount(g, city.id, c.color)
        : undefined
      : METRICS[c.metric].read(g);
  if (value === undefined) return false;
  return c.comparison === "equals"
    ? value === c.value
    : c.comparison === "atLeast"
      ? value >= c.value
      : value <= c.value;
}
function progressFor(
  store: AlertStore,
  source: ActiveAlert["source"],
): Progress {
  return source === "campaign" ? store.campaign : source === "system" ? (store.system ?? emptyProgress()) : store.personal;
}
export function acknowledged(store: AlertStore, alert: ActiveAlert): boolean {
  return progressFor(store, alert.source).acknowledged.includes(
    alert.definition.id,
  );
}
export function systemFact(key: SystemNotificationKey, g: Game): boolean {
  switch (key) {
    case "loss": return lossReasons(g).length > 0;
    case "reconciliation": return !!g.cubes?.needsReview && !g.cubes?.pendingOutbreak;
    case "epidemic": return g.ready && g.pending > 0;
    case "hand": return g.ready && (g.guide?.phase === "hand" || !!g.guide?.paused) && (METRICS.excessHands.read(g) ?? 0) > 0;
    case "paused": return g.ready && !!g.guide?.paused;
  }
}
export function systemDefinitions(settings?: NotificationSettings, g?: Game): ActiveAlert[] {
  const preferences = notificationSettings(settings);
  return systemKeys.map(key => {
    const pref = preferences[key];
    const details = key === "loss" && g ? lossReasons(g).join("\n") : "";
    return {
      source: "system",
      definition: {
        id: key,
        title: pref.title,
        message: [details, pref.message].filter(Boolean).join("\n\n"),
        trigger: { kind: "all", conditions: [{kind:"fact",value:key}] },
      },
    };
  });
}
function enabledSystemAlerts(g?: Game): ActiveAlert[] {
  if (!g) return [];
  const settings = notificationSettings(g.config.notifications);
  return systemDefinitions(settings, g).filter(a => {
    const key = a.definition.id as SystemNotificationKey;
    // A loss notification already explains why play must stop. Avoid a second
    // acknowledgement for reconciliation caused by the same loss.
    return settings[key].enabled && !(key === "reconciliation" && settings.loss.enabled && systemFact("loss",g));
  });
}
/** System acknowledgements last for one uninterrupted occurrence. The
 * campaign and custom progress are deliberately not rewound with the game. */
export function syncSystemAlerts(store: AlertStore, g?: Game): AlertStore {
  const active = new Set(enabledSystemAlerts(g).filter(a => systemFact(a.definition.id as SystemNotificationKey,g!)).map(a => a.definition.id));
  const old = store.system ?? emptyProgress();
  const acknowledged = old.acknowledged.filter(id => active.has(id));
  if (acknowledged.length === old.acknowledged.length && !old.manual.length) return store;
  return {...store,system:{manual:[],acknowledged}};
}
export function pendingAlerts(
  store: AlertStore,
  campaign: readonly AlertDefinition[],
  g?: Game,
): ActiveAlert[] {
  const all: ActiveAlert[] = [
    ...campaign.map((definition) => ({
      source: "campaign" as const,
      definition,
    })),
    ...store.custom.map((definition) => ({
      source: "custom" as const,
      definition,
    })),
    ...enabledSystemAlerts(g),
  ];
  return all.filter((alert) => {
    if (acknowledged(store, alert)) return false;
    const { trigger, id } = alert.definition;
    if (progressFor(store, alert.source).manual.includes(id)) return true;
    if (trigger.kind === "manual") return false;
    return trigger.kind === "all"
      ? trigger.conditions.every((c) => matchesCondition(c, g))
      : trigger.conditions.some((c) => matchesCondition(c, g));
  });
}
export function acknowledgeAlert(
  store: AlertStore,
  alert: ActiveAlert,
): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  if (!p.acknowledged.includes(alert.definition.id))
    p.acknowledged.push(alert.definition.id);
  return next;
}
export function triggerAlert(
  store: AlertStore,
  alert: ActiveAlert,
): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  if (
    !p.acknowledged.includes(alert.definition.id) &&
    !p.manual.includes(alert.definition.id)
  )
    p.manual.push(alert.definition.id);
  return next;
}
export function rearmAlert(store: AlertStore, alert: ActiveAlert): AlertStore {
  const next = structuredClone(store);
  if (alert.source === "system") next.system ??= emptyProgress();
  const p = progressFor(next, alert.source);
  p.acknowledged = p.acknowledged.filter((id) => id !== alert.definition.id);
  p.manual = p.manual.filter((id) => id !== alert.definition.id);
  return next;
}
export function saveCustomAlert(
  store: AlertStore,
  alert: CustomAlert,
): AlertStore {
  validateDefinition(alert);
  requireValid(alert.lifetime === "game" || alert.lifetime === "reusable");
  const next = structuredClone(store);
  const i = next.custom.findIndex((d) => d.id === alert.id);
  if (i === -1) next.custom.push(alert);
  else next.custom[i] = alert;
  return next;
}
export function deleteCustomAlert(store: AlertStore, id: string): AlertStore {
  const next = structuredClone(store);
  next.personal.acknowledged = next.personal.acknowledged.filter(
    (value) => value !== id,
  );
  next.personal.manual = next.personal.manual.filter((value) => value !== id);
  next.custom = next.custom.filter((d) => d.id !== id);
  return next;
}
// Reset affects only personal game-specific state; campaign progress is durable.
export function resetGameAlerts(store: AlertStore): AlertStore {
  return {
    ...structuredClone(store),
    custom: store.custom.filter((d) => d.lifetime === "reusable"),
    personal: emptyProgress(),
    system: emptyProgress(),
  };
}
export function describeCondition(c: Condition): string {
  switch (c.kind) {
    case "fact": return SYSTEM_NOTIFICATIONS[c.value].label;
    case "stage":
      return LIFECYCLE_OPTIONS.find(([key]) => key === c.value)![1];
    case "phase":
      return PHASE_OPTIONS.find(([key]) => key === c.value)![1];
    case "setup":
      return (
        ALERT_SETUP_STEPS[c.step] +
        (c.status === "confirmed" ? " confirmed" : " is the next setup step")
      );
    case "card":
      return (
        c.name +
        " in " +
        CARD_LOCATIONS.find(([key]) => key === c.location)![1].toLowerCase()
      );
    case "city-cubes":
      return (
        c.name +
        " · " +
        c.color +
        " cubes · " +
        COMPARISONS.find(([key]) => key === c.comparison)![1].toLowerCase() +
        " " +
        c.value
      );
    case "player-location": return "Player "+c.player+" in "+c.city;
    case "disease-state": return c.color+" disease is "+c.state;
    case "city-panic": return c.name+" · Panic · "+COMPARISONS.find(([key])=>key===c.comparison)![1].toLowerCase()+" "+c.value;
    case "building-count":
      return c.name + " · " + (c.scope==="city"?c.city:BUILDING_SCOPES.find(([key])=>key===c.scope)![1]) + " · " + COMPARISONS.find(([key])=>key===c.comparison)![1].toLowerCase() + " " + c.value;
    case "metric":
      return (
        METRICS[c.metric].label +
        " · " +
        COMPARISONS.find(([key]) => key === c.comparison)![1].toLowerCase() +
        " " +
        c.value
      );
  }
}
export function describeTrigger(trigger: Trigger): string {
  return trigger.kind === "manual"
    ? "Manually triggered"
    : trigger.conditions
        .map(describeCondition)
        .join(trigger.kind === "all" ? " AND " : " OR ");
}
