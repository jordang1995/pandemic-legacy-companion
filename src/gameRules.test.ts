import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as G from "./gameRules";
import * as M from "./movement";
import * as B from "./cubes";
import * as R from "./boardState";
import * as V from "./events";
import * as T from "./actions";
import {configurationFromGame,newGameConfig} from "./configuration";

const city=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
function setup(automatic=true,tracked=true) {
  const g=E.init({...newGameConfig(configurationFromGame()),playerMode:"physical",
    infectionMode:"physical",initialInfections:0,handSize:1,
    events:[{id:"air",name:"Airlift"}],cubeSettings:tracked?B.defaultCubeSettings(0):undefined,
    movementSettings:{...G.defaultMovementSettings(),medicArrival:automatic}});
  E.setCharacterAssignments(g,["Medic","Researcher"]);
  E.setupHand(g,0,city(g,"Atlanta"));E.setupHand(g,1,"air");
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,0,0);
  if(tracked) {
    B.setCubeCount(g,city(g,"Chicago"),"Blue",2);
    B.setCubeCount(g,city(g,"Chicago"),"Yellow",1);
  }
  R.setDiseaseState(g,"Blue","cured");
  return g;
}
describe("shared atomic rules and effects",()=>{
  it("applies the same Medic arrival through direct movement, a planned step and Airlift",()=>{
    const game=setup(),destination=city(game,"Chicago"),from=city(game,"Atlanta");
    const save:E.Save={version:1,game,history:[]};
    const road=G.movementOptions(game,0).find(o=>o.method==="road"&&o.to===destination)!;
    const preview=G.medicArrivalPreview(game,0,destination);
    expect(preview).toEqual({removed:[{color:"Blue",count:2}],checkMedic:false});
    const direct=E.commit(save,"Road",g=>G.applyMovement(g,road,[]));
    const planned=M.simulateJourney(game,[{method:"road",player:0,from,to:destination,cards:[]}]);
    expect(planned.game).toEqual(direct.game);
    expect(planned.results[0]).toMatchObject({...preview,eradicated:["Blue"]});
    const event=E.commit(save,"Airlift",g=>V.playEvent(g,1,"air",{movePlayer:0,moveCity:destination}));
    expect(event.game.boardState).toEqual(direct.game.boardState);
    expect(event.game.cubes).toEqual(direct.game.cubes);
    expect(event.game.playerDiscard).toEqual(["air"]);
    expect(T.actionSummary(event.game)?.spent).toBe(0);
    expect(T.actionSummary(direct.game)?.spent).toBe(1);
    expect(E.restore(E.serializeSave(event))).toEqual(event);
    expect(E.rewind(event,0).game).toEqual(game);
    expect(B.cubeCount(game,destination,"Blue")).toBe(2);
  });
  it("respects disabled automatic Medic effects and leaves manual observations free of side effects",()=>{
    const manual=setup(),destination=city(manual,"Chicago");
    R.setPlayerLocation(manual,0,destination);
    expect(B.cubeCount(manual,destination,"Blue")).toBe(2);
    expect(T.actionSummary(manual)?.spent).toBe(0);
    const disabled=setup(false);
    expect(G.medicArrivalPreview(disabled,0,destination)).toEqual({removed:[],checkMedic:false});
    V.playEvent(disabled,1,"air",{movePlayer:0,moveCity:destination});
    expect(B.cubeCount(disabled,destination,"Blue")).toBe(2);
    expect(disabled.boardState!.diseases.Blue).toBe("cured");
  });
  it("does not invent untracked removals, and previews non-active Medic arrival without charging actions",()=>{
    const game=setup(true,false),destination=city(game,"Chicago");
    E.alignGuide(game,1,"actions",0,0,7);T.correctActionBudget(game,0,0);
    expect(G.medicArrivalPreview(game,0,destination)).toEqual({removed:[],checkMedic:true});
    V.playEvent(game,1,"air",{movePlayer:0,moveCity:destination});
    expect(game.boardState!.locations[0]).toBe(destination);
    expect(game.cubes).toBeUndefined();
    expect(T.actionSummary(game)?.spent).toBe(0);
    E.check(game);
  });
});
