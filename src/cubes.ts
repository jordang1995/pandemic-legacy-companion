// Observed board counts and placement instructions, independent of deck order.
import type { Color, Game, City } from "./engine";
import * as R from "./boardState";
import {
  neighbors,
  validateConnections,
  cityNameKey,
  connectionPair,
  type CityConnection,
} from "./connections";

export const CUBE_COLORS = ["Blue", "Yellow", "Black", "Red"] as const;
export type CubeSettings = {
  supply: Record<Color, number>;
  cityLimit: number;
  regular: number;
  epidemic: number;
  initial: number[];
  autoOutbreaks?: boolean;
};
export type CubeResolutionStep =
  | { kind: "place"; city: string; amount: number; before?: number; after?: number }
  | { kind: "outbreak"; city: string; panicBefore?: number; panicAfter?: number; panicUnknown?: true };
export type CubePlacement = {
  city: string;
  color: Color;
  kind: "initial" | "regular" | "epidemic";
  requested: number;
  placed: number;
  result: "placed" | "outbreak" | "limit" | "supply" | "deferred" | "prevented";
  steps?: CubeResolutionStep[];
  shortageCity?: string;
  before?: number;
  after?: number;
  supplyFailure?: true;
};
export type CubeTracker = {
  cities: Record<string, Partial<Record<Color, number>>>;
  placements: CubePlacement[];
  lastBatchStart: number;
  needsReview: boolean;
  // Older active saves have no recorded physical outbreak marker.
  outbreaks?: number;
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
    autoOutbreaks: true,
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
    settings.autoOutbreaks === undefined ||
      typeof settings.autoOutbreaks === "boolean",
    "Invalid automatic outbreak setting.",
  );
  requireValid(
    Array.isArray(settings.initial) &&
      settings.initial.length === count &&
      settings.initial.every((n) => whole(n)),
    "Enter a placement amount for every initial infection card.",
  );
}
export function newCubeTracker(): CubeTracker {
  return {
    cities: {},
    placements: [],
    lastBatchStart: 0,
    needsReview: false,
    outbreaks: 0,
  };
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
  requireValid(!value || g.boardState?.diseases[color]!=="eradicated","Correct the disease marker before adding cubes of an eradicated color.");
  const counts = { ...(board.cities[city] ?? {}) };
  if (value) counts[color] = value;
  else delete counts[color];
  if (Object.keys(counts).length) board.cities[city] = counts;
  else delete board.cities[city];
  R.updateEradication(g);
}
export function changeCubeCount(
  g: Game,
  city: string,
  color: Color,
  delta: number,
) {
  setCubeCount(g, city, color, cubeCount(g, city, color) + delta);
}

/** An incomplete graph must not silently omit spread. Every city needs a
 * recorded neighbor. This does not prove the reference matches the physical board. */
export function completeConnectionReference(
  cities: readonly City[],
  connections?: readonly CityConnection[],
): boolean {
  return (
    !!connections?.length &&
    cities.every((city) => neighbors(connections, city.id).length > 0)
  );
}
export function automaticOutbreaks(g: Game): boolean {
  return (
    !!g.cubes &&
    !!g.config.cubeSettings &&
    g.config.cubeSettings.autoOutbreaks !== false &&
    completeConnectionReference(g.config.cities, g.config.connections)
  );
}

/** Convert saved configuration links by name, not positional ID. Only adopt
 * if the active board has the same named city catalogue. */
export function connectionsForGame(
  g: Game,
  cities: readonly City[],
  connections?: readonly CityConnection[],
): CityConnection[] | undefined {
  if (!connections || cities.length !== g.config.cities.length) return;
  const target = new Map(
    g.config.cities.map((c) => [cityNameKey(c.name), c.id]),
  );
  const remap = new Map(
    cities.map((c) => [c.id, target.get(cityNameKey(c.name))]),
  );
  if (
    [...remap.values()].some((id) => id === undefined) ||
    new Set(remap.values()).size !== target.size
  )
    return;
  const converted = connections.map(([a, b]) =>
    connectionPair(remap.get(a)!, remap.get(b)!),
  );
  validateConnections(g.config.cities, converted);
  return completeConnectionReference(g.config.cities, converted)
    ? converted
    : undefined;
}
export function adoptConnections(g: Game, connections: CityConnection[]) {
  requireValid(g.cubes && g.config.cubeSettings, "Cube tracking is disabled.");
  requireValid(
    !g.cubes.needsReview,
    "Finish reconciliation before changing the connection reference.",
  );
  validateConnections(g.config.cities, connections);
  requireValid(
    completeConnectionReference(g.config.cities, connections),
    "A complete connection reference is needed.",
  );
  g.config.connections = structuredClone(connections);
  g.config.cubeSettings.autoOutbreaks = true;
}
export function setOutbreakCount(g: Game, count: number) {
  requireValid(
    g.cubes && Number.isSafeInteger(count) && count >= 0,
    "Enter a nonnegative outbreak marker count.",
  );
  g.cubes.outbreaks = count;
}
export function outbreakCount(g: Game): number | undefined {
  return reliableCubes(g) ? g.cubes?.outbreaks : undefined;
}

