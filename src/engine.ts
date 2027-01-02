import * as O from "./objectives";
import { decodeSave } from "./saveHistory";
export { createSaveSerializer, serializeSave } from "./saveHistory";
import {validateLink,type CampaignLink} from "./campaign";
import { STARTING_CHARACTERS } from "./characterCatalogue";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
import type { LossSettings } from "./loss";
import * as T from "./actions";
import * as M from "./gameRules";
import {resolveEventEffect,validateEventDefinitions,type EventDefinition} from "./eventDefinitions";
import {validateCharacterModifiers,type CharacterModifierEntry} from "./characterModifiers";
import {moveHeldCard} from "./handState";
import { validNotificationSettings, type NotificationSettings } from "./notificationSettings";
import { validateConnections, type CityConnection } from "./connections";

export const COLORS = ["Blue", "Yellow", "Black", "Red"] as const;
export type Color = (typeof COLORS)[number];
export type City = { id: string; name: string; color: Color };
export type Card = { id: string; name: string; color?: Color };
export type SetupRandomization = {
  events: boolean;
  characters: boolean;
  order: boolean;
};
export type Config = {
  cities: City[];
  connections?: CityConnection[];
  events: Card[];
  players: string[];
  handSize: number;
  initialInfections: number;
  rates: number[];
  eventCatalogue?: string[];
  characters?: string[];
  characterCatalogue?: string[];
  specialRules?: string;
  extraSetupTasks?: string[];
  handLimit?: number;
  actionsPerTurn?: number;
  movementSettings?: M.MovementSettings;
  characterModifiers?: CharacterModifierEntry[];
  eventDefinitions?: EventDefinition[];
  infectionMode?: "physical" | "digital";
  playerMode?: "physical" | "digital";
  cubeSettings?: B.CubeSettings;
  buildingSettings?: H.BuildingSettings;
  boardSettings?: R.BoardSettings;
  setupRandomization?: SetupRandomization;
  autoInfectionDraws?: boolean;
  lossSettings?: LossSettings;
  notifications?: NotificationSettings;
  objectiveSettings?: O.ObjectiveSettings;
};
export type Pile = { remaining: number; epidemic: boolean };
export type Layer = { cards: string[]; known: boolean };
// The actual digital deck is stored separately from the public probability layers.
// Never use its concealed order to calculate or display probabilities.
export type DigitalInfectionDeck = {
  order: string[];
  // Five independent full-catalogue permutations, encoded as compact
  // city-index strings. The epidemic number selects the plan; only the
  // cards actually in the discard are used. No mutable PRNG state.
  shufflePlans: string[];
  lastDraw?: { id: string; kind: "initial" | "regular" | "epidemic" };
  // Entire most recent regular draw, in resolution order. Old saves can
  // contain only lastDraw; they remain valid and show that one observed card.
  lastRegularDraw?: string[];
};
// Before starting, order contains only the shuffled ordinary cards. Once
// setup finishes, it contains the remaining slots of the five concealed piles.
export type DigitalPlayerDeck = {
  order: string[];
  epidemicSlots: number[];
  lastDraw?: { player: number; cards: string[]; turn?: number };
};
export type TurnPhase = "actions" | "draw" | "hand" | "infection" | "complete";
export type TurnGuide = {
  number: number;
  player: number;
  phase: TurnPhase;
  drawn: number;
  infected: number;
  infectionTarget: number;
  handLimit: number;
  handLimitCorrected?: true;
  actionBudget?: T.ActionBudget;
  lastMovement?: M.MovementResult;
  lastJourney?: M.MovementResult[];
  journeyInterrupted?: true;
  paused: boolean;
  deferSkip: boolean;
  lastInfection?: string;
};
export const SETUP_STEPS = [
  "board",
  "special-rules",
  "markers",
  "players",
  "infection-deck",
  "initial-infections",
  "player-deck",
  "starting-hands",
  "epidemic-piles",
  "turn-order",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];
