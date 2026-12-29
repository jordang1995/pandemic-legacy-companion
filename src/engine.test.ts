import { describe, it, expect, vi } from "vitest";
import * as E from "./engine";

export function fixture(players = 2, funding = 4, initial = 0): E.Config {
  return {
    cities: Array.from({ length: 48 }, (_, i) => ({
      id: "c" + i,
      name: "Test City " + i,
      color: E.COLORS[Math.floor(i / 12)],
    })),
    events: Array.from({ length: funding }, (_, i) => ({
      id: "e" + i,
      name: "Test Event " + i,
    })),
    players: Array.from({ length: players }, (_, i) => "P" + (i + 1)),
    handSize: { 2: 4, 3: 3, 4: 2 }[players]!,
    initialInfections: initial,
    rates: [2, 2, 2, 3, 3, 4],
  };
}
function ready(players = 2, funding = 4, initial = 0) {
  const g = E.init(fixture(players, funding, initial));
  for (let i = 0; i < players; i++)
    for (let j = 0; j < g.config.handSize; j++)
      E.setupHand(g, i, g.playerDeck[0]);
  for (let j = 0; j < initial; j++) E.drawInfection(g, "c" + j);
  E.finishSetup(g);
  E.check(g);
  return g;
}
function regular(g: E.Game) {
  E.drawPlayer(g, 0, g.playerDeck[0]);
}
describe("setup and player distribution", () => {
  it("initial infection and player probabilities are exact", () => {
    const g = ready(2, 4, 9);
    expect(E.infectionProbability(g, "c0", 1)).toBe(0);
    expect(E.infectionProbability(g, "c9", 1)).toBeCloseTo(1 / 39);
    expect(E.infectionProbability(g, "c9", 2)).toBeCloseTo(2 / 39);
    expect(g.piles.map((p) => p.remaining)).toEqual([10, 10, 10, 10, 9]);
    expect(E.epidemicProbability(g)).toBeCloseTo(2 / 10);
    expect(E.playerTargetProbability(g, ["c10"])).toBeCloseTo((2 - 0.2) / 44);
    expect(E.playerTargetProbability(g, ["e0"])).toBeCloseTo((2 - 0.2) / 44);
    expect(E.playerTargetProbability(g, ["c0"])).toBe(0);
  });
  it.each([2, 3, 4])(
    "uses correct sizes across funding levels for %i players",
    (players) => {
      for (let f = 0; f <= 10; f++) {
        const g = ready(players, f),
          n = 48 + f - g.config.handSize * players;
        expect(E.playerCount(g)).toBe(n + 5);
        expect(
          g.piles.every(
            (p, i) =>
              p.epidemic && (!i || p.remaining <= g.piles[i - 1].remaining),
          ),
        ).toBe(true);
        expect(g.piles[0].remaining - g.piles[4].remaining).toBeLessThanOrEqual(
          1,
        );
      }
    },
  );
  it("supports forced epidemic, boundary crossings, and consecutive observed epidemics", () => {
    const g = ready();
    for (let i = 0; i < 9; i++) regular(g);
    expect(E.canDrawRegular(g)).toBe(false);
    expect(E.epidemicProbability(g, 1)).toBe(1);
    expect(E.epidemicDistribution(g.piles, 2)[2]).toBeCloseTo(1 / 10);
    expect(E.epidemicProbability(g, 2)).toBe(1);
    expect(E.playerTargetProbability(g, [g.playerDeck[0]], 2)).toBeCloseTo(
      0.9 / g.playerDeck.length,
    );
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(g.pending).toBe(2);
    expect(E.epidemicProbability(g)).toBe(0);
    E.resolveEpidemic(g, "c47");
    E.resolveEpidemic(g, "c46");
    expect(g.rateIndex).toBe(2);
    expect(g.pending).toBe(0);
    E.check(g);
    expect(g.layers.map((l) => l.cards.length)).toEqual([1, 1, 46]);
  });
  it("crossing a pile with already observed epidemic conditions the next probability", () => {
    const g = ready();
    E.drawPlayer(g, 0, E.EPIDEMIC);
    for (let i = 0; i < 8; i++) regular(g);
    expect(E.epidemicProbability(g, 1)).toBe(0);
    expect(E.epidemicProbability(g, 2)).toBeCloseTo(1 / 10);
    expect(E.playerTargetProbability(g, [g.playerDeck[0]], 2)).toBeCloseTo(
      1.9 / g.playerDeck.length,
    );
    expect(() => {
      E.drawPlayer(g, 0, E.EPIDEMIC);
    }).toThrow();
  });
  it("enumerates two-pile combinations and hypergeometric target probability independently", () => {
    // Complete enumeration of all distinct allocations with two unknown epidemic
    // positions, four distinct normal cards, group sizes 3+3.
    const piles = [
      { remaining: 3, epidemic: true },
      { remaining: 3, epidemic: true },
    ];
    const perm = (a: string[]): string[][] =>
      a.length === 0
        ? [[]]
        : a.flatMap((v, i) =>
            perm(a.filter((_, j) => j !== i)).map((t) => [v, ...t]),
          );
    const decks = perm(["A", "B", "C", "D", "X", "Y"]).filter(
      (d) => d.slice(0, 3).includes("X") && d.slice(3).includes("Y"),
    );
    for (let k = 1; k <= 6; k++) {
      const dist = E.epidemicDistribution(piles, k);
      for (let e = 0; e < dist.length; e++)
        expect(dist[e]).toBeCloseTo(
          decks.filter(
            (d) =>
              d.slice(0, k).filter((x) => x === "X" || x === "Y").length === e,
          ).length / decks.length,
        );
      const g = { ...ready(), piles, playerDeck: ["A", "B", "C", "D"] };
      expect(E.playerTargetProbability(g, ["A", "B"], k)).toBeCloseTo(
        decks.filter((d) => d.slice(0, k).some((x) => x === "A" || x === "B"))
          .length / decks.length,
      );
    }
  });
  it("handles empty deck and 100% target boundary", () => {
    const g = ready();
    g.piles = [{ remaining: 0, epidemic: false }];
    g.playerDeck = [];
    expect(E.epidemicProbability(g)).toBe(0);
    expect(E.playerTargetProbability(g, ["c1"])).toBe(0);
    g.piles = [{ remaining: 1, epidemic: false }];
    g.playerDeck = ["c1"];
    expect(E.playerTargetProbability(g, ["c1"])).toBe(1);
  });
});
describe("infection layers and effects", () => {
  it("preserves unexhausted layers and handles full phase crossing multiple layers", () => {
    const g = ready(2, 4, 3);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c47");
    E.drawInfection(g, "c0");
    for (let i = 0; i < 9; i++) regular(g);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c46");
    expect(g.layers.map((l) => l.cards.length)).toEqual([2, 3, 43]);
    expect(E.infectionProbability(g, "c0", 1)).toBe(0.5);
    expect(E.infectionProbability(g, "c1", 2)).toBe(0);
    expect(E.infectionProbability(g, "c1", 3)).toBeCloseTo(1 / 3);
    expect(E.infectionProbability(g, "c3", 6)).toBeCloseTo(1 / 43);
    expect(E.infectionProbability(g, "c3", 48)).toBe(1);
    expect(() => E.drawInfection(g, "c3")).toThrow();
    E.check(g);
  });
  it("reveals top order across groups and preserves remaining unknown layers", () => {
    const g = ready(2, 0, 2);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c47");
    E.revealTop(g, ["c1", "c0", "c47", "c5"], ["c5", "c0", "c47", "c1"]);
    expect(E.edgeCards(g, "top")).toEqual(["c5"]);
    expect(E.infectionProbability(g, "c5", 1)).toBe(1);
    expect(E.infectionProbability(g, "c0", 1)).toBe(0);
    expect(E.infectionProbability(g, "c0", 2)).toBe(1);
    expect(E.infectionProbability(g, "c2", 5)).toBeCloseTo(1 / 44);
    E.drawInfection(g, "c5");
    expect(E.edgeCards(g, "top")).toEqual(["c0"]);
    E.removeInfectionDiscard(g, "c5");
    expect(E.infectionProbability(g, "c5", 48)).toBe(0);
    E.check(g);
  });
  it("rejects illegal revealed order without altering saved game", () => {
    const g = ready(2, 0, 2);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c47");
    const save: E.Save = { version: 1, game: g, history: [] };
    const before = JSON.stringify(save);
    expect(() =>
      E.commit(save, "Bad reveal", (x) =>
        E.revealTop(x, ["c1", "c4"], ["c4", "c1"]),
      ),
    ).toThrow();
    expect(JSON.stringify(save)).toBe(before);
  });
  it("handles empty discard, singleton layers, and skipped phase", () => {
    const g = ready(2, 0, 0);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c47");
    expect(g.layers[0].cards).toEqual(["c47"]);
    expect(E.infectionProbability(g, "c47", 1)).toBe(1);
    E.setSkip(g);
    expect(() => E.drawInfection(g, "c47")).toThrow();
    E.acknowledgeSkip(g);
    E.drawInfection(g, "c47");
    expect(g.infectionDiscard).toEqual(["c47"]);
    E.check(g);
  });
  it("can pause before intensify and handle a discard emptied by an observed effect", () => {
    const g = ready(2, 0, 0);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.recordEpidemicBottom(g, "c47");
    expect(g.intensifying).toBe(true);
    expect(g.rateIndex).toBe(1);
    E.check(g);
    E.removeInfectionDiscard(g, "c47");
    E.intensify(g);
    expect(g.layers.map((l) => l.cards.length)).toEqual([47]);
    expect(g.pending).toBe(0);
    expect(g.infectionRemoved).toEqual(["c47"]);
    E.check(g);
  });
  it("removes discarded infections permanently even after intensify", () => {
    const g = ready(2, 0, 2);
    E.removeInfectionDiscard(g, "c0");
    E.drawPlayer(g, 0, E.EPIDEMIC);
    E.resolveEpidemic(g, "c47");
    expect(g.layers[0].cards).toEqual(["c1", "c47"]);
    expect(g.infectionRemoved).toEqual(["c0"]);
    E.check(g);
  });
});
describe("manual ownership and correction", () => {
  it("moves, discards, retrieves, and removes individual player cards", () => {
    const g = ready();
    E.moveHand(g, 0, "c0", 1);
    expect(g.hands[1]).toContain("c0");
    E.moveHand(g, 1, "c0", "discard");
    expect(g.playerDiscard).toContain("c0");
    E.recoverDiscard(g, "c0", 0);
    expect(g.hands[0]).toContain("c0");
    E.moveHand(g, 0, "c0", "removed");
    expect(g.playerRemoved).toContain("c0");
    E.check(g);
  });
  it("undo restores epidemic, bottom card, layers, rate, hands, and probabilities", () => {
    const original: E.Save = { version: 1, game: ready(), history: [] };
    const first = E.commit(original, "epidemic", (g) =>
      E.drawPlayer(g, 0, E.EPIDEMIC),
    );
    const second = E.commit(first, "intensify", (g) =>
      E.resolveEpidemic(g, "c47"),
    );
    const third = E.commit(second, "draw", (g) => E.drawPlayer(g, 1, "c9"));
    expect(E.rewind(third, 2)).toEqual(second);
    expect(E.rewind(third, 1)).toEqual(first);
    expect(E.rewind(third, 0)).toEqual(original);
    expect(E.epidemicProbability(E.rewind(third, 0).game)).toBeCloseTo(
      E.epidemicProbability(original.game),
    );
  });
  it("roundtrips full save and history; rejects corrupt card state", () => {
    const original: E.Save = { version: 1, game: ready(), history: [] };
    const save = E.commit(original, "draw", (g) => E.drawPlayer(g, 0, "c11"));
    expect(E.restore(JSON.stringify(save))).toEqual(save);
    const bad = structuredClone(save);
    bad.game.playerDeck.push("c11");
    expect(() => E.restore(JSON.stringify(bad))).toThrow();
    expect(() => E.restore("bad json")).toThrow();
  });
  it("rejects duplicate city names and incomplete setup", () => {
    const c = fixture();
    c.cities[0].name = c.cities[1].name;
    expect(() => E.init(c)).toThrow();
    expect(() => E.finishSetup(E.init(fixture()))).toThrow();
  });
});

