import {describe,it,expect} from "vitest";
import * as E from "./engine";
import * as T from "./actions";
import * as V from "./events";
import {configurationFromGame,newGameConfig} from "./configuration";

function game(base?:number,events=false){
  const config={...newGameConfig(configurationFromGame()),actionsPerTurn:base,playerMode:"physical" as const,handSize:events?3:0,initialInfections:0,cubeSettings:undefined,
    events:events?[{id:"e0",name:"Borrowed Time"},{id:"e1",name:"Flexible Aid Package"}]:[]};
  const g=E.init(config);
  if(events){
    E.setupHand(g,1,"e0");E.setupHand(g,1,"e1");E.setupHand(g,1,config.cities[0].id);
    for(const city of config.cities.slice(1,4))E.setupHand(g,0,city.id);
  }
  E.finishSetup(g);return g;
}
describe("turn action budgets",()=>{
  it("defaults to four and validates configuration",()=>{
    expect(T.actionSummary(game())).toMatchObject({base:4,spent:0,bonus:0,remaining:4});
    expect(T.actionSummary(game(6))?.remaining).toBe(6);
    expect(()=>game(-1)).toThrow(/actions per turn/);
  });
  it("spends, restores, persists, and undoes transactionally",()=>{
    const g=game();
    const initial:E.Save={version:1,game:g,history:[]};
    const save=E.commit(initial,"Two actions",n=>T.performAction(n,2,E.setSkip));
    expect(save.game.skip).toBe(true);
    expect(T.actionSummary(save.game)?.remaining).toBe(2);
    expect(E.rewind(save,0).game).toEqual(g);
    expect(T.actionSummary(E.restore(JSON.stringify(save)).game)?.remaining).toBe(2);
    expect(()=>E.commit(save,"Too expensive",n=>T.performAction(n,3,()=>{throw Error("effect ran")}))).toThrow(/Not enough/);
    expect(()=>E.commit(save,"Invalid effect",n=>T.performAction(n,1,()=>{throw Error("invalid")}))).toThrow("invalid");
    expect(T.actionSummary(save.game)?.remaining).toBe(2);
    T.restoreAction(save.game);expect(T.actionSummary(save.game)?.remaining).toBe(3);
    T.performAction(save.game,3);T.performAction(save.game,0);
    expect(()=>T.performAction(save.game,1)).toThrow(/Not enough/);
  });
  it("supports unused actions, records bonuses, and resets only for a new turn",()=>{
    const g=game(5);
    T.performAction(g,1);T.grantBonusActions(g,2);
    E.beginPlayerDraw(g);
    expect(()=>T.restoreAction(g)).toThrow(/active action phase/);
    T.grantBonusActions(g,1);expect(g.guide?.phase).toBe("draw");
    E.alignGuide(g,g.guide!.player,"complete",2,0,7);
    expect(T.actionSummary(g)).toMatchObject({spent:1,bonus:3,remaining:7});
    E.nextGuidedPlayer(g);
    expect(T.actionSummary(g)).toMatchObject({spent:0,bonus:0,remaining:5});
  });
  it("preserves uncertainty for legacy saves and aligns without creating a new budget",()=>{
    const g=game();delete g.guide!.actionBudget;
    const restored=E.restore(JSON.stringify({version:1,game:g,history:[]})).game;
    expect(T.actionSummary(restored)?.spent).toBeNull();
    expect(()=>T.performAction(restored,1)).toThrow(/current action count/);
    T.correctActionBudget(restored,2,1);
    expect(T.actionSummary(restored)?.remaining).toBe(3);
    E.alignGuide(restored,1-restored.guide!.player,"actions",0,0,7);
    expect(T.actionSummary(restored)?.spent).toBeNull();
  });
  it("applies event bonuses to the active player, not the card holder",()=>{
    const g=game(4,true);E.alignGuide(g,0,"actions",0,0,7);
    T.correctActionBudget(g,1,0);
    let save:E.Save={version:1,game:g,history:[]};
    save=E.commit(save,"Borrowed Time",n=>V.playEvent(n,1,"e0"));
    expect(T.actionSummary(save.game)).toMatchObject({bonus:2,spent:1,remaining:5});
    save=E.commit(save,"Aid",n=>V.playEvent(n,1,"e1",{cityCards:[g.config.cities[0].id]}));
    expect(T.actionSummary(save.game)).toMatchObject({bonus:3,spent:1,remaining:6});
    expect(T.actionSummary(E.rewind(save,1).game)?.bonus).toBe(2);
  });
});
