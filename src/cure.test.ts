import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as M from "./movement";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
import * as T from "./actions";
import {configurationFromGame,newGameConfig} from "./configuration";

const city=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
const setup=(roles:string[],hands:string[][],settings:Partial<M.MovementSettings>={},trackCubes=true)=>{
  const g=E.init({...newGameConfig(configurationFromGame()),playerMode:"physical",initialInfections:0,handSize:hands[0].length,cubeSettings:trackCubes?B.defaultCubeSettings(0):undefined,movementSettings:{...M.defaultMovementSettings(),...settings}});
  E.setCharacterAssignments(g,roles);
  hands.forEach((list,i)=>list.forEach(n=>E.setupHand(g,i,city(g,n))));
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,0,0);
  return g;
};
const plans=(g:E.Game,color:E.Color,at:string)=>M.cureJourneyOptions(g,0).destinations.get(city(g,at))?.filter(p=>p.color===color)??[];
const save=(g:E.Game):E.Save=>({version:1,game:g,history:[]});
const blue=["Atlanta","Chicago","Paris","Essen"],yellow=["Miami","Bogota","Lima","Santiago"];

describe("tracked cure actions",()=>{
  it("requires five matching cards, or four for the Scientist, and preserves different payments",()=>{
    const g=setup(["Scientist","Medic"],[[...blue,"London"],[...yellow,"Lagos"]]);
    B.setCubeCount(g,city(g,"Paris"),"Blue",1);
    const here=plans(g,"Blue","Atlanta").filter(p=>p.cost===1);
    expect(here).toHaveLength(5);
    const selected=here.find(p=>!p.cards.includes(city(g,"Atlanta")))!;
    const next=E.commit(save(g),"Cure",n=>M.applyJourney(n,selected.steps));
    expect(next.game.boardState!.diseases.Blue).toBe("cured");
    expect(next.game.hands[0]).toEqual([city(g,"Atlanta")]);
    expect(next.game.playerDiscard).toEqual(selected.cards);
    expect(T.actionSummary(next.game)?.spent).toBe(1);
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    expect(E.rewind(next,0).game).toEqual(g);
    expect(()=>M.applyCure(next.game,selected.steps[0])).toThrow(/no longer legal/);
    const ordinary=setup(["Researcher","Medic"],[[...blue,"London"],[...yellow,"Lagos"]]);
    expect(plans(ordinary,"Blue","Atlanta").filter(p=>p.cost===1).map(p=>p.cards.length)).toEqual([5]);
  });
  it("rejects wrong colors, repeat payments, lack of station, insufficient actions and unknown disease state",()=>{
    const g=setup(["Scientist","Medic"],[blue,yellow]);
    const route=plans(g,"Blue","Atlanta").find(p=>p.cost===1)!;
    const step=route.steps[0];
    for(const cards of [[...step.cards.slice(0,3),city(g,"Miami")],[step.cards[0],step.cards[0],...step.cards.slice(2)],step.cards.slice(1)])expect(()=>M.applyCure(g,{...step,cards})).toThrow(/distinct/);
    R.setPlayerLocation(g,0,city(g,"Paris"));expect(()=>M.applyCure(g,{...step,from:city(g,"Paris"),to:city(g,"Paris")})).toThrow(/no longer legal/);
    R.setPlayerLocation(g,0,city(g,"Atlanta"));R.setDiseaseState(g,"Blue",null);
    expect(plans(g,"Blue","Atlanta")).toEqual([]);
    R.setDiseaseState(g,"Blue","uncured");T.correctActionBudget(g,4,0);expect(()=>M.applyCure(g,step)).toThrow(/Not enough actions/);
    expect(g.hands[0]).toHaveLength(4);
  });
  it("receives a matching card from a Researcher before curing, and never double spends a payment",()=>{
    const g=setup(["Scientist","Researcher"],[["Atlanta","Chicago","Paris","Miami"],["Essen","Bogota","Lima","Santiago"]]);
    const route=plans(g,"Blue","Atlanta").find(p=>p.cost===2)!;
    expect(route.steps.map(s=>s.method)).toEqual(["share","cure"]);
    expect(route.steps[0].share).toMatchObject({giver:1,receiver:0,card:city(g,"Essen")});
    const next=E.commit(save(g),"Share and cure",n=>M.applyJourney(n,route.steps));
    expect(next.game.hands[1]).not.toContain(city(g,"Essen"));
    expect(next.game.playerDiscard).toEqual(route.cards);
    expect(next.game.boardState!.diseases.Blue).toBe("eradicated");
    expect(next.game.guide!.lastJourney?.at(-1)?.cureColor).toBe("Blue");
    expect(E.restore(JSON.stringify(next))).toEqual(next);
    const paused=M.simulateJourney(g,route.steps,false,()=>true);
    expect(paused.results.map(r=>r.method)).toEqual(["share"]);
    expect(paused.game.boardState!.diseases.Blue).toBe("uncured");
    expect(paused.game.guide!.journeyInterrupted).toBe(true);
  });
  it("finds travel and build routes, reserving cure cards rather than double spending them",()=>{
    const g=setup(["Scientist","Medic"],[[...blue,"Miami"],[...yellow.filter(n=>n!=="Miami"),"Lagos","Kinshasa"]]);
    R.setPlayerLocation(g,0,city(g,"Miami"));
    const travel=plans(g,"Blue","Atlanta").find(p=>p.cost===2)!;
    expect(travel.steps.map(s=>s.method)).toEqual(["road","cure"]);
    const build=plans(g,"Blue","Miami").find(p=>p.cost===2)!;
    expect(build.steps.map(s=>s.method)).toEqual(["build","cure"]);
    expect(build.cards).toEqual([city(g,"Miami"),...blue.map(n=>city(g,n))]);
    const next=M.simulateJourney(g,build.steps).game;
    expect(H.buildingCount(next,H.RESEARCH_STATION,city(g,"Miami"))).toBe(1);
    expect(next.boardState!.diseases.Blue).toBe("eradicated");
    expect(new Set(next.playerDiscard).size).toBe(5);
    R.setPlayerLocation(g,0,city(g,"Chicago"));
    expect(plans(g,"Blue","Chicago").some(p=>p.steps.at(-2)?.method==="build")).toBe(false);
  });
  it("removes newly cured cubes at another Medic's city and records automatic eradication",()=>{
    const g=setup(["Scientist","Medic"],[blue,yellow]);
    R.setPlayerLocation(g,1,city(g,"Paris"));B.setCubeCount(g,city(g,"Paris"),"Blue",2);B.setCubeCount(g,city(g,"Paris"),"Yellow",1);
    const route=plans(g,"Blue","Atlanta").find(p=>p.cost===1)!;
    const next=E.commit(save(g),"Cure",n=>M.applyJourney(n,route.steps));
    expect(next.game.guide!.lastMovement).toMatchObject({cureColor:"Blue",cureRemovals:[{city:city(g,"Paris"),count:2}],eradicated:["Blue"]});
    expect(next.game.boardState!.diseases.Blue).toBe("eradicated");
    expect(B.cubeCount(next.game,city(g,"Paris"),"Yellow")).toBe(1);
    expect(E.restore(JSON.stringify(next))).toEqual(next);
  });
  it("uses configurable color requirements and station/Medic rules, preserving manual tracking",()=>{
    const settings={cureCardsRequired:3,cureCardsByColor:{Blue:2},scientistCureDiscount:0,cureRequiresStation:false,medicCureRemoval:false};
    const g=setup(["Scientist","Medic"],[["Chicago","Paris"],["Miami","Bogota"]],settings);
    R.setPlayerLocation(g,0,city(g,"Chicago"));R.setPlayerLocation(g,1,city(g,"Paris"));B.setCubeCount(g,city(g,"Paris"),"Blue",2);
    const route=plans(g,"Blue","Chicago").find(p=>p.cost===1)!;
    M.applyJourney(g,route.steps);
    expect(g.boardState!.diseases.Blue).toBe("cured");
    expect(B.cubeCount(g,city(g,"Paris"),"Blue")).toBe(2);
    const manual=setup(["Scientist","Medic"],[blue,yellow],{},false);
    M.applyJourney(manual,plans(manual,"Blue","Atlanta").find(p=>p.cost===1)!.steps);
    expect(manual.boardState!.diseases.Blue).toBe("cured");
    expect(manual.guide!.lastMovement?.cureManualMedicCities).toEqual([city(manual,"Atlanta")]);
    expect(()=>M.validateMovementSettings({...M.defaultMovementSettings(),cureCardsRequired:0})).toThrow(/Invalid cure rules/);
  });
});