describe("guided setup", () => {
  it("requires every acknowledgement and complete observations before starting the selected player", () => {
    const g = E.init(fixture(2, 4, 1));
    expect(E.setupProgress(g).confirmed).toEqual([]);
    expect(() => E.confirmSetupStep(g, "initial-infections")).toThrow();
    expect(() => E.confirmSetupStep(g, "starting-hands")).toThrow();
    expect(() => E.confirmSetupStep(g, "epidemic-piles")).toThrow();
    expect(() => E.finishGuidedSetup(g)).toThrow();
    E.drawInfection(g, "c0");
    for (let i = 0; i < g.hands.length; i++)
      for (let j = 0; j < g.config.handSize; j++)
        E.setupHand(g, i, g.playerDeck[0]);
    expect(() => E.confirmSetupStep(g, "turn-order")).toThrow();
    E.setSetupTurnOrder(g, [0, 1]);
    for (const step of E.SETUP_STEPS) E.confirmSetupStep(g, step);
    expect(E.setupComplete(g)).toBe(true);
    expect(() => E.confirmSetupStep(g, "board")).toThrow();
    E.setSetupTurnOrder(g, [1, 0]);
    expect(E.setupComplete(g)).toBe(false);
    expect(() => E.finishGuidedSetup(g)).toThrow();
    E.confirmSetupStep(g, "turn-order");
    E.reopenSetupStep(g, "markers");
    expect(E.setupComplete(g)).toBe(false);
    E.confirmSetupStep(g, "markers");
    E.finishGuidedSetup(g);
    expect(g.guide).toMatchObject({ player: 1, phase: "actions", number: 1 });
    expect(g.setup).toBeUndefined();
    expect(g.piles).toEqual(E.makePiles(g.playerDeck.length));
    E.check(g);
  });
  it("uses a full explicit order, randomizes only player choices, and migrates prior first-player confirmations", () => {
    const g = E.init({ ...fixture(4, 2, 0), handSize: 0 });
    const before = structuredClone(g);
    expect(E.randomPlayerOrder(g, () => 0)).toEqual([1, 2, 3, 0]);
    expect(g).toEqual(before);
    expect(() => E.setSetupTurnOrder(g, [0, 0])).toThrow();
    E.setSetupTurnOrder(g, [2, 0, 3, 1]);
    for (const step of E.SETUP_STEPS) E.confirmSetupStep(g, step);
    E.finishGuidedSetup(g);
    expect(g.turnOrder).toEqual([2, 0, 3, 1]);
    for (const [current, next] of [
      [2, 0],
      [0, 3],
      [3, 1],
      [1, 2],
    ]) {
      expect(g.guide?.player).toBe(current);
      E.alignGuide(g, current, "complete", 2, 0, 7);
      E.nextGuidedPlayer(g);
      expect(g.guide?.player).toBe(next);
    }
    const legacy = E.init(fixture(3, 2, 0));
    Object.assign(legacy, {
      setup: { confirmed: ["board", "first-player"], firstPlayer: 1 },
    });
    const restored = E.restore(
      JSON.stringify({ version: 1, game: legacy, history: [] }),
    ).game;
    expect(restored.setup).toEqual({ confirmed: ["board"], order: [1] });
    expect(E.canConfirmSetup(restored, "turn-order")).toBe(false);
  });
  it("offers the default character roster and remembers additional names even when unavailable", () => {
    const g = E.init(fixture(2, 4, 0));
    expect(E.getAvailableCharacters(g)).toContain("Medic");
    const random = E.randomCharacterAssignments(g, () => 0);
    expect(new Set(random).size).toBe(2);
    E.setCharacterAssignments(g, ["Medic", "Researcher"]);
    expect(g.config.characters).toContain("Medic");
    E.setCharacterCatalogue(g, ["Researcher", "Scientist", "My revealed role"]);
    expect(g.characterAssignments).toEqual([null, "Researcher"]);
    E.setCharacterCatalogue(g, ["Researcher", "Scientist"]);
    expect(E.getKnownCharacters(g)).toContain("My revealed role");
    expect(E.randomCharacterAssignments(g)).not.toContain("Medic");
    E.setCharacterCatalogue(g, []);
    expect(E.getAvailableCharacters(g)).toEqual([]);
    expect(E.canConfirmSetup(g, "players")).toBe(true);
    E.check(g);
  });
  it("supports optional recorded roles, extra tasks and notes without changing deck observations", () => {
    const g = E.init(fixture(2, 2, 1));
    E.drawInfection(g, "c0");
    E.setSetupEvents(g, ["Custom event"], ["Custom event", "Other event"]);
    expect(g.playerDeck).toHaveLength(49);
    expect(g.infectionDiscard).toEqual(["c0"]);
    E.setCharacterCatalogue(g, ["Alpha", "Beta", "Gamma"]);
    expect(E.canConfirmSetup(g, "players")).toBe(false);
    expect(() => E.setCharacterAssignments(g, ["Alpha", "Alpha"])).toThrow();
    E.setCharacterAssignments(
      g,
      E.randomCharacterAssignments(g, () => 0),
    );
    expect(E.canConfirmSetup(g, "players")).toBe(true);
    E.setSpecialSetup(g, "Our rules", ["Extra task", "Another task"], 6);
    expect(E.canConfirmSetup(g, "special-rules")).toBe(false);
    E.toggleExtraSetupTask(g, 0);
    E.toggleExtraSetupTask(g, 1);
    expect(E.canConfirmSetup(g, "special-rules")).toBe(true);
    E.confirmSetupStep(g, "special-rules");
    E.setSpecialSetup(
      g,
      "Our updated rules",
      ["Another task", "Extra task", "New task"],
      6,
    );
    expect(g.setup?.extraConfirmed).toEqual([0, 1]);
    expect(E.canConfirmSetup(g, "special-rules")).toBe(false);
    E.setupHand(g, 0, g.playerDeck[0]);
    expect(() =>
      E.setSetupEvents(g, ["Other event"], ["Other event"]),
    ).toThrow();
    E.check(g);
  });
  it("restores an old partial setup without assuming physical confirmations and retains progress through undo", () => {
    const g = E.init(fixture(2, 4, 2));
    E.setupHand(g, 0, "c0");
    E.drawInfection(g, "c0");
    delete g.setup;
    const original = E.restore(
      JSON.stringify({ version: 1, game: g, history: [] }),
    );
    expect(original.game.setup).toEqual({ confirmed: [], order: [] });
    expect(original.game.hands[0]).toEqual(["c0"]);
    expect(original.game.infectionDiscard).toEqual(["c0"]);
    const after = E.commit(original, "Confirm board", (g) =>
      E.confirmSetupStep(g, "board"),
    );
    expect(E.restore(JSON.stringify(after)).game.setup?.confirmed).toEqual([
      "board",
    ]);
    const undone = E.rewind(after, 0);
    expect(undone.game.setup?.confirmed).toEqual([]);
    expect(undone.game.hands[0]).toEqual(["c0"]);
    expect(undone.game.infectionDiscard).toEqual(["c0"]);
  });
});

