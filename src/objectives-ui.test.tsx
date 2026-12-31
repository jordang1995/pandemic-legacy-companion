// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,it,expect} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import * as B from "./cubes";
import * as C from "./campaign";
import * as O from "./objectives";
import {configurationFromGame,newGameConfig} from "./configuration";
const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const stored=()=>E.restore(localStorage.getItem(E.STORAGE_KEY)!);
const objective:O.Objective={id:"manual",title:"Complete our physical task",required:true,notify:true,trigger:{kind:"manual"}};
const game=()=>E.init({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,cubeSettings:B.defaultCubeSettings(0)});
function load(g:E.Game){E.finishSetup(g);localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game:g,history:[]}));}
beforeEach(()=>localStorage.clear());afterEach(cleanup);
describe("objectives UI",()=>{
  it("creates a per-game objective, opens mandatory victory notification, persists, and restores with Undo",()=>{
    load(game());const view=render(<App/>);click("Objectives");click("+ Add objective");
    fireEvent.change(screen.getByLabelText("Objective title"),{target:{value:"Complete our physical task"}});click("Save objective");
    fireEvent.change(screen.getByLabelText("Objectives required for automatic victory"),{target:{value:"1"}});
    click("Mark complete");
    expect(screen.getByRole("alertdialog",{name:"Game over — victory detected"})).toBeTruthy();
    click("Acknowledge & continue");
    expect(screen.getByRole("heading",{name:"Victory detected"})).toBeTruthy();
    expect((screen.getByRole("button",{name:"Play event"}) as HTMLButtonElement).disabled).toBe(true);
    view.unmount();render(<App/>);
    expect(screen.queryByRole("alertdialog")).toBeNull();expect(O.victory(stored().game)).toBe(true);
    click("↶ Undo");expect(O.victory(stored().game)).toBe(false);
    expect(screen.getByRole("button",{name:"Mark complete"})).toBeTruthy();
  });
  it("opens campaign result automatically on victory and saves the calculated win",()=>{
    let campaigns=C.createCampaign(C.freshCampaigns(),"Objectives campaign",configurationFromGame());
    const c=C.activeCampaign(campaigns)!;
    campaigns=C.putCampaign(campaigns,{...c,objectiveSettings:{objectives:[objective],requiredCount:1}});
    const g=game();C.linkGame(g,C.activeCampaign(campaigns)!);g.config.objectiveSettings={objectives:[objective],requiredCount:1};load(g);
    localStorage.setItem(C.CAMPAIGN_KEY,JSON.stringify(campaigns));render(<App/>);
    click("Mark complete");click("Acknowledge & continue");
    const review=screen.getByRole("heading",{name:"End-of-game review"});
    expect(review).toBeTruthy();
    expect(within(review.closest("section")!).getByText("Win",{selector:"strong"})).toBeTruthy();
    click("Record game & save campaign");
    expect(C.activeCampaign(C.restoreCampaigns(localStorage.getItem(C.CAMPAIGN_KEY)!))!.history[0]).toMatchObject({outcome:"win",objectives:[{title:objective.title,complete:true}]});
  });
});

it("saves reusable objectives through the profile and campaign editors without starting a game",()=>{
  render(<App/>);click("Configuration");click("+ Add objective");
  fireEvent.change(screen.getByLabelText("Objective title"),{target:{value:"Reusable task"}});
  click("Save objective");
  fireEvent.change(screen.getByLabelText("Objectives required for automatic victory"),{target:{value:"1"}});
  click("Save configuration");
  const persisted=JSON.parse(localStorage.getItem("deck-companion-configuration-v1")!);
  expect(persisted.objectiveSettings.objectives[0].title).toBe("Reusable task");
  click("Campaign");fireEvent.change(screen.getByLabelText("New campaign name"),{target:{value:"Campaign with tasks"}});click("Create campaign");
  fireEvent.click(screen.getByLabelText("Use campaign-specific objectives"));
  click("+ Add objective");fireEvent.change(screen.getByLabelText("Objective title"),{target:{value:"Campaign task"}});
  click("Save objective");click("Save campaign objectives");
  const c=C.activeCampaign(C.restoreCampaigns(localStorage.getItem(C.CAMPAIGN_KEY)!))!;
  expect(c.objectiveSettings!.objectives.map(o=>o.title)).toEqual(["Reusable task","Campaign task"]);
  click("Game flow");click("Begin setup");
  expect(O.settings(stored().game).objectives.map(o=>o.title)).toEqual(["Reusable task","Campaign task"]);
});
