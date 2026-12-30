import { describe, it, expect } from "vitest";
import * as E from "./engine";
import * as B from "./cubes";
import * as P from "./profiles";
import { configurationFromGame, newGameConfig, restoreConfiguration, validateConfiguration } from "./configuration";
import { lossReasons } from "./loss";

describe("configuration profiles", () => {
  it("keeps built-in defaults immutable and migrates previous preferences", () => {
    const base = configurationFromGame();
    const legacy = {...base, handLimit:6};
    const store = P.restoreProfiles(null, legacy);
    expect(P.activeProfile(store).configuration.handLimit).toBe(6);
    const custom = P.saveProfile({...store,activeId:"default"}, {...base, funding:3}, "Test profile");
    expect(P.activeProfile(custom).configuration.funding).toBe(3);
    expect(P.builtins()[0].configuration.funding).toBe(0);
    expect(P.activeProfile(P.restoreProfiles(JSON.stringify(custom), base)).name).toBe("Test profile");
    expect(P.allProfiles(custom).map(p=>p.name)).toContain("Four funded events");
  });
  it("validates funding selections and creates a new per-game snapshot", () => {
    const base = configurationFromGame();
    const config = {...base, funding:2, startingHands:{2:3,3:2,4:1}, specialRules:"My reminder", extraSetupTasks:["Prepare token"], setupRandomization:{events:false,characters:true,order:true},fixedEvents:base.eventCatalogue.slice(0,2)};
    validateConfiguration(config);
    const game = E.fresh(newGameConfig(config,["Jordan","Pam"],true)).game;
    expect(game.config.handSize).toBe(3);
    expect(game.config.events.map(e=>e.name)).toEqual(config.fixedEvents);
    expect(game.config.extraSetupTasks).toEqual(["Prepare token"]);
    expect(E.visibleSetupSteps(game)).not.toContain("infection-deck");
    expect(E.visibleSetupSteps(game)).not.toContain("player-deck");
    expect(E.visibleSetupSteps(game)).not.toContain("epidemic-piles");
    expect(E.visibleSetupSteps(game)).toContain("special-rules");
    expect(()=>validateConfiguration({...config,funding:3})).toThrow(/funding/);
    expect(restoreConfiguration(JSON.stringify(config)).specialRules).toBe("My reminder");
  });
});
describe("loss detection and placement counts", () => {
  const config = () => ({...newGameConfig(configurationFromGame()), initialInfections:0, handSize:0, infectionMode:"physical" as const, playerMode:"physical" as const, cubeSettings:B.defaultCubeSettings(0)});
  it("does not lose just for using the last cube, flags shortage and Undo restores it", () => {
    const c = config(); c.cubeSettings.supply.Blue=1;
    let save=E.fresh(c); const [first,second]=c.cities.filter(city=>city.color==="Blue");
    save=E.commit(save,"start",E.finishSetup);
    save=E.commit(save,"first",g=>E.drawInfection(g,first.id));
    expect(save.game.cubes!.placements.at(-1)).toMatchObject({before:0,after:1,placed:1});
    expect(lossReasons(save.game)).toEqual([]);
    save=E.commit(save,"second",g=>E.drawInfection(g,second.id));
    expect(lossReasons(save.game)[0]).toMatch(/Not enough blue cubes/);
    expect(lossReasons(E.rewind(save,save.history.length-1).game)).toEqual([]);
    save.game.config.lossSettings={cubeSupply:false,outbreakLimit:8,playerDeck:true};
    expect(lossReasons(save.game)).toEqual([]);
  });
  it("uses custom outbreak limit and supports disabling it", () => {
    const game=E.init(config()); B.setOutbreakCount(game,8);
    expect(lossReasons(game)).toContain("Outbreak limit reached (8 / 8).");
    game.config.lossSettings={cubeSupply:true,outbreakLimit:10,playerDeck:true};
    expect(lossReasons(game)).toEqual([]);
    game.config.lossSettings.outbreakLimit=null;
    B.setOutbreakCount(game,11);
    expect(lossReasons(game)).toEqual([]);
  });
  it("only declares player-card loss when a required draw cannot be completed", () => {
    const game=E.init(config()); E.finishSetup(game);
    game.piles=[{remaining:1,epidemic:false}];
    // Loss evaluator uses the public remaining slot count and guide phase.
    expect(lossReasons(game)).toEqual([]);
    E.beginPlayerDraw(game);
    expect(lossReasons(game)[0]).toMatch(/Not enough player cards/);
    game.guide!.drawn=1;
    expect(lossReasons(game)).toEqual([]);
    game.piles[0].remaining=0;
    expect(lossReasons(game)[0]).toMatch(/Not enough player cards/);
    game.config.lossSettings={cubeSupply:true,outbreakLimit:8,playerDeck:false};
    expect(lossReasons(game)).toEqual([]);
  });
});
