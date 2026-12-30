// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import * as B from "./cubes";
import {configurationFromGame,newGameConfig} from "./configuration";
import {defaultNotifications} from "./notificationSettings";

const button=(name:string)=>screen.getByRole("button",{name});
const click=(name:string)=>fireEvent.click(button(name));
const stored=()=>E.restore(localStorage.getItem(E.STORAGE_KEY)!);
function ready(event?:string) {
  const c={...newGameConfig(configurationFromGame()),players:["One","Two"],initialInfections:0,handSize:event?1:0,playerMode:"physical" as const,cubeSettings:B.defaultCubeSettings(0),events:event?[{id:"event-test",name:event}]:[]};
  const g=E.init(c);
  if(event){E.setupHand(g,1,"event-test");E.setupHand(g,0,c.cities[0].id);}
  E.finishSetup(g);
  return g;
}
function load(g:E.Game){localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game:g,history:[]}));}
beforeEach(()=>{localStorage.clear();vi.spyOn(window,"confirm").mockReturnValue(true);});
afterEach(()=>{cleanup();vi.restoreAllMocks();});

describe("notifications and persistent event access",()=>{
  it("keeps a loss acknowledgement mandatory and durable, then reopens after Undo and a new loss",()=>{
    const g=ready();B.setOutbreakCount(g,7);load(g);
    const view=render(<App/>);click("Cubes");click("Increase outbreak marker");
    const alert=screen.getByRole("alertdialog",{name:"Game over — loss detected"});
    expect(screen.queryByRole("button",{name:"↶ Undo"})).toBeNull();
    fireEvent.keyDown(alert,{key:"Escape"});
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    click("Acknowledge & continue");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    view.unmount();render(<App/>);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    click("↶ Undo");expect(screen.queryByText("Game over")).toBeNull();click("Cubes");click("Increase outbreak marker");
    expect(screen.getByRole("alertdialog")).toBeTruthy();
  });
  it("uses configured popup rules and message without changing game loss detection",()=>{
    const g=ready();g.config.notifications=defaultNotifications();
    g.config.notifications.loss={enabled:true,title:"Our loss",message:"Review the board"};
    B.setOutbreakCount(g,8);load(g);
    const view=render(<App/>);
    expect(within(screen.getByRole("alertdialog",{name:"Our loss"})).getByText(/Review the board/)).toBeTruthy();
    view.unmount();g.config.notifications.loss.enabled=false;load(g);render(<App/>);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const status=screen.getByText("Game over");
    expect(status.closest(".brand")?.textContent).toContain("Pamdemic");
    expect(status.closest(".header-actions")).toBeNull();
    expect(button("Play event").hasAttribute("disabled")).toBe(true);
  });
  it("offers an event from a different player's hand on a manual tab and records the effect in one action",()=>{
    load(ready("One Quiet Night"));render(<App/>);click("Cubes");click("Play event");
    const modal=screen.getByRole("dialog",{name:"Play an event"});
    expect(within(modal).getByRole("heading",{name:"Two"})).toBeTruthy();
    click("One Quiet Night");click("Play event");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored().game.skip).toBe(true);
    expect(stored().game.playerDiscard).toContain("event-test");
    expect(stored().history).toHaveLength(1);
    click("↶ Undo");expect(stored().game.skip).toBe(false);
  });
  it("restores an unfinished digital Forecast popup and keeps deck changes behind its confirmation",()=>{
    load(ready("Forecast"));const view=render(<App/>);
    click("Play event");click("Forecast");click("Play & reveal cards");
    const pending=stored().game.pendingEvent!;
    expect(pending.observed).toHaveLength(6);
    expect(stored().game.playerDiscard).toContain("event-test");
    view.unmount();render(<App/>);
    expect(screen.getByRole("dialog",{name:"Forecast — arrange the revealed cards"})).toBeTruthy();
    expect(screen.queryByRole("button",{name:"↶ Undo"})).toBeNull();
    click("Apply new order");expect(stored().game.pendingEvent).toBeUndefined();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
