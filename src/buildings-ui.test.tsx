// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import * as H from "./buildings";
import * as P from "./profiles";
import {configurationFromGame,newGameConfig} from "./configuration";

const research=H.RESEARCH_STATION;
const button=(name:string)=>screen.getByRole("button",{name});
const click=(name:string)=>fireEvent.click(button(name));
const stored=()=>E.restore(localStorage.getItem(E.STORAGE_KEY)!);
const id=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
function ready(event=false,legacy=false,supply=6) {
  const config={...newGameConfig(configurationFromGame()),initialInfections:0,handSize:event?1:0,cubeSettings:undefined,playerMode:"physical" as const,events:event?[{id:"grant",name:"Government Grant"}]:[]};
  config.buildingSettings!.types[0].supply=supply;
  if(legacy)delete config.buildingSettings;
  const g=E.init(config);
  if(event){E.setupHand(g,1,"grant");E.setupHand(g,0,config.cities[0].id);}
  E.finishSetup(g);
  localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game:g,history:[]}));
  return g;
}
beforeEach(()=>{localStorage.clear();vi.spyOn(window,"confirm").mockReturnValue(true);});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
function selectCity(group:string,city:string){fireEvent.click(within(screen.getByRole("group",{name:group})).getByRole("button",{name:city}));}
function selectBoardCity(city:string){fireEvent.click(within(screen.getByRole("group",{name:"City list"})).getByRole("button",{name:new RegExp("^"+city+"(?: |$)")}));}
describe("building profile and setup UI",()=>{
  it("shows the starting building in the combined board step and changes setup without editing the saved profile",()=>{
    render(<App/>);click("Begin setup");
    expect(screen.getByRole("heading",{name:"Starting buildings"})).toBeTruthy();
    const initial=stored().game;
    expect(H.buildingCount(initial,research,id(initial,"Atlanta"))).toBe(1);
    click("Board");
    selectBoardCity("Miami");click("Construct building");
    expect(H.builtCount(stored().game,research)).toBe(2);
    expect(stored().game.config.buildingSettings!.initial).toHaveLength(1);
    click("Game flow");
    expect(screen.getByText("Miami",{exact:true})).toBeTruthy();
    click("Confirm board ready");
    expect(screen.getByRole("heading",{name:"Prepare players and pieces"})).toBeTruthy();
  });
  it("saves a different pool and no starting locations, and applies them on the next game",()=>{
    render(<App/>);click("Configuration");
    fireEvent.change(screen.getByRole("spinbutton",{name:"Research station supply"}),{target:{value:4}});
    click("Remove Research station placement in Atlanta");
    click("Save configuration");
    const profile=P.activeProfile(JSON.parse(localStorage.getItem(P.PROFILES_KEY)!));
    expect(profile.configuration.buildingSettings!.types[0].supply).toBe(4);
    expect(profile.configuration.buildingSettings!.initial).toEqual([]);
    click("Game flow");click("Begin setup");
    expect(stored().game.buildings!.placements).toEqual([]);
    expect(H.availableCount(stored().game,research)).toBe(4);
  });
  it("adds a revealed custom type and starting placement to a profile",()=>{
    render(<App/>);click("Configuration");
    fireEvent.change(screen.getByLabelText("New building type"),{target:{value:"Field clinic"}});
    click("Add building type");
    const section=screen.getByRole("heading",{name:"Field clinic"}).closest("section")!;
    fireEvent.change(within(section).getByRole("spinbutton",{name:"Field clinic supply"}),{target:{value:3}});
    fireEvent.change(within(section).getByRole("spinbutton",{name:"Field clinic city limit"}),{target:{value:2}});
    const citySelect=within(section).getByLabelText("Field clinic starting city") as HTMLSelectElement;
    const miami=Array.from(citySelect.options).find(o=>o.text==="Miami")!.value;
    fireEvent.change(citySelect,{target:{value:miami}});
    fireEvent.click(within(section).getByRole("button",{name:"Add placement"}));
    fireEvent.change(within(section).getByLabelText("Field clinic count in Miami"),{target:{value:2}});
    click("Save configuration");click("Game flow");click("Begin setup");
    const g=stored().game,clinic=g.config.buildingSettings!.types.find(t=>t.name==="Field clinic")!;
    expect(H.buildingCount(g,clinic.id,miami)).toBe(2);
    expect(H.availableCount(g,clinic.id)).toBe(1);
    expect(H.availableCount(g,research)).toBe(5);
  });
  it("uses explicit observations to initialize a legacy game and restores the untracked state with Undo",()=>{
    const g=ready(false,true);
    render(<App/>);click("Board");
    expect(button("Enable building tracking").hasAttribute("disabled")).toBe(true);
    expect(stored().game.buildings).toBeUndefined();
    fireEvent.change(screen.getByLabelText("Research station observed city"),{target:{value:id(g,"Miami")}});
    click("Add placement");
    fireEvent.click(screen.getByRole("checkbox",{name:/recorded locations match/}));
    click("Enable building tracking");
    expect(H.buildingCount(stored().game,research,id(g,"Miami"))).toBe(1);
    expect(H.buildingCount(stored().game,research,id(g,"Atlanta"))).toBe(0);
    click("↶ Undo");
    expect(stored().game.buildings).toBeUndefined();
  });
});
describe("building gameplay UI",()=>{
  it("relocates a full pool building in one action, supports removal and restores on reload and Undo",()=>{
    const g=ready(false,false,1);const view=render(<App/>);click("Board");
    selectBoardCity("Miami");
    expect(screen.getByText(/pool is empty/)).toBeTruthy();
    selectCity("Relocate from city","Atlanta");
    click("Relocate building");
    expect(stored().history).toHaveLength(1);
    expect(H.buildingCount(stored().game,research,id(g,"Miami"))).toBe(1);
    view.unmount();render(<App/>);click("Board");
    selectBoardCity("Miami");click("Remove building");
    expect(H.availableCount(stored().game,research)).toBe(1);
    click("↶ Undo");
    expect(H.buildingCount(stored().game,research,id(g,"Miami"))).toBe(1);
    click("↶ Undo");
    expect(H.buildingCount(stored().game,research,id(g,"Atlanta"))).toBe(1);
  });
  it("creates a city-level building alert and interrupts play on construction",()=>{
    ready();render(<App/>);click("Alerts");click("+ New alert");
    fireEvent.change(screen.getByLabelText("Alert title"),{target:{value:"Building observed"}});
    fireEvent.change(screen.getByLabelText("Message"),{target:{value:"Check the new location."}});
    click("All conditions match");click("Building count");
    fireEvent.change(screen.getByLabelText("Building type"),{target:{value:"Research station"}});
    click("In a city");
    fireEvent.change(screen.getByLabelText("City"),{target:{value:"Miami"}});
    click("Save alert");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    click("Board");selectBoardCity("Miami");click("Construct building");
    expect(screen.getByRole("alertdialog",{name:"Building observed"})).toBeTruthy();
    click("Acknowledge & continue");
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("plays Government Grant from another player's hand with a valid city and physical-rule confirmation",()=>{
    const g=ready(true,false,1);render(<App/>);
    click("Play event");click("Government Grant");
    const dialog=screen.getByRole("dialog",{name:"Government Grant"});
    expect(within(dialog).queryByRole("button",{name:"Atlanta"})).toBeNull();
    selectCity("Destination city","Miami");
    selectCity("Relocate from city","Atlanta");
    const play=within(dialog).getByRole("button",{name:"Play event"});
    expect(play.hasAttribute("disabled")).toBe(true);
    fireEvent.click(within(dialog).getByRole("checkbox",{name:/physical card permits this city/}));
    fireEvent.click(play);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(stored().game.playerDiscard).toContain("grant");
    expect(H.buildingCount(stored().game,research,id(g,"Miami"))).toBe(1);
    expect(stored().history).toHaveLength(1);
  });
});
