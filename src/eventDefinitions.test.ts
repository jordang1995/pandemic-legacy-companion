import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as V from "./events";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
import * as T from "./actions";
import {configurationFromGame,newGameConfig,restoreConfiguration} from "./configuration";
import {resolveEventEffect,validateEventDefinitions,type EventEffect} from "./eventDefinitions";
const name="Revealed custom event";
const city=(g:E.Game,n:string)=>g.config.cities.find(c=>c.name===n)!.id;
function game(effect:EventEffect){
  const config=configurationFromGame();
  config.eventCatalogue.push(name);config.funding=1;config.setupRandomization!.events=false;config.fixedEvents=[name];
  config.eventDefinitions=[{event:name,effect}];
  const g=E.init({...newGameConfig(restoreConfiguration(JSON.stringify(config))),initialInfections:0,handSize:1,playerMode:"physical",cubeSettings:B.defaultCubeSettings(0)});
  E.setupHand(g,1,g.config.events[0].id);E.setupHand(g,0,city(g,"Chicago"));E.finishSetup(g);
  E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,0,0);
  return g;
}
const id=(g:E.Game)=>g.config.events[0].id;
const save=(g:E.Game):E.Save=>({version:1,game:g,history:[]});
describe("shared configured event effects",()=>{
  it("reuses bonus action tracking and enforces action phase restrictions",()=>{
    const g=game({kind:"bonus",amount:3,actionsOnly:true});
    const next=E.commit(save(g),"Event",n=>V.playEvent(n,1,id(n)));
    expect(T.actionSummary(next.game)).toMatchObject({remaining:7,spent:0,bonus:3});
    expect(E.rewind(next,0).game).toEqual(g);
    E.alignGuide(g,0,"hand",2,0,7);
    expect(V.eventUnavailable(g,V.heldEvents(g)[0])).toMatch(/action phase/);
    expect(()=>V.playEvent(g,1,id(g))).toThrow(/action phase/);
  });
  it("removes cubes in multiple cities, rejects excessive selections without partial mutations, and undoes together",()=>{
    const g=game({kind:"removeCubes",amount:3}),a=city(g,"Chicago"),b=city(g,"Miami");
    B.setCubeCount(g,a,"Blue",2);B.setCubeCount(g,b,"Yellow",2);
    const before=structuredClone(g);
    expect(()=>V.playEvent(g,1,id(g),{cubes:[{city:a,color:"Blue"},{city:b,color:"Yellow"},{city:a,color:"Red"}]})).toThrow();
    expect(g).toEqual(before);
    const result=E.commit(save(g),"Event",n=>V.playEvent(n,1,id(g),{cubes:[{city:a,color:"Blue"},{city:b,color:"Yellow"},{city:a,color:"Blue"}]}));
    expect(B.cubeCount(result.game,a,"Blue")).toBe(0);expect(B.cubeCount(result.game,b,"Yellow")).toBe(1);
    expect(T.actionSummary(result.game)?.spent).toBe(0);expect(E.rewind(result,0).game).toEqual(before);
  });
  it("uses the same configured construction destinations for availability and execution",()=>{
    const g=game({kind:"build",panicLimit:2}),a=city(g,"Miami"),b=city(g,"Chicago");
    R.setPanic(g,a,2);
    expect(V.buildingDestinations(g,{kind:"build",panicLimit:2}).some(c=>c.id===a)).toBe(false);
    expect(()=>V.playEvent(g,1,id(g),{buildingCity:a,buildingEligibleConfirmed:true})).toThrow(/panic/);
    V.playEvent(g,1,id(g),{buildingCity:b,buildingEligibleConfirmed:true});
    expect(H.buildingCount(g,H.RESEARCH_STATION,b)).toBe(1);
    expect(T.actionSummary(g)?.spent).toBe(0);
  });
  it("persists a custom reveal and completes it in the same undo entry",()=>{
    const g=game({kind:"reorder",amount:3});
    let next=E.commit(save(g),"Reveal",n=>V.playEvent(n,1,id(g)));
    expect(next.game.pendingEvent?.observed).toHaveLength(3);
    next=E.restore(E.serializeSave(next));
    const reversed=[...next.game.pendingEvent!.observed].reverse();
    next=E.commit(next,"Reorder",n=>V.finishForecast(n,reversed));
    expect(next.history).toHaveLength(1);
    expect(next.game.digitalInfection!.order.slice(0,3)).toEqual(reversed);
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("inherits existing effects and rejects invalid entries",()=>{
    expect(resolveEventEffect({},"Forecast")).toMatchObject({kind:"reorder",amount:6});
    expect(resolveEventEffect({},"Unconfigured event")).toEqual({kind:"manual"});
    for(const entries of [[{event:"A",effect:{kind:"reorder",amount:49}}],[{event:"A",effect:{kind:"bonus",amount:0}}],[{event:"A",effect:{kind:"manual"}},{event:" a ",effect:{kind:"manual"}}]])expect(()=>validateEventDefinitions(entries)).toThrow();
  });
});
