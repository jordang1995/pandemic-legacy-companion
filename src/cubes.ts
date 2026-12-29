// Observed board counts and placement instructions, independent of deck order.
import type { Color, Game } from "./engine";

export const CUBE_COLORS = ["Blue", "Yellow", "Black", "Red"] as const;
export type CubeSettings = {
  supply: Record<Color, number>;
  cityLimit: number;
  regular: number;
  epidemic: number;
  initial: number[];
};
export type CubePlacement = {
  city: string;
  color: Color;
  kind: "initial" | "regular" | "epidemic";
  requested: number;
  placed: number;
  result: "placed" | "limit" | "supply" | "deferred";
};
export type CubeTracker = {
  cities: Record<string, Partial<Record<Color, number>>>;
  placements: CubePlacement[];
  lastBatchStart: number;
  needsReview: boolean;
};
function requireValid(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}
const whole = (n: number, max = 999) =>
  Number.isInteger(n) && n >= 0 && n <= max;
export function defaultCubeSettings(initialCount: number): CubeSettings {
  requireValid(
    whole(initialCount, 48),
    "Enter a valid initial infection count first.",
  );
  return {
    supply: { Blue: 24, Yellow: 24, Black: 24, Red: 24 },
    cityLimit: 3,
    regular: 1,
    epidemic: 3,
    initial: Array.from({ length: initialCount }, (_, i) =>
      initialCount === 9 ? 3 - Math.floor(i / 3) : 1,
    ),
  };
}
export function resizeCubeSettings(
  settings: CubeSettings | undefined,
  count: number,
): CubeSettings | undefined {
  if (!settings || !whole(count, 48) || settings.initial.length === count)
    return settings;
  // Setup may change the number of draws, not the configured amounts. Keep
  // the saved prefix, and use the default amount for additional positions.
  const defaults = defaultCubeSettings(count).initial;
  return {
    ...settings,
    initial: defaults.map((amount, i) => settings.initial[i] ?? amount),
  };
}
export function validateCubeSettings(settings: CubeSettings, count: number) {
  requireValid(
    settings &&
      settings.supply &&
      CUBE_COLORS.every((c) => whole(settings.supply[c])),
    "Enter a nonnegative cube supply for every color.",
  );
  requireValid(
    whole(settings.cityLimit) &&
      settings.cityLimit > 0 &&
      whole(settings.regular) &&
      whole(settings.epidemic),
    "Enter valid cube placement amounts and city limit.",
  );
  requireValid(
    Array.isArray(settings.initial) &&
      settings.initial.length === count &&
      settings.initial.every((n) => whole(n)),
    "Enter a placement amount for every initial infection card.",
  );
}
export function newCubeTracker(): CubeTracker {
  return { cities: {}, placements: [], lastBatchStart: 0, needsReview: false };
}
export function cubeCount(g: Game, city: string, color: Color): number {
  return g.cubes?.cities[city]?.[color] ?? 0;
}
export function usedCubes(g: Game, color: Color): number {
  return Object.values(g.cubes?.cities ?? {}).reduce(
    (sum, counts) => sum + (counts[color] ?? 0),
    0,
  );
}
export function remainingCubes(g: Game, color: Color): number | undefined {
  return g.config.cubeSettings && g.cubes
    ? g.config.cubeSettings.supply[color] - usedCubes(g, color)
    : undefined;
}
export function reliableCubes(g: Game): boolean {
  return !!g.cubes && !g.cubes.needsReview;
}
export function assertCubeReady(g: Game) {
  requireValid(
    !g.cubes?.needsReview,
    "Reconcile the physical board in Cubes before continuing infection draws or advancing the turn.",
  );
}
export function setCubeCount(
  g: Game,
  city: string,
  color: Color,
  value: number,
) {
  const board = g.cubes,
    settings = g.config.cubeSettings;
  requireValid(board && settings, "Cube tracking is disabled.");
  requireValid(
    g.config.cities.some((c) => c.id === city) && CUBE_COLORS.includes(color),
    "Choose a valid city and cube color.",
  );
  requireValid(
    whole(value) && value <= settings.cityLimit,
    "Cube count exceeds the configured city limit.",
  );
  requireValid(
    value - cubeCount(g, city, color) <= (remainingCubes(g, color) ?? 0),
    "Not enough cubes of that color in the configured supply.",
  );
  const counts = { ...(board.cities[city] ?? {}) };
  if (value) counts[color] = value;
  else delete counts[color];
  if (Object.keys(counts).length) board.cities[city] = counts;
  else delete board.cities[city];
}
export function changeCubeCount(
  g: Game,
  city: string,
  color: Color,
  delta: number,
) {
  setCubeCount(g, city, color, cubeCount(g, city, color) + delta);
}

