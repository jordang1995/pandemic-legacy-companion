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

it("shows every player's colored cards, character, location and hand count without expanding anything",()=>{
  const g=E.init({...newGameConfig(configurationFromGame(),["Jordan","Pam","Alex","Sam"]),initialInfections:0,handSize:2,playerMode:"physical",infectionMode:"physical",cubeSettings:undefined});
  const id=(n:string)=>g.config.cities.find(c=>c.name===n)!.id;
  const hands=[["Paris","Miami"],["Chicago","Lima"],["Tokyo","Osaka"],["Cairo","Riyadh"]];
  hands.forEach((hand,i)=>hand.forEach(n=>E.setupHand(g,i,id(n))));
  E.setCharacterAssignments(g,["Scientist","Researcher","Medic","Dispatcher"]);
  E.finishSetup(g);E.alignGuide(g,0,"actions",0,0,7);
  g.guide!.actionBudget={spent:0,bonus:0};
  openBoard(g);
  const openHands=within(screen.getByRole("region",{name:"Player hands"}));
  for(const [i,owner] of g.config.players.entries()){
    const hand=within(openHands.getByRole("region",{name:owner+"'s hand"}));
    expect(hand.getByText("2 / 7")).toBeTruthy();
    expect(hand.getByText(new RegExp(E.getCharacterAssignments(g)[i]+" · Atlanta"))).toBeTruthy();
    for(const n of hands[i])expect(hand.getByRole("button",{name:new RegExp(n)})).toBeTruthy();
  }
  const jordan=openHands.getByRole("region",{name:"Jordan's hand"});
  const pam=openHands.getByRole("region",{name:"Pam's hand"});
  expect(jordan.classList.contains("current-hand")).toBe(true);
  expect(pam.classList.contains("current-hand")).toBe(false);
  expect(within(jordan).getByRole("button",{name:/Paris/}).querySelector(".dot.blue")).toBeTruthy();
  expect(within(pam).getByRole("button",{name:/Lima/}).querySelector(".dot.yellow")).toBeTruthy();

  fireEvent.click(within(jordan).getByRole("button",{name:/Paris/}));
  fireEvent.click(within(jordan).getByRole("button",{name:/Miami/}));
  expect(openHands.getByText("Jordan: 2 cards selected")).toBeTruthy();
  fireEvent.click(within(pam).getByRole("button",{name:/Lima/}));
  expect(openHands.getByText("Pam: Move Lima to:")).toBeTruthy();
  expect(within(jordan).getByRole("button",{name:/Paris/}).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(openHands.getByRole("button",{name:"Discard / spend"}));
  expect(stored().hands[0]).toEqual(g.hands[0]);
  expect(stored().hands[1]).toEqual([id("Chicago")]);
  expect(within(pam).getByText("1 / 7")).toBeTruthy();
  expect(stored().guide!.actionBudget!.spent).toBe(0);
  click("↶ Undo");
  expect(within(pam).getByRole("button",{name:/Lima/})).toBeTruthy();
  expect(within(pam).getByText("2 / 7")).toBeTruthy();
});

it("keeps both hands visible and changes the active-player highlight as the turn progresses",()=>{
  const g=ready();
  openBoard(g);
  const hand=(n:number)=>screen.getByRole("region",{name:"Player "+n+"'s hand"});
  expect(hand(1).classList.contains("current-hand")).toBe(true);
  expect(within(hand(2)).getByText("No cards")).toBeTruthy();
  click("Finish actions & draw");click("Draw 2 player cards");
  expect(within(hand(1)).getByText("2 / 7")).toBeTruthy();
  expect(within(hand(2)).getByText("0 / 7")).toBeTruthy();
  click("Continue to infections");click("Start Player 2's turn");
  expect(hand(2).classList.contains("current-hand")).toBe(true);
  expect(hand(1).classList.contains("current-hand")).toBe(false);
  expect(within(hand(1)).getByText("2 / 7")).toBeTruthy();
  click("↶ Undo");expect(hand(1).classList.contains("current-hand")).toBe(true);
});