describe("guided observation flow", () => {
  it("guides two observed draws, checks the configured hand limit, tracks infections, then rotates players", () => {
    const g = ready(3, 4, 0);
    expect(g.guide).toMatchObject({
      player: 0,
      phase: "actions",
      drawn: 0,
      handLimit: 7,
    });
    E.setHandLimit(g, 4);
    E.beginPlayerDraw(g);
    regular(g);
    expect(g.guide).toMatchObject({ phase: "draw", drawn: 1 });
    regular(g);
    expect(g.guide).toMatchObject({ phase: "hand", drawn: 2 });
    expect(E.excessHands(g)).toEqual([0]);
    expect(() => E.beginInfection(g)).toThrow();
    E.moveHand(g, 0, g.hands[0][0], "discard");
    E.beginInfection(g);
    E.drawInfection(g, "c0");
    expect(g.guide).toMatchObject({ phase: "infection", infected: 1 });
    E.drawInfection(g, "c1");
    expect(g.guide?.phase).toBe("complete");
    E.nextGuidedPlayer(g);
    expect(g.guide).toMatchObject({
      player: 1,
      number: 2,
      phase: "actions",
      drawn: 0,
      infected: 0,
      handLimit: 4,
    });
    E.check(g);
  });
  it("resolves each observed epidemic before hand review including two consecutive epidemics across piles", () => {
    const g = ready();
    for (let i = 0; i < 9; i++) regular(g);
    // Resume an accurately observed physical position after manual tracking.
    E.alignGuide(g, 0, "draw", 0, 0, 9);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(g.guide).toMatchObject({ phase: "draw", drawn: 1 });
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(g.guide).toMatchObject({ phase: "draw", drawn: 2 });
    expect(g.pending).toBe(2);
    expect(g.rateIndex).toBe(0);
    E.recordEpidemicBottom(g, "c47");
    E.removeInfectionDiscard(g, "c47");
    E.intensify(g);
    expect(g.pending).toBe(1);
    expect(g.guide).toMatchObject({ phase: "draw", drawn: 2 });
    E.resolveEpidemic(g, "c46");
    expect(g.pending).toBe(0);
    expect(g.guide?.phase).toBe("hand");
    E.check(g);
  });
  it("handles a skipped infection phase without drawing cards and defers a skip marked after current draws begin", () => {
    const g = ready();
    E.beginPlayerDraw(g);
    regular(g);
    regular(g);
    E.beginInfection(g);
    E.drawInfection(g, "c0");
    E.setSkip(g);
    expect(E.skipDueNow(g)).toBe(false);
    E.drawInfection(g, "c1");
    expect(g.guide?.phase).toBe("complete");
    E.nextGuidedPlayer(g);
    E.drawPlayer(g, 1, g.playerDeck[0]);
    E.drawPlayer(g, 1, g.playerDeck[0]);
    E.beginInfection(g);
    expect(E.skipDueNow(g)).toBe(true);
    const before = E.infectionCount(g);
    E.acknowledgeSkip(g);
    expect(E.infectionCount(g)).toBe(before);
    expect(g.guide?.phase).toBe("complete");
    expect(g.skip).toBe(false);
    E.check(g);
  });
  it("syncs compatible manual observations and pauses mismatched position without losing observed cards", () => {
    const g = ready();
    E.drawPlayer(g, 0, g.playerDeck[0]); // manual draw from actions
    expect(g.guide).toMatchObject({ phase: "draw", drawn: 1, paused: false });
    E.drawPlayer(g, 1, g.playerDeck[0]); // wrong player for guide, but valid observed card
    expect(g.hands[1]).toHaveLength(5);
    expect(g.guide?.paused).toBe(true);
    E.alignGuide(g, 1, "draw", 1, 0, 9);
    E.drawPlayer(g, 1, g.playerDeck[0]);
    expect(g.guide).toMatchObject({
      player: 1,
      phase: "hand",
      drawn: 2,
      paused: false,
    });
    E.drawInfection(g, "c0");
    expect(g.guide).toMatchObject({ phase: "infection", infected: 1 });
    E.check(g);
  });
  it("retains the last observed regular infection without blocking the next card", () => {
    const g = ready();
    E.alignGuide(g, 0, "infection", 2, 0, 7);
    E.drawInfection(g, "c0");
    expect(g.guide?.lastInfection).toBe("c0");
    E.setSkip(g);
    expect(E.skipDueNow(g)).toBe(false);
    E.drawInfection(g, "c1");
    expect(g.guide).toMatchObject({ phase: "complete", lastInfection: "c1" });
    expect(E.skipDueNow(g)).toBe(true);
    E.nextGuidedPlayer(g);
    expect(g.guide?.lastInfection).toBeUndefined();
    E.check(g);
  });
  it("migrates previous physical confirmations in current and undo states without repeating observations", () => {
    const g = ready();
    E.alignGuide(g, 0, "infection", 2, 0, 7);
    E.drawInfection(g, "c0");
    const oldOne = structuredClone(g);
    delete oldOne.guide!.lastInfection;
    Object.assign(oldOne.guide!, {
      checkpoint: { kind: "infection-outbreaks", city: "c0" },
    });
    E.drawInfection(g, "c1");
    const oldLast = structuredClone(g);
    delete oldLast.guide!.lastInfection;
    Object.assign(oldLast.guide!, {
      phase: "infection",
      checkpoint: { kind: "infection-board", city: "c1" },
    });
    const save = E.restore(
      JSON.stringify({
        version: 1,
        game: oldLast,
        history: [
          { label: "Draw infection", game: oldOne },
          {
            label: "Resolve infection on the board: Infection resolved",
            game: oldLast,
          },
        ],
      }),
    );
    expect(save.game.guide).toMatchObject({
      phase: "complete",
      lastInfection: "c1",
    });
    expect(save.game.guide).not.toHaveProperty("checkpoint");
    expect(save.game.infectionDiscard).toEqual(["c0", "c1"]);
    expect(save.history.map((entry) => entry.label)).toEqual([
      "Draw infection",
    ]);
    const undone = E.rewind(save, 0);
    expect(undone.game.guide).toMatchObject({
      phase: "infection",
      lastInfection: "c0",
    });
    expect(undone.game.guide).not.toHaveProperty("checkpoint");
    expect(undone.game.infectionDiscard).toEqual(["c0"]);
  });
  it("migrates a saved epidemic between physical steps and after intensify", () => {
    const g = ready();
    E.beginPlayerDraw(g);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    regular(g);
    E.recordEpidemicBottom(g, "c47");
    const oldBottom = structuredClone(g);
    delete oldBottom.guide!.lastInfection;
    Object.assign(oldBottom.guide!, {
      checkpoint: { kind: "epidemic-outbreaks", city: "c47" },
    });
    const bottom = E.restore(
      JSON.stringify({ version: 1, game: oldBottom, history: [] }),
    ).game;
    expect(bottom.guide).toMatchObject({ phase: "draw", lastInfection: "c47" });
    expect(bottom.intensifying).toBe(true);
    expect(bottom.rateIndex).toBe(1);
    E.intensify(bottom);
    expect(bottom.guide?.phase).toBe("hand");
    Object.assign(bottom.guide!, {
      phase: "draw",
      checkpoint: { kind: "epidemic-complete" },
    });
    const done = E.restore(
      JSON.stringify({ version: 1, game: bottom, history: [] }),
    ).game;
    expect(done.guide?.phase).toBe("hand");
    expect(done.layers).toEqual(bottom.layers);
    expect(done.rateIndex).toBe(1);
  });
  it("corrects old default hand limits in active and undo states without changing explicitly configured limits", () => {
    const g = ready();
    expect(g.guide?.handLimit).toBe(7);
    const old = structuredClone(g);
    old.guide!.handLimit = 9;
    delete old.guide!.handLimitCorrected;
    const legacy: E.Save = {
      version: 1,
      game: old,
      history: [{ label: "Old turn", game: structuredClone(old) }],
    };
    const restored = E.restore(JSON.stringify(legacy));
    expect(restored.game.guide?.handLimit).toBe(7);
    expect(E.rewind(restored, 0).game.guide?.handLimit).toBe(7);
    expect(restored.game.hands).toEqual(g.hands);
    E.setHandLimit(restored.game, 9);
    expect(E.restore(JSON.stringify(restored)).game.guide?.handLimit).toBe(9);
  });
  it("persists guide progress and restores previous progress on undo; legacy saves need no migration", () => {
    const g = ready();
    const before: E.Save = { version: 1, game: g, history: [] };
    const one = E.commit(before, "start draw", E.beginPlayerDraw);
    const two = E.commit(one, "draw", (x) =>
      E.drawPlayer(x, 0, x.playerDeck[0]),
    );
    expect(E.restore(JSON.stringify(two)).game.guide).toEqual(two.game.guide);
    expect(E.rewind(two, 1).game.guide).toEqual(one.game.guide);
    const old = structuredClone(before);
    delete old.game.guide;
    expect(E.restore(JSON.stringify(old)).game.guide).toBeUndefined();
  });
});