// Direct, unambiguous placements only. Do not guess spread, shortages, or any
// other physical board effects. Once a batch needs review, later cards are
// observed but their placements are left to the physical board reconciliation.
export function recordCubePlacement(
  g: Game,
  id: string,
  kind: CubePlacement["kind"],
) {
  const board = g.cubes,
    settings = g.config.cubeSettings;
  if (!board || !settings) return;
  const city = g.config.cities.find((c) => c.id === id);
  requireValid(city, "Unknown infection city.");
  const requested =
    kind === "initial"
      ? settings.initial[g.initialDrawn]
      : kind === "regular"
        ? settings.regular
        : settings.epidemic;
  requireValid(whole(requested), "Invalid cube placement amount.");
  let result: CubePlacement["result"] = "placed";
  if (board.needsReview) result = "deferred";
  else if (cubeCount(g, id, city.color) + requested > settings.cityLimit)
    result = "limit";
  else if (requested > (remainingCubes(g, city.color) ?? 0)) result = "supply";
  if (result === "placed" && requested)
    changeCubeCount(g, id, city.color, requested);
  if (result !== "placed") board.needsReview = true;
  board.placements.push({
    city: id,
    color: city.color,
    kind,
    requested,
    placed: result === "placed" ? requested : 0,
    result,
  });
}
export function confirmCubeReconciliation(g: Game) {
  requireValid(g.cubes?.needsReview, "No board reconciliation is pending.");
  g.cubes.needsReview = false;
}
export function validateCubeTracker(g: Game) {
  const board = g.cubes,
    settings = g.config.cubeSettings;
  requireValid(
    !!board === !!settings,
    "Cube tracking settings and board state disagree.",
  );
  if (!board || !settings) return;
  validateCubeSettings(settings, g.config.initialInfections);
  requireValid(
    board.cities &&
      typeof board.cities === "object" &&
      !Array.isArray(board.cities) &&
      typeof board.needsReview === "boolean" &&
      Array.isArray(board.placements),
    "Invalid saved cube tracker.",
  );
  for (const [id, counts] of Object.entries(board.cities)) {
    requireValid(
      g.config.cities.some((c) => c.id === id) &&
        counts &&
        typeof counts === "object" &&
        !Array.isArray(counts),
      "Invalid saved cube city.",
    );
    for (const [color, count] of Object.entries(counts))
      requireValid(
        CUBE_COLORS.includes(color as Color) &&
          whole(count) &&
          count <= settings.cityLimit,
        "Invalid saved cube count.",
      );
  }
  requireValid(
    CUBE_COLORS.every((c) => usedCubes(g, c) <= settings.supply[c]),
    "Saved board exceeds the cube supply.",
  );
  requireValid(
    whole(board.lastBatchStart, board.placements.length),
    "Invalid placement batch.",
  );
  for (const p of board.placements) {
    requireValid(
      p &&
        g.config.cities.some((c) => c.id === p.city && c.color === p.color) &&
        ["initial", "regular", "epidemic"].includes(p.kind) &&
        whole(p.requested) &&
        whole(p.placed) &&
        ["placed", "limit", "supply", "deferred"].includes(p.result) &&
        p.placed === (p.result === "placed" ? p.requested : 0),
      "Invalid saved cube placement.",
    );
  }
}
