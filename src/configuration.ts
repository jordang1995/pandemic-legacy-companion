// App configuration is independent of the observed game and its undo history.
import {defaultObjectiveSettings,type ObjectiveSettings} from "./objectives";
import * as E from "./engine";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
import type {EventDefinition} from "./eventDefinitions";
import type {CharacterModifierEntry} from "./characterModifiers";
import {defaultMovementSettings,type MovementSettings} from "./gameRules";
import {DEFAULT_ACTIONS_PER_TURN} from "./actions";
import { DEFAULT_CITIES } from "./cityCatalogue";
import { graphDefaults } from "./connectionCatalogue";
import type { CityConnection } from "./connections";
import { INITIAL_EVENTS } from "./eventCatalogue";
import { defaultLossSettings, type LossSettings } from "./loss";
import { defaultNotifications, notificationSettings, type NotificationSettings } from "./notificationSettings";
import { STARTING_CHARACTERS } from "./characterCatalogue";

export const CONFIGURATION_KEY = "deck-companion-configuration-v1";
export const defaultSetupRandomization = (): E.SetupRandomization => ({
  events: true,
  characters: true,
  order: true,
});
export const defaultStartingHands = () => ({ 2: 4, 3: 3, 4: 2 });
export type Configuration = {
  cities: E.City[];
  connections?: CityConnection[];
  eventCatalogue: string[];
  characterCatalogue: string[];
  characters: string[];
  initialInfections: number;
  rates: number[];
  handLimit: number;
  actionsPerTurn?: number;
  movementSettings?: MovementSettings;
  characterModifiers?: CharacterModifierEntry[];
  eventDefinitions?: EventDefinition[];
  infectionMode?: E.Config["infectionMode"];
  playerMode?: E.Config["playerMode"];
  cubeSettings?: E.Config["cubeSettings"];
  buildingSettings?: H.BuildingSettings;
  boardSettings?: R.BoardSettings;
  setupRandomization?: E.SetupRandomization;
  funding?: number;
  fixedEvents?: string[];
  startingHands?: Record<number, number>;
  specialRules?: string;
  extraSetupTasks?: string[];
  autoInfectionDraws?: boolean;
  lossSettings?: LossSettings;
  notifications?: NotificationSettings;
  objectiveSettings?: ObjectiveSettings;
};
const unique = (names: readonly string[]) =>
  names.filter(
    (name, i) =>
      names.findIndex(
        (other) => other.trim().toLowerCase() === name.trim().toLowerCase(),
      ) === i,
  );

// Older saves stored catalogues inside the game. Recover those without
// carrying forward configured rules and revealed catalogues, not turn order or roles.
export function configurationFromGame(game?: E.Config): Configuration {
  const cities =
    game?.cities ??
    E.COLORS.flatMap((color, i) =>
      DEFAULT_CITIES[color].map((name, j) => ({
        id: "city-" + i + "-" + j,
        name,
        color,
      })),
    );
  return {
    cities,
    connections: structuredClone(
      game?.connections ?? graphDefaults(cities) ?? [],
    ),
    eventCatalogue: unique([
      ...INITIAL_EVENTS,
      ...(game?.eventCatalogue ?? []),
      ...(game?.events.map((e) => e.name) ?? []),
    ]),
    characterCatalogue: unique([
      ...STARTING_CHARACTERS,
      ...(game?.characterCatalogue ?? []),
      ...(game?.characters ?? []),
    ]),
    characters: game?.characters ?? [...STARTING_CHARACTERS],
    initialInfections: 9,
    rates: game?.rates ?? [2, 2, 2, 3, 3, 4],
    handLimit: E.DEFAULT_HAND_LIMIT,
    actionsPerTurn: game?.actionsPerTurn ?? DEFAULT_ACTIONS_PER_TURN,
    movementSettings: structuredClone(game?.movementSettings??defaultMovementSettings()),
    characterModifiers: structuredClone(game?.characterModifiers??[]),
    eventDefinitions: structuredClone(game?.eventDefinitions??[]),
    infectionMode: "digital",
    playerMode: "digital",
    setupRandomization: defaultSetupRandomization(),
    cubeSettings: B.defaultCubeSettings(9),
    buildingSettings: structuredClone(game?.buildingSettings ?? H.defaultBuildingSettings(cities)),
    boardSettings: structuredClone(game?.boardSettings ?? R.defaultBoardSettings(cities)),
    funding: game?.events.length ?? 0,
    fixedEvents: game?.events.map(e => e.name) ?? [],
    startingHands: defaultStartingHands(),
    specialRules: game?.specialRules ?? "",
    extraSetupTasks: game?.extraSetupTasks ?? [],
    autoInfectionDraws: true,
    lossSettings: defaultLossSettings(),
    notifications: defaultNotifications(),
    objectiveSettings: defaultObjectiveSettings(),
  };
}

