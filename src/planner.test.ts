import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as M from "./movement";
import * as B from "./cubes";
import * as H from "./buildings";
import * as T from "./actions";
import {configurationFromGame,newGameConfig} from "./configuration";

function setup(){
  const g=E.init({...newGameConfig(configurationFromGame()),playerMode:"physical",initialInfections:0,handSize:4,cubeSettings:B.defaultCubeSettings(0)});
  const city=(name:string)=>g.config.cities.find(c=>c.name===name)!.id;
  E.setCharacterAssignments(g,["Scientist","Researcher"]);
  for(const name of ["Atlanta","Chicago","Paris","Essen"])E.setupHand(g,0,city(name));
  for(const name of ["Miami","Bogota","Lima","Santiago"])E.setupHand(g,1,city(name));
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);T.correctActionBudget(g,2,0);
  B.setCubeCount(g,city("Chicago"),"Blue",2);
  return g;
}

describe("shared goal planner",()=>{
  it("produces executable plans for every goal without mutating the input",()=>{
    const g=setup(),original=structuredClone(g);
    for(const goal of ["travel","build","treat","share","cure"] as const){
      const result=M.planActions(g,0,goal);
      expect(result.limited).toBe(false);
      const plans=[...result.destinations.values()].flat();
      expect(plans.length,goal).toBeGreaterThan(0);
      for(const plan of plans){
        const {game,results}=M.simulateJourney(g,plan.steps,true);
        expect(results.length).toBe(plan.cost);
        expect(T.actionSummary(game)?.spent).toBe(2+plan.cost);
        expect(game.playerDiscard).toEqual([...g.playerDiscard,...plan.cards]);
        expect(game.boardState!.locations[0]).toBe(plan.to);
        if(goal==="build")expect(H.buildingCount(game,H.RESEARCH_STATION,plan.to)).toBeGreaterThan(0);
        if("share" in plan)expect(game.hands[plan.share.receiver]).toContain(plan.share.card);
        if("after" in plan)expect(B.cubeCount(game,plan.to,plan.color)).toBe(plan.after);
        else if("color" in plan)expect(game.boardState!.diseases[plan.color]).not.toBe("uncured");
        E.check(game);
      }
    }
    expect(g).toEqual(original);
  });
  it("uses one bounded budget for every goal including terminal actions",()=>{
    const g=setup();
    for(const goal of ["travel","build","treat","share","cure"] as const){
      const result=M.planActions(g,0,goal,0);
      expect(result.limited,goal).toBe(true);
      expect(result.destinations.size).toBe(0);
      const small=M.planActions(g,0,goal,1);
      expect(small.limited).toBe(true);
      expect([...small.destinations.values()].flat().length).toBeLessThanOrEqual(1);
    }
    T.correctActionBudget(g,4,0);
    expect(M.planActions(g,0,"cure",0)).toEqual({destinations:new Map(),limited:false});
  });
});
