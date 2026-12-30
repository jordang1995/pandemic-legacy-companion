import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as R from "./boardState";
import * as B from "./cubes";
import * as A from "./alerts";
import * as V from "./events";
import {configurationFromGame,newGameConfig,restoreConfiguration} from "./configuration";

const base=()=>({...newGameConfig(configurationFromGame()),handSize:0,initialInfections:0,cubeSettings:B.defaultCubeSettings(0),playerMode:"physical" as const,infectionMode:"physical" as const});
const id=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
function started(){const g=E.init(base());E.finishSetup(g);return g;}

describe("board state",()=>{
  it("initializes configurable defaults and preserves live changes through undo and restore",()=>{
    const config=configurationFromGame();
    const atlanta=config.cities.find(c=>c.name==="Atlanta")!.id,miami=config.cities.find(c=>c.name==="Miami")!.id;
    expect(config.boardSettings!.startCity).toBe(atlanta);
    config.boardSettings!.initialPanic[miami]=2;
    const save=E.fresh(newGameConfig(config));
    expect(save.game.boardState!.locations).toEqual([atlanta,atlanta]);
    expect(save.game.boardState!.diseases).toEqual({Blue:"uncured",Yellow:"uncured",Black:"uncured",Red:"uncured"});
    expect(save.game.boardState!.panic[miami]).toBe(2);
    const moved=E.commit(save,"Move",g=>{R.setPlayerLocation(g,1,miami);R.setPanic(g,miami,3);});
    expect(moved.game.boardState!.locations).toEqual([atlanta,miami]);
    expect(moved.game.boardState!.panic[miami]).toBe(3);
    expect(config.boardSettings!.initialPanic[miami]).toBe(2);
    expect(E.restore(JSON.stringify(moved))).toEqual(moved);
    expect(E.rewind(moved,0).game).toEqual(save.game);
  });
  it("does not invent old board observations, and upgrades old profile defaults",()=>{
    const c=base();delete c.boardSettings;
    const g=E.init(c);E.finishSetup(g);
    const save=E.restore(JSON.stringify({version:1,game:g,history:[]}));
    expect(save.game.boardState).toBeUndefined();
    const enabled=E.commit(save,"Enable",R.enableBoardTracking);
    const state=enabled.game.boardState!;
    expect(state.locations).toEqual([null,null]);
    expect(Object.values(state.diseases)).toEqual([null,null,null,null]);
    expect(Object.values(state.panic).every(v=>v===null)).toBe(true);
    const profile=configurationFromGame();delete profile.boardSettings;
    expect(restoreConfiguration(JSON.stringify(profile)).boardSettings!.maxPanic).toBe(5);
    expect(E.rewind(enabled,0).game.boardState).toBeUndefined();
  });
  it("validates city references, marker states and panic bounds",()=>{
    const g=started(),atlanta=id(g,"Atlanta");
    expect(()=>R.setPlayerLocation(g,9,atlanta)).toThrow();
    expect(()=>R.setPanic(g,atlanta,6)).toThrow();
    B.setCubeCount(g,atlanta,"Blue",1);
    expect(()=>R.setDiseaseState(g,"Blue","eradicated")).toThrow(/remaining/);
    const broken=structuredClone(g);
    broken.boardState!.locations[0]="missing";
    expect(()=>E.check(broken)).toThrow(/board state/);
  });
  it("cures a disease, automatically eradicates it on last treatment, and prevents regular and epidemic placements",()=>{
    const g=started(),atlanta=id(g,"Atlanta"),chicago=id(g,"Chicago");
    B.setCubeCount(g,atlanta,"Blue",2);
    R.setDiseaseState(g,"Blue","cured");
    B.changeCubeCount(g,atlanta,"Blue",-1);
    expect(g.boardState!.diseases.Blue).toBe("cured");
    B.changeCubeCount(g,atlanta,"Blue",-1);
    expect(g.boardState!.diseases.Blue).toBe("eradicated");
    E.drawInfection(g,atlanta);
    expect(g.infectionDiscard).toContain(atlanta);
    expect(g.cubes!.placements.at(-1)?.result).toBe("prevented");
    B.recordCubePlacement(g,chicago,"epidemic");
    expect(g.cubes!.placements.at(-1)?.result).toBe("prevented");
    expect(B.usedCubes(g,"Blue")).toBe(0);
    expect(g.cubes!.needsReview).toBe(false);
    expect(()=>B.setCubeCount(g,atlanta,"Blue",1)).toThrow(/eradicated/);
    E.check(g);
  });
  it("does not automatically eradicate with stale or disabled cube tracking",()=>{
    const g=started();
    g.cubes!.needsReview=true;
    R.setDiseaseState(g,"Red","cured");
    expect(g.boardState!.diseases.Red).toBe("cured");
    B.confirmCubeReconciliation(g);
    expect(g.boardState!.diseases.Red).toBe("eradicated");
    const c:E.Config=base();delete c.cubeSettings;
    const noCubes=E.init(c);E.finishSetup(noCubes);R.setDiseaseState(noCubes,"Red","cured");
    expect(noCubes.boardState!.diseases.Red).toBe("cured");
  });
  it("increments panic per committed outbreak, caps at configured maximum and does not count untracked outbreaks",()=>{
    const g=started(),atlanta=id(g,"Atlanta"),chicago=id(g,"Chicago");
    B.setCubeCount(g,atlanta,"Blue",3);
    B.setCubeCount(g,chicago,"Blue",3);
    R.setPanic(g,atlanta,4);
    E.drawInfection(g,atlanta);
    expect(g.cubes!.placements.at(-1)?.result).toBe("outbreak");
    expect(g.boardState!.panic[atlanta]).toBe(5);
    expect(g.boardState!.panic[chicago]).toBe(1);
    expect(g.cubes!.placements.at(-1)?.steps).toContainEqual({kind:"outbreak",city:atlanta,panicBefore:4,panicAfter:5});
    expect(R.recordOutbreakPanic(g,atlanta)).toEqual({panicBefore:5,panicAfter:5});
    R.setPanic(g,chicago,null);
    expect(R.recordOutbreakPanic(g,chicago)).toEqual({panicUnknown:true});
    expect(g.boardState!.panic[chicago]).toBeNull();
    g.config.boardSettings!.autoPanic=false;
    expect(R.recordOutbreakPanic(g,atlanta)).toEqual({});
    E.check(g);
  });
  it("does not apply projected panic when outbreak placement requires reconciliation",()=>{
    const g=started(),atlanta=id(g,"Atlanta");
    g.config.cubeSettings!.supply.Blue=3;
    B.setCubeCount(g,atlanta,"Blue",3);
    E.drawInfection(g,atlanta);
    expect(g.cubes!.placements.at(-1)?.result).toBe("supply");
    expect(g.boardState!.panic[atlanta]).toBe(0);
  });
  it("moves a chosen pawn atomically when Airlift is played",()=>{
    const c={...base(),events:[{id:"airlift",name:"Airlift"}],handSize:1};
    const g=E.init(c),atlanta=id(g,"Atlanta"),miami=id(g,"Miami");
    E.setupHand(g,0,"airlift");E.setupHand(g,1,atlanta);E.finishSetup(g);
    const save:E.Save={version:1,game:g,history:[]};
    expect(()=>E.commit(save,"Invalid",n=>V.playEvent(n,0,"airlift"))).toThrow(/pawn/);
    const next=E.commit(save,"Airlift",n=>V.playEvent(n,0,"airlift",{movePlayer:1,moveCity:miami}));
    expect(next.game.boardState!.locations).toEqual([atlanta,miami]);
    expect(next.game.playerDiscard).toContain("airlift");
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("provides alerts for observed pawn, disease, and panic state only",()=>{
    const g=started(),miami=id(g,"Miami");
    const pawn:A.Condition={kind:"player-location",player:2,city:"Miami"};
    const disease:A.Condition={kind:"disease-state",color:"Blue",state:"eradicated"};
    const panic:A.Condition={kind:"city-panic",name:"Miami",comparison:"atLeast",value:2};
    [pawn,disease,panic].forEach(c=>expect(A.matchesCondition(c,g)).toBe(false));
    R.setPlayerLocation(g,1,miami);R.setDiseaseState(g,"Blue","cured");R.setPanic(g,miami,2);
    [pawn,disease,panic].forEach(c=>{expect(A.matchesCondition(c,g)).toBe(true);A.validateDefinition({id:"test",title:"Test",message:"Test",trigger:{kind:"all",conditions:[c]}});});
    R.setPanic(g,miami,null);
    expect(A.matchesCondition({...panic,comparison:"atMost",value:2},g)).toBe(false);
    expect(A.matchesCondition({kind:"metric",metric:"highestPanic",comparison:"atMost",value:5},g)).toBe(false);
  });
});
