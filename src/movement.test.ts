import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as M from "./movement";
import * as T from "./actions";
import * as H from "./buildings";
import * as R from "./boardState";
import * as B from "./cubes";
import {configurationFromGame,newGameConfig,restoreConfiguration} from "./configuration";

const city=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
const setup=(role:string="Scientist",other:string="Researcher")=>{
  const g=E.init({...newGameConfig(configurationFromGame()),playerMode:"physical",initialInfections:0,handSize:4,cubeSettings:B.defaultCubeSettings(0)});
  E.setCharacterAssignments(g,[role,other]);
  for(const name of ["Atlanta","Chicago","Paris","Essen"])E.setupHand(g,0,city(g,name));
  for(const name of ["Miami","Bogota","Lima","Santiago"])E.setupHand(g,1,city(g,name));
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,0,0);
  return g;
};
const option=(g:E.Game,method:M.MovementMethod,name:string,player=0)=>M.movementOptions(g,player).find(o=>o.method===method&&o.to===city(g,name))!;
const save=(g:E.Game):E.Save=>({version:1,game:g,history:[]});
describe("legal physical movement",()=>{
  it("generates only adjacent road destinations and undoes the action with the pawn",()=>{
    const g=setup(), atlanta=city(g,"Atlanta"), chicago=city(g,"Chicago");
    expect(option(g,"road","Paris")).toBeUndefined();
    expect(option(g,"road","Atlanta")).toBeUndefined();
    expect(option(g,"road","Chicago")).toMatchObject({from:atlanta,to:chicago,cardCount:0,cost:1});
    const moved=E.commit(save(g),"Drive",n=>M.applyMovement(n,option(g,"road","Chicago"),[]));
    expect(moved.game.boardState!.locations[0]).toBe(chicago);
    expect(T.actionSummary(moved.game)?.remaining).toBe(3);
    expect(moved.game.hands).toEqual(g.hands);
    expect(E.restore(JSON.stringify(moved))).toEqual(moved);
    expect(E.rewind(moved,0).game).toEqual(g);
    expect(()=>M.applyMovement(moved.game,option(g,"road","Chicago"),[])).toThrow(/no longer legal/);
  });
  it("validates direct, charter, shuttle, and panic endpoints",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),paris=city(g,"Paris");
    expect(option(g,"direct","Paris").eligibleCards).toEqual([paris]);
    expect(option(g,"direct","Miami")).toBeUndefined();
    expect(option(g,"charter","Paris").eligibleCards).toEqual([atlanta]);
    expect(option(g,"shuttle","Paris")).toBeUndefined();
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    expect(option(g,"shuttle","Paris").cardCount).toBe(0);
    R.setPanic(g,paris,2);
    for(const method of ["direct","charter","shuttle"] as const)expect(option(g,method,"Paris")).toBeUndefined();
    R.setPanic(g,paris,0);R.setPanic(g,atlanta,2);
    expect(option(g,"direct","Paris")).toBeUndefined();
    expect(option(g,"road","Chicago")).toBeTruthy();
    R.setPanic(g,atlanta,0);
    const moved=E.commit(save(g),"Fly",n=>M.applyMovement(n,option(n,"direct","Paris"),[paris]));
    expect(moved.game.hands[0]).not.toContain(paris);
    expect(moved.game.playerDiscard).toContain(paris);
    expect(T.actionSummary(moved.game)?.remaining).toBe(3);
  });
  it("requires exact distinct color payments for severe panic and blocks unknown data",()=>{
    const g=setup(),chicago=city(g,"Chicago"),miami=city(g,"Miami"),paris=city(g,"Paris"),essen=city(g,"Essen");
    R.setPanic(g,chicago,4);
    expect(option(g,"road","Chicago").cardCount).toBe(1);
    R.setPanic(g,chicago,5);
    const o=option(g,"road","Chicago");
    expect(o.cardCount).toBe(2);
    expect(()=>M.applyMovement(g,o,[paris,paris])).toThrow(/distinct/);
    expect(()=>M.applyMovement(g,o,[paris,miami])).toThrow(/distinct/);
    expect(T.actionSummary(g)?.spent).toBe(0);
    M.applyMovement(g,o,[paris,essen]);
    expect(g.playerDiscard).toEqual([paris,essen]);
    expect(g.boardState!.locations[0]).toBe(chicago);
    R.setPanic(g,city(g,"Atlanta"),null);
    expect(option(g,"road","Atlanta")).toBeUndefined();
    g.config.movementSettings={...M.defaultMovementSettings(),roadCardAt:0,roadSecondCardAt:0};
    expect(option(g,"road","Atlanta").cardCount).toBe(0);
  });
  it("moves a consenting other pawn with the dispatcher's cards or joins a pawn",()=>{
    const g=setup("Dispatcher","Medic"),paris=city(g,"Paris"),miami=city(g,"Miami");
    expect(M.movablePlayers(g)).toEqual([0,1]);
    const flight=option(g,"direct","Paris",1);
    expect(flight.eligibleCards).toEqual([paris]);
    expect(()=>M.applyMovement(g,flight,[paris])).toThrow(/permission/);
    M.applyMovement(g,flight,[paris],true);
    expect(g.boardState!.locations[1]).toBe(paris);
    expect(g.hands[1]).toContain(miami);
    expect(g.hands[0]).not.toContain(paris);
    R.setPanic(g,paris,5);
    M.applyMovement(g,option(g,"rendezvous","Paris"),[]);
    expect(g.boardState!.locations[0]).toBe(paris);
    expect(T.actionSummary(g)?.spent).toBe(2);
  });
  it("handles cured cube removal on Medic arrival and keeps manual corrections free",()=>{
    const g=setup("Medic"),chicago=city(g,"Chicago");
    B.setCubeCount(g,chicago,"Blue",2);B.setCubeCount(g,chicago,"Red",1);
    R.setDiseaseState(g,"Blue","cured");
    const next=E.commit(save(g),"Medic moves",n=>M.applyMovement(n,option(n,"road","Chicago"),[]));
    expect(next.game.guide!.lastMovement?.removed).toEqual([{color:"Blue",count:2}]);
    expect(B.cubeCount(next.game,chicago,"Blue")).toBe(0);
    expect(B.cubeCount(next.game,chicago,"Red")).toBe(1);
    expect(next.game.boardState!.diseases.Blue).toBe("eradicated");
    const corrected=E.commit(next,"Correction",n=>R.setPlayerLocation(n,0,city(n,"Atlanta")));
    expect(T.actionSummary(corrected.game)?.spent).toBe(1);
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("rejects moves outside the action phase or without a known budget",()=>{
    const g=setup(),o=option(g,"road","Chicago");
    expect(M.movablePlayers(g)).toEqual([0]);
    expect(option(g,"road","Chicago",1)).toBeUndefined();
    T.correctActionBudget(g,4,0);
    expect(()=>M.applyMovement(g,o,[])).toThrow(/Not enough/);
    delete g.guide!.actionBudget;
    expect(()=>M.applyMovement(g,o,[])).toThrow(/current action count/);
    E.beginPlayerDraw(g);
    expect(()=>M.applyMovement(g,o,[])).toThrow(/active action phase/);
  });
  it("retains editable rule defaults in profiles and rejects malformed thresholds",()=>{
    const c=configurationFromGame();
    expect(c.movementSettings).toEqual(M.defaultMovementSettings());
    c.movementSettings={...M.defaultMovementSettings(),flightBlockAt:0,roadCardAt:0,roadSecondCardAt:0};
    expect(restoreConfiguration(JSON.stringify(c)).movementSettings).toEqual(c.movementSettings);
    expect(()=>E.init({...newGameConfig(c),movementSettings:{...M.defaultMovementSettings(),roadCardAt:6,roadSecondCardAt:5}})).toThrow(/movement rules/);
  });
});