export type SetupGuide = {
  confirmed: SetupStep[];
  order: number[];
  extraConfirmed?: number[];
};
export type Game = {
  campaign?: CampaignLink;
  manualObjectives?: string[];
  config: Config;
  ready: boolean;
  cubes?: B.CubeTracker;
  buildings?: H.BuildingTracker;
  boardState?: R.BoardState;
  hands: string[][];
  playerDeck: string[];
  digitalPlayer?: DigitalPlayerDeck;
  playerDiscard: string[];
  playerRemoved: string[];
  piles: Pile[];
  playerDrawn: number;
  epidemics: number;
  pending: number;
  intensifying: boolean;
  layers: Layer[];
  digitalInfection?: DigitalInfectionDeck;
  infectionDiscard: string[];
  infectionRemoved: string[];
  initialDrawn: number;
  rateIndex: number;
  skip: boolean;
  guide?: TurnGuide;
  setup?: SetupGuide;
  turnOrder?: number[];
  characterAssignments?: (string | null)[];
  pendingEvent?: { kind: "forecast"; player: number; card: string; observed: string[] };
};
export type History = { label: string; game: Game }[];
export type Save = { version: 1; game: Game; history: History };
export const STORAGE_KEY = "deck-companion-v1";
export const EPIDEMIC = "@epidemic";
export const DEFAULT_HAND_LIMIT = 7;
export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export function playerCards(config: Config): Card[] {
  return [...config.cities, ...config.events];
}
export function nonempty(layers: Layer[]): Layer[] {
  return layers.filter((l) => l.cards.length > 0);
}
export function infectionCount(g: Pick<Game,"layers">) {
  return g.layers.reduce((n, l) => n + l.cards.length, 0);
}
export function playerCount(g: Game) {
  return g.ready
    ? g.piles.reduce((n, p) => n + p.remaining, 0)
    : g.playerDeck.length;
}
export function rate(g: Game) {
  return g.config.rates[g.rateIndex];
}
export function makePiles(n: number): Pile[] {
  assert(Number.isInteger(n) && n >= 0, "Invalid card count");
  return Array.from({ length: 5 }, (_, i) => ({
    remaining: Math.floor(n / 5) + (i < n % 5 ? 1 : 0) + 1,
    epidemic: true,
  }));
}
export function validateConfig(c: Config): void {
  assert(c.objectiveSettings===undefined||O.validObjectives(c.objectiveSettings),"Invalid objective settings.");
  T.validateActionsPerTurn(c.actionsPerTurn);
  M.validateMovementSettings(c.movementSettings);
  validateEventDefinitions(c.eventDefinitions);
  validateCharacterModifiers(c.characterModifiers,c.actionsPerTurn??T.DEFAULT_ACTIONS_PER_TURN);
  assert(c.notifications === undefined || validNotificationSettings(c.notifications), "Invalid notification settings.");
  assert(c.autoInfectionDraws === undefined || typeof c.autoInfectionDraws === "boolean", "Invalid automatic infection setting.");
  const loss = c.lossSettings;
  assert(loss === undefined || (loss !== null && typeof loss.cubeSupply === "boolean" && typeof loss.playerDeck === "boolean" && (loss.outbreakLimit === null || (Number.isSafeInteger(loss.outbreakLimit) && loss.outbreakLimit > 0))), "Invalid loss conditions.");
  assert(
    c.setupRandomization === undefined ||
      (c.setupRandomization !== null &&
        ["events", "characters", "order"].every(
          (key) =>
            typeof c.setupRandomization![key as keyof SetupRandomization] ===
            "boolean",
        )),
    "Invalid setup randomization preferences.",
  );
  if (c.cubeSettings !== undefined)
    B.validateCubeSettings(c.cubeSettings, c.initialInfections);
  const ids = playerCards(c).map((x) => x.id);
  const names = playerCards(c).map((x) => x.name.trim().toLowerCase());
  assert(
    c.cities.length === 48 &&
      new Set(ids).size === ids.length &&
      !ids.includes(EPIDEMIC),
    "Enter 48 distinct city cards and unique event IDs.",
  );
  assert(
    names.every(Boolean) && new Set(names).size === names.length,
    "Each card must have a distinct nonempty name.",
  );
  assert(
    c.cities.every((x) => COLORS.includes(x.color)),
    "Invalid city color.",
  );
  if (c.connections !== undefined) validateConnections(c.cities, c.connections);
  if (c.boardSettings !== undefined) R.validateBoardSettings(c.boardSettings,c.cities);
  if (c.buildingSettings !== undefined) H.validateBuildingSettings(c.buildingSettings,c.cities);
  assert(
    c.players.length >= 2 &&
      c.players.length <= 4 &&
      c.players.every((x) => x.trim()),
    "Enter 2–4 player names.",
  );
  assert(
    Number.isInteger(c.handSize) &&
      c.handSize >= 0 &&
      c.handSize * c.players.length <= ids.length,
    "Invalid starting hand size.",
  );
  assert(
    Number.isInteger(c.initialInfections) &&
      c.initialInfections >= 0 &&
      c.initialInfections <= c.cities.length,
    "Invalid initial infection count.",
  );
  assert(
    c.rates.length === 6 && c.rates.every((x) => Number.isInteger(x) && x > 0),
    "Enter six positive infection rates.",
  );
  assert(
    c.handLimit === undefined ||
      (Number.isInteger(c.handLimit) && c.handLimit >= 1 && c.handLimit <= 48),
    "Enter a valid hand limit.",
  );
  assert(
    c.characters === undefined || validNames(c.characters),
    "Character names must be unique and nonempty.",
  );
  assert(
    c.characterCatalogue === undefined || validNames(c.characterCatalogue),
    "Character catalogue names must be unique and nonempty.",
  );
  assert(
    c.eventCatalogue === undefined || validNames(c.eventCatalogue),
    "Event names must be unique and nonempty.",
  );
  assert(
    c.specialRules === undefined || typeof c.specialRules === "string",
    "Invalid special rules.",
  );
  assert(
    c.extraSetupTasks === undefined || validNames(c.extraSetupTasks),
    "Extra setup tasks must be unique and nonempty.",
  );
  assert(
    c.infectionMode === undefined ||
      c.infectionMode === "physical" ||
      c.infectionMode === "digital",
    "Invalid infection deck mode.",
  );
  assert(
    c.playerMode === undefined ||
      c.playerMode === "physical" ||
      c.playerMode === "digital",
    "Invalid player deck mode.",
  );
}
export function init(config: Config): Game {
  const c = structuredClone(config);
  validateConfig(c);
  const ids = playerCards(c).map((card) => card.id);
  const g: Game = {
    config: c,
    ready: false,
    ...(c.cubeSettings ? { cubes: B.newCubeTracker() } : {}),
    ...(c.buildingSettings ? { buildings: H.newBuildingTracker(c.buildingSettings) } : {}),
    ...(c.boardSettings ? { boardState: R.newBoardState(c) } : {}),
    hands: c.players.map(() => []),
    playerDeck: ids,
    ...(c.playerMode === "digital"
      ? { digitalPlayer: createDigitalPlayer(c) }
      : {}),
    playerDiscard: [],
    playerRemoved: [],
    piles: [],
    playerDrawn: 0,
    epidemics: 0,
    pending: 0,
    intensifying: false,
    layers: [{ cards: c.cities.map((x) => x.id), known: false }],
    ...(c.infectionMode === "digital"
      ? {
          digitalInfection: createDigitalInfection(
            c.cities.map((city) => city.id),
          ),
        }
      : {}),
    infectionDiscard: [],
    infectionRemoved: [],
    initialDrawn: 0,
    rateIndex: 0,
    skip: false,
    setup: { confirmed: [], order: [] },
  };
  // Choose once, at game creation. No randomness during rendering or restore.
  if (c.setupRandomization?.order) g.setup!.order = randomPlayerOrder(g);
  if (c.setupRandomization?.characters) fillRandomCharacters(g);
  return g;
}
export function setupHand(g: Game, player: number, id: string) {
  assert(
    !g.ready && g.hands[player] && g.hands[player].length < g.config.handSize,
    "Starting hand is full.",
  );
  assert(g.playerDeck.includes(id), "Card is not available.");
  if (isDigitalPlayer(g)) {
    assert(
      g.digitalPlayer?.order[0] === id,
      "Use the actual digital player deck order.",
    );
    g.digitalPlayer!.order.shift();
  }
  g.hands[player].push(id);
  g.playerDeck = g.playerDeck.filter((x) => x !== id);
}
export function isDigitalPlayer(g: Game): boolean {
  return g.config.playerMode === "digital";
}
export function dealDigitalStartingHands(g: Game) {
  assert(
    !g.ready && isDigitalPlayer(g) && g.digitalPlayer,
    "No digital starting deal is available.",
  );
  assert(!startingHandsReady(g), "Starting hands are already complete.");
  // Deal round-robin in the configured seating order, independently of
  // which player will take the first turn.
  while (!startingHandsReady(g)) {
    for (let player = 0; player < g.hands.length; player++) {
      if (g.hands[player].length < g.config.handSize) {
        const id = g.digitalPlayer.order[0];
        assert(
          id && id !== EPIDEMIC,
          "Not enough ordinary player cards to deal.",
        );
        setupHand(g, player, id);
      }
    }
  }
}
export function setupProgress(g: Game): SetupGuide {
  return g.setup ?? { confirmed: [], order: [] };
}
export function startingHandsReady(g: Game): boolean {
  return g.hands.every((h) => h.length === g.config.handSize);
}
export function initialInfectionsReady(g: Game): boolean {
  return g.initialDrawn === g.config.initialInfections;
}
export function canConfirmSetup(g: Game, step: SetupStep): boolean {
  if (g.ready || !SETUP_STEPS.includes(step)) return false;
  if (step === "turn-order") return fullOrder(g, setupProgress(g).order);
  if (step === "players")
    return (
      !g.config.characters?.length || getCharacterAssignments(g).every(Boolean)
    );
  if (step === "special-rules")
    return (g.config.extraSetupTasks ?? []).every((_, i) =>
      setupProgress(g).extraConfirmed?.includes(i),
    );
  if (step === "initial-infections")
    return initialInfectionsReady(g) && !g.cubes?.needsReview && !g.cubes?.pendingOutbreak && !B.cubeLoss(g);
  if (step === "starting-hands" || step === "epidemic-piles")
    return startingHandsReady(g);
  return true;
}
export function confirmSetupStep(g: Game, step: SetupStep) {
  assert(
    canConfirmSetup(g, step),
    "Complete the required information for this setup step first.",
  );
  const setup = (g.setup ??= setupProgress(g));
  assert(
    !setup.confirmed.includes(step),
    "This setup step is already confirmed.",
  );
  setup.confirmed.push(step);
}
export function reopenSetupStep(g: Game, step: SetupStep) {
  const setup = g.setup;
  assert(
    !g.ready && setup && setup.confirmed.includes(step),
    "This setup step is not confirmed.",
  );
  setup.confirmed = setup.confirmed.filter((s) => s !== step);
}
function validOrder(g: Game, order: number[]): boolean {
  return (
    Array.isArray(order) &&
    order.length <= g.config.players.length &&
    new Set(order).size === order.length &&
    order.every((player) => Number.isInteger(player) && !!g.hands[player])
  );
}
function fullOrder(g: Game, order: number[]): boolean {
  return validOrder(g, order) && order.length === g.config.players.length;
}
function configuredOrder(g: Game): number[] {
  return g.config.players.map((_, index) => index);
}
export function setSetupTurnOrder(g: Game, order: number[]) {
  assert(!g.ready && validOrder(g, order), "Choose each player at most once.");
  const setup = (g.setup ??= setupProgress(g));
  if (
    setup.order.length === order.length &&
    setup.order.every((player, i) => player === order[i])
  )
    return;
  setup.order = [...order];
  setup.confirmed = setup.confirmed.filter((s) => s !== "turn-order");
}
const UINT32_RANGE = 0x100000000;
function secureRandomWord(): number {
  assert(
    typeof globalThis.crypto?.getRandomValues === "function",
    "Secure randomness is unavailable in this environment.",
  );
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
}
// Rejection sampling rather than a floating-point scale or direct modulo:
// every accepted output has exactly the same number of preimages.
export function secureRandomIndex(
  bound: number,
  nextWord = secureRandomWord,
): number {
  assert(
    Number.isInteger(bound) && bound > 0 && bound <= UINT32_RANGE,
    "Invalid random index bound.",
  );
  const limit = Math.floor(UINT32_RANGE / bound) * bound;
  let word: number;
  do {
    word = nextWord();
    assert(
      Number.isInteger(word) && word >= 0 && word < UINT32_RANGE,
      "Invalid random word.",
    );
  } while (word >= limit);
  return word % bound;
}
export function shuffled<T>(items: readonly T[], random?: () => number): T[] {
  const result = [...items];
  // Fisher–Yates with secure unbiased integer choices. The optional
  // fractional RNG is a deterministic test seam, not a production default.
  for (let i = result.length - 1; i > 0; i--) {
    const j = random
      ? Math.floor(random() * (i + 1))
      : secureRandomIndex(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
function createDigitalPlayer(config: Config): DigitalPlayerDeck {
  const order = shuffled(playerCards(config).map((card) => card.id));
  const afterDeal = order.length - config.players.length * config.handSize;
  const epidemicSlots = makePiles(afterDeal).map((pile) =>
    secureRandomIndex(pile.remaining),
  );
  return { order, epidemicSlots };
}
function buildDigitalPlayerPiles(g: Game) {
  const deck = g.digitalPlayer;
  assert(deck, "Digital player deck is missing.");
  const ordinary = deck.order;
  let offset = 0;
  deck.order = g.piles.flatMap((pile, index) => {
    const n = pile.remaining - 1;
    const cards = ordinary.slice(offset, offset + n);
    offset += n;
    const slot = deck.epidemicSlots[index];
    assert(
      Number.isInteger(slot) && slot >= 0 && slot <= n,
      "Invalid digital epidemic position.",
    );
    cards.splice(slot, 0, EPIDEMIC);
    return cards;
  });
  assert(
    offset === ordinary.length,
    "Digital player piles do not match the remaining deck.",
  );
}
// A full uniform permutation restricted to any subset is a uniform
// permutation of that subset. Pre-generate one per possible epidemic:
// the hidden deck and these plans are saved unchanged in undo snapshots.
const PLAN_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const EPIDEMIC_SHUFFLES = 5;
function shufflePlans(cityCount: number): string[] {
  const symbols = PLAN_ALPHABET.slice(0, cityCount).split("");
  assert(
    symbols.length === cityCount,
    "Invalid digital infection catalogue size.",
  );
  return Array.from({ length: EPIDEMIC_SHUFFLES }, () =>
    shuffled(symbols).join(""),
  );
}
function validShufflePlans(
  plans: unknown,
  cityCount: number,
): plans is string[] {
  const symbols = PLAN_ALPHABET.slice(0, cityCount);
  return (
    Array.isArray(plans) &&
    plans.length === EPIDEMIC_SHUFFLES &&
    plans.every(
      (plan) =>
        typeof plan === "string" &&
        plan.length === cityCount &&
        new Set(plan).size === cityCount &&
        [...plan].every((symbol) => symbols.includes(symbol)),
    )
  );
}
function createDigitalInfection(ids: string[]): DigitalInfectionDeck {
  return { order: shuffled(ids), shufflePlans: shufflePlans(ids.length) };
}
function plannedDiscardOrder(g: Game, deck: DigitalInfectionDeck): string[] {
  const plan = deck.shufflePlans[g.rateIndex - 1];
  assert(
    typeof plan === "string",
    "No digital shuffle plan for this epidemic.",
  );
  const discard = new Set(g.infectionDiscard);
  const result = [...plan]
    .map((symbol) => g.config.cities[PLAN_ALPHABET.indexOf(symbol)].id)
    .filter((id) => discard.has(id));
  assert(
    result.length === discard.size && new Set(result).size === discard.size,
    "Digital shuffle plan does not match the discard.",
  );
  return result;
}
export function isDigitalInfection(g: Game): boolean {
  return g.config.infectionMode === "digital";
}
export function randomPlayerOrder(g: Game, random?: () => number): number[] {
  return shuffled(configuredOrder(g), random);
}
function validNames(names: string[]): boolean {
  return (
    Array.isArray(names) &&
    names.every((name) => typeof name === "string" && !!name.trim()) &&
    new Set(names.map((name) => name.trim().toLowerCase())).size ===
      names.length
  );
}
export function getAvailableCharacters(g: Game): string[] {
  return g.config.characters ?? [...STARTING_CHARACTERS];
}
export function getKnownCharacters(g: Game): string[] {
  const labels = [
    ...getAvailableCharacters(g),
    ...(g.config.characterCatalogue ?? []),
    ...STARTING_CHARACTERS,
  ];
  return labels.filter(
    (name, i) =>
      labels.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i,
  );
}
export function getCharacterAssignments(g: Game): (string | null)[] {
  return g.characterAssignments ?? g.config.players.map(() => null);
}
function validCharacters(g: Game, assignments: (string | null)[]): boolean {
  const chosen = assignments.filter((name): name is string => name !== null);
  return (
    Array.isArray(assignments) &&
    assignments.length === g.config.players.length &&
    new Set(chosen).size === chosen.length &&
    chosen.every((name) => getAvailableCharacters(g).includes(name))
  );
}
function invalidateSetup(g: Game, step: SetupStep) {
  const setup = (g.setup ??= setupProgress(g));
  setup.confirmed = setup.confirmed.filter((s) => s !== step);
}
export function canChangeSetupEvents(g: Game): boolean {
  return !g.ready && g.hands.every((hand) => hand.length === 0);
}
export function setSetupEvents(g: Game, names: string[], catalogue: string[]) {
  assert(
    canChangeSetupEvents(g),
    "Change event selection before recording any starting hands.",
  );
  assert(
    validNames(catalogue) &&
      validNames(names) &&
      names.every((name) => catalogue.includes(name)),
    "Choose distinct available events.",
  );
  const cityIds = new Set(g.config.cities.map((city) => city.id));
  const events = names.map((name, i) => {
    let id = "event-" + i;
    while (cityIds.has(id)) id = "_" + id;
    return { id, name };
  });
  const config = { ...g.config, events, eventCatalogue: [...catalogue] };
  validateConfig(config);
  const changed = JSON.stringify(g.config.events) !== JSON.stringify(events);
  g.config = config;
  g.playerDeck = playerCards(config).map((card) => card.id);
  if (isDigitalPlayer(g) && changed)
    g.digitalPlayer = createDigitalPlayer(config);
  invalidateSetup(g, "player-deck");
  invalidateSetup(g, "epidemic-piles");
}
export function setCharacterCatalogue(g: Game, names: string[]) {
  assert(
    !g.ready && validNames(names),
    "Enter unique available character names.",
  );
  const known = [...getKnownCharacters(g), ...names];
  g.config.characterCatalogue = known.filter(
    (name, i) =>
      known.findIndex((n) => n.toLowerCase() === name.toLowerCase()) === i,
  );
  g.config.characters = [...names];
  g.characterAssignments = getCharacterAssignments(g).map((name) =>
    name && names.includes(name) ? name : null,
  );
  if (g.config.setupRandomization?.characters) fillRandomCharacters(g);
  invalidateSetup(g, "players");
}
function fillRandomCharacters(g: Game) {
  const names = getAvailableCharacters(g);
  if (names.length < g.config.players.length) return;
  const current = getCharacterAssignments(g);
  if (current.every(Boolean)) return;
  const remaining = shuffled(names.filter((name) => !current.includes(name)));
  g.characterAssignments = current.map((name) => name ?? remaining.shift()!);
}
export function setCharacterAssignments(
  g: Game,
  assignments: (string | null)[],
) {
  assert(
    !g.ready && validCharacters(g, assignments),
    "Choose a distinct available character for each player.",
  );
  if (g.config.characters === undefined)
    g.config.characters = [...STARTING_CHARACTERS];
  g.characterAssignments = [...assignments];
  invalidateSetup(g, "players");
}
export function randomCharacterAssignments(
  g: Game,
  random?: () => number,
): string[] {
  const names = getAvailableCharacters(g);
  assert(
    names.length >= g.config.players.length,
    "Enter enough available characters for every player.",
  );
  return shuffled(names, random).slice(0, g.config.players.length);
}
export function setSpecialSetup(
  g: Game,
  rules: string,
  tasks: string[],
  handLimit: number,
) {
  assert(
    !g.ready && validNames(tasks),
    "Enter distinct, nonempty extra setup tasks.",
  );
  assert(
    Number.isInteger(handLimit) && handLimit >= 1 && handLimit <= 48,
    "Enter a valid hand limit.",
  );
  const setup = (g.setup ??= setupProgress(g));
  const previous = g.config.extraSetupTasks ?? [];
  const done = new Set((setup.extraConfirmed ?? []).map((i) => previous[i]));
  g.config.specialRules = rules.trim();
  g.config.extraSetupTasks = [...tasks];
  g.config.handLimit = handLimit;
  setup.extraConfirmed = tasks.flatMap((task, i) =>
    done.has(task) ? [i] : [],
  );
  invalidateSetup(g, "special-rules");
}
export function toggleExtraSetupTask(g: Game, index: number) {
  assert(
    !g.ready && Number.isInteger(index) && !!g.config.extraSetupTasks?.[index],
    "Choose an extra setup task.",
  );
  const setup = (g.setup ??= setupProgress(g));
  const confirmed = setup.extraConfirmed ?? [];
  setup.extraConfirmed = confirmed.includes(index)
    ? confirmed.filter((i) => i !== index)
    : [...confirmed, index];
  invalidateSetup(g, "special-rules");
}
export function getTurnOrder(g: Game): number[] {
  // Older active saves implicitly used configuration order. Preserve that loop.
  return g.turnOrder ?? configuredOrder(g);
}
export function nextPlayer(g: Game, player: number): number {
  const order = getTurnOrder(g);
  const index = order.indexOf(player);
  assert(index >= 0, "Current player is missing from the turn order.");
  return order[(index + 1) % order.length];
}
export function automaticSetupStep(g: Game, step: SetupStep): boolean {
  return (step === "infection-deck" && isDigitalInfection(g)) ||
    ((step === "player-deck" || step === "epidemic-piles") && isDigitalPlayer(g)) ||
    (step === "special-rules" && !g.config.specialRules?.trim() && !g.config.extraSetupTasks?.length);
}
export function visibleSetupSteps(g: Game): SetupStep[] {
  return SETUP_STEPS.filter(step => step !== "markers" && !automaticSetupStep(g, step));
}
// A single visible board step acknowledges both legacy IDs. Keep them in the
// stored checklist so older saves and campaign conditions stay compatible.
export function visibleSetupConfirmed(g: Game, step: SetupStep): boolean {
  const confirmed = setupProgress(g).confirmed;
  return confirmed.includes(step) && (step !== "board" || confirmed.includes("markers"));
}
export function confirmVisibleSetupStep(g: Game, step: SetupStep) {
  if (step !== "board") return confirmSetupStep(g, step);
  assert(!g.ready && !visibleSetupConfirmed(g, step), "Board setup is already confirmed.");
  for (const id of ["board", "markers"] as const)
    if (!setupProgress(g).confirmed.includes(id)) confirmSetupStep(g,id);
}
export function reopenVisibleSetupStep(g: Game, step: SetupStep) {
  if (step !== "board") return reopenSetupStep(g,step);
  for (const id of ["board","markers"] as const)
    if (setupProgress(g).confirmed.includes(id)) reopenSetupStep(g,id);
}
export function setupComplete(g: Game): boolean {
  return (
    !g.ready &&
    SETUP_STEPS.every(
      (step) =>
        setupProgress(g).confirmed.includes(step) && canConfirmSetup(g, step),
    )
  );
}
export function finishGuidedSetup(g: Game) {
  assert(setupComplete(g), "Confirm each setup step before starting tracking.");
  finishSetup(g);
}
export function finishSetup(g: Game) {
  B.assertCubeReady(g);
  assert(
    !g.ready && startingHandsReady(g) && initialInfectionsReady(g),
    "Finish all starting hands and initial infections first.",
  );
  g.piles = makePiles(g.playerDeck.length);
  if (isDigitalPlayer(g)) buildDigitalPlayerPiles(g);
  g.ready = true;
  R.updateEradication(g);
  const order = setupProgress(g).order;
  g.turnOrder = fullOrder(g, order) ? [...order] : configuredOrder(g);
  g.guide = newGuide(
    g,
    g.turnOrder[0],
    1,
    g.config.handLimit ?? DEFAULT_HAND_LIMIT,
  );
  delete g.setup;
}
// Guided tracking is optional metadata, never a source of hidden deck order.
function newGuide(
  g: Game,
  player: number,
  number: number,
  handLimit: number,
): TurnGuide {
  return {
    number,
    player,
    phase: "actions",
    drawn: 0,
    infected: 0,
    infectionTarget: rate(g),
    handLimit,
    handLimitCorrected: true,
    actionBudget: T.newActionBudget(),
    paused: false,
    deferSkip: false,
  };
}
export function excessHands(g: Game): number[] {
  const limit = g.guide?.handLimit ?? DEFAULT_HAND_LIMIT;
  return g.hands.flatMap((h, i) => (h.length > limit ? [i] : []));
}
export function skipDueNow(g: Game): boolean {
  return (
    g.skip &&
    !(g.guide?.phase === "infection" && g.guide.deferSkip && !g.guide.paused)
  );
}
export function alignGuide(
  g: Game,
  player: number,
  phase: TurnPhase,
  drawn: number,
  infected: number,
  handLimit: number,
) {
  B.assertCubeReady(g);
  assert(g.ready && !!g.hands[player], "Select the current physical player.");
  assert(
    Number.isInteger(handLimit) && handLimit >= 1 && handLimit <= 48,
    "Enter a positive hand limit.",
  );
  assert(
    Number.isInteger(drawn) && drawn >= 0 && drawn <= 2,
    "Record 0–2 already observed player cards.",
  );
  assert(
    Number.isInteger(infected) && infected >= 0 && infected <= rate(g),
    "Enter the number of infection cards already recorded in this phase.",
  );
  assert(
    !g.pending || (phase === "draw" && drawn >= g.pending),
    "Align to the draw step with the observed draws, or resolve pending epidemics manually first.",
  );
  const guide = newGuide(g, player, g.guide?.number ?? 1, handLimit);
  // Alignment corrects an existing physical turn; never grant a fresh budget
  // merely by revisiting the action phase or selecting a different player.
  if(g.guide?.player===player&&g.guide.actionBudget)guide.actionBudget=g.guide.actionBudget;
  else delete guide.actionBudget;
  guide.phase = phase;
  guide.drawn = phase === "actions" ? 0 : phase === "draw" ? drawn : 2;
  guide.infected =
    phase === "infection" ? infected : phase === "complete" ? rate(g) : 0;
  guide.deferSkip = phase === "infection" && infected > 0 && g.skip;
  if (guide.phase === "draw" && guide.drawn === 2 && !g.pending)
    guide.phase = "hand";
  if (guide.phase === "infection" && guide.infected === guide.infectionTarget) {
    guide.phase = "complete";
    guide.deferSkip = false;
  }
  g.guide = guide;
}
export function setHandLimit(g: Game, limit: number) {
  assert(
    g.guide && Number.isInteger(limit) && limit >= 1 && limit <= 48,
    "Enter a positive hand limit.",
  );
  g.guide.handLimit = limit;
  g.guide.handLimitCorrected = true;
}
export function beginPlayerDraw(g: Game) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  assert(!excessHands(g).length,"Resolve hands above the selected hand limit before drawing.");
  assert(
    g.guide && !g.guide.paused && g.guide.phase === "actions" && !g.pending,
    "Finish or align the current guided step.",
  );
  g.guide.phase = "draw";
}
function maybeFinishDraw(g: Game) {
  if (
    g.guide &&
    !g.guide.paused &&
    g.guide.phase === "draw" &&
    g.guide.drawn === 2 &&
    !g.pending
  )
    g.guide.phase = "hand";
}
function trackPlayerDraw(g: Game, player: number) {
  const t = g.guide;
  if (!t || t.paused) return;
  if (
    t.player !== player ||
    (t.phase !== "actions" && t.phase !== "draw") ||
    t.drawn >= 2
  ) {
    t.paused = true;
    return;
  }
  t.phase = "draw";
  t.drawn++;
  maybeFinishDraw(g);
}
export function beginInfection(g: Game) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  const t = g.guide;
  assert(
    t && !t.paused && t.phase === "hand" && !g.pending,
    "Finish or align the current guided step.",
  );
  assert(
    !excessHands(g).length,
    "Resolve hands above the selected hand limit.",
  );
  t.phase = "infection";
  t.infected = 0;
  t.infectionTarget = rate(g);
  t.deferSkip = false;
  delete t.lastInfection;
}
function trackInfection(g: Game, skipped: boolean, city?: string) {
  const t = g.guide;
  if (!t || t.paused) return;
  // Observations recorded on a manual page can satisfy the next guided step.
  if (t.phase === "hand" && !excessHands(g).length) beginInfection(g);
  if (t.phase !== "infection") {
    t.paused = true;
    return;
  }
  if (skipped) {
    t.phase = "complete";
    t.deferSkip = false;
    return;
  }
  if (t.infected >= t.infectionTarget) {
    t.paused = true;
    return;
  }
  t.infected++;
  t.lastInfection = city;
  if (t.infected === t.infectionTarget) {
    t.phase = "complete";
    t.deferSkip = false;
  }
}
export function nextGuidedPlayer(g: Game) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  const t = g.guide;
  assert(
    t && !t.paused && t.phase === "complete" && !g.pending,
    "Complete this turn before moving on.",
  );
  g.guide = newGuide(g, nextPlayer(g, t.player), t.number + 1, t.handLimit);
}
export function currentPile(g: Game) {
  return g.piles.find((p) => p.remaining > 0);
}
export function canDrawRegular(g: Game) {
  const p = currentPile(g);
  return !!p && p.remaining > Number(p.epidemic);
}
export function canDrawEpidemic(g: Game) {
  return !!currentPile(g)?.epidemic;
}
export function drawPlayer(g: Game, player: number, id: string) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  consumePlayer(g,player,id);
}
function consumePlayer(g:Game,player:number,id:string){
  B.assertCubeReady(g);
  assert(g.guide?.paused||g.guide?.phase!=="actions"||!excessHands(g).length,"Resolve hands above the selected hand limit before drawing.");
  assert(g.ready && g.hands[player], "Finish setup and select a player.");
  const p = currentPile(g);
  assert(p, "Player deck is empty.");
  if (isDigitalPlayer(g))
    assert(
      g.digitalPlayer?.order[0] === id,
      "Use the actual digital player draw.",
    );
  if (id === EPIDEMIC) {
    assert(p.epidemic, "This pile has already yielded its epidemic.");
    p.epidemic = false;
    g.epidemics++;
    g.pending++;
    g.playerDiscard.push(id);
  } else {
    assert(
      canDrawRegular(g) && g.playerDeck.includes(id),
      "That card cannot be drawn at this position.",
    );
    g.playerDeck = g.playerDeck.filter((x) => x !== id);
    g.hands[player].push(id);
  }
  if (g.digitalPlayer) {
    g.digitalPlayer.order.shift();
    g.digitalPlayer.lastDraw = {
      player,
      cards: [id],
      ...(g.guide && !g.guide.paused && g.guide.player === player
        ? { turn: g.guide.number }
        : {}),
    };
  }
  p.remaining--;
  g.playerDrawn++;
  trackPlayerDraw(g, player);
}
export function digitalPlayerDrawTarget(g: Game, player: number): number {
  if (!g.ready || !isDigitalPlayer(g) || !g.hands[player]) return 0;
  const t = g.guide;
  if (t && !t.paused) {
    if (t.player !== player || (t.phase !== "actions" && t.phase !== "draw"))
      return 0;
    if (g.pending && t.phase !== "draw") return 0;
    if (t.phase==="actions"&&excessHands(g).length) return 0;
    return Math.max(0, 2 - t.drawn);
  }
  return g.pending ? 0 : 2;
}
export function drawDigitalPlayerCards(g: Game, player: number): string[] {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  const target = digitalPlayerDrawTarget(g, player);
  const deck = g.digitalPlayer;
  assert(
    deck && target > 0,
    "No player draw is due. Check the guided turn or resolve pending epidemics.",
  );
  assert(
    deck.order.length >= target,
    "Not enough player cards remain for this draw.",
  );
  const ids = deck.order.slice(0, target);
  const turn =
    g.guide && !g.guide.paused && g.guide.player === player
      ? g.guide.number
      : undefined;
  for (const id of ids) consumePlayer(g, player, id);
  deck.lastDraw = {
    player,
    cards: ids,
    ...(turn !== undefined ? { turn } : {}),
  };
  return ids;
}
export function moveHand(
  g: Game,
  from: number,
  id: string,
  to: number | "discard" | "removed",
) {
  assert(g.ready, "This card is not in the selected hand.");
  assert(to === "discard" || to === "removed" || typeof to === "number",
    "Choose another player or a destination.");
  moveHeldCard(g.hands, from, id, typeof to === "number" ? to : undefined);
  if (to === "discard") g.playerDiscard.push(id);
  else if (to === "removed") g.playerRemoved.push(id);
}
export function recoverDiscard(g: Game, id: string, player: number) {
  assert(
    g.ready &&
      id !== EPIDEMIC &&
      g.playerDiscard.includes(id) &&
      !!g.hands[player],
    "Choose a recoverable card and recipient.",
  );
  g.playerDiscard = g.playerDiscard.filter((x) => x !== id);
  g.hands[player].push(id);
}
export function edgeCards(g: Pick<Game,"layers">, edge: "top" | "bottom"): string[] {
  const layers = nonempty(g.layers),
    l = edge === "top" ? layers[0] : layers.at(-1);
  if (!l) return [];
  return l.known
    ? [edge === "top" ? l.cards[0] : l.cards[l.cards.length - 1]]
    : l.cards;
}
function takeEdge(g: Game, edge: "top" | "bottom", id: string) {
  assert(
    edgeCards(g, edge).includes(id),
    "Card is impossible at this deck position. Check the observation or undo.",
  );
  if (isDigitalInfection(g)) {
    const deck = g.digitalInfection;
    assert(deck, "Digital infection deck is missing.");
    assert(
      id === (edge === "top" ? deck.order[0] : deck.order.at(-1)),
      "Use the actual digital infection draw, not a manually selected card.",
    );
    if (edge === "top") deck.order.shift();
    else deck.order.pop();
  }
  takeInfectionLayerEdge(g, edge, id);
}
// Shared public-layer mutation for both full and infection-only tracking.
export function takeInfectionLayerEdge(g: Pick<Game,"layers">, edge:"top"|"bottom", id:string) {
  assert(edgeCards(g,edge).includes(id),"Card is impossible at this deck position. Check the observation or undo.");
  g.layers = nonempty(g.layers);
  const i = edge === "top" ? 0 : g.layers.length - 1;
  g.layers[i].cards = g.layers[i].cards.filter(x=>x!==id);
  g.layers = nonempty(g.layers);
}
export function drawInfection(g: Game, id: string) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  consumeInfection(g, id);
}
function consumeInfection(g: Game, id: string) {
  if (!g.ready)
    assert(
      g.initialDrawn < g.config.initialInfections,
      "Initial infections are complete.",
    );
  else
    assert(
      g.pending === 0 && !skipDueNow(g),
      "Resolve pending epidemics or acknowledge the skipped phase first.",
    );
  if(g.ready && g.guide?.phase==="hand" && !g.guide.paused && !excessHands(g).length) beginInfection(g);
  takeEdge(g, "top", id);
  g.infectionDiscard.push(id);
  if (g.digitalInfection) {
    g.digitalInfection.lastDraw = { id, kind: g.ready ? "regular" : "initial" };
    if (g.ready) g.digitalInfection.lastRegularDraw = [id];
  }
  if (!g.ready) {
    B.recordCubePlacement(g, id, "initial");
    g.initialDrawn++;
  } else {
    // A manual regular draw may advance the guide from hand review. Advance
    // before marking this draw's placement as requiring reconciliation.
    trackInfection(g, false, id);
    B.recordCubePlacement(g, id, "regular");
  }
}
export function recordEpidemicBottom(g: Game, bottom: string) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  assert(
    g.ready && g.pending > 0 && !g.intensifying,
    "No epidemic bottom draw is pending.",
  );
  if (isDigitalInfection(g) || isDigitalPlayer(g)) {
    const guide = g.guide;
    assert(
      !guide || guide.paused || guide.phase !== "draw" || guide.drawn === 2,
      "Record both player cards before resolving any epidemic.",
    );
  }
  takeEdge(g, "bottom", bottom);
  g.infectionDiscard.push(bottom);
  B.recordCubePlacement(g, bottom, "epidemic");
  if (g.digitalInfection) {
    g.digitalInfection.lastDraw = { id: bottom, kind: "epidemic" };
    delete g.digitalInfection.lastRegularDraw;
  }
  g.rateIndex++;
  g.intensifying = true;
  const t = g.guide;
  if (t && !t.paused && t.phase === "draw" && t.drawn === 2)
    t.lastInfection = bottom;
}
export function intensify(g: Game) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  assert(g.intensifying && g.pending > 0, "No intensify step is pending.");
  if (g.infectionDiscard.length) {
    g.layers.unshift({ cards: [...g.infectionDiscard], known: false });
    const deck = g.digitalInfection;
    if (deck) deck.order.unshift(...plannedDiscardOrder(g, deck));
  }
  g.infectionDiscard = [];
  g.pending--;
  g.intensifying = false;
  maybeFinishDraw(g);
}
export function resolveEpidemic(g: Game, bottom: string) {
  recordEpidemicBottom(g, bottom);
  if (!g.cubes?.needsReview && !g.cubes?.pendingOutbreak && !B.cubeLoss(g)) intensify(g);
}
export function removeInfectionDiscard(g: Game, id: string) {
  assert(
    g.ready && g.infectionDiscard.includes(id),
    "Choose a card in the infection discard.",
  );
  g.infectionDiscard = g.infectionDiscard.filter((x) => x !== id);
  g.infectionRemoved.push(id);
}
export function revealTop(g: Game, observed: string[], reordered: string[]) {
  assert(
    g.ready &&
      observed.length > 0 &&
      observed.length === reordered.length &&
      new Set(observed).size === observed.length &&
      new Set(reordered).size === reordered.length &&
      observed.every((x) => reordered.includes(x)),
    "Reorder exactly the observed cards.",
  );
  for (const id of observed) takeEdge(g, "top", id);
  g.layers.unshift({ cards: [...reordered], known: true });
  if (g.digitalInfection) g.digitalInfection.order.unshift(...reordered);
}
export function drawDigitalInfection(g: Game): string {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  return consumeDigitalInfection(g);
}
function consumeDigitalInfection(g: Game): string {
  const id = g.digitalInfection?.order[0];
  assert(
    isDigitalInfection(g) && id,
    "The digital infection deck is empty or disabled.",
  );
  consumeInfection(g, id);
  return id;
}
export function drawDigitalInitialInfections(g: Game) {
  B.assertCubeReady(g);
  assert(
    !g.ready && isDigitalInfection(g) && !initialInfectionsReady(g),
    "No initial digital infection draw is due.",
  );
  while (!initialInfectionsReady(g)) consumeDigitalInfection(g);
}
/** Setup random results are generated only after their prerequisite deck
 * acknowledgement; physical decks remain entirely manual. The UI checks
 * pending alerts before executing these actions.
 */
