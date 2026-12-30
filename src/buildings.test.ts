import {describe,expect,it} from "vitest";
import * as E from "./engine";
import * as H from "./buildings";
import * as A from "./alerts";
import * as V from "./events";
import {configurationFromGame,newGameConfig,restoreConfiguration,validateConfiguration} from "./configuration";

const research=H.RESEARCH_STATION;
const base=()=>({...newGameConfig(configurationFromGame()),handSize:0,initialInfections:0,cubeSettings:undefined,playerMode:"physical" as const,infectionMode:"physical" as const});
const id=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
function grantGame(supply=6) {
  const c={...base(),events:[{id:"government-grant",name:"Government Grant"}],handSize:1};
  c.buildingSettings!.types[0].supply=supply;
  const g=E.init(c);E.setupHand(g,0,c.cities[0].id);E.setupHand(g,1,c.events[0].id);E.finishSetup(g);E.check(g);
  return g;
}

describe("building inventory",()=>{
  it("defaults to six research stations with one in Atlanta, without modifying the profile",()=>{
    const profile=configurationFromGame();
    const save=E.fresh(newGameConfig(profile)),g=save.game;
    expect(g.config.buildingSettings!.types).toEqual([{id:research,name:"Research station",supply:6,cityLimit:1}]);
    expect(H.buildingCount(g,research,id(g,"Atlanta"))).toBe(1);
    expect(H.availableCount(g,research)).toBe(5);
    const next=E.commit(save,"Construct",n=>H.constructBuilding(n,research,id(n,"Miami")));
    expect(H.availableCount(next.game,research)).toBe(4);
    expect(profile.buildingSettings!.initial).toHaveLength(1);
    expect(next.game.config.buildingSettings!.initial).toEqual(profile.buildingSettings!.initial);
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("tracks multiple types independently, including zero and multiple starting buildings",()=>{
    const c=base(), atlanta=c.cities.find(c=>c.name==="Atlanta")!.id,miami=c.cities.find(c=>c.name==="Miami")!.id;
    c.buildingSettings={types:[{id:research,name:"Research station",supply:6,cityLimit:1},{id:"custom",name:"Revealed building",supply:3,cityLimit:2}],initial:[{type:"custom",city:atlanta,count:2},{type:"custom",city:miami,count:1}]};
    const g=E.init(c);
    expect(H.builtCount(g,research)).toBe(0);
    expect(H.availableCount(g,research)).toBe(6);
    expect(H.availableCount(g,"custom")).toBe(0);
    H.relocateBuilding(g,"custom",atlanta,miami);
    expect(H.buildingCount(g,"custom",miami)).toBe(2);
    expect(H.availableCount(g,"custom")).toBe(0);
    H.removeBuilding(g,"custom",miami);
    expect(H.availableCount(g,"custom")).toBe(1);
    H.constructBuilding(g,research,atlanta);
    expect(H.builtCount(g,research)).toBe(1);
    E.check(g);
  });
  it("prevents impossible placements and requires relocation at full supply",()=>{
    const c=base();c.buildingSettings!.types[0].supply=1;
    const g=E.init(c),atlanta=id(g,"Atlanta"),miami=id(g,"Miami");
    const original=structuredClone(g);
    expect(()=>H.constructBuilding(g,research,atlanta)).toThrow(/per-city/i);
    expect(()=>H.constructBuilding(g,research,miami)).toThrow(/pool/i);
    expect(()=>H.placeBuilding(g,research,miami)).toThrow(/relocate/i);
    expect(()=>H.relocateBuilding(g,research,miami,atlanta)).toThrow(/source/i);
    expect(g).toEqual(original);
    H.placeBuilding(g,research,miami,atlanta);
    expect(H.availableCount(g,research)).toBe(0);
    expect(H.buildingCount(g,research,atlanta)).toBe(0);
    expect(H.buildingCount(g,research,miami)).toBe(1);
    H.removeBuilding(g,research,miami);
    expect(H.availableCount(g,research)).toBe(1);
    expect(()=>H.removeBuilding(g,research,miami)).toThrow(/No building/);
    E.check(g);
  });
  it("validates configured supplies, limits, references and duplicate placements, including restored saves",()=>{
    const c=base(),p=c.buildingSettings!.initial[0];
    expect(()=>E.init({...c,buildingSettings:{...c.buildingSettings!,initial:[p,p]}})).toThrow(/Duplicate/);
    expect(()=>E.init({...c,buildingSettings:{...c.buildingSettings!,initial:[{...p,city:"unknown"}]}})).toThrow(/known type and city/);
    expect(()=>E.init({...c,buildingSettings:{...c.buildingSettings!,initial:[{...p,count:2}]}})).toThrow(/per-city/i);
    expect(()=>E.init({...c,buildingSettings:{...c.buildingSettings!,types:[{...c.buildingSettings!.types[0],supply:0}]}})).toThrow(/supply exceeded/);
    const save=E.fresh(c);save.game.buildings!.placements.push({...p});
    expect(()=>E.restore(JSON.stringify(save))).toThrow(/Duplicate/);
  });
  it("upgrades old profile defaults but never invents buildings for an active legacy save",()=>{
    const profile=configurationFromGame();delete profile.buildingSettings;
    expect(restoreConfiguration(JSON.stringify(profile)).buildingSettings!.initial).toHaveLength(1);
    const c=base();delete c.buildingSettings;
    let save=E.fresh(c);save=E.commit(save,"Start",E.finishSetup);
    const restored=E.restore(JSON.stringify(save));
    expect(restored.game.buildings).toBeUndefined();
    const settings=H.defaultBuildingSettings(c.cities);
    const next=E.commit(restored,"Record observed buildings",g=>H.enableBuildingTracking(g,{...settings,initial:[]},[{type:research,city:id(g,"Miami"),count:1}]));
    expect(H.buildingCount(next.game,research,id(next.game,"Atlanta"))).toBe(0);
    expect(H.buildingCount(next.game,research,id(next.game,"Miami"))).toBe(1);
    expect(E.rewind(next,restored.history.length).game.buildings).toBeUndefined();
    expect(()=>H.enableBuildingTracking(next.game,settings,[])).toThrow(/already enabled/);
  });
  it("validates configurable custom profiles and supports no starting buildings",()=>{
    const config=configurationFromGame();
    config.buildingSettings!.initial=[];
    expect(validateConfiguration(config)).toEqual(config);
    expect(E.fresh(newGameConfig(config)).game.buildings!.placements).toEqual([]);
  });
});
describe("building-related alerts and events",()=>{
  it("evaluates conditions by type, pool and city only when recorded",()=>{
    const g=E.init(base());
    const built:A.Condition={kind:"building-count",name:"Research station",scope:"built",comparison:"atLeast",value:2};
    const available:A.Condition={...built,scope:"available",comparison:"equals",value:5};
    const city:A.Condition={...built,scope:"city",city:"Miami",comparison:"atLeast",value:1};
    expect(A.matchesCondition(built,g)).toBe(false);
    expect(A.matchesCondition(available,g)).toBe(true);
    H.constructBuilding(g,research,id(g,"Miami"));
    expect(A.matchesCondition(built,g)).toBe(true);
    expect(A.matchesCondition(available,g)).toBe(false);
    expect(A.matchesCondition(city,g)).toBe(true);
    expect(A.METRICS.citiesWithBuildings.read(g)).toBe(2);
    expect(A.matchesCondition({...city,name:"Unknown building",comparison:"equals",value:0},g)).toBe(false);
    const legacy=base();delete legacy.buildingSettings;
    expect(A.matchesCondition({...available,comparison:"equals",value:0},E.init(legacy))).toBe(false);
    const alert:A.AlertDefinition={id:"b",title:"Building",message:"Review board",trigger:{kind:"all",conditions:[city]}};
    A.validateDefinition(alert);
    expect(A.pendingAlerts(A.freshAlerts(),[alert],g)).toHaveLength(1);
  });
  it("records Government Grant and its placement as one atomic undoable action",()=>{
    const g=grantGame(),save:E.Save={version:1,game:g,history:[]};
    expect(()=>E.commit(save,"Grant",n=>V.playEvent(n,1,"government-grant",{buildingCity:id(n,"Miami")}))).toThrow(/physical card/);
    expect(()=>E.commit(save,"Grant",n=>V.playEvent(n,1,"government-grant",{buildingCity:id(n,"Atlanta"),buildingEligibleConfirmed:true}))).toThrow(/limit/i);
    const next=E.commit(save,"Grant",n=>V.playEvent(n,1,"government-grant",{buildingCity:id(n,"Miami"),buildingEligibleConfirmed:true}));
    expect(next.game.playerDiscard).toContain("government-grant");
    expect(H.buildingCount(next.game,research,id(next.game,"Miami"))).toBe(1);
    expect(H.availableCount(next.game,research)).toBe(4);
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("relocates a station when Government Grant has an empty pool",()=>{
    const g=grantGame(1);
    const next=E.commit({version:1,game:g,history:[]},"Grant",n=>V.playEvent(n,1,"government-grant",{buildingCity:id(n,"Miami"),buildingFrom:id(n,"Atlanta"),buildingEligibleConfirmed:true}));
    expect(H.builtCount(next.game,research)).toBe(1);
    expect(H.buildingCount(next.game,research,id(next.game,"Atlanta"))).toBe(0);
    expect(H.buildingCount(next.game,research,id(next.game,"Miami"))).toBe(1);
    expect(next.game.playerDiscard).toContain("government-grant");
  });
});
