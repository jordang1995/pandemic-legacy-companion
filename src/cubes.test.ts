import { describe, expect, it } from "vitest";
import * as E from "./engine";
import * as B from "./cubes";
import * as A from "./alerts";
import * as R from "./boardState";
import {lossReasons} from "./loss";

function cfg(initial = 0, digital = false): E.Config {
  return {
    cities: Array.from({ length: 48 }, (_, i) => ({
      id: "c" + i,
      name: "City " + i,
      color: E.COLORS[Math.floor(i / 12)],
    })),
    events: [],
    players: ["One", "Two"],
    handSize: 0,
    initialInfections: initial,
    rates: [2, 2, 2, 3, 3, 4],
    cubeSettings: B.defaultCubeSettings(initial),
    infectionMode: digital ? "digital" : "physical",
  };
}

describe("physical cube tracking", () => {
  it("uses configurable initial placements and color supplies, supports corrections and undo", () => {
    let save = E.fresh(cfg(9));
    const ids = ["c0", "c1", "c2", "c12", "c13", "c14", "c24", "c25", "c26"];
    for (const id of ids)
      save = E.commit(save, id, (g) => E.drawInfection(g, id));
    expect(save.game.cubes!.placements.map((p) => p.placed)).toEqual([
      3, 3, 3, 2, 2, 2, 1, 1, 1,
    ]);
    expect(B.remainingCubes(save.game, "Blue")).toBe(15);
    expect(B.remainingCubes(save.game, "Yellow")).toBe(18);
    expect(B.remainingCubes(save.game, "Black")).toBe(21);
    save = E.commit(save, "Treatment", (g) =>
      B.changeCubeCount(g, "c0", "Blue", -1),
    );
    expect(B.cubeCount(save.game, "c0", "Blue")).toBe(2);
    expect(B.remainingCubes(save.game, "Blue")).toBe(16);
    expect(
      B.cubeCount(E.rewind(save, save.history.length - 1).game, "c0", "Blue"),
    ).toBe(3);
    expect(E.restore(JSON.stringify(save))).toEqual(save);
  });
  it("draws an entire digital initial batch, records each instruction and restores the exact order on undo", () => {
    const save = E.fresh(cfg(9, true));
    const ids = save.game.digitalInfection!.order.slice(0, 9);
    const drawn = E.commit(
      save,
      "Initial infection",
      E.drawDigitalInitialInfections,
    );
    expect(drawn.game.cubes!.placements.map((p) => p.city)).toEqual(ids);
    expect(drawn.game.cubes!.placements.map((p) => p.requested)).toEqual([
      3, 3, 3, 2, 2, 2, 1, 1, 1,
    ]);
    expect(drawn.game.cubes!.lastBatchStart).toBe(0);
    expect(drawn.game.initialDrawn).toBe(9);
    const undone = E.rewind(drawn, 0);
    expect(undone.game.cubes).toEqual(B.newCubeTracker());
    expect(undone.game.digitalInfection!.order).toEqual(
      save.game.digitalInfection!.order,
    );
  });
  it("reveals both regular cards even when the first requires review, defers affected placement calculations, and blocks the next turn", () => {
    const game = E.init(cfg(0, true));
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    const first = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[0],
    )!;
    const second = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[1],
    )!;
    B.setCubeCount(game, first.id, first.color, 3);
    const save: E.Save = { version: 1, game, history: [] };
    const drawn = E.commit(
      save,
      "Regular infections",
      E.drawDigitalInfectionPhase,
    );
    expect(drawn.game.cubes!.placements.map((p) => p.result)).toEqual([
      "limit",
      "deferred",
    ]);
    expect(E.infectionCount(drawn.game)).toBe(46);
    expect(B.cubeCount(drawn.game, second.id, second.color)).toBe(0);
    expect(drawn.game.guide?.phase).toBe("complete");
    expect(() => E.commit(drawn, "Next turn", E.nextGuidedPlayer)).toThrow(
      /Reconcile/,
    );
    expect(
      A.matchesCondition(
        {
          kind: "metric",
          metric: "cubesOnBoard",
          comparison: "atLeast",
          value: 1,
        },
        drawn.game,
      ),
    ).toBe(false);
    const corrected = E.commit(drawn, "Physical board changes", (g) =>
      B.changeCubeCount(g, second.id, second.color, 1),
    );
    const confirmed = E.commit(
      corrected,
      "Reconciled",
      B.confirmCubeReconciliation,
    );
    expect(B.cubeCount(confirmed.game, second.id, second.color)).toBe(1);
    expect(
      E.commit(confirmed, "Next turn", E.nextGuidedPlayer).game.guide?.number,
    ).toBe(2);
    expect(E.restore(JSON.stringify(drawn)).game.cubes?.needsReview).toBe(true);
  });
  it("detects shortages without inventing cubes, supports individual physical regular and bottom draws", () => {
    const config = cfg();
    config.cubeSettings!.supply.Blue = 1;
    config.cubeSettings!.regular = 1;
    config.cubeSettings!.epidemic = 2;
    config.lossSettings={cubeSupply:false,outbreakLimit:8,playerDeck:true};
    const game = E.init(config);
    E.finishSetup(game);
    E.drawInfection(game, "c0");
    expect(B.remainingCubes(game, "Blue")).toBe(0);
    E.drawInfection(game, "c1");
    expect(game.cubes!.placements.at(-1)?.result).toBe("supply");
    expect(() => E.drawInfection(game, "c2")).toThrow(/Reconcile/);
    expect(() => B.setCubeCount(game, "c1", "Blue", 1)).toThrow(/supply/);
    B.confirmCubeReconciliation(game);
    E.drawPlayer(game, 0, E.EPIDEMIC);
    E.recordEpidemicBottom(game, "c12");
    expect(B.cubeCount(game, "c12", "Yellow")).toBe(2);
    E.intensify(game);
    expect(B.cubeCount(game, "c12", "Yellow")).toBe(2);
    E.check(game);
  });
  it("records an exceptional manual draw directly from hand review before pausing", () => {
    const game = E.init(cfg());
    E.finishSetup(game);
    E.alignGuide(game, 0, "hand", 2, 0, 7);
    B.setCubeCount(game, "c0", "Blue", 3);
    E.drawInfection(game, "c0");
    expect(game.guide?.phase).toBe("infection");
    expect(game.guide?.infected).toBe(1);
    expect(game.cubes?.needsReview).toBe(true);
    expect(game.infectionDiscard).toContain("c0");
    E.check(game);
  });
  it("uses nondefault initial amounts and exposes reliable location and supply conditions", () => {
    const config = cfg(2);
    config.cubeSettings!.initial = [1, 0];
    const game = E.init(config);
    E.drawInfection(game, "c0");
    E.drawInfection(game, "c1");
    expect(B.cubeCount(game, "c1", "Blue")).toBe(0);
    expect(
      A.matchesCondition(
        {
          kind: "city-cubes",
          name: "City 0",
          color: "Blue",
          value: 1,
          comparison: "equals",
        },
        game,
      ),
    ).toBe(true);
    expect(
      A.matchesCondition(
        {
          kind: "metric",
          metric: "blueSupply",
          value: 23,
          comparison: "equals",
        },
        game,
      ),
    ).toBe(true);
    B.setCubeCount(game, "c0", "Red", 1);
    expect(B.cubeCount(game, "c0", "Red")).toBe(1);
    expect(B.cubeCount(game, "c0", "Blue")).toBe(1);
    expect(() => B.setCubeCount(game, "c0", "Red", 4)).toThrow(/limit/);
    expect(() => B.setCubeCount(game, "c0", "Red", -1)).toThrow();
    expect(() =>
      E.init({
        ...config,
        cubeSettings: { ...config.cubeSettings!, initial: [1] },
      }),
    ).toThrow(/every initial/);
  });
  it("does not change cube state when revealing or shuffling cards or when tracking is disabled", () => {
    const config = cfg();
    const game = E.init(config);
    E.finishSetup(game);
    E.revealTop(game, ["c0", "c1"], ["c1", "c0"]);
    expect(game.cubes).toEqual(B.newCubeTracker());
    const disabled = E.init({ ...config, cubeSettings: undefined });
    E.finishSetup(disabled);
    E.drawInfection(disabled, "c0");
    expect(disabled.cubes).toBeUndefined();
    expect(
      A.matchesCondition(
        {
          kind: "metric",
          metric: "cubesOnBoard",
          value: 0,
          comparison: "equals",
        },
        disabled,
      ),
    ).toBe(false);
    expect(
      E.restore(JSON.stringify({ version: 1, game: disabled, history: [] }))
        .game.cubes,
    ).toBeUndefined();
  });
});