describe("multi-action route planning",()=>{
  const line=(g:E.Game,names:string[])=>{g.config.connections=names.slice(1).map((n,i)=>[city(g,names[i]),city(g,n)]);};
  it("offers a longer card-free journey instead of spending the origin card, within the available budget",()=>{
    const g=setup();line(g,["Atlanta","Chicago","Montreal"]);
    const montreal=city(g,"Montreal"),chicago=city(g,"Chicago");
    expect(M.journeyOptions(g,0).destinations.get(montreal)).toContainEqual(expect.objectContaining({cost:2,cards:[],steps:[expect.objectContaining({to:chicago,method:"road"}),expect.objectContaining({to:montreal,method:"road"})]}));
    expect(M.journeyOptions(g,0).destinations.has(chicago)).toBe(false);
    T.correctActionBudget(g,3,0);
    expect(M.journeyOptions(g,0).destinations.size).toBe(0);
    T.grantBonusActions(g,1);
    expect(M.journeyOptions(g,0).destinations.get(montreal)?.some(r=>r.cost===2)).toBe(true);
  });
  it("keeps exact distinct payments for panic costs and never spends the same card twice",()=>{
    const g=setup();line(g,["Atlanta","Chicago","Montreal"]);
    const chicago=city(g,"Chicago"),montreal=city(g,"Montreal");
    R.setPanic(g,chicago,4);R.setPanic(g,montreal,4);
    const routes=M.journeyOptions(g,0).destinations.get(montreal)!;
    const two=routes.filter(r=>r.cost===2);
    expect(two).toHaveLength(6);
    expect(two.every(r=>r.cards.length===2&&new Set(r.cards).size===2)).toBe(true);
    const route=two[0],bad=structuredClone(route.steps);bad[1].cards=[bad[0].cards[0]];
    const before=structuredClone(g);
    expect(()=>M.applyJourney(g,bad)).toThrow(/distinct/);
    expect(g).toEqual(before);
    M.applyJourney(g,route.steps);
    expect(g.playerDiscard).toEqual(route.cards);
    expect(g.boardState!.locations[0]).toBe(montreal);
    expect(T.actionSummary(g)?.spent).toBe(2);
  });
  it("handles road, shuttle and charter combinations with the live hand",()=>{
    const g=setup();line(g,["Atlanta","Chicago"]);
    const chicago=city(g,"Chicago"),paris=city(g,"Paris"),tokyo=city(g,"Tokyo");
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    const routes=M.journeyOptions(g,0).destinations.get(tokyo)!;
    expect(routes).toEqual(expect.arrayContaining([
      expect.objectContaining({cost:2,cards:[chicago],steps:[expect.objectContaining({method:"road"}),expect.objectContaining({method:"charter"})]}),
      expect.objectContaining({cost:2,cards:[paris],steps:[expect.objectContaining({method:"shuttle"}),expect.objectContaining({method:"charter"})]})]));
    R.setPanic(g,chicago,2);
    expect(M.journeyOptions(g,0).destinations.get(tokyo)?.some(r=>r.cards.includes(chicago))).toBe(false);
  });
  it("applies intermediate Medic effects and saves and undoes the entire journey",()=>{
    const g=setup("Medic");line(g,["Atlanta","Chicago","Montreal"]);
    const chicago=city(g,"Chicago"),montreal=city(g,"Montreal");
    B.setCubeCount(g,chicago,"Blue",2);B.setCubeCount(g,montreal,"Blue",1);
    R.setDiseaseState(g,"Blue","cured");
    const route=M.journeyOptions(g,0).destinations.get(montreal)!.find(r=>r.cost===2&&r.cards.length===0)!;
    const preview=M.simulateJourney(g,route.steps);
    expect(B.cubeCount(g,chicago,"Blue")).toBe(2);
    expect(preview.results.map(s=>s.removed)).toEqual([[{color:"Blue",count:2}],[{color:"Blue",count:1}]]);
    const saved=E.commit(save(g),"Journey",n=>M.applyJourney(n,route.steps));
    expect(saved.history).toHaveLength(1);expect(saved.game.boardState!.diseases.Blue).toBe("eradicated");
    expect(saved.game.guide!.lastJourney).toEqual(preview.results);
    expect(E.restore(JSON.stringify(saved))).toEqual(saved);
    expect(E.rewind(saved,0).game).toEqual(g);
  });
  it("requires Dispatcher permission and stops at a notification boundary",()=>{
    const g=setup("Dispatcher","Medic");line(g,["Atlanta","Chicago","Montreal"]);
    const chicago=city(g,"Chicago"),montreal=city(g,"Montreal");
    const route=M.journeyOptions(g,1).destinations.get(montreal)!.find(r=>r.cost===2&&r.cards.length===0)!;
    expect(()=>M.applyJourney(g,route.steps)).toThrow(/permission/);
    const next=E.commit(save(g),"Journey",n=>M.applyJourney(n,route.steps,true,state=>state.boardState!.locations[1]===chicago));
    expect(next.game.boardState!.locations).toEqual([city(g,"Atlanta"),chicago]);
    expect(next.game.guide!.journeyInterrupted).toBe(true);
    expect(next.game.guide!.lastJourney).toHaveLength(1);
    expect(T.actionSummary(next.game)?.remaining).toBe(3);
    expect(E.restore(JSON.stringify(next))).toEqual(next);
  });
});