describe("optional digital infection deck", () => {
  const digitalConfig = (initial = 0): E.Config => ({
    ...fixture(2, 4, initial),
    handSize: 0,
    infectionMode: "digital",
  });
  it("shuffles once, hides the order from probabilities, and restores the same upcoming draw after undo and reload", () => {
    const start = E.fresh(digitalConfig(9));
    const order = start.game.digitalInfection!.order;
    expect(order).toHaveLength(48);
    expect(new Set(order).size).toBe(48);
    expect(start.game.layers[0].cards).toEqual(
      start.game.config.cities.map((c) => c.id),
    );
    for (const id of order)
      expect(E.infectionProbability(start.game, id, 1)).toBeCloseTo(1 / 48);
    const invalid = structuredClone(start.game);
    expect(() => E.drawInfection(invalid, order[1])).toThrow(/actual digital/);
    expect(invalid).toEqual(start.game);
    const drawn = E.commit(start, "first", E.drawDigitalInfection);
    expect(drawn.game.infectionDiscard).toEqual([order[0]]);
    expect(drawn.game.digitalInfection!.order).toEqual(order.slice(1));
    expect(drawn.game.digitalInfection!.lastDraw).toEqual({
      id: order[0],
      kind: "initial",
    });
    const reloaded = E.restore(JSON.stringify(drawn));
    expect(reloaded).toEqual(drawn);
    const undo = E.rewind(reloaded, 0);
    expect(E.commit(undo, "first", E.drawDigitalInfection)).toEqual(drawn);
    const full = E.commit(drawn, "remaining setup", (g) => {
      while (!E.initialInfectionsReady(g)) E.drawDigitalInfection(g);
    });
    expect(full.game.infectionDiscard).toEqual(order.slice(0, 9));
    expect(full.game.digitalInfection!.order).toEqual(order.slice(9));
    expect(E.infectionProbability(full.game, order[0], 1)).toBe(0);
    expect(E.infectionProbability(full.game, order[9], 1)).toBeCloseTo(1 / 39);
    const bad = structuredClone(full);
    bad.game.digitalInfection!.order[0] = order[0];
    expect(() => E.restore(JSON.stringify(bad))).toThrow(/digital infection/i);
    expect(E.fresh(fixture()).game.digitalInfection).toBeUndefined();
  });
  it("resolves two consecutive epidemics after both draws and shuffles only the actual discard, replaying the same shuffle on undo", () => {
    const g = E.init(digitalConfig(3));
    for (let i = 0; i < 3; i++) E.drawDigitalInfection(g);
    E.finishSetup(g);
    while (g.piles[0].remaining > 1) regular(g);
    E.alignGuide(g, 0, "draw", 0, 0, 7);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(() => E.drawDigitalEpidemicBottom(g)).toThrow(/both player cards/);
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(g.pending).toBe(2);
    const order = [...g.digitalInfection!.order];
    const bottom = E.drawDigitalEpidemicBottom(g);
    expect(bottom).toBe(order.at(-1));
    expect(g.rateIndex).toBe(1);
    expect(g.intensifying).toBe(true);
    E.removeInfectionDiscard(g, bottom);
    const discard = [...g.infectionDiscard];
    const before: E.Save = { version: 1, game: g, history: [] };
    const after = E.commit(before, "shuffle", E.intensify);
    expect(
      after.game.digitalInfection!.order.slice(0, discard.length).sort(),
    ).toEqual(discard.sort());
    expect(after.game.digitalInfection!.order.slice(discard.length)).toEqual(
      order.slice(0, -1),
    );
    expect(after.game.layers[0].known).toBe(false);
    expect(after.game.pending).toBe(1);
    expect(after.game.digitalInfection!.order).not.toContain(bottom);
    expect(
      E.commit(
        E.rewind(E.restore(JSON.stringify(after)), 0),
        "shuffle",
        E.intensify,
      ),
    ).toEqual(after);
    const next = E.commit(after, "second epidemic", (next) => {
      expect(E.drawDigitalEpidemicBottom(next)).toBe(order.at(-2));
      E.intensify(next);
    });
    expect(next.game.pending).toBe(0);
    expect(next.game.rateIndex).toBe(2);
    expect(next.game.guide?.phase).toBe("hand");
    E.check(next.game);
  });
  it("reveals only actually drawn top cards, permits reordering, and skips without consuming cards", () => {
    const g = E.init(digitalConfig());
    E.finishSetup(g);
    const order = [...g.digitalInfection!.order];
    const revealed = E.revealDigitalTop(g, 6);
    expect(revealed).toEqual(order.slice(0, 6));
    expect(g.layers[0]).toEqual({ cards: revealed, known: true });
    expect(E.infectionProbability(g, revealed[0], 1)).toBe(1);
    expect(() =>
      E.revealTop(structuredClone(g), [revealed[1]], [revealed[1]]),
    ).toThrow();
    const reversed = [...revealed].reverse();
    E.revealTop(g, revealed, reversed);
    expect(g.digitalInfection!.order).toEqual([...reversed, ...order.slice(6)]);
    expect(E.infectionProbability(g, reversed[0], 1)).toBe(1);
    E.alignGuide(g, 0, "infection", 2, 0, 7);
    E.setSkip(g);
    const before = [...g.digitalInfection!.order];
    expect(() => E.drawDigitalInfection(g)).toThrow(/skipped phase/);
    E.acknowledgeSkip(g);
    expect(g.digitalInfection!.order).toEqual(before);
    E.nextGuidedPlayer(g);
    E.alignGuide(g, 1, "infection", 2, 0, 7);
    expect(E.drawDigitalInfection(g)).toBe(reversed[0]);
    E.check(g);
  });
});