function linkedConfig(edges: [string, string][], digital = false): E.Config {
  const config = cfg(0, digital);
  // The rest of this synthetic test graph is independent from the outbreak.
  const used = new Set(edges.flat());
  const rest = config.cities.map((c) => c.id).filter((id) => !used.has(id));
  config.connections = [...edges];
  for (let i = 0; i < rest.length; i += 2) {
    config.connections.push([rest[i], rest[i + 1] ?? rest[i - 1]]);
  }
  return config;
}
describe("automatic physical outbreak instructions", () => {
  it("propagates the original color across city groups, resolves cycles only once per infection, and starts a fresh chain for the next card", () => {
    const game = E.init(
      linkedConfig([
        ["c0", "c1"],
        ["c0", "c12"],
        ["c1", "c12"],
        ["c1", "c13"],
      ]),
    );
    E.finishSetup(game);
    B.setCubeCount(game, "c0", "Blue", 3);
    B.setCubeCount(game, "c1", "Blue", 3);
    B.setCubeCount(game, "c12", "Blue", 2);
    B.setCubeCount(game, "c12", "Yellow", 2);
    const before: E.Save = { version: 1, game, history: [] };
    const first = E.commit(before, "Chain", (g) => E.drawInfection(g, "c0"));
    const placement = first.game.cubes!.placements[0];
    expect(placement.result).toBe("outbreak");
    expect(
      placement.steps
        ?.filter((s) => s.kind === "outbreak")
        .map((s) => s.city)
        .sort(),
    ).toEqual(["c0", "c1", "c12"]);
    expect(B.cubeCount(first.game, "c12", "Blue")).toBe(3);
    expect(B.cubeCount(first.game, "c12", "Yellow")).toBe(2);
    expect(B.cubeCount(first.game, "c13", "Blue")).toBe(1);
    expect(B.remainingCubes(first.game, "Blue")).toBe(14);
    expect(first.game.cubes?.outbreaks).toBe(3);
    expect(first.game.cubes?.needsReview).toBe(false);
    const second = E.commit(first, "Second chain", (g) =>
      E.drawInfection(g, "c1"),
    );
    expect(second.game.cubes?.outbreaks).toBe(6);
    expect(B.cubeCount(second.game, "c13", "Blue")).toBe(2);
    expect(
      A.matchesCondition(
        { kind: "metric", metric: "outbreaks", comparison: "equals", value: 6 },
        second.game,
      ),
    ).toBe(true);
    expect(E.restore(JSON.stringify(second))).toEqual(second);
    expect(E.rewind(second, 1)).toEqual(first);
    expect(E.rewind(first, 0)).toEqual(before);
  });
  it("fills the epidemic source to the configured limit, spreads once, and does not spread again during intensify", () => {
    const game = E.init(linkedConfig([["c0", "c12"]]));
    E.finishSetup(game);
    B.setCubeCount(game, "c0", "Blue", 1);
    E.drawPlayer(game, 0, E.EPIDEMIC);
    E.recordEpidemicBottom(game, "c0");
    expect(game.cubes?.placements.at(-1)).toMatchObject({
      city: "c0",
      kind: "epidemic",
      requested: 3,
      placed: 2,
      result: "outbreak",
      steps: [
        { kind: "place", city: "c0", amount: 2 },
        { kind: "outbreak", city: "c0" },
        { kind: "place", city: "c12", amount: 1 },
      ],
    });
    expect(B.cubeCount(game, "c0", "Blue")).toBe(3);
    expect(B.cubeCount(game, "c12", "Blue")).toBe(1);
    expect(B.cubeCount(game, "c12", "Yellow")).toBe(0);
    expect(game.cubes?.outbreaks).toBe(1);
    const board = structuredClone(game.cubes);
    E.intensify(game);
    expect(game.cubes).toEqual(board);
    E.check(game);
  });
  it("preserves completed steps on shortage and stops at the loss", () => {
    const config = linkedConfig([
      ["c0", "c12"],
      ["c0", "c13"],
    ]);
    config.cubeSettings!.supply.Blue = 4;
    const game = E.init(config);
    E.finishSetup(game);
    B.setCubeCount(game, "c0", "Blue", 3);
    E.drawInfection(game, "c0");
    expect(game.cubes!.placements.at(-1)).toMatchObject({
      result: "supply",
      shortageCity: "c13",
      placed: 0,
    });
    expect(B.cubeCount(game,"c12","Blue")).toBe(1);
    expect(B.cubeCount(game,"c13","Blue")).toBe(0);
    expect(game.cubes!.outbreaks).toBe(1);
    expect(game.cubes!.needsReview).toBe(false);
    expect(B.outbreakCount(game)).toBe(1);
    expect(() => E.drawInfection(game, "c13")).toThrow(/Game over/);
    expect(lossReasons(game)[0]).toMatch(/Not enough blue cubes/);
    E.check(game);
  });
  it("uses manual overflow reconciliation if automatic resolution is disabled or the graph is incomplete", () => {
    for (const config of [
      {
        ...linkedConfig([["c0", "c12"]]),
        connections: [["c0", "c12"]] as [string, string][],
      },
      {
        ...linkedConfig([["c0", "c12"]]),
        cubeSettings: { ...B.defaultCubeSettings(0), autoOutbreaks: false },
      },
    ]) {
      const game = E.init(config);
      E.finishSetup(game);
      B.setCubeCount(game, "c0", "Blue", 3);
      E.drawInfection(game, "c0");
      expect(game.cubes?.placements.at(-1)?.result).toBe("limit");
      expect(game.cubes?.needsReview).toBe(true);
      expect(B.cubeCount(game, "c12", "Blue")).toBe(0);
    }
  });
  it("does not invent a legacy marker value and can adopt a matching saved graph by name", () => {
    const config = linkedConfig([["c0", "c12"]]);
    const game = E.init({ ...config, connections: undefined });
    E.finishSetup(game);
    delete game.cubes!.outbreaks;
    const remapped = config.cities.map((c) => ({ ...c, id: "saved-" + c.id }));
    const edges = config.connections!.map(
      ([a, b]) => ["saved-" + a, "saved-" + b] as [string, string],
    );
    expect(B.connectionsForGame(game, remapped, edges)).toEqual(
      config.connections!.map(([a, b]) => (a < b ? [a, b] : [b, a])),
    );
    B.adoptConnections(game, B.connectionsForGame(game, remapped, edges)!);
    B.setCubeCount(game, "c0", "Blue", 3);
    E.drawInfection(game, "c0");
    expect(game.cubes?.placements.at(-1)?.result).toBe("outbreak");
    expect(game.cubes?.outbreaks).toBeUndefined();
    B.setOutbreakCount(game, 4);
    expect(B.outbreakCount(game)).toBe(4);
    expect(
      E.restore(JSON.stringify({ version: 1, game, history: [] })).game,
    ).toEqual(game);
  });
});