describe("explicit research station construction",()=>{
  it("spends the current city card and one action, saves and undoes the station",()=>{
    const g=setup(),chicago=city(g,"Chicago");
    R.setPlayerLocation(g,0,chicago);
    const option=M.buildOptions(g,0)[0];
    expect(option).toMatchObject({from:chicago,to:chicago,cost:1,eligibleCards:[chicago]});
    expect(M.buildOptions(g,1)).toEqual([]);
    const next=E.commit(save(g),"Build",n=>M.applyBuild(n,option,[chicago]));
    expect(H.buildingCount(next.game,H.RESEARCH_STATION,chicago)).toBe(1);
    expect(T.actionSummary(next.game)?.remaining).toBe(3);
    expect(next.game.playerDiscard).toEqual([chicago]);
    expect(next.game.guide!.lastMovement?.method).toBe("build");
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    expect(E.rewind(next,0).game).toEqual(g);
    expect(M.buildOptions(next.game,0)).toEqual([]);
  });
  it("validates panic, matching payment, pool, and the active pawn; supports configurable free construction",()=>{
    const g=setup("Dispatcher"),chicago=city(g,"Chicago");
    R.setPlayerLocation(g,0,chicago);R.setPlayerLocation(g,1,chicago);
    const option=M.buildOptions(g,0)[0];
    expect(()=>M.applyBuild(g,{...option,player:1},[chicago])).toThrow(/no longer legal/);
    expect(()=>M.applyBuild(g,option,[city(g,"Paris")])).toThrow(/required city card/);
    R.setPanic(g,chicago,2);
    expect(M.buildOptions(g,0)).toEqual([]);
    R.setPanic(g,chicago,null);
    expect(M.buildOptions(g,0)).toEqual([]);
    g.config.movementSettings={...M.defaultMovementSettings(),buildBlockAt:0,buildRequiresCityCard:false};
    expect(M.buildOptions(g,0)[0].eligibleCards).toEqual([]);
    expect(T.actionSummary(g)?.spent).toBe(0);
    M.applyBuild(g,M.buildOptions(g,0)[0],[]);
    expect(g.playerDiscard).toEqual([]);
  });
  it("requires explicit relocation if the pool is exhausted",()=>{
    const g=setup(),chicago=city(g,"Chicago"),atlanta=city(g,"Atlanta");
    R.setPlayerLocation(g,0,chicago);
    g.config.buildingSettings!.types.find(t=>t.id===H.RESEARCH_STATION)!.supply=1;
    const options=M.buildOptions(g,0);
    expect(options).toHaveLength(1);
    expect(options[0].relocateFrom).toBe(atlanta);
    expect(()=>M.applyBuild(g,{...options[0],relocateFrom:undefined},[chicago])).toThrow(/no longer legal/);
    M.applyBuild(g,options[0],[chicago]);
    expect(H.buildingCount(g,H.RESEARCH_STATION,atlanta)).toBe(0);
    expect(H.buildingCount(g,H.RESEARCH_STATION,chicago)).toBe(1);
  });
  it("plans build-then-shuttle with the hand and station inventory, including valid relocation choices",()=>{
    const g=setup(),chicago=city(g,"Chicago"),atlanta=city(g,"Atlanta"),paris=city(g,"Paris");
    R.setPlayerLocation(g,0,chicago);g.config.connections=[];
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    g.config.buildingSettings!.types.find(t=>t.id===H.RESEARCH_STATION)!.supply=2;
    const routes=M.journeyOptions(g,0).destinations.get(paris)!;
    const route=routes.find(r=>r.cost===2&&r.steps[0].method==="build")!;
    expect(route.steps.map(s=>s.method)).toEqual(["build","shuttle"]);
    expect(route.cards).toEqual([chicago]);
    expect(route.steps[0].relocateFrom).toBe(atlanta);
    expect(routes.some(r=>r.cost===2&&r.steps[0].method==="build"&&r.steps[0].relocateFrom===paris)).toBe(false);
    const next=E.commit(save(g),"Build and travel",n=>M.applyJourney(n,route.steps));
    expect(next.history).toHaveLength(1);
    expect(next.game.boardState!.locations[0]).toBe(paris);
    expect(H.buildingCount(next.game,H.RESEARCH_STATION,chicago)).toBe(1);
    expect(H.buildingCount(next.game,H.RESEARCH_STATION,atlanta)).toBe(0);
    expect(next.game.playerDiscard).toEqual([chicago]);
    expect(next.game.guide!.lastJourney?.map(s=>s.method)).toEqual(["build","shuttle"]);
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    expect(E.rewind(next,0).game).toEqual(g);
    // A notification after construction must pause before the shuttle.
    const paused=E.commit(save(g),"Build and travel",n=>M.applyJourney(n,route.steps,false,state=>H.buildingCount(state,H.RESEARCH_STATION,chicago)>0));
    expect(paused.game.boardState!.locations[0]).toBe(chicago);
    expect(paused.game.guide!.journeyInterrupted).toBe(true);
    expect(T.actionSummary(paused.game)?.spent).toBe(1);
  });
  it("can discover a journey that first moves to a stationless city then constructs and shuttles",()=>{
    const g=setup(),chicago=city(g,"Chicago"),montreal=city(g,"Montreal"),paris=city(g,"Paris");
    R.setPlayerLocation(g,0,montreal);g.config.connections=[[montreal,chicago]];
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    const route=M.journeyOptions(g,0).destinations.get(paris)!.find(r=>r.steps.map(s=>s.method).join(",")==="road,build,shuttle")!;
    expect(route).toMatchObject({cost:3,cards:[chicago]});
    expect(M.simulateJourney(g,route.steps).game.boardState!.locations[0]).toBe(paris);
  });
});