export function pendingDigitalSetup(
  g: Game,
): "initial-infections" | "starting-hands" | undefined {
  if (g.ready || g.cubes?.pendingOutbreak || B.cubeLoss(g)) return;
  const confirmed = setupProgress(g).confirmed;
  if (
    isDigitalInfection(g) &&
    confirmed.includes("infection-deck") &&
    !initialInfectionsReady(g) &&
    !g.cubes?.needsReview
  )
    return "initial-infections";
  if (
    isDigitalPlayer(g) &&
    confirmed.includes("player-deck") &&
    !startingHandsReady(g)
  )
    return "starting-hands";
}

export function regenerateDigitalInitialInfections(g: Game) {
  const confirmed = setupProgress(g).confirmed;
  assert(
    !g.ready &&
      isDigitalInfection(g) &&
      confirmed.includes("infection-deck") &&
      !confirmed.includes("initial-infections") &&
      g.config.initialInfections > 0 &&
      initialInfectionsReady(g),
    "Regenerate only before confirming initial infections.",
  );
  // This is an explicit setup replacement, not an in-game reshuffle.
  // The UI warns that manual cube edits will also be reset.
  const ids = g.config.cities.map((city) => city.id);
  g.layers = [{ cards: ids, known: false }];
  g.infectionDiscard = [];
  g.infectionRemoved = [];
  g.initialDrawn = 0;
  g.digitalInfection = createDigitalInfection(ids);
  if (g.cubes) g.cubes = B.newCubeTracker();
  drawDigitalInitialInfections(g);
}