export function newGameConfig(
  config: Configuration,
  players = ["Player 1", "Player 2"],
  randomize = false,
): E.Config {
  const funding = config.funding ?? 0;
  const names = (config.setupRandomization?.events !== false
    ? (randomize ? E.shuffled(config.eventCatalogue) : config.eventCatalogue).slice(0, funding)
    : config.fixedEvents ?? []);
  return {
    ...structuredClone(config),
    buildingSettings: structuredClone(config.buildingSettings ?? H.defaultBuildingSettings(config.cities)),
    boardSettings: structuredClone(config.boardSettings ?? R.defaultBoardSettings(config.cities)),
    infectionMode: config.infectionMode ?? "digital",
    playerMode: config.playerMode ?? "digital",
    setupRandomization: structuredClone(
      config.setupRandomization ?? defaultSetupRandomization(),
    ),
    players: [...players],
    handSize:
      (config.startingHands ?? defaultStartingHands() as Record<number, number>)[players.length] ?? 4,
    events: names.map((name, i) => {
      let id = "event-" + i;
      while (config.cities.some(city => city.id === id)) id = "_" + id;
      return { id, name };
    }),
  };
}

export function validateConfiguration(config: Configuration): Configuration {
  E.assert(
    Array.isArray(config.eventCatalogue) &&
      Array.isArray(config.characterCatalogue) &&
      Array.isArray(config.characters) &&
      Number.isInteger(config.handLimit),
    "Invalid saved configuration.",
  );
  E.assert(
    config.characters.every((name) => config.characterCatalogue.includes(name)),
    "Available characters must be in the character catalogue.",
  );
  const funding = config.funding ?? 0;
  E.assert(Number.isInteger(funding) && funding >= 0 && funding <= config.eventCatalogue.length, "Funding must be within the event catalogue size.");
  const fixed = config.fixedEvents ?? [];
  E.assert(Array.isArray(fixed) && new Set(fixed).size === fixed.length && (config.setupRandomization?.events !== false || (fixed.length === funding && fixed.every(name => config.eventCatalogue.includes(name)))), "Choose exactly the configured funding number of available events.");
  for (const count of [2, 3, 4]) E.validateConfig(newGameConfig(config, Array.from({length: count}, (_, i) => "Player " + (i+1))));
  return config;
}

// One-time upgrade of old defaults, not of an active game. The user requested
// both digital defaults and automatic setup. Later explicit preferences persist.
export function restoreConfiguration(raw: string): Configuration {
  const prior = validateConfiguration(JSON.parse(raw));
  const withConnections = {
    actionsPerTurn: DEFAULT_ACTIONS_PER_TURN, movementSettings: defaultMovementSettings(), funding: 0, fixedEvents: [], startingHands: defaultStartingHands(), specialRules: "", extraSetupTasks: [], autoInfectionDraws: true, lossSettings: defaultLossSettings(),
    ...prior,
    notifications: notificationSettings(prior.notifications),
    buildingSettings: prior.buildingSettings ?? H.defaultBuildingSettings(prior.cities),
    boardSettings: prior.boardSettings ?? R.defaultBoardSettings(prior.cities),
    connections: prior.connections ?? graphDefaults(prior.cities) ?? [],
    cubeSettings: prior.cubeSettings
      ? {
          ...prior.cubeSettings,
          autoOutbreaks: prior.cubeSettings.autoOutbreaks ?? true,
        }
      : undefined,
  };
  if (prior.setupRandomization !== undefined) return withConnections;
  return validateConfiguration({
    ...withConnections,
    infectionMode: "digital",
    playerMode: "digital",
    setupRandomization: defaultSetupRandomization(),
    cubeSettings:
      withConnections.cubeSettings ??
      B.defaultCubeSettings(prior.initialInfections),
  });
}
