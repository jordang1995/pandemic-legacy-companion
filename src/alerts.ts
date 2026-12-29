// Alerts are evaluated from public observations only, never concealed deck order.
// Definitions and acknowledgement progress are separate from deck undo snapshots.
import type { Color, Game, SetupStep, TurnPhase } from "./engine";
import * as B from "./cubes";

export const ALERT_STORAGE_KEY = "deck-companion-alerts-v1";

export const LIFECYCLE_OPTIONS = [
  ["before-setup", "Before game details are confirmed"],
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
    label: "Current player number (game details order)",
    read: (g: Game) =>
      g.guide && !g.guide.paused ? g.guide.player + 1 : undefined,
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
export type Condition =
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
};
export type ActiveAlert = {
  source: "campaign" | "custom";
  definition: AlertDefinition;
};

const emptyProgress = (): Progress => ({ manual: [], acknowledged: [] });
export const freshAlerts = (): AlertStore => ({
  version: 1,
  campaign: emptyProgress(),
  custom: [],
  personal: emptyProgress(),
});

function requireValid(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid alert data.");
}
function validCondition(c: Condition): boolean {
  if (!c || typeof c !== "object") return false;
  switch (c.kind) {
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
  return store;
}
export function matchesCondition(c: Condition, g?: Game): boolean {
  if (c.kind === "stage")
    return c.value === (!g ? "before-setup" : g.ready ? "playing" : "setup");
  if (!g) return false;
  if (c.kind === "setup") {
    if (g.ready) return false;
    const confirmed = g.setup?.confirmed ?? [];
    return c.status === "confirmed"
      ? confirmed.includes(c.step)
      : Object.keys(ALERT_SETUP_STEPS).find(
          (step) => !confirmed.includes(step as SetupStep),
        ) === c.step;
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
  const city =
    c.kind === "city-cubes" &&
    g.config.cities.find(
      (city) => city.name.trim().toLowerCase() === c.name.trim().toLowerCase(),
    );
  const value =
    c.kind === "city-cubes"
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
  return source === "campaign" ? store.campaign : store.personal;
}
export function acknowledged(store: AlertStore, alert: ActiveAlert): boolean {
  return progressFor(store, alert.source).acknowledged.includes(
    alert.definition.id,
  );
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
  };
}
export function describeCondition(c: Condition): string {
  switch (c.kind) {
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