describe("bounded outbreak chains",()=>{
  const branch=(random=false,limit:number|null=8,digital=false)=>{
    const config=linkedConfig([["c0","c1"],["c0","c2"],["c1","c12"],["c2","c13"]],digital);
    config.boardSettings=R.defaultBoardSettings(config.cities);
    config.cubeSettings!.randomizeOutbreakChoice=random;
    config.lossSettings={cubeSupply:true,outbreakLimit:limit,playerDeck:true};
    const g=E.init(config);E.finishSetup(g);
    for(const city of ["c0","c1","c2"])B.setCubeCount(g,city,"Blue",3);
    B.setOutbreakCount(g,6);
    return g;
  };
  it("pauses only when ordering matters, saves and undoes a choice, and stops at the configured marker",()=>{
    const g=branch(),before:E.Save={version:1,game:g,history:[]};
    const drawn=E.commit(before,"Infect",n=>E.drawInfection(n,"c0"));
    expect(drawn.game.cubes!.outbreaks).toBe(7);
    expect(drawn.game.boardState!.panic["c0"]).toBe(1);
    expect(drawn.game.cubes!.pendingOutbreak?.queue).toEqual(["c1","c2"]);
    expect(lossReasons(drawn.game)).toEqual([]);
    expect(()=>E.commit(drawn,"Wrong city",n=>B.chooseOutbreak(n,"c12"))).toThrow(/pending/);
    expect(()=>E.commit(drawn,"Next card",n=>E.drawInfection(n,"c12"))).toThrow(/Choose/);
    const restored=E.restore(JSON.stringify(drawn));
    const chosen=E.commit(restored,"Choice",n=>B.chooseOutbreak(n,"c2"));
    expect(chosen.game.cubes!.outbreaks).toBe(8);
    expect(chosen.game.cubes!.pendingOutbreak).toBeUndefined();
    expect(chosen.game.boardState!.panic["c2"]).toBe(1);
    expect(chosen.game.boardState!.panic["c1"]).toBe(0);
    expect(B.cubeCount(chosen.game,"c13","Blue")).toBe(0);
    expect(lossReasons(chosen.game)).toContain("Outbreak limit reached (8 / 8).");
    expect(E.rewind(chosen,1)).toEqual(drawn);
    expect(E.rewind(drawn,0)).toEqual(before);
  });
  it("randomly selects a valid pending city without prompting",()=>{
    for(let i=0;i<8;i++){
      const g=branch(true);
      E.drawInfection(g,"c0");
      expect(g.cubes!.outbreaks).toBe(8);
      expect(g.cubes!.pendingOutbreak).toBeUndefined();
      expect(g.boardState!.panic["c1"]!+g.boardState!.panic["c2"]!).toBe(1);
      E.check(g);
    }
  });
  it("resolves automatically without a choice when all branches can finish, or the limit is disabled",()=>{
    for(const limit of [9,null]){
      const g=branch(false,limit);
      E.drawInfection(g,"c0");
      expect(g.cubes!.outbreaks).toBe(9);
      expect(g.cubes!.pendingOutbreak).toBeUndefined();
      expect(g.boardState!.panic["c1"]).toBe(1);
      expect(g.boardState!.panic["c2"]).toBe(1);
      E.check(g);
    }
  });
  it("defers the other revealed card until the current chain ends, then cancels it on loss",()=>{
    const g=branch(false,8,true);
    E.alignGuide(g,0,"infection",2,0,7);
    g.digitalInfection!.order=["c0","c12",...g.digitalInfection!.order.filter(id=>id!=="c0"&&id!=="c12")];
    const drawn=E.commit({version:1,game:g,history:[]},"Batch",E.drawDigitalInfectionPhase);
    expect(drawn.game.cubes!.placements.map(p=>p.result)).toEqual(["outbreak","deferred"]);
    expect(drawn.game.infectionDiscard).toContain("c12");
    const ended=E.commit(drawn,"Choose",n=>B.chooseOutbreak(n,"c1"));
    expect(ended.game.cubes!.placements.map(p=>p.result)).toEqual(["outbreak","cancelled"]);
    expect(B.cubeCount(ended.game,"c12","Yellow")).toBe(0);
    expect(ended.game.cubes!.lastBatchStart).toBe(0);
    expect(E.restore(JSON.stringify(ended))).toEqual(ended);
  });
  it("keeps all completed panic changes and stops the chain when supply runs out",()=>{
    const g=branch(false,null);
    g.config.cubeSettings!.supply.Blue=9;
    E.drawInfection(g,"c0");
    expect(g.cubes!.pendingOutbreak?.queue).toEqual(["c1","c2"]);
    B.chooseOutbreak(g,"c2");
    expect(g.cubes!.outbreaks).toBe(8);
    expect(g.boardState!.panic["c0"]).toBe(1);
    expect(g.boardState!.panic["c2"]).toBe(1);
    expect(g.boardState!.panic["c1"]).toBe(0);
    expect(g.cubes!.placements[0]).toMatchObject({result:"supply",shortageCity:"c13",supplyFailure:true});
    expect(g.cubes!.needsReview).toBe(false);
    expect(B.cubeLoss(g)).toBe(true);
    E.check(g);
  });
});