describe("batch digital infections", () => {
  it.each([2, 3, 4])(
    "draws all %i infection cards in one action, saves them and restores the exact batch on undo",
    (rate) => {
      const config = {
        ...fixture(),
        infectionMode: "digital" as const,
        handSize: 0,
        rates: [rate, 2, 2, 3, 3, 4],
      };
      const game = E.init(config);
      E.finishSetup(game);
      E.alignGuide(game, 0, "infection", 2, 0, 7);
      const before: E.Save = { version: 1, game, history: [] };
      const order = [...game.digitalInfection!.order];
      const after = E.commit(before, "batch", E.drawDigitalInfectionPhase);
      expect(after.game.digitalInfection!.lastRegularDraw).toEqual(
        order.slice(0, rate),
      );
      expect(after.game.infectionDiscard).toEqual(order.slice(0, rate));
      expect(after.game.digitalInfection!.order).toEqual(order.slice(rate));
      expect(after.game.guide?.infected).toBe(rate);
      expect(after.game.guide?.phase).toBe("complete");
      expect(after.history).toHaveLength(1);
      expect(E.digitalRegularDrawTarget(after.game)).toBe(0);
      expect(() =>
        E.drawDigitalInfectionPhase(structuredClone(after.game)),
      ).toThrow(/No regular infection draw/);
      const reloaded = E.restore(JSON.stringify(after));
      expect(reloaded).toEqual(after);
      const undo = E.rewind(reloaded, 0);
      expect(undo).toEqual(before);
      expect(E.commit(undo, "batch", E.drawDigitalInfectionPhase)).toEqual(
        after,
      );
    },
  );
  it("draws only remaining cards in a previously started phase, and respects skip and deck exhaustion", () => {
    const game = E.init({
      ...fixture(),
      infectionMode: "digital",
      handSize: 0,
    });
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    E.drawDigitalInfection(game);
    // Older save versions did not store the entire last draw list.
    delete game.digitalInfection!.lastRegularDraw;
    const remaining = E.restore(
      JSON.stringify({ version: 1, game, history: [] }),
    ).game;
    expect(E.digitalRegularDrawTarget(remaining)).toBe(1);
    const next = remaining.digitalInfection!.order[0];
    expect(E.drawDigitalInfectionPhase(remaining)).toEqual([next]);
    expect(remaining.guide?.phase).toBe("complete");
    E.nextGuidedPlayer(remaining);
    E.alignGuide(remaining, 1, "infection", 2, 0, 7);
    E.setSkip(remaining);
    const order = [...remaining.digitalInfection!.order];
    expect(E.digitalRegularDrawTarget(remaining)).toBe(0);
    expect(() => E.drawDigitalInfectionPhase(remaining)).toThrow(
      /No regular infection draw/,
    );
    expect(remaining.digitalInfection!.order).toEqual(order);
    E.acknowledgeSkip(remaining);
    // A short deck exposes only the available cards, never creates cards or
    // falsely marks the incomplete infection phase finished.
    const short = E.init({
      ...fixture(),
      infectionMode: "digital",
      handSize: 0,
      initialInfections: 47,
    });
    while (!E.initialInfectionsReady(short)) E.drawDigitalInfection(short);
    E.finishSetup(short);
    E.alignGuide(short, 0, "infection", 2, 0, 7);
    expect(E.drawDigitalInfectionPhase(short)).toHaveLength(1);
    expect(short.guide?.infected).toBe(1);
    expect(short.guide?.phase).toBe("infection");
    expect(E.infectionCount(short)).toBe(0);
    expect(() => E.drawDigitalInfectionPhase(short)).toThrow(/empty/);
    E.check(short);
  });
});

