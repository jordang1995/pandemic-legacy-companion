// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,it,expect} from "vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import {configurationFromGame,newGameConfig} from "./configuration";
beforeEach(()=>localStorage.clear());
afterEach(cleanup);
it("records and restores the action counter, persists it, and permits finishing early",()=>{
  const g=E.init({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,cubeSettings:undefined,playerMode:"physical",actionsPerTurn:5});
  E.finishSetup(g);
  localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game:g,history:[]}));
  const counter=()=>screen.getByRole("status",{name:"Actions remaining"}).textContent;
  const ui=render(<App/>);
  expect(counter()).toBe("5 / 5");
  fireEvent.click(screen.getByRole("button",{name:/Spend action/}));
  expect(counter()).toBe("4 / 5");
  fireEvent.click(screen.getByRole("button",{name:/Restore action/}));
  expect(counter()).toBe("5 / 5");
  fireEvent.click(screen.getByRole("button",{name:/Spend action/}));
  ui.unmount();render(<App/>);
  expect(counter()).toBe("4 / 5");
  fireEvent.click(screen.getByRole("button",{name:"Finish actions & draw"}));
  expect(E.restore(localStorage.getItem(E.STORAGE_KEY)!).game.guide?.phase).toBe("draw");
});