export function regenerateDigitalSetupEvents(g: Game) {
  assert(!g.ready && isDigitalPlayer(g) && !setupProgress(g).confirmed.includes("starting-hands") && g.config.setupRandomization?.events, "Regenerate funded events before confirming starting hands.");
  const catalogue = g.config.eventCatalogue ?? [];
  const names = shuffled(catalogue).slice(0, g.config.events.length);
  g.hands = g.config.players.map(() => []);
  setSetupEvents(g, names, catalogue);
  g.digitalPlayer = createDigitalPlayer(g.config);
  confirmSetupStep(g, "player-deck");
  dealDigitalStartingHands(g);
}

export function regenerateDigitalStartingHands(g: Game) {
  const confirmed = setupProgress(g).confirmed;
  assert(
    !g.ready &&
      isDigitalPlayer(g) &&
      confirmed.includes("player-deck") &&
      !confirmed.includes("starting-hands") &&
      g.config.handSize > 0 &&
      startingHandsReady(g),
    "Regenerate only before confirming starting hands.",
  );
  g.hands = g.config.players.map(() => []);
  g.playerDeck = playerCards(g.config).map((card) => card.id);
  g.digitalPlayer = createDigitalPlayer(g.config);
  invalidateSetup(g, "epidemic-piles");
  dealDigitalStartingHands(g);
}

