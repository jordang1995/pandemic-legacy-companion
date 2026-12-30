// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import {configurationFromGame,newGameConfig} from "./configuration";
import * as B from "./cubes";
import * as H from "./buildings";
import * as R from "./boardState";
const click=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
const stored=()=>E.restore(localStorage.getItem(E.STORAGE_KEY)!);
const id=(g:E.Game,name:string)=>g.config.cities.find(c=>c.name===name)!.id;
function ready(event=false,legacy=false){
  const config={...newGameConfig(configurationFromGame()),initialInfections:0,handSize:event?1:0,cubeSettings:B.defaultCubeSettings(0),infectionMode:"physical" as const,playerMode:"physical" as const,events:event?[{id:"air",name:"Airlift"}]:[]};
  if(legacy)delete config.boardSettings;
  const game=E.init(config);
  if(event){E.setupHand(game,0,"air");E.setupHand(game,1,id(game,"Atlanta"));}
  E.finishSetup(game);
  localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game,history:[]}));
  return game;
}
beforeEach(()=>{localStorage.clear();vi.spyOn(window,"confirm").mockReturnValue(true);});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("board state UI",()=>{
  it("changes starting pawn and panic profile values, and uses them in setup",()=>{
    render(<App/>);click("Configuration");
    const section=screen.getByRole("heading",{name:"Starting board state"}).closest("section")!;
    const citySelect=within(section).getByLabelText("Starting city") as HTMLSelectElement;
    const miami=Array.from(citySelect.options).find(o=>o.text==="Miami")!.value;
    fireEvent.change(citySelect,{target:{value:miami}});
    fireEvent.change(within(section).getByLabelText("City with starting panic"),{target:{value:miami}});
    fireEvent.change(within(section).getByLabelText("Starting panic in Miami"),{target:{value:2}});
    click("Save configuration");click("Game flow");click("Begin setup");
    const g=stored().game;
    expect(g.boardState!.locations).toEqual([miami,miami]);
    expect(g.boardState!.panic[miami]).toBe(2);
    click("Board");
    fireEvent.click(screen.getByRole("button",{name:/Player 2 Miami/}));
    fireEvent.click(within(screen.getByRole("group",{name:"Location for Player 2"})).getByRole("button",{name:"Atlanta"}));
    click("Set starting location");
    expect(stored().game.boardState!.locations[1]).toBe(id(g,"Atlanta"));
    expect(stored().game.config.boardSettings!.startCity).toBe(miami);
  });
  it("records panic and disease state, persists reload, and undoes a correction",()=>{
    const g=ready();const view=render(<App/>);click("Board");
    fireEvent.click(within(screen.getByRole("group",{name:"City list"})).getByRole("button",{name:/Miami/}));
    fireEvent.click(within(screen.getByRole("group",{name:"Panic level in Miami"})).getByRole("button",{name:"3"}));
    fireEvent.click(within(screen.getByRole("group",{name:"Blue disease state"})).getByRole("button",{name:"Cured"}));
    expect(stored().game.boardState!.diseases.Blue).toBe("eradicated");
    expect(stored().game.boardState!.panic[id(g,"Miami")]).toBe(3);
    view.unmount();render(<App/>);click("Board");
    expect(within(screen.getByRole("group",{name:"Blue disease state"})).getByRole("button",{name:"Eradicated"}).getAttribute("aria-pressed")).toBe("true");
    click("↶ Undo");
    expect(stored().game.boardState!.diseases.Blue).toBe("uncured");
  });
  it("edits cubes, panic and buildings from a single city selection and filters the directory",()=>{
    const g=ready();render(<App/>);click("Board");
    expect(screen.getAllByRole("group",{name:"City list"})).toHaveLength(1);
    expect(screen.getAllByRole("searchbox",{name:"Find city"})).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox",{name:"Find city"}),{target:{value:"Miami"}});
    const city=within(screen.getByRole("region",{name:"City details: Miami"}));
    fireEvent.click(city.getByRole("button",{name:"Add yellow cube to Miami"}));
    fireEvent.click(within(city.getByRole("group",{name:"Panic level in Miami"})).getByRole("button",{name:"2"}));
    fireEvent.click(city.getByRole("button",{name:"Construct building"}));
    const updated=stored().game;
    const miami=id(g,"Miami");
    expect(B.cubeCount(updated,miami,"Yellow")).toBe(1);
    expect(updated.boardState!.panic[miami]).toBe(2);
    expect(H.buildingCount(updated,H.RESEARCH_STATION,miami)).toBe(1);
    fireEvent.change(screen.getByRole("searchbox",{name:"Find city"}),{target:{value:""}});
    click("With panic");
    const list=within(screen.getByRole("group",{name:"City list"}));
    expect(list.getAllByRole("button")).toHaveLength(1);
    expect(list.getByRole("button",{name:/Miami.*Panic 2/})).toBeTruthy();
    click("↶ Undo");
    expect(H.buildingCount(stored().game,H.RESEARCH_STATION,miami)).toBe(0);
    expect(B.cubeCount(stored().game,miami,"Yellow")).toBe(1);
    expect(stored().game.boardState!.panic[miami]).toBe(2);
  });
  it("opens the Airlift event picker and records any player's pawn",()=>{
    const g=ready(true);render(<App/>);click("Play event");click("Airlift");
    fireEvent.click(within(screen.getByRole("group",{name:"Pawn to move"})).getByRole("button",{name:"Player 2"}));
    fireEvent.click(within(screen.getByRole("group",{name:"Destination city"})).getByRole("button",{name:"Miami"}));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Play event"}));
    expect(stored().game.boardState!.locations[1]).toBe(id(g,"Miami"));
    expect(stored().game.playerDiscard).toContain("air");
  });
  it("previews the Medic's Airlift arrival and records removal with the event",()=>{
    const g=ready(true),miami=id(g,"Miami");
    g.characterAssignments=["Researcher","Medic"];
    B.setCubeCount(g,miami,"Blue",2);R.setDiseaseState(g,"Blue","cured");
    localStorage.setItem(E.STORAGE_KEY,E.serializeSave({version:1,game:g,history:[]}));
    render(<App/>);click("Play event");click("Airlift");
    fireEvent.click(within(screen.getByRole("group",{name:"Pawn to move"})).getByRole("button",{name:"Player 2"}));
    fireEvent.click(within(screen.getByRole("group",{name:"Destination city"})).getByRole("button",{name:"Miami"}));
    expect(screen.getByText(/Medic arrival: remove 2 blue cubes/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Play event"}));
    expect(B.cubeCount(stored().game,miami,"Blue")).toBe(0);
    expect(stored().game.boardState!.diseases.Blue).toBe("eradicated");
    click("↶ Undo");
    expect(B.cubeCount(stored().game,miami,"Blue")).toBe(2);
    expect(stored().game.hands[0]).toContain("air");
  });
  it("does not assume old pawn positions or city panic",()=>{
    ready(false,true);render(<App/>);click("Board");click("Enable board state tracking");
    expect(stored().game.boardState!.locations).toEqual([null,null]);
    expect(screen.getByText(/48 cities have unknown panic/)).toBeTruthy();
    click("Set unrecorded cities to zero");
    expect(Object.values(stored().game.boardState!.panic).every(n=>n===0)).toBe(true);
    click("↶ Undo");
    expect(Object.values(stored().game.boardState!.panic).every(n=>n===null)).toBe(true);
  });
});