describe("cryptographic shuffle engine", () => {
  it("rejects the incomplete upper range before taking the modulo", () => {
    const limit = Math.floor(0x100000000 / 48) * 48;
    const words = [0xffffffff, limit, limit - 1];
    const next = vi.fn(() => words.shift()!);
    expect(E.secureRandomIndex(48, next)).toBe(47);
    expect(next).toHaveBeenCalledTimes(3);
    expect(E.secureRandomIndex(2, () => 0xffffffff)).toBe(1);
    expect(E.secureRandomIndex(1, () => 0xffffffff)).toBe(0);
    expect(() => E.secureRandomIndex(0)).toThrow(/bound/);
  });
  it("uses browser crypto for the initial deck, all epidemic plans and ordinary setup randomizers, but never for reload or replay", () => {
    const entropy = vi.spyOn(globalThis.crypto, "getRandomValues");
    try {
      const start = E.fresh({
        ...fixture(2, 4, 3),
        handSize: 0,
        infectionMode: "digital",
      });
      expect(entropy.mock.calls.length).toBeGreaterThanOrEqual(6 * 47);
      const deck = start.game.digitalInfection!;
      expect(deck.shufflePlans).toHaveLength(5);
      for (const permutation of deck.shufflePlans) {
        expect(permutation).toHaveLength(48);
        expect(new Set(permutation).size).toBe(48);
      }
      expect(deck).not.toHaveProperty("randomState");
      entropy.mockClear();
      E.randomPlayerOrder(start.game);
      E.randomCharacterAssignments(start.game);
      E.shuffled(["a", "b", "c"]);
      expect(entropy.mock.calls.length).toBeGreaterThanOrEqual(7);
      const before = E.commit(start, "prepare", (g) => {
        while (!E.initialInfectionsReady(g)) E.drawDigitalInfection(g);
        E.finishSetup(g);
        E.alignGuide(g, 0, "draw", 0, 0, 7);
        E.drawPlayer(g, 0, E.EPIDEMIC);
        regular(g);
        E.drawDigitalEpidemicBottom(g);
      });
      const plan = deck.shufflePlans[0];
      const alphabet =
        "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
      const expected = [...plan]
        .map((symbol) => before.game.config.cities[alphabet.indexOf(symbol)].id)
        .filter((id) => before.game.infectionDiscard.includes(id));
      entropy.mockClear();
      const after = E.commit(before, "intensify", E.intensify);
      expect(after.game.digitalInfection!.order).toEqual([
        ...expected,
        ...before.game.digitalInfection!.order,
      ]);
      expect(E.restore(JSON.stringify(after))).toEqual(after);
      expect(
        E.commit(
          E.rewind(after, before.history.length),
          "intensify",
          E.intensify,
        ),
      ).toEqual(after);
      expect(entropy).not.toHaveBeenCalled();
      const bad = structuredClone(after);
      bad.game.digitalInfection!.shufflePlans[0] = "0".repeat(48);
      expect(() => E.restore(JSON.stringify(bad))).toThrow(
        /digital infection/i,
      );
    } finally {
      entropy.mockRestore();
    }
  });
  it("migrates old 32-bit saves without altering current or historical deck order, and preserves recorded shuffle replays", () => {
    const start = E.fresh({
      ...fixture(2, 4, 3),
      handSize: 0,
      infectionMode: "digital",
    });
    const before = E.commit(start, "prepare", (g) => {
      while (!E.initialInfectionsReady(g)) E.drawDigitalInfection(g);
      E.finishSetup(g);
      E.alignGuide(g, 0, "draw", 0, 0, 7);
      E.drawPlayer(g, 0, E.EPIDEMIC);
      regular(g);
      E.drawDigitalEpidemicBottom(g);
    });
    const after = E.commit(before, "intensify", E.intensify);
    const later = E.commit(after, "next phase", (g) => {
      E.beginInfection(g);
      E.drawDigitalInfectionPhase(g);
    });
    const legacy = structuredClone(later);
    // Recreate the earlier serialized schema. The historical hidden order
    // is already part of that schema and remains the source of truth.
    for (const game of [
      ...legacy.history.map((entry) => entry.game),
      legacy.game,
    ]) {
      const old = game.digitalInfection as unknown as {
        shufflePlans?: string[];
        randomState?: number;
      };
      delete old.shufflePlans;
      old.randomState = 42;
    }
    const migrated = E.restore(JSON.stringify(legacy));
    const snapshots = (save: E.Save) => [
      ...save.history.map((entry) => entry.game),
      save.game,
    ];
    for (const [i, game] of snapshots(migrated).entries()) {
      const previous = snapshots(legacy)[i];
      const { shufflePlans, ...upgradedDeck } = game.digitalInfection!;
      expect(shufflePlans).toEqual(
        migrated.game.digitalInfection!.shufflePlans,
      );
      const { randomState, ...previousDeck } =
        previous.digitalInfection as E.DigitalInfectionDeck & {
          randomState?: number;
        };
      expect(upgradedDeck).toEqual(previousDeck);
      expect(game).toEqual({
        ...previous,
        digitalInfection: { ...previousDeck, shufflePlans },
      });
    }
    const replay = E.commit(
      E.rewind(migrated, before.history.length),
      "intensify",
      E.intensify,
    );
    expect(replay.game.digitalInfection!.order).toEqual(
      after.game.digitalInfection!.order,
    );
    expect(replay.game).toEqual(migrated.history[after.history.length].game);
    expect(E.restore(JSON.stringify(migrated))).toEqual(migrated);
    // Reverting to a pre-draw snapshot must not reroll the next planned epidemic.
    const rewind = E.rewind(migrated, 0);
    expect(rewind.game.digitalInfection!.shufflePlans).toEqual(
      migrated.game.digitalInfection!.shufflePlans,
    );
  });
});