describe("goal-based construction routes",()=>{
  it("reserves the construction action and city card instead of flying away that card",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),chicago=city(g,"Chicago"),paris=city(g,"Paris");
    g.config.connections=[[atlanta,chicago]];
    // Chicago's card can be used to fly there OR build, but cannot do both.
    const routes=M.buildJourneyOptions(g,0).destinations.get(chicago)!;
    const route=routes.find(r=>r.cost===2&&r.cards.length===1)!;
    expect(route.steps.map(s=>s.method)).toEqual(["road","build"]);
    expect(route.cards).toEqual([chicago]);
    expect(routes.some(r=>r.steps[0].method==="direct"&&r.cards.includes(chicago))).toBe(false);
    // Paris is reachable by a one-action direct flight, but not buildable by it.
    const parisRoutes=M.buildJourneyOptions(g,0).destinations.get(paris)!;
    expect(parisRoutes.some(r=>r.steps[0].method==="charter"&&r.cards.includes(atlanta)&&r.cards.includes(paris))).toBe(true);
    expect(parisRoutes.every(r=>new Set(r.cards).size===r.cards.length)).toBe(true);
    const saved=E.commit(save(g),"Travel & build",n=>M.applyJourney(n,route.steps));
    expect(saved.history).toHaveLength(1);
    expect(saved.game.boardState!.locations[0]).toBe(chicago);
    expect(H.buildingCount(saved.game,H.RESEARCH_STATION,chicago)).toBe(1);
    expect(T.actionSummary(saved.game)?.spent).toBe(2);
    expect(E.rewind(saved,0).game).toEqual(g);
    T.correctActionBudget(g,3,0);
    expect(M.buildJourneyOptions(g,0).destinations.has(chicago)).toBe(false);
    T.grantBonusActions(g,1);
    expect(M.buildJourneyOptions(g,0).destinations.has(chicago)).toBe(true);
  });
  it("omits wasteful construction detours while retaining alternatives that save different cards or actions",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),chicago=city(g,"Chicago"),paris=city(g,"Paris");
    R.setPlayerLocation(g,0,chicago);
    g.config.connections=[[chicago,atlanta]];
    const routes=M.buildJourneyOptions(g,0).destinations.get(paris)!;
    expect(routes.map(r=>({cost:r.cost,cards:r.cards}))).toEqual([
      {cost:2,cards:[chicago,paris]},
      {cost:3,cards:[atlanta,paris]},
    ]);
    // The four-action build Chicago -> shuttle Atlanta -> charter Paris ->
    // build Paris plan spends both travel cards, saving neither.
    expect(routes.some(r=>r.steps.slice(0,-1).some(s=>s.method==="build"))).toBe(false);
    // A longer purely overland plan saving both travel cards remains useful.
    g.config.connections.push([atlanta,city(g,"Montreal")],[city(g,"Montreal"),paris]);
    const overland=M.buildJourneyOptions(g,0).destinations.get(paris)!;
    expect(overland.some(r=>r.cost===4&&r.cards.length===1&&r.cards[0]===paris)).toBe(true);
  });
  it("offers each relocation option with the final construction and computes the resulting inventory",()=>{
    const g=setup(),chicago=city(g,"Chicago"),atlanta=city(g,"Atlanta"),paris=city(g,"Paris");
    g.config.connections=[[atlanta,chicago]];
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    g.config.buildingSettings!.types.find(t=>t.id===H.RESEARCH_STATION)!.supply=2;
    const routes=M.buildJourneyOptions(g,0).destinations.get(chicago)!.filter(r=>r.cost===2&&r.cards.length===1);
    expect(routes.map(r=>r.steps.at(-1)!.relocateFrom)).toEqual(expect.arrayContaining([atlanta,paris]));
    const choice=routes.find(r=>r.steps.at(-1)!.relocateFrom===atlanta)!;
    const preview=M.simulateJourney(g,choice.steps);
    expect(H.buildingCount(g,H.RESEARCH_STATION,atlanta)).toBe(1);
    expect(H.buildingCount(preview.game,H.RESEARCH_STATION,atlanta)).toBe(0);
    expect(M.stationDistances(preview.game,chicago).map(d=>d.city)).toEqual([paris]);
    // A travel-boundary notification must stop before the final build.
    const next=E.commit(save(g),"Travel & build",n=>M.applyJourney(n,choice.steps,false,state=>state.boardState!.locations[0]===chicago));
    expect(H.buildingCount(next.game,H.RESEARCH_STATION,chicago)).toBe(0);
    expect(next.game.hands[0]).toContain(chicago);
    expect(next.game.guide!.journeyInterrupted).toBe(true);
  });
  it("handles standalone construction through the same planner without invalidating saved receipts",()=>{
    const g=setup(),chicago=city(g,"Chicago");R.setPlayerLocation(g,0,chicago);
    T.correctActionBudget(g,3,0);
    const route=M.buildJourneyOptions(g,0).destinations.get(chicago)![0];
    expect(route.cost).toBe(1);
    const next=E.commit(save(g),"Build here",n=>M.applyJourney(n,route.steps));
    expect(next.game.guide!.lastMovement?.method).toBe("build");
    expect(next.game.guide!.lastJourney).toBeUndefined();
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    expect(M.buildJourneyOptions(next.game,0).destinations.size).toBe(0);
  });
  it("measures shortest road-link distances, excluding the candidate itself and reporting disconnected stations",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),chicago=city(g,"Chicago"),montreal=city(g,"Montreal"),paris=city(g,"Paris");
    H.constructBuilding(g,H.RESEARCH_STATION,paris);
    g.config.connections=[[atlanta,chicago],[chicago,montreal]];
    expect(M.stationDistances(g,montreal)).toEqual([{city:atlanta,links:2},{city:paris,links:null}]);
    expect(M.stationDistances(g,atlanta)).toEqual([{city:paris,links:null}]);
    R.setPanic(g,chicago,5);
    expect(M.stationDistances(g,montreal)[0].links).toBe(2);
  });
});