// A phase draw uses the observed rate or the remainder of the guided phase.
export function digitalRegularDrawTarget(g: Game): number {
  if (!g.ready || !isDigitalInfection(g) || g.pending || skipDueNow(g))
    return 0;
  const guide = g.guide;
  if (guide && !guide.paused) {
    if (guide.phase === "complete") return 0;
    if (guide.phase === "infection")
      return Math.max(0, guide.infectionTarget - guide.infected);
  }
  return rate(g);
}
export function drawDigitalInfectionPhase(g: Game): string[] {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  const target = digitalRegularDrawTarget(g);
  const count = Math.min(target, infectionCount(g));
  assert(target > 0, "No regular infection draw is due.");
  assert(
    count > 0 && g.digitalInfection,
    "The digital infection deck is empty.",
  );
  const ids: string[] = [];
  // One caller/commit handles the entire batch, but each card still consumes
  // the actual top position and updates the existing probability model.
  for (let i = 0; i < count; i++) ids.push(consumeDigitalInfection(g));
  g.digitalInfection.lastRegularDraw = ids;
  return ids;
}
export function drawDigitalEpidemicBottom(g: Game): string {
  const id = g.digitalInfection?.order.at(-1);
  assert(
    isDigitalInfection(g) && id,
    "The digital infection deck is empty or disabled.",
  );
  recordEpidemicBottom(g, id);
  return id;
}
// Revealing is itself an observation, so record the known order immediately,
// even if the user navigates away or chooses not to reorder the revealed cards.
export function revealDigitalTop(g: Game, count: number): string[] {
  const deck = g.digitalInfection;
  assert(
    isDigitalInfection(g) &&
      deck &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= deck.order.length,
    "Choose a valid number of digital infection cards to reveal.",
  );
  const observed = deck.order.slice(0, count);
  revealTop(g, observed, observed);
  return observed;
}
export function setSkip(g: Game) {
  assert(g.ready && !g.skip, "A skip is already recorded.");
  g.skip = true;
  const t = g.guide;
  if (t && !t.paused && t.phase === "infection" && t.infected > 0)
    t.deferSkip = true;
}
export function acknowledgeSkip(g: Game) {
  assert(!O.victory(g),"The configured victory conditions have been met.");
  B.assertCubeReady(g);
  assert(
    skipDueNow(g) && !g.pending,
    "No skipped phase available; resolve epidemics first.",
  );
  g.skip = false;
  trackInfection(g, true);
}
export function infectionProbability(g: Pick<Game,"layers">, id: string, draws: number) {
  let left = Math.max(0, Math.min(draws, infectionCount(g)));
  for (const l of g.layers) {
    if (!left) break;
    const k = Math.min(left, l.cards.length),
      pos = l.cards.indexOf(id);
    if (pos >= 0) return l.known ? Number(pos < k) : k / l.cards.length;
    left -= k;
  }
  return 0;
}
// Enumerate the number of epidemic cards among the next k positions.
// A pile contains either zero or one epidemic, uniformly distributed.
export function epidemicDistribution(piles: Pile[], draws: number): number[] {
  let left = Math.max(0, draws),
    result = [1];
  for (const p of piles) {
    if (!p.remaining || !left) continue;
    const k = Math.min(left, p.remaining),
      q = p.epidemic ? k / p.remaining : 0;
    const next = Array(result.length + 1).fill(0) as number[];
    for (let i = 0; i < result.length; i++) {
      next[i] += result[i] * (1 - q);
      next[i + 1] += result[i] * q;
    }
    result = next;
    left -= k;
  }
  return result;
}
export function epidemicProbability(g: Game, draws = 2) {
  return 1 - epidemicDistribution(g.piles, draws)[0];
}
function miss(n: number, targets: number, k: number) {
  if (k > n - targets) return 0;
  let prob = 1;
  for (let i = 0; i < k; i++) prob *= (n - targets - i) / (n - i);
  return prob;
}
export function playerTargetProbability(g: Game, ids: string[], draws = 2) {
  assert(g.ready, "Finish setup first.");
  const n = g.playerDeck.length,
    t = new Set(ids.filter((id) => g.playerDeck.includes(id))).size;
  const k = Math.min(draws, playerCount(g)),
    dist = epidemicDistribution(g.piles, k);
  if (!t || !k) return 0;
  return Math.max(
    0,
    Math.min(
      1,
      dist.reduce(
        (p, q, e) => p + (q > 0 ? q * (1 - miss(n, t, k - e)) : 0),
        0,
      ),
    ),
  );
}
export function check(g: Game) {
  O.validateObjectiveState(g);
  T.validateActionBudget(g);
  M.validateMovementSettings(g.config.movementSettings);
  validateEventDefinitions(g.config.eventDefinitions);
  validateCharacterModifiers(g.config.characterModifiers,g.config.actionsPerTurn??T.DEFAULT_ACTIONS_PER_TURN);
  M.validateLastMovement(g);
  if(g.campaign!==undefined)validateLink(g.campaign);
  B.validateCubeTracker(g);
  H.validateBuildingTracker(g);
  R.validateBoardState(g);
  if (g.pendingEvent) {
    const e = g.pendingEvent;
    assert(g.ready && e.kind === "forecast" && Number.isInteger(e.player) && !!g.hands[e.player] &&
      g.config.events.some(c => c.id === e.card && resolveEventEffect(g.config,c.name).kind === "reorder" && e.observed.length <= (resolveEventEffect(g.config,c.name).amount??6)) && g.playerDiscard.includes(e.card) &&
      !!g.digitalInfection && Array.isArray(e.observed) && e.observed.length > 0 && e.observed.length <= 48 &&
      new Set(e.observed).size === e.observed.length && e.observed.every((id,i) => g.digitalInfection!.order[i] === id) &&
      !!g.layers[0]?.known && e.observed.every((id,i) => g.layers[0].cards[i] === id), "Invalid pending event resolution.");
  }
  // Every ordinary player card must be in precisely one location.
  const all = playerCards(g.config).map((c) => c.id);
  const observed = [
    ...g.playerDeck,
    ...g.hands.flat(),
    ...g.playerDiscard.filter((x) => x !== EPIDEMIC),
    ...g.playerRemoved,
  ];
  assert(
    observed.length === all.length &&
      new Set(observed).size === all.length &&
      observed.every((x) => all.includes(x)),
    "Player card conservation failed.",
  );
  if (isDigitalPlayer(g)) {
    const deck = g.digitalPlayer;
    assert(
      deck && Array.isArray(deck.order) && Array.isArray(deck.epidemicSlots),
      "Invalid saved digital player deck.",
    );
    const basePiles = makePiles(
      all.length - g.config.players.length * g.config.handSize,
    );
    assert(
      deck.epidemicSlots.length === basePiles.length &&
        deck.epidemicSlots.every(
          (slot, i) =>
            Number.isInteger(slot) &&
            slot >= 0 &&
            slot < basePiles[i].remaining,
        ),
      "Invalid saved digital player epidemic positions.",
    );
    const ordinary = deck.order.filter((id) => id !== EPIDEMIC);
    assert(
      ordinary.length === g.playerDeck.length &&
        new Set(ordinary).size === ordinary.length &&
        ordinary.every((id) => g.playerDeck.includes(id)),
      "Digital player deck does not match remaining ordinary cards.",
    );
    if (g.ready) {
      let at = 0;
      assert(
        deck.order.length === playerCount(g),
        "Digital player deck length does not match the piles.",
      );
      for (const [i, pile] of g.piles.entries()) {
        const segment = deck.order.slice(at, at + pile.remaining);
        const consumed = basePiles[i].remaining - pile.remaining;
        const slot = deck.epidemicSlots[i] - consumed;
        assert(
          consumed >= 0 &&
            segment.filter((id) => id === EPIDEMIC).length ===
              Number(pile.epidemic) &&
            (pile.epidemic
              ? slot >= 0 && segment[slot] === EPIDEMIC
              : slot < 0),
          "Digital player deck does not match epidemic pile membership.",
        );
        at += pile.remaining;
      }
    } else {
      assert(
        deck.order.length === ordinary.length,
        "Starting deal must not include epidemics.",
      );
    }
    if (deck.lastDraw) {
      const draw = deck.lastDraw;
      assert(
        g.ready &&
          Number.isInteger(draw.player) &&
          !!g.hands[draw.player] &&
          Array.isArray(draw.cards) &&
          draw.cards.length >= 1 &&
          draw.cards.length <= 2 &&
          draw.cards.every((id) => id === EPIDEMIC || all.includes(id)) &&
          new Set(draw.cards.filter((id) => id !== EPIDEMIC)).size ===
            draw.cards.filter((id) => id !== EPIDEMIC).length &&
          (draw.turn === undefined ||
            (Number.isInteger(draw.turn) && draw.turn >= 1)),
        "Invalid saved digital player draw.",
      );
    }
  } else {
    assert(
      g.digitalPlayer === undefined,
      "Physical player deck mode must not store a hidden card order.",
    );
  }
  const cities = g.config.cities.map((c) => c.id),
    infections = [
      ...g.layers.flatMap((l) => l.cards),
      ...g.infectionDiscard,
      ...g.infectionRemoved,
    ];
  assert(
    infections.length === cities.length &&
      new Set(infections).size === cities.length &&
      infections.every((x) => cities.includes(x)),
    "Infection card conservation failed.",
  );
  if (isDigitalInfection(g)) {
    const deck = g.digitalInfection;
    assert(
      deck &&
        Array.isArray(deck.order) &&
        validShufflePlans(deck.shufflePlans, cities.length) &&
        deck.order.length === infectionCount(g) &&
        new Set(deck.order).size === deck.order.length,
      "Invalid saved digital infection deck.",
    );
    let position = 0;
    for (const layer of g.layers) {
      const segment = deck.order.slice(position, position + layer.cards.length);
      assert(
        segment.every((id, i) =>
          layer.known ? id === layer.cards[i] : layer.cards.includes(id),
        ),
        "Digital infection deck does not match the observed layers.",
      );
      position += layer.cards.length;
    }
    assert(
      !deck.lastDraw ||
        (cities.includes(deck.lastDraw.id) &&
          ["initial", "regular", "epidemic"].includes(deck.lastDraw.kind)),
      "Invalid last digital infection draw.",
    );
    assert(
      deck.lastRegularDraw === undefined ||
        (Array.isArray(deck.lastRegularDraw) &&
          deck.lastRegularDraw.length > 0 &&
          new Set(deck.lastRegularDraw).size === deck.lastRegularDraw.length &&
          deck.lastRegularDraw.every((id) => cities.includes(id)) &&
          deck.lastDraw?.kind === "regular" &&
          deck.lastRegularDraw.at(-1) === deck.lastDraw.id),
      "Invalid saved digital infection batch.",
    );
  } else {
    assert(
      g.digitalInfection === undefined,
      "Physical deck mode must not store a hidden card order.",
    );
  }
  assert(
    g.hands.length === g.config.players.length &&
      g.layers.every((l) => l.cards.length > 0 && typeof l.known === "boolean"),
    "Invalid state.",
  );
  assert(
    g.pending >= 0 &&
      g.pending <= g.epidemics &&
      typeof g.intensifying === "boolean" &&
      (!g.intensifying || g.pending > 0) &&
      g.rateIndex === g.epidemics - g.pending + Number(g.intensifying) &&
      g.rateIndex < g.config.rates.length,
    "Epidemic state inconsistent.",
  );
  if (g.setup) {
    const { confirmed, order, extraConfirmed } = g.setup;
    assert(
      !g.ready &&
        validOrder(g, order) &&
        (extraConfirmed === undefined ||
          (Array.isArray(extraConfirmed) &&
            new Set(extraConfirmed).size === extraConfirmed.length &&
            extraConfirmed.every(
              (i) => Number.isInteger(i) && !!g.config.extraSetupTasks?.[i],
            ))) &&
        Array.isArray(confirmed) &&
        new Set(confirmed).size === confirmed.length &&
        confirmed.every((step) => canConfirmSetup(g, step)),
      "Invalid guided setup progress.",
    );
  }
  if (g.characterAssignments !== undefined) {
    assert(
      validCharacters(g, g.characterAssignments),
      "Invalid character assignments.",
    );
  }
  if (g.turnOrder !== undefined) {
    assert(g.ready && fullOrder(g, g.turnOrder), "Invalid player turn order.");
  }
  if (g.guide) {
    const t = g.guide;
    assert(
      g.ready &&
        Number.isInteger(t.number) &&
        t.number >= 1 &&
        Number.isInteger(t.player) &&
        !!g.hands[t.player] &&
        ["actions", "draw", "hand", "infection", "complete"].includes(
          t.phase,
        ) &&
        Number.isInteger(t.drawn) &&
        t.drawn >= 0 &&
        t.drawn <= 2 &&
        Number.isInteger(t.infected) &&
        t.infected >= 0 &&
        t.infected <= t.infectionTarget &&
        Number.isInteger(t.infectionTarget) &&
        t.infectionTarget > 0 &&
        Number.isInteger(t.handLimit) &&
        t.handLimit >= 1 &&
        t.handLimit <= 48 &&
        typeof t.paused === "boolean" &&
        typeof t.deferSkip === "boolean" &&
        (t.lastInfection === undefined ||
          g.config.cities.some((c) => c.id === t.lastInfection)),
      "Invalid guided turn progress.",
    );
  }
  if (g.ready) {
    assert(
      g.piles.length === 5 &&
        g.piles.every(
          (p) =>
            Number.isInteger(p.remaining) &&
            p.remaining >= Number(p.epidemic) &&
            typeof p.epidemic === "boolean",
        ),
      "Invalid epidemic piles.",
    );
    assert(
      g.piles.reduce((n, p) => n + p.remaining - Number(p.epidemic), 0) ===
        g.playerDeck.length &&
        g.epidemics + g.piles.filter((p) => p.epidemic).length === 5,
      "Player pile conservation failed.",
    );
    assert(
      g.playerDiscard.filter((x) => x === EPIDEMIC).length === g.epidemics,
      "Epidemic discard count inconsistent.",
    );
    assert(
      g.playerDrawn ===
        all.length -
          g.config.players.length * g.config.handSize +
          5 -
          playerCount(g),
      "Player draw count inconsistent.",
    );
  }
}
export function commit(
  save: Save,
  label: string,
  action: (g: Game) => void,
): Save {
  const game = structuredClone(save.game);
  action(game);
  assert(!save.game.pendingEvent || !game.pendingEvent, "Finish the pending event before recording another action.");
  if (
    game.cubes &&
    game.cubes.placements.length > (save.game.cubes?.placements.length ?? 0)
  )
    game.cubes.lastBatchStart = save.game.cubes?.placements.length ?? 0;
  check(game);
  // A committed reveal and its blocking reorder are one event transaction.
  // Older/imported saves without the pre-event snapshot keep a separate entry.
  const pending=save.game.pendingEvent,previous=save.history.at(-1);
  const completesEvent=!!pending&&!game.pendingEvent&&previous&&!previous.game.pendingEvent&&previous.game.hands[pending.player]?.includes(pending.card);
  return {
    version: 1,
    game,
    history: completesEvent?save.history:[...save.history, { label, game: save.game }],
  };
}
export function rewind(save: Save, index: number): Save {
  assert(
    Number.isInteger(index) && index >= 0 && index < save.history.length,
    "No history at that position.",
  );
  return {
    version: 1,
    game: save.history[index].game,
    history: save.history.slice(0, index),
  };
}
export function fresh(config: Config): Save {
  return { version: 1, game: init(config), history: [] };
}
// Upgrade old Xorshift32 saves once. Do not touch any recorded deck order,
// observed card, discard, known layer or historical snapshot. Use the same
// new shuffle plans throughout the save so rewinding never generates a new
// source of randomness. For historical intensifies with recorded before/after
// snapshots, retain their exact original discard order inside the new plan.
function migrateDigitalShuffles(save: Save) {
  const states = [...save.history.map((entry) => entry.game), save.game];
  const digitalStates = states.filter(isDigitalInfection);
  const legacy = digitalStates.filter(
    (game) => game.digitalInfection?.shufflePlans === undefined,
  );
  if (!legacy.length) return;
  assert(
    legacy.length === digitalStates.length,
    "Mixed digital infection save versions.",
  );
  const cityIds = digitalStates[0].config.cities.map((city) => city.id);
  const citySymbols = new Map(
    cityIds.map((id, index) => [id, PLAN_ALPHABET[index]]),
  );
  for (const game of legacy) {
    const old = game.digitalInfection as
      | (DigitalInfectionDeck & { randomState?: number })
      | undefined;
    assert(
      old &&
        Number.isInteger(old.randomState) &&
        old.randomState! > 0 &&
        old.randomState! < UINT32_RANGE,
      "Invalid legacy digital infection deck.",
    );
    assert(
      game.config.cities.length === cityIds.length &&
        game.config.cities.every((city, i) => city.id === cityIds[i]),
      "Digital infection catalogue changed within the saved game.",
    );
  }
  const plans = shufflePlans(cityIds.length);
  // The app records digital bottom draws and intensify as separate actions.
  // Match the original top segment when the next snapshot is exactly the
  // result of that intensify; never infer any missing historical observation.
  for (let i = 1; i < digitalStates.length; i++) {
    const before = digitalStates[i - 1],
      after = digitalStates[i];
    if (
      !before.intensifying ||
      after.intensifying ||
      before.rateIndex !== after.rateIndex ||
      before.pending !== after.pending + 1 ||
      before.rateIndex < 1 ||
      before.rateIndex > EPIDEMIC_SHUFFLES
    )
      continue;
    const priorDeck = before.digitalInfection!,
      nextDeck = after.digitalInfection!;
    const discard = new Set(before.infectionDiscard);
    const original = nextDeck.order.slice(0, discard.size);
    if (
      !discard.size ||
      original.length !== discard.size ||
      new Set(original).size !== discard.size ||
      !original.every((id) => discard.has(id)) ||
      nextDeck.order.length !== priorDeck.order.length + discard.size ||
      !priorDeck.order.every((id, j) => id === nextDeck.order[j + discard.size])
    )
      continue;
    const symbols = original.map((id) => citySymbols.get(id));
    assert(
      symbols.every((symbol) => symbol !== undefined),
      "Invalid historical digital shuffle.",
    );
    const subset = new Set(symbols);
    let j = 0;
    const index = before.rateIndex - 1;
    plans[index] = [...plans[index]]
      .map((symbol) => (subset.has(symbol) ? symbols[j++]! : symbol))
      .join("");
  }
  for (const game of legacy) {
    const deck = game.digitalInfection as DigitalInfectionDeck & {
      randomState?: number;
    };
    deck.shufflePlans = [...plans];
    delete deck.randomState;
  }
}
export function restore(raw: string): Save {
  const saved = decodeSave(raw);
  assert(
    saved.version === 1 && Array.isArray(saved.history) && !!saved.game,
    "Unsupported save format.",
  );
  validateConfig(saved.game.config);
  migrateDigitalShuffles(saved);
  // One-time correction of the old default, including every undo snapshot.
  // Explicitly configured limits on newer guides are preserved.
  const migrateGuide = (game: Game) => {
    if (!game.ready && !game.setup) game.setup = setupProgress(game);
    if (!game.ready && game.setup && !("order" in game.setup)) {
      // Preserve a previously chosen first player, but do not infer the rest
      // of the turn order from the configuration's name-entry sequence.
      const prior = game.setup as unknown as {
        confirmed: (SetupStep | "first-player")[];
        firstPlayer: number;
      };
      assert(
        Array.isArray(prior.confirmed) &&
          Number.isInteger(prior.firstPlayer) &&
          !!game.hands[prior.firstPlayer],
        "Invalid previous setup progress.",
      );
      const chosen =
        prior.confirmed.includes("first-player") || prior.firstPlayer !== 0;
      game.setup = {
        confirmed: prior.confirmed.filter(
          (step): step is SetupStep => step !== "first-player",
        ),
        order: chosen ? [prior.firstPlayer] : [],
      };
    }
    const t = game.guide as
      | (TurnGuide & {
          checkpoint?: { kind: string; city?: string };
        })
      | undefined;
    // Earlier guides required clicks for physical-only tasks. Preserve the
    // actual observed cards and normalize any step that was waiting on a click.
    if (t?.checkpoint) {
      if (
        t.checkpoint.city &&
        game.config.cities.some((c) => c.id === t.checkpoint!.city)
      )
        t.lastInfection = t.checkpoint.city;
      delete t.checkpoint;
      if (!t.paused) {
        if (t.phase === "draw" && t.drawn === 2 && !game.pending)
          t.phase = "hand";
        if (t.phase === "infection" && t.infected === t.infectionTarget) {
          t.phase = "complete";
          t.deferSkip = false;
        }
      }
    }
    if (game.guide && !game.guide.handLimitCorrected) {
      if (game.guide.handLimit === 9) game.guide.handLimit = DEFAULT_HAND_LIMIT;
      game.guide.handLimitCorrected = true;
    }
  };
  migrateGuide(saved.game);
  check(saved.game);
  for (const entry of saved.history) {
    assert(typeof entry.label === "string", "Invalid history.");
    migrateGuide(entry.game);
    if (entry.game.config.connections !== undefined)
      validateConnections(
        entry.game.config.cities,
        entry.game.config.connections,
      );
    check(entry.game);
    const a=saved.game.campaign,b=entry.game.campaign;
    assert((!a&&!b)||!!a&&!!b&&a.campaignId===b.campaignId&&a.sessionId===b.sessionId&&a.month===b.month&&a.attempt===b.attempt,"History belongs to a different campaign game.");
  }
  // Old acknowledgement-only actions are no longer meaningful undo targets.
  // The intensify confirmation is deliberately retained: it changes the deck.
  const oldAcknowledgements = new Set([
    "Advance infection-rate marker: Marker advanced",
    "Resolve infection on the board: Infection resolved",
    "Resolve any outbreaks: Outbreaks resolved / none",
    "Epidemic complete: Continue",
  ]);
  saved.history = saved.history.filter(
    (entry) => !oldAcknowledgements.has(entry.label),
  );
  return saved;
}
