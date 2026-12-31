import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as G from "./gameRules";
import * as M from "./movement";
import * as T from "./actions";
import * as B from "./cubes";
import * as R from "./boardState";
import * as H from "./buildings";
import {configurationFromGame,newGameConfig,restoreConfiguration} from "./configuration";
import {resolveCharacterModifiers,validateCharacterModifiers,type CharacterModifierEntry} from "./characterModifiers";
const city=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
const roles=["Custom A","Custom B"];
function setup(entries:CharacterModifierEntry[]){
  const config=configurationFromGame();
  config.characterCatalogue.push(...roles);config.characters=roles;config.characterModifiers=entries;
  const g=E.init({...newGameConfig(restoreConfiguration(JSON.stringify(config))),playerMode:"physical",initialInfections:0,handSize:1,cubeSettings:B.defaultCubeSettings(0)});
  E.setCharacterAssignments(g,roles);
  E.setupHand(g,0,city(g,"Chicago"));E.setupHand(g,1,city(g,"Paris"));
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,0,0);
  return g;
}
describe("character modifier configuration",()=>{
  it("inherits legacy settings until explicitly overridden, including an empty override",()=>{
    const config=configurationFromGame();
    expect(resolveCharacterModifiers(config," medic ").treatAll).toBe(true);
    config.movementSettings!.medicArrival=false;
    expect(resolveCharacterModifiers(config,"Medic").removeCuredOnArrival).toBe(false);
    config.characterModifiers=[{character:"MEDIC",modifiers:{}}];
    expect(resolveCharacterModifiers(config,"Medic")).toEqual({});
    expect(resolveCharacterModifiers(config,"Researcher").shareAnyCityCard).toBe(true);
  });
  it("uses custom roles for the planner, actual payment, and separate turn budgets",()=>{
    const g=setup([{character:roles[0],modifiers:{extraActions:1,buildWithoutCityCard:true,cureWithoutStation:true,cureCardDiscount:4}},{character:roles[1],modifiers:{shareAnyCityCard:true}}]);
    expect(T.actionSummary(g)?.remaining).toBe(5);
    expect(G.shareOptions(g)).toEqual([{giver:1,receiver:0,card:city(g,"Paris"),city:city(g,"Atlanta")}]);
    R.setPlayerLocation(g,0,city(g,"Miami"));
    const build=M.planActions(g,0,"build").destinations.get(city(g,"Miami"))!.find(p=>p.cost===1)!;
    expect(build.cards).toEqual([]);
    const built=M.simulateJourney(g,build.steps).game;
    expect(H.buildingCount(built,H.RESEARCH_STATION,city(g,"Miami"))).toBe(1);
    const cure=M.planActions(g,0,"cure").destinations.get(city(g,"Miami"))!.find(p=>p.cost===1)!;
    expect(cure.cards).toEqual([city(g,"Chicago")]);
    const done=M.simulateJourney(g,cure.steps).game;
    expect(done.boardState!.diseases.Blue).not.toBe("uncured");
    expect(E.restore(E.serializeSave({version:1,game:done,history:[]})).game).toEqual(done);
    E.alignGuide(g,1,"actions",0,0,7);T.correctActionBudget(g,0,0);
    expect(T.actionSummary(g)?.remaining).toBe(4);
  });
  it("applies arrival and treatment to the moved pawn, sharing to the giver, and cure removal to the affected pawn",()=>{
    const g=setup([{character:roles[0],modifiers:{directOtherPawns:true,rendezvous:true}},{character:roles[1],modifiers:{removeCuredOnArrival:true,removeOnCure:true,treatAll:true}}]);
    const chicago=city(g,"Chicago"),atlanta=city(g,"Atlanta");
    B.setCubeCount(g,chicago,"Blue",2);B.setCubeCount(g,atlanta,"Yellow",2);
    R.setDiseaseState(g,"Blue","cured");
    expect(G.medicArrivalPreview(g,0,chicago).removed).toEqual([]);
    expect(G.medicArrivalPreview(g,1,chicago).removed).toEqual([{color:"Blue",count:2}]);
    expect(G.treatmentAfter(g,1,"Yellow",2)).toBe(0);
    expect(G.treatmentAfter(g,0,"Yellow",2)).toBe(1);
    expect(G.movablePlayers(g)).toEqual([0,1]);
    G.discoverCure(g,"Yellow");
    expect(B.cubeCount(g,atlanta,"Yellow")).toBe(0);
  });
  it("rejects duplicate names, unknown keys and invalid modifier values",()=>{
    for(const entries of [[{character:"A",modifiers:{}},{character:" a ",modifiers:{}}],[{character:"A",modifiers:{unknown:true}}],[{character:"A",modifiers:{extraActions:996}}],[{character:"A",modifiers:{treatAll:"yes"}}]])expect(()=>validateCharacterModifiers(entries)).toThrow();
  });
});