describe("treatment action planning",()=>{
  it("offers partial or full treatment, spends actions, returns cubes, and supports a single undo",()=>{
    const g=setup(),atlanta=city(g,"Atlanta");B.setCubeCount(g,atlanta,"Blue",3);B.setCubeCount(g,atlanta,"Red",2);
    const plans=M.treatmentJourneyOptions(g,0).destinations.get(atlanta)!;
    expect(plans.filter(p=>p.color==="Blue").map(p=>[p.cost,p.before,p.after])).toEqual([[1,3,2],[2,3,1],[3,3,0]]);
    const route=plans.find(p=>p.color==="Blue"&&p.after===1)!;
    const saved=E.commit(save(g),"Treat",n=>M.applyJourney(n,route.steps));
    expect(B.cubeCount(saved.game,atlanta,"Blue")).toBe(1);
    expect(B.cubeCount(saved.game,atlanta,"Red")).toBe(2);
    expect(B.remainingCubes(saved.game,"Blue")).toBe(B.remainingCubes(g,"Blue")!+2);
    expect(T.actionSummary(saved.game)?.remaining).toBe(2);
    expect(saved.game.hands).toEqual(g.hands);
    expect(saved.game.guide!.lastJourney?.map(s=>s.treatment)).toEqual([{color:"Blue",before:3,after:2},{color:"Blue",before:2,after:1}]);
    expect(E.restore(JSON.stringify(saved))).toEqual(saved);
    expect(E.rewind(saved,0).game).toEqual(g);
    expect(()=>M.applyJourney(saved.game,route.steps)).toThrow(/no longer legal/);
  });
  it("reserves treatment actions and keeps card-saving travel alternatives, but hides redundant payments",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),chicago=city(g,"Chicago"),montreal=city(g,"Montreal");
    g.config.connections=[[atlanta,chicago],[chicago,montreal]];B.setCubeCount(g,montreal,"Blue",3);
    const plans=M.treatmentJourneyOptions(g,0).destinations.get(montreal)!;
    expect(plans.some(p=>p.after===1&&p.cost===3&&p.cards.includes(atlanta))).toBe(true);
    expect(plans.some(p=>p.after===1&&p.cost===4&&p.cards.length===0)).toBe(true);
    expect(plans.some(p=>p.after===1&&p.cost===4&&p.cards.includes(atlanta))).toBe(false);
    expect(plans.find(p=>p.after===0)?.cost).toBe(4);
    const route=plans.find(p=>p.after===1&&p.cost===4&&p.cards.length===0)!;
    const saved=E.commit(save(g),"Travel & treat",n=>M.applyJourney(n,route.steps));
    expect(saved.game.boardState!.locations[0]).toBe(montreal);
    expect(B.cubeCount(saved.game,montreal,"Blue")).toBe(1);
    expect(T.actionSummary(saved.game)?.remaining).toBe(0);
    const paused=E.commit(save(g),"Travel & treat",n=>M.applyJourney(n,route.steps,false,state=>state.boardState!.locations[0]===montreal));
    expect(B.cubeCount(paused.game,montreal,"Blue")).toBe(3);
    expect(paused.game.guide!.journeyInterrupted).toBe(true);
  });
  it("handles cured disease eradication, Medic treatment and zero-extra-action Medic arrival",()=>{
    const g=setup(),atlanta=city(g,"Atlanta");B.setCubeCount(g,atlanta,"Blue",3);R.setDiseaseState(g,"Blue","cured");
    const route=M.treatmentJourneyOptions(g,0).destinations.get(atlanta)![0];
    expect(route).toMatchObject({before:3,after:0,cost:1});
    const saved=E.commit(save(g),"Treat cured",n=>M.applyJourney(n,route.steps));
    expect(saved.game.boardState!.diseases.Blue).toBe("eradicated");
    expect(saved.game.guide!.lastMovement?.eradicated).toEqual(["Blue"]);
    expect(E.restore(JSON.stringify(saved))).toEqual(saved);
    const medic=setup("Medic"),chicago=city(medic,"Chicago");
    B.setCubeCount(medic,atlanta,"Red",3);B.setCubeCount(medic,chicago,"Blue",3);R.setDiseaseState(medic,"Blue","cured");
    expect(M.treatmentJourneyOptions(medic,0).destinations.get(atlanta)![0]).toMatchObject({color:"Red",cost:1,after:0});
    const arrival=M.treatmentJourneyOptions(medic,0).destinations.get(chicago)!.find(p=>p.cost===1&&p.cards.length===0)!;
    expect(arrival.steps.map(s=>s.method)).toEqual(["road"]);
    expect(arrival.after).toBe(0);
    M.applyJourney(medic,arrival.steps);
    expect(medic.boardState!.diseases.Blue).toBe("eradicated");
    expect(B.cubeCount(medic,chicago,"Blue")).toBe(0);
    expect(T.actionSummary(medic)?.spent).toBe(1);
  });
  it("honors saved treatment rules and refuses unknown disease or unverified cube counts",()=>{
    const g=setup("Medic"),atlanta=city(g,"Atlanta");B.setCubeCount(g,atlanta,"Blue",3);R.setDiseaseState(g,"Blue","cured");
    g.config.movementSettings={...M.defaultMovementSettings(),treatCubesPerAction:2,treatMedicAll:false,treatCuredAll:false};
    const plans=M.treatmentJourneyOptions(g,0).destinations.get(atlanta)!;
    expect(plans.filter(p=>p.cost===1)).toEqual([expect.objectContaining({after:1})]);
    expect(restoreConfiguration(JSON.stringify(configurationFromGame(g.config))).movementSettings).toEqual(g.config.movementSettings);
    R.setDiseaseState(g,"Blue",null);
    expect(M.treatmentJourneyOptions(g,0).destinations.has(atlanta)).toBe(false);
    R.setDiseaseState(g,"Blue","uncured");g.cubes!.needsReview=true;
    expect(M.treatmentJourneyOptions(g,0).destinations.size).toBe(0);
  });
});

