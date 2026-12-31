// @vitest-environment jsdom
import React from "react";
import {afterEach,it,expect} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import * as B from "./cubes";
import {configurationFromGame,newGameConfig} from "./configuration";

afterEach(()=>{cleanup();localStorage.clear();});
const stored=()=>E.restore(localStorage.getItem(E.STORAGE_KEY)!).game;
const button=(name:string)=>screen.getByRole("button",{name});
const click=(name:string)=>fireEvent.click(button(name));
const boardFlow=()=>within(screen.getByRole("region",{name:"Board turn flow"}));
function openBoard(g:E.Game){
  localStorage.setItem(E.STORAGE_KEY,E.serializeSave({version:1,game:g,history:[]}));
  render(<App/>);click("Board");
}
const onBoard=()=>expect(button("Board").getAttribute("aria-current")).toBe("page");
function ready(handLimit=7,epidemicSlot=2) {
  const g=E.init({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,handLimit,playerMode:"digital",infectionMode:"digital",autoInfectionDraws:true,cubeSettings:B.defaultCubeSettings(0)});
  g.digitalPlayer!.epidemicSlots[0]=epidemicSlot;
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,handLimit);
  g.guide!.actionBudget={spent:0,bonus:0};
  return g;
}

it("finishes exhausted actions, draws and resolves infections, and starts the next turn without leaving Board",()=>{
  const g=ready();
  g.guide!.actionBudget!.spent=4;
  openBoard(g);
  expect(boardFlow().getByText("0 / 4 actions remaining")).toBeTruthy();
  click("Finish actions & draw");
  expect(stored().guide!.phase).toBe("draw");onBoard();
  click("Draw 2 player cards");
  expect(stored().guide!.phase).toBe("hand");
  expect(stored().hands[0]).toHaveLength(2);onBoard();
  click("Continue to infections");
  expect(stored().guide!.phase).toBe("complete");
  expect(stored().guide!.infected).toBe(2);
  expect(boardFlow().getByRole("region",{name:"Physical cube placements"})).toBeTruthy();
  onBoard();click("Start Player 2's turn");
  expect(stored().guide!.player).toBe(1);
  expect(stored().guide!.number).toBe(2);onBoard();
  expect(boardFlow().getByText("4 / 4 actions remaining")).toBeTruthy();
  expect(screen.getByRole("region",{name:"Interactive city graph"})).toBeTruthy();
  click("↶ Undo");
  expect(stored().guide!.phase).toBe("complete");onBoard();
});

it("resolves an epidemic from Board before continuing to infection",()=>{
  const g=ready(1,0);
  openBoard(g);
  click("Finish actions & draw");
  click("Draw 2 player cards");
  expect(stored().pending).toBe(1);
  expect(stored().guide!.drawn).toBe(2);
  click("Draw epidemic bottom card");
  click("Shuffle discard onto deck");
  expect(stored().pending).toBe(0);
  expect(stored().guide!.phase).toBe("hand");
  click("Continue to infections");
  expect(stored().guide!.phase).toBe("complete");
  onBoard();
});

it("allows finishing early, but blocks infection until excess cards are discarded on the Board",()=>{
  const g=ready(1);
  openBoard(g);
  click("Finish actions & draw");click("Draw 2 player cards");
  expect((button("Continue to infections") as HTMLButtonElement).disabled).toBe(true);
  const hand=boardFlow().getByRole("heading",{name:"Player 1's hand"}).closest("section")!;
  const card=E.playerCards(g.config).find(c=>c.id===stored().hands[0][0])!;
  fireEvent.click(within(hand).getByRole("button",{name:new RegExp(card.name)}));
  click("Discard / spend");
  expect(stored().hands[0]).toHaveLength(1);
  click("Continue to infections");
  expect(stored().guide!.phase).toBe("complete");onBoard();
});

it("retains turn controls in list-only view and respects the physical deck workflow",()=>{
  const g=E.init({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,playerMode:"physical",infectionMode:"physical",cubeSettings:undefined});
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);
  openBoard(g);
  click("List only");click("Finish actions & draw");
  expect(boardFlow().getByRole("heading",{name:"Record player draw"})).toBeTruthy();
  click("Record observed epidemic");
  // The first epidemic must wait for the second player draw.
  expect(stored().guide!.drawn).toBe(1);
  expect(boardFlow().getByRole("heading",{name:"Record player draw"})).toBeTruthy();
  expect(screen.queryByRole("heading",{name:"Resolve epidemic"})).toBeNull();
  onBoard();
});