/** Project one overflow event on a copy of the physical cube counts. A city
 * can spread at most once per source infection, even through a cyclic graph.
 * Every propagated placement uses the source color, regardless of city label.
 * If there is insufficient supply, discard this whole projection and reconcile
 * the observed physical outcome instead of committing fictitious cubes.
 */
function projectOverflow(
  g: Game,
  source: string,
  color: Color,
  requested: number,
) {
  const settings = g.config.cubeSettings!;
  const cities = structuredClone(g.cubes!.cities);
  const steps: CubeResolutionStep[] = [];
  const outbroken = new Set<string>();
  let supply = remainingCubes(g, color) ?? 0;
  let shortageCity: string | undefined;
  const neighborsByCity = new Map(
    g.config.cities.map((city) => [
      city.id,
      neighbors(g.config.connections, city.id).sort((a, b) =>
        a.localeCompare(b),
      ),
    ]),
  );
  function apply(city: string, amount: number) {
    if (shortageCity !== undefined || outbroken.has(city)) return;
    const existing = cities[city]?.[color] ?? 0;
    const placed = Math.min(settings.cityLimit - existing, amount);
    if (placed > supply) {
      shortageCity = city;
      return;
    }
    if (placed > 0) {
      cities[city] = { ...cities[city], [color]: existing + placed };
      steps.push({ kind: "place", city, amount: placed, before: existing, after: existing + placed });
      supply -= placed;
    }
    if (amount > placed) {
      outbroken.add(city);
      steps.push({ kind: "outbreak", city });
      for (const next of neighborsByCity.get(city) ?? []) apply(next, 1);
    }
  }
  apply(source, requested);
  if (shortageCity !== undefined) return { shortageCity } as const;
  return {
    cities,
    steps,
    outbreaks: outbroken.size,
    placed:
      steps[0]?.kind === "place" && steps[0].city === source
        ? steps[0].amount
        : 0,
  } as const;
}

// Direct and propagated placements use only revealed cards and the tracked
// board. Once a batch needs review, later cards are observed but not applied.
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
  const placement: CubePlacement = {
    city: id,
    color: city.color,
    kind,
    requested,
    placed: 0,
    result: "placed",
  };
  const before = cubeCount(g, id, city.color);
  if (board.needsReview) placement.result = "deferred";
  else if (g.boardState?.diseases[city.color]==="eradicated") placement.result="prevented";
  else if (cubeCount(g, id, city.color) + requested > settings.cityLimit) {
    if (!automaticOutbreaks(g)) placement.result = "limit";
    else {
      const projection = projectOverflow(g, id, city.color, requested);
      if ("shortageCity" in projection) {
        placement.result = "supply";
        placement.shortageCity = projection.shortageCity;
      } else {
        board.cities = projection.cities;
        placement.result = "outbreak";
        placement.placed = projection.placed;
        placement.steps = projection.steps.map(step => step.kind==="outbreak" && kind!=="initial" ? {...step,...R.recordOutbreakPanic(g,step.city)} : step);
        if (board.outbreaks !== undefined)
          board.outbreaks += projection.outbreaks;
      }
    }
  } else if (requested > (remainingCubes(g, city.color) ?? 0))
    placement.result = "supply";
  else if (requested) {
    changeCubeCount(g, id, city.color, requested);
    placement.placed = requested;
  }
  if (placement.result === "placed" || placement.result === "outbreak") {
    placement.before = before;
    placement.after = cubeCount(g, id, city.color);
  }
  if (placement.result === "supply") placement.supplyFailure = true;
  if (placement.result !== "placed" && placement.result !== "outbreak" && placement.result !== "prevented")
    board.needsReview = true;
  board.placements.push(placement);
}
export function confirmCubeReconciliation(g: Game) {
  requireValid(g.cubes?.needsReview, "No board reconciliation is pending.");
  g.cubes.needsReview = false;
  R.updateEradication(g);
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
        ["placed", "outbreak", "limit", "supply", "deferred", "prevented"].includes(
          p.result,
        ) &&
        (p.result === "outbreak"
          ? p.placed <= p.requested && p.placed <= settings.cityLimit
          : p.placed === (p.result === "placed" ? p.requested : 0)) &&
        (p.shortageCity === undefined ||
          (p.result === "supply" &&
            g.config.cities.some((city) => city.id === p.shortageCity))),
      "Invalid saved cube placement.",
    );
  }
}