describe("optional digital player deck", () => {
  it.each([2, 3, 4])(
    "deals %i players from the ordinary order and builds reproducible concealed piles",
    (players) => {
      const config = { ...fixture(players, 4), playerMode: "digital" as const };
      const start = E.fresh(config);
      const deck = start.game.digitalPlayer!;
      const order = [...deck.order];
      expect(order).toHaveLength(52);
      expect(new Set(order).size).toBe(52);
      expect(order).not.toContain(E.EPIDEMIC);
      expect(start.game.digitalInfection).toBeUndefined();
      const invalid = structuredClone(start.game);
      expect(() => E.setupHand(invalid, 0, order[1])).toThrow(/actual digital/);
      expect(invalid).toEqual(start.game);
      const dealt = E.commit(start, "deal", E.dealDigitalStartingHands);
      for (let i = 0; i < players; i++)
        expect(dealt.game.hands[i]).toEqual(
          Array.from(
            { length: config.handSize },
            (_, j) => order[j * players + i],
          ),
        );
      expect(dealt.game.digitalPlayer!.order).toEqual(
        order.slice(players * config.handSize),
      );
      expect(
        E.commit(
          E.rewind(E.restore(JSON.stringify(dealt)), 0),
          "deal",
          E.dealDigitalStartingHands,
        ),
      ).toEqual(dealt);
      const started = E.commit(dealt, "start", E.finishSetup);
      let offset = 0;
      for (const [i, pile] of started.game.piles.entries()) {
        const segment = started.game.digitalPlayer!.order.slice(
          offset,
          offset + pile.remaining,
        );
        expect(segment.filter((id) => id === E.EPIDEMIC)).toHaveLength(1);
        expect(segment[deck.epidemicSlots[i]]).toBe(E.EPIDEMIC);
        offset += pile.remaining;
      }
      expect(
        started.game.digitalPlayer!.order.filter((id) => id !== E.EPIDEMIC),
      ).toEqual(dealt.game.digitalPlayer!.order);
      const physical = structuredClone(started.game);
      delete physical.digitalPlayer;
      physical.config.playerMode = "physical";
      expect(E.epidemicProbability(started.game, 2)).toEqual(
        E.epidemicProbability(physical, 2),
      );
      expect(
        E.playerTargetProbability(
          started.game,
          started.game.playerDeck.slice(0, 4),
          2,
        ),
      ).toEqual(
        E.playerTargetProbability(physical, physical.playerDeck.slice(0, 4), 2),
      );
      expect(
        E.commit(
          E.rewind(E.restore(JSON.stringify(started)), 1),
          "start",
          E.finishSetup,
        ),
      ).toEqual(started);
      const corrupt = structuredClone(started);
      corrupt.game.digitalPlayer!.order[0] = "bad";
      expect(() => E.restore(JSON.stringify(corrupt))).toThrow(
        /digital player deck/i,
      );
    },
  );
  it("draws a pair across a pile boundary, records both epidemics before resolution, and undoes exactly", () => {
    const game = E.init({
      ...fixture(),
      handSize: 0,
      playerMode: "digital",
      infectionMode: "digital",
    });
    const sizes = E.makePiles(game.playerDeck.length);
    game.digitalPlayer!.epidemicSlots[0] = sizes[0].remaining - 1;
    game.digitalPlayer!.epidemicSlots[1] = 0;
    E.finishSetup(game);
    while (game.piles[0].remaining > 1)
      E.drawPlayer(game, 0, game.digitalPlayer!.order[0]);
    E.alignGuide(game, 0, "draw", 0, 0, 48);
    expect(game.digitalPlayer!.order.slice(0, 2)).toEqual([
      E.EPIDEMIC,
      E.EPIDEMIC,
    ]);
    expect(E.epidemicProbability(game, 2)).toBeGreaterThan(0);
    const before: E.Save = { version: 1, game, history: [] };
    const incorrect = structuredClone(game);
    expect(() => E.drawPlayer(incorrect, 0, incorrect.playerDeck[0])).toThrow(
      /actual digital/,
    );
    expect(incorrect).toEqual(game);
    const drawn = E.commit(before, "pair", (g) =>
      E.drawDigitalPlayerCards(g, 0),
    );
    expect(drawn.game.pending).toBe(2);
    expect(drawn.game.guide?.drawn).toBe(2);
    expect(drawn.game.rateIndex).toBe(0);
    expect(drawn.game.digitalPlayer!.lastDraw?.cards).toEqual([
      E.EPIDEMIC,
      E.EPIDEMIC,
    ]);
    expect(drawn.game.digitalPlayer!.order).toEqual(
      game.digitalPlayer!.order.slice(2),
    );
    expect(E.digitalPlayerDrawTarget(drawn.game, 0)).toBe(0);
    expect(
      E.commit(E.rewind(E.restore(JSON.stringify(drawn)), 0), "pair", (g) =>
        E.drawDigitalPlayerCards(g, 0),
      ),
    ).toEqual(drawn);
    const resolved = E.commit(drawn, "resolve both", (g) => {
      E.drawDigitalEpidemicBottom(g);
      E.intensify(g);
      E.drawDigitalEpidemicBottom(g);
      E.intensify(g);
    });
    expect(resolved.game.pending).toBe(0);
    expect(resolved.game.guide?.phase).toBe("hand");
    expect(resolved.game.rateIndex).toBe(2);
  });
  it("updates the digital ordinary pool when funded events change, and keeps the order when only the catalogue changes", () => {
    const game = E.init({ ...fixture(), handSize: 1, playerMode: "digital" });
    E.setSetupEvents(game, ["Known event"], ["Known event"]);
    const before = structuredClone(game.digitalPlayer);
    E.setSetupEvents(
      game,
      ["Known event"],
      ["Known event", "Another revealed name"],
    );
    expect(game.digitalPlayer).toEqual(before);
    expect(game.digitalPlayer!.order).toHaveLength(49);
    E.setSetupEvents(
      game,
      ["Known event", "Another revealed name"],
      ["Known event", "Another revealed name"],
    );
    expect(game.digitalPlayer!.order).toHaveLength(50);
    expect(new Set(game.digitalPlayer!.order)).toEqual(
      new Set(game.playerDeck),
    );
    E.dealDigitalStartingHands(game);
    expect(() => E.setSetupEvents(game, [], [])).toThrow(/before recording/);
    E.finishSetup(game);
    E.check(game);
  });
  it("draws ordinary and funded event cards into the hand and supports transfers, spending and recovery", () => {
    const game = E.init({ ...fixture(), handSize: 0, playerMode: "digital" });
    const event = game.config.events[0].id,
      city = game.config.cities[0].id;
    game.digitalPlayer!.order = [
      event,
      city,
      ...game.digitalPlayer!.order.filter((id) => id !== event && id !== city),
    ];
    game.digitalPlayer!.epidemicSlots[0] = 2;
    E.finishSetup(game);
    E.beginPlayerDraw(game);
    expect(E.drawDigitalPlayerCards(game, 0)).toEqual([event, city]);
    expect(game.guide?.phase).toBe("hand");
    expect(game.hands[0]).toEqual([event, city]);
    E.moveHand(game, 0, city, 1);
    E.moveHand(game, 0, event, "discard");
    E.recoverDiscard(game, event, 1);
    expect(game.hands[1]).toEqual([city, event]);
    expect(game.digitalPlayer!.lastDraw?.cards).toEqual([event, city]);
    expect(E.digitalPlayerDrawTarget(game, 0)).toBe(0);
    E.check(game);
  });
  it("does not invent cards or partially draw a pair when the digital deck has fewer than required", () => {
    const game = E.init({
      ...fixture(),
      handSize: 0,
      playerMode: "digital",
      infectionMode: "digital",
    });
    E.finishSetup(game);
    delete game.guide;
    while (E.playerCount(game) > 1) {
      const id = game.digitalPlayer!.order[0];
      E.drawPlayer(game, 0, id);
      if (id === E.EPIDEMIC) {
        E.drawDigitalEpidemicBottom(game);
        E.intensify(game);
      }
    }
    E.alignGuide(game, 0, "draw", 0, 0, 48);
    const before = structuredClone(game);
    expect(() => E.drawDigitalPlayerCards(game, 0)).toThrow(
      /Not enough player cards/,
    );
    expect(game).toEqual(before);
    E.check(game);
  });
});
