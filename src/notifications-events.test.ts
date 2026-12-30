import { describe, it, expect } from "vitest";
import * as E from "./engine";
import * as B from "./cubes";
import * as A from "./alerts";
import * as V from "./events";
import { defaultNotifications } from "./notificationSettings";

function eventConfig(names: string[] = []): E.Config {
  return {
    cities: Array.from({length:48},(_,i)=>({id:"c"+i,name:"City "+i,color:E.COLORS[Math.floor(i/12)]})),
    events:names.map((name,i)=>({id:"e"+i,name})),
    players:["One","Two"],handSize:0,initialInfections:0,rates:[2,2,2,3,3,4],
    infectionMode:"digital",playerMode:"physical",cubeSettings:B.defaultCubeSettings(0),
  };
}
function withEvents(names: string[]) {
  const c=eventConfig(names);
  c.handSize=names.length+1;
  const g=E.init(c);
  for(const event of c.events) E.setupHand(g,1,event.id);
  E.setupHand(g,1,"c0");
  for(let i=0;i<c.handSize;i++) E.setupHand(g,0,"c"+(i+1));
  E.finishSetup(g); E.check(g);
  return g;
}
describe("shared notification queue",()=>{
  it("combines campaign, custom, and recurring system notifications and preserves only the appropriate acknowledgements",()=>{
    const g=E.init(eventConfig()); E.finishSetup(g);
    const campaign:A.AlertDefinition={id:"campaign-test",title:"Campaign",message:"Read the revealed instruction",trigger:{kind:"all",conditions:[{kind:"fact",value:"loss"}]}};
    let s=A.saveCustomAlert(A.freshAlerts(),{...campaign,id:"custom-test",title:"Custom",lifetime:"reusable"});
    B.setOutbreakCount(g,8);
    let queue=A.pendingAlerts(s,[campaign],g);
    expect(queue.map(a=>a.source)).toEqual(["campaign","custom","system"]);
    expect(queue[2].definition.message).toContain("8 / 8");
    for(const alert of queue) s=A.acknowledgeAlert(s,alert);
    s=A.restoreAlerts(JSON.stringify(s));
    expect(A.pendingAlerts(s,[campaign],g)).toEqual([]);
    B.setOutbreakCount(g,7); s=A.syncSystemAlerts(s,g);
    B.setOutbreakCount(g,8);
    expect(A.pendingAlerts(s,[campaign],g).map(a=>a.source)).toEqual(["system"]);
    s=A.acknowledgeAlert(s,A.pendingAlerts(s,[campaign],g)[0]);
    expect(A.pendingAlerts(A.resetGameAlerts(s),[campaign],g).map(a=>a.source)).toEqual(["custom","system"]);
    g.config.notifications=defaultNotifications();g.config.notifications.loss.enabled=false;
    expect(A.pendingAlerts(s,[campaign],g)).toEqual([]);
  });
  it("uses the configured message and optional epidemic fact",()=>{
    const g=E.init(eventConfig());
    g.config.notifications=defaultNotifications();
    g.config.notifications.epidemic={enabled:true,title:"Our warning",message:"Check the cards"};
    E.finishSetup(g); E.beginPlayerDraw(g); E.drawPlayer(g,0,E.EPIDEMIC);
    const [alert]=A.pendingAlerts(A.freshAlerts(),[],g);
    expect(alert.definition).toMatchObject({title:"Our warning",message:"Check the cards"});
  });
  it("treats old partially confirmed setup as one pending combined step and confirms it atomically",()=>{
    let save=E.fresh(eventConfig());
    E.confirmSetupStep(save.game,"board");
    expect(E.visibleSetupSteps(save.game)).not.toContain("markers");
    expect(E.visibleSetupConfirmed(save.game,"board")).toBe(false);
    save=E.commit(save,"Combined ready",g=>E.confirmVisibleSetupStep(g,"board"));
    expect(save.game.setup!.confirmed).toEqual(expect.arrayContaining(["board","markers"]));
    expect(E.visibleSetupConfirmed(save.game,"board")).toBe(true);
    expect(E.visibleSetupConfirmed(E.rewind(save,0).game,"board")).toBe(false);
  });
});
describe("event recording",()=>{
  it("plays a card held by a non-active player, and Undo restores both the card and recorded effect",()=>{
    const g=withEvents(["One Quiet Night"]);
    const save:E.Save={version:1,game:g,history:[]};
    expect(V.heldEvents(g)[0].player).toBe(1);
    const next=E.commit(save,"Event",n=>V.playEvent(n,1,"e0"));
    expect(next.game.skip).toBe(true);
    expect(next.game.playerDiscard).toContain("e0");
    expect(next.game.hands[1]).not.toContain("e0");
    expect(E.rewind(next,0).game).toEqual(g);
  });
  it("blocks play during unresolved draws except the recorded discard-removal window",()=>{
    const g=withEvents(["One Quiet Night","Resilient Population"]);
    E.beginPlayerDraw(g);E.drawPlayer(g,0,E.EPIDEMIC);E.drawPlayer(g,0,"c9");
    expect(V.heldEvents(g).every(e=>V.eventUnavailable(g,e))).toBe(true);
    const bottom=E.drawDigitalEpidemicBottom(g);
    const [skip,resilient]=V.heldEvents(g);
    expect(V.eventUnavailable(g,skip)).toBeTruthy();
    expect(V.eventUnavailable(g,resilient)).toBeUndefined();
    V.playEvent(g,1,"e1",{infectionCard:bottom});
    expect(g.infectionRemoved).toContain(bottom);
    E.intensify(g); E.check(g);
    expect(g.infectionDiscard).toEqual([]);
  });
  it("spends the event before revealing the digital order, persists the pending reorder, and blocks other commits",()=>{
    const g=withEvents(["Forecast"]);
    const original=g.digitalInfection!.order.slice(0,6);
    let save=E.commit({version:1,game:g,history:[]},"Forecast",n=>V.playEvent(n,1,"e0"));
    expect(save.game.pendingEvent?.observed).toEqual(original);
    expect(save.game.playerDiscard).toContain("e0");
    save=E.restore(JSON.stringify(save));
    expect(()=>E.commit(save,"Skip",E.setSkip)).toThrow(/pending event/);
    const order=[...original].reverse();
    save=E.commit(save,"Complete",n=>V.finishForecast(n,order));
    expect(save.game.pendingEvent).toBeUndefined();
    expect(save.game.digitalInfection!.order.slice(0,6)).toEqual(order);
    expect(save.game.layers[0].cards).toEqual(order);
  });
  it("records city discards from their actual owner and tracks cube removal",()=>{
    const g=withEvents(["Flexible Aid Package","Remote Treatment"]);
    B.setCubeCount(g,"c0","Blue",2);
    V.playEvent(g,1,"e0",{cityCards:["c0"]});
    expect(g.playerDiscard).toEqual(expect.arrayContaining(["e0","c0"]));
    V.playEvent(g,1,"e1",{cubes:[{city:"c0",color:"Blue"},{city:"c0",color:"Blue"}]});
    expect(B.cubeCount(g,"c0","Blue")).toBe(0);
    expect(g.playerDiscard).toContain("e1");E.check(g);
  });
});
