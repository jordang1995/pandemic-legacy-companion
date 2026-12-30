import { describe, expect, it } from "vitest";
import * as E from "./engine";
import * as B from "./cubes";
import * as C from "./campaign";
import * as R from "./boardState";
import { configurationFromGame, newGameConfig } from "./configuration";
import { decodeSave } from "./saveHistory";

function setup() {
  const config = configurationFromGame();
  const campaign = C.activeCampaign(C.createCampaign(C.freshCampaigns(), "Test", config))!;
  let save = E.fresh(newGameConfig(C.campaignConfiguration(config, campaign)));
  C.linkGame(save.game, campaign);
  save = E.commit(save, "Initial infections", E.drawDigitalInitialInfections);
  save = E.commit(save, "Starting hands", E.dealDigitalStartingHands);
  save = E.commit(save, "Start game", E.finishSetup);
  return save;
}
const legacy = (save: E.Save) => E.restore(JSON.stringify(save));

describe("compact persisted undo history", () => {
  it("preserves every state including deck order, randomness, campaign linkage and setup metadata", () => {
    let save = setup();
    save = E.commit(save, "Draw cards", g => E.drawDigitalPlayerCards(g, g.guide!.player));
    const raw = E.serializeSave(save);
    expect(JSON.parse(raw).version).toBe(2);
    const restored = E.restore(raw);
    expect(restored).toEqual(legacy(save));
    for (let i = 0; i < save.history.length; i++)
      expect(E.rewind(restored, i)).toEqual(E.rewind(legacy(save), i));
    // Restored snapshots are independent, not aliases of the current game.
    restored.game.hands[0].length = 0;
    expect(restored.history[2].game.hands[0]).toEqual(save.history[2].game.hands[0]);
  });

  it("handles cached serialization after undo, branching, and a new game", () => {
    let save = setup();
    const serialize = E.createSaveSerializer();
    for (let i = 0; i < 8; i++) {
      save = E.commit(save, "Panic " + i, g => R.setPanic(g, g.config.cities[0].id, i % 6));
      expect(E.restore(serialize(save))).toEqual(legacy(save));
    }
    save = E.rewind(save, 5);
    save = E.commit(save, "Different branch", g => R.setPanic(g, g.config.cities[1].id, 4));
    expect(E.restore(serialize(save))).toEqual(legacy(save));
    const fresh = setup();
    expect(E.restore(serialize(fresh))).toEqual(legacy(fresh));
  });

  it("retains 500 actions within a small fraction of the old storage size", () => {
    let save = setup();
    const initial = save.game.cubes!.cities;
    const city = save.game.config.cities.find(c => !initial[c.id])!;
    for (let i = 0; i < 500; i++)
      save = E.commit(save, "Cube correction " + i, g => B.setCubeCount(g, city.id, city.color, (i + 1) % 2));
    const full = JSON.stringify(save), compact = E.serializeSave(save);
    console.info("500 corrections: full vs compact bytes", full.length, compact.length);
    expect(compact.length).toBeLessThan(full.length * 0.05);
    const restored = E.restore(compact);
    expect(restored.history).toHaveLength(503);
    expect(restored).toEqual(legacy(save));
  });

  it("rejects malformed deltas and invalid reconstructed historical games", () => {
    const save = setup();
    const raw = JSON.parse(E.serializeSave(save));
    for (const delta of [
      ["unknown"], ["a", 1, []], ["o", [["missing", ["o", [], []]]], []],
      ["o", [], ["missing"]], ["v", { invalid: true }],
    ]) {
      const bad = structuredClone(raw);
      bad.history.at(-1).delta = delta;
      expect(() => E.restore(JSON.stringify(bad))).toThrow();
    }
    const bad = structuredClone(raw);
    bad.history.at(-1).delta = ["o", [["hands", ["a", 999999999, []]]], []];
    expect(() => decodeSave(JSON.stringify(bad))).toThrow(/Invalid compact/);
  });
});
