// @vitest-environment jsdom
import React from "react";
import {afterEach,beforeEach,describe,expect,it} from "vitest";
import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {App} from "./main";
import * as E from "./engine";
import {configurationFromGame,newGameConfig} from "./configuration";

beforeEach(()=>localStorage.clear());
afterEach(cleanup);

describe("shared section navigation",()=>{
  it("keeps one setup sidebar outside main, disables unavailable sections and closes the compact menu on navigation",()=>{
    render(<App/>);
    const nav=screen.getByRole("navigation",{name:"Game sections"});
    expect(nav.classList.contains("section-navigation")).toBe(true);
    expect(nav.nextElementSibling?.tagName).toBe("MAIN");
    expect(within(nav).getByRole("button",{name:"Board & players"}).hasAttribute("disabled")).toBe(true);
    const toggle=within(nav).getByRole("button",{name:"Toggle game sections",hidden:true});
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(nav).getByRole("button",{name:"Configuration"}));
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("heading",{name:"Configuration",level:1})).toBeTruthy();
    expect(within(nav).getByRole("button",{name:"Configuration"}).getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("navigation",{name:"Game sections"})).toHaveLength(1);
    fireEvent.click(within(nav).getByRole("button",{name:"Game flow"}));
    fireEvent.click(screen.getByRole("button",{name:"Begin setup"}));
    expect(within(nav).getByRole("button",{name:"Board & players"}).hasAttribute("disabled")).toBe(false);
    fireEvent.click(within(nav).getByRole("button",{name:"Board & players"}));
    expect(screen.getByRole("heading",{name:"Board & players",level:1})).toBeTruthy();
    expect(screen.getByRole("heading",{name:"Player locations"})).toBeTruthy();
    expect(screen.getByRole("heading",{name:"Setup tasks"})).toBeTruthy();
    expect(within(nav).queryByRole("button",{name:"Board state"})).toBeNull();
    expect(within(nav).queryByRole("button",{name:"Review & start"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Review & start"}));
    expect(within(nav).getByRole("button",{name:"Game flow"}).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("heading",{name:"Ready to start?"})).toBeTruthy();
  });
  it("uses the same sidebar for active games and preserves manual navigation and saved observations",()=>{
    const g=E.init({...newGameConfig(configurationFromGame()),initialInfections:0,handSize:0,cubeSettings:undefined});
    E.finishSetup(g);
    localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game:g,history:[]}));
    render(<App/>);
    const nav=screen.getByRole("navigation",{name:"Game sections"});
    expect(nav.nextElementSibling?.tagName).toBe("MAIN");
    expect(screen.getAllByRole("navigation",{name:"Game sections"})).toHaveLength(1);
    for(const label of ["Board & players","Campaign","Configuration","Game flow"]){
      fireEvent.click(within(nav).getByRole("button",{name:label}));
      expect(within(nav).getByRole("button",{name:label}).getAttribute("aria-current")).toBe("page");
      expect(screen.getAllByRole("navigation",{name:"Game sections"})).toHaveLength(1);
    }
    fireEvent.click(within(nav).getByRole("button",{name:"Board & players"}));
    expect(screen.getByRole("heading",{name:"Board & players",level:1})).toBeTruthy();
    expect(screen.getByRole("heading",{name:"Player locations"})).toBeTruthy();
    expect(screen.queryByRole("heading",{name:"Setup tasks"})).toBeNull();
    expect(E.restore(localStorage.getItem(E.STORAGE_KEY)!).game).toEqual(g);
  });
});
