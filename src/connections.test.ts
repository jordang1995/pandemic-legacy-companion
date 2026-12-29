import { describe, expect, it } from "vitest";
import {
  configurationFromGame,
  newGameConfig,
  restoreConfiguration,
  validateConfiguration,
} from "./configuration";
import { graphDefaults } from "./connectionCatalogue";
import {
  neighbors,
  stableCatalogueIds,
  toggleConnection,
  validateConnections,
} from "./connections";
import * as E from "./engine";

describe("informational city connections", () => {
  it("matches all published node degrees, without duplicates, and connects every city", () => {
    const config = configurationFromGame();
    const edges = config.connections!;
    expect(edges).toHaveLength(93);
    validateConnections(config.cities, edges);
    const degree = [
      3, 5, 4, 4, 5, 3, 3, 4, 5, 4, 3, 4, 5, 2, 2, 4, 3, 3, 3, 4, 5, 4, 1, 4, 4,
      5, 5, 5, 5, 6, 5, 4, 3, 3, 3, 4, 5, 2, 4, 6, 4, 5, 2, 3, 5, 3, 4, 4,
    ];
    expect(
      config.cities.map((city) => neighbors(edges, city.id).length),
    ).toEqual(degree);
    const seen = new Set([config.cities[0].id]);
    const queue = [...seen];
    while (queue.length)
      for (const id of neighbors(edges, queue.shift()!)) {
        if (!seen.has(id)) {
          seen.add(id);
          queue.push(id);
        }
      }
    expect(seen.size).toBe(48);
    const id = (name: string) =>
      config.cities.find((city) => city.name === name)!.id;
    expect(neighbors(edges, id("San Francisco"))).toContain(id("Tokyo"));
    expect(neighbors(edges, id("Tokyo"))).toContain(id("San Francisco"));
    expect(neighbors(edges, id("Bangkok"))).toContain(id("Ho Chi Minh City"));
  });
  it("rejects invalid IDs, duplicates, and loops; toggles an undirected connection once", () => {
    const config = configurationFromGame();
    const [a, b] = config.connections![0];
    expect(() => validateConnections(config.cities, [[a, a]])).toThrow(
      /itself/,
    );
    expect(() => validateConnections(config.cities, [[a, "unknown"]])).toThrow(
      /known cities/,
    );
    expect(() =>
      validateConnections(config.cities, [
        [a, b],
        [b, a],
      ]),
    ).toThrow(/Duplicate/);
    expect(
      neighbors(toggleConnection(config.connections!, b, a), a),
    ).not.toContain(b);
    expect(neighbors(toggleConnection([], b, a), a)).toEqual([b]);
  });
  it("migrates old matching catalogues, retains explicit empty or edited graphs, and never guesses custom connections", () => {
    const standard = configurationFromGame();
    const legacy = { ...standard, connections: undefined };
    expect(restoreConfiguration(JSON.stringify(legacy)).connections).toEqual(
      standard.connections,
    );
    expect(
      restoreConfiguration(JSON.stringify({ ...legacy, connections: [] }))
        .connections,
    ).toEqual([]);
    const custom = {
      ...legacy,
      cities: legacy.cities.map((city, i) =>
        i === 0 ? { ...city, name: "Custom City" } : city,
      ),
    };
    expect(graphDefaults(custom.cities)).toBeUndefined();
    expect(restoreConfiguration(JSON.stringify(custom)).connections).toEqual(
      [],
    );
    const game = E.fresh(newGameConfig(standard));
    const changed = validateConfiguration({ ...standard, connections: [] });
    expect(game.game.config.connections).toHaveLength(93);
    expect(newGameConfig(changed).connections).toEqual([]);
    expect(E.restore(JSON.stringify(game))).toEqual(game);
  });
  it("preserves identity on reordering and does not retarget links if a city is replaced", () => {
    const config = configurationFromGame();
    const original = config.cities[0];
    const reordered = stableCatalogueIds(
      config.cities,
      [...config.cities].reverse(),
    );
    expect(reordered.at(-1)?.id).toBe(original.id);
    expect(graphDefaults(reordered)).toEqual(config.connections);
    const renamed = stableCatalogueIds(
      config.cities,
      config.cities.map((city, i) =>
        i === 0 ? { ...city, name: "New city" } : city,
      ),
    );
    expect(renamed[0].id).not.toBe(original.id);
    expect(graphDefaults(renamed)).toBeUndefined();
    expect(() => validateConnections(renamed, config.connections)).toThrow(
      /known cities/,
    );
  });
});
