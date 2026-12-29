// App configuration is independent of the observed game and its undo history.
import * as E from "./engine";
import * as B from "./cubes";
import { DEFAULT_CITIES } from "./cityCatalogue";
import { graphDefaults } from "./connectionCatalogue";
import type { CityConnection } from "./connections";
import { INITIAL_EVENTS } from "./eventCatalogue";
import { STARTING_CHARACTERS } from "./characterCatalogue";

export const CONFIGURATION_KEY = "deck-companion-configuration-v1";
export const defaultSetupRandomization = (): E.SetupRandomization => ({
  events: true,
  characters: true,
  order: true,
});
export type Configuration = {
  cities: E.City[];
  connections?: CityConnection[];
  eventCatalogue: string[];
  characterCatalogue: string[];
  characters: string[];
  initialInfections: number;
  rates: number[];
  handLimit: number;
  infectionMode?: E.Config["infectionMode"];
  playerMode?: E.Config["playerMode"];
  cubeSettings?: E.Config["cubeSettings"];
  setupRandomization?: E.SetupRandomization;
};
const unique = (names: readonly string[]) =>
  names.filter(
    (name, i) =>
      names.findIndex(
        (other) => other.trim().toLowerCase() === name.trim().toLowerCase(),
      ) === i,
  );

// Older saves stored catalogues inside the game. Recover those without
// treating the last game's event choices, roles, rules or order as defaults.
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
    infectionMode: "digital",
    playerMode: "digital",
    setupRandomization: defaultSetupRandomization(),
    cubeSettings: B.defaultCubeSettings(9),
  };
}

export function newGameConfig(
  config: Configuration,
  players = ["Player 1", "Player 2"],
): E.Config {
  return {
    ...structuredClone(config),
    infectionMode: config.infectionMode ?? "digital",
    playerMode: config.playerMode ?? "digital",
    setupRandomization: structuredClone(
      config.setupRandomization ?? defaultSetupRandomization(),
    ),
    players: [...players],
    handSize:
      ({ 2: 4, 3: 3, 4: 2 } as Record<number, number>)[players.length] ?? 4,
    events: [],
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
  E.validateConfig({
    ...newGameConfig(config),
    setupRandomization: config.setupRandomization,
  });
  return config;
}

// One-time upgrade of old defaults, not of an active game. The user requested
// both digital defaults and automatic setup. Later explicit preferences persist.
export function restoreConfiguration(raw: string): Configuration {
  const prior = validateConfiguration(JSON.parse(raw));
  const withConnections = {
    ...prior,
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