describe("legal card sharing and combined action plans",()=>{
  it("requires colocated players, current city card or Researcher giver, and spends exactly one action",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),miami=city(g,"Miami"),chicago=city(g,"Chicago");
    const choices=M.shareOptions(g);
    expect(choices).toContainEqual({giver:0,receiver:1,city:atlanta,card:atlanta});
    expect(choices).toContainEqual({giver:1,receiver:0,city:atlanta,card:miami});
    expect(choices.some(c=>c.giver===0&&c.card===chicago)).toBe(false);
    const plan=M.sharingJourneyOptions(g,0).destinations.get(atlanta)!.find(p=>p.share.card===miami&&p.cost===1)!;
    const next=E.commit(save(g),"Share",n=>M.applyJourney(n,plan.steps));
    expect(next.game.hands[0]).toContain(miami);expect(next.game.hands[1]).not.toContain(miami);
    expect(next.game.playerDiscard).toEqual(g.playerDiscard);
    expect(T.actionSummary(next.game)?.spent).toBe(1);
    expect(E.restore(JSON.stringify(next))).toEqual(next);expect(E.rewind(next,0).game).toEqual(g);
    R.setPlayerLocation(g,1,chicago);
    expect(M.shareOptions(g)).toEqual([]);
    expect(()=>M.applyJourney(g,plan.steps)).toThrow(/no longer legal/);
    const remote=M.sharingJourneyOptions(g,0).destinations.get(chicago)!.find(p=>p.share.card===miami&&p.cost===2)!;
    expect(remote.steps.map(s=>s.method)).toEqual(["road","share"]);
  });
  it("uses received cards in travel, building and treatment plans without charging a discard for sharing",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),miami=city(g,"Miami"),bogota=city(g,"Bogota");
    g.config.connections=[[atlanta,miami]];
    B.setCubeCount(g,bogota,"Yellow",2);
    const travel=M.journeyOptions(g,0).destinations.get(bogota)!.find(r=>r.steps[0].share?.card===bogota&&r.cost===2)!;
    expect(travel.steps.map(s=>s.method)).toEqual(["share","direct"]);
    expect(travel.cards).toEqual([bogota]);
    const build=M.buildJourneyOptions(g,0).destinations.get(miami)!.find(r=>r.steps[0].share?.card===miami&&r.cost===3)!;
    expect(build.steps.map(s=>s.method)).toEqual(["share","road","build"]);
    const next=E.commit(save(g),"Receive and build",n=>M.applyJourney(n,build.steps));
    expect(H.buildingCount(next.game,H.RESEARCH_STATION,miami)).toBe(1);
    expect(next.game.playerDiscard).toEqual([miami]);expect(next.game.hands[1]).not.toContain(miami);
    expect(E.rewind(next,0).game).toEqual(g);
    const treat=M.treatmentJourneyOptions(g,0).destinations.get(bogota)!.find(r=>r.steps[0].share?.card===bogota&&r.after===0&&r.cost===4)!;
    expect(treat.steps.map(s=>s.method)).toEqual(["share","direct","treat","treat"]);
    const treated=M.simulateJourney(g,treat.steps).game;
    expect(B.cubeCount(treated,bogota,"Yellow")).toBe(0);
    expect(treated.playerDiscard).toEqual([bogota]);
    const paused=M.simulateJourney(g,treat.steps,false,n=>n.hands[0].includes(bogota)).game;
    expect(paused.boardState!.locations[0]).toBe(atlanta);
    expect(paused.guide!.journeyInterrupted).toBe(true);
  });
  it("allows a final share over the hand limit but pauses further actions until resolved",()=>{
    const g=setup(),atlanta=city(g,"Atlanta"),miami=city(g,"Miami");g.guide!.handLimit=4;
    const plan=M.sharingJourneyOptions(g,0).destinations.get(atlanta)!.find(p=>p.share.card===miami&&p.cost===1)!;
    expect(M.journeyOptions(g,0).destinations.get(miami)?.some(p=>p.steps.some(s=>s.share))).not.toBe(true);
    M.applyJourney(g,plan.steps);
    expect(E.excessHands(g)).toEqual([0]);expect(T.canRecordActions(g)).toBe(false);
    expect(()=>E.beginPlayerDraw(g)).toThrow(/hand limit/);
    expect(()=>T.performAction(g,1)).toThrow(/hand limit/);
    E.moveHand(g,0,miami,"discard");expect(T.canRecordActions(g)).toBe(true);
  });
  it("supports saved sharing rules and only the giver's Researcher exception",()=>{
    const g=setup("Researcher","Scientist"),atlanta=city(g,"Atlanta"),miami=city(g,"Miami"),chicago=city(g,"Chicago");
    expect(M.shareOptions(g).some(s=>s.giver===0&&s.card===chicago)).toBe(true);
    expect(M.shareOptions(g).some(s=>s.giver===1&&s.card===miami)).toBe(false);
    g.config.movementSettings={...M.defaultMovementSettings(),researcherShareAny:false};
    expect(M.shareOptions(g)).toEqual([{giver:0,receiver:1,city:atlanta,card:atlanta}]);
    g.config.movementSettings.shareRequiresCityCard=false;
    expect(M.shareOptions(g).some(s=>s.giver===1&&s.card===miami)).toBe(true);
    expect(restoreConfiguration(JSON.stringify(configurationFromGame(g.config))).movementSettings).toEqual(g.config.movementSettings);
  });
});
