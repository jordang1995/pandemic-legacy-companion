import type { City } from "./engine";

/** One undirected connection between two city IDs. */
export type CityConnection = [string, string];

export const cityNameKey = (name: string) =>
  name.trim().normalize("NFC").toLowerCase();

export function connectionPair(a: string, b: string): CityConnection {
  return a < b ? [a, b] : [b, a];
}
const pairKey = (a: string, b: string) => JSON.stringify(connectionPair(a, b));

/** Treat reversed endpoints as the same link; allow an intentionally empty graph. */
export function validateConnections(cities: City[], value: unknown): void {
  if (!Array.isArray(value)) throw new Error("Invalid city connections.");
  const ids = new Set(cities.map((city) => city.id));
  const seen = new Set<string>();
  for (const pair of value) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every((id) => typeof id === "string" && ids.has(id))
    )
      throw new Error("Every connection must reference two known cities.");
    const [a, b] = pair;
    if (a === b) throw new Error("A city cannot connect to itself.");
    const key = pairKey(a, b);
    if (seen.has(key)) throw new Error("Duplicate city connection.");
    seen.add(key);
  }
}

export function neighbors(
  connections: readonly CityConnection[] | undefined,
  id: string,
): string[] {
  return (connections ?? []).flatMap(([a, b]) =>
    a === id ? [b] : b === id ? [a] : [],
  );
}

export function toggleConnection(
  connections: readonly CityConnection[],
  a: string,
  b: string,
): CityConnection[] {
  if (a === b) return [...connections];
  const key = pairKey(a, b);
  if (connections.some(([x, y]) => pairKey(x, y) === key))
    return connections.filter(([x, y]) => pairKey(x, y) !== key);
  return [...connections, connectionPair(a, b)];
}

/** Keep existing IDs when a catalogue is reordered or city colors change.
 * Never silently retarget a route to a replacement city in the same position.
 */
export function stableCatalogueIds(
  previous: readonly City[],
  next: readonly Pick<City, "name" | "color">[],
): City[] {
  const byName = new Map(
    previous.map((city) => [cityNameKey(city.name), city.id]),
  );
  const reserved = new Set(previous.map((city) => city.id));
  const used = new Set<string>();
  return next.map((city) => {
    const key = cityNameKey(city.name);
    let id = byName.get(key);
    if (!id || used.has(id)) {
      id = "city-custom-" + encodeURIComponent(key);
      while (reserved.has(id) || used.has(id)) id = "_" + id;
    }
    used.add(id);
    return { ...city, id };
  });
}
