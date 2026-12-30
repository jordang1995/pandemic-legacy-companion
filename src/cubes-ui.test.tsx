// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  within,
} from "@testing-library/react";
import * as E from "./engine";
import * as B from "./cubes";
import * as R from "./boardState";
import * as P from "./profiles";
import { App } from "./main";
import { CONFIGURATION_KEY, configurationFromGame } from "./configuration";

const button = (name: string) => screen.getByRole("button", { name });
const stored = () => E.restore(localStorage.getItem(E.STORAGE_KEY)!);
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
function cfg(initial: number): E.Config {
  return {
    cities: Array.from({ length: 48 }, (_, i) => ({
      id: "c" + i,
      name: "City " + i,
      color: E.COLORS[Math.floor(i / 12)],
    })),
    events: [],
    players: ["One", "Two"],
    handSize: 0,
    initialInfections: initial,
    rates: [2, 2, 2, 3, 3, 4],
    infectionMode: "digital",
    cubeSettings: B.defaultCubeSettings(initial),
  };
}
describe("cube tracking integration", () => {
  it("saves configurable supply and uses it without presenting quantity inputs during setup", () => {
    render(<App />);
    fireEvent.click(button("Configuration"));
    fireEvent.click(button("Automatic placements"));
    fireEvent.click(screen.getByText("Cube supply and placement amounts"));
    expect(
      (screen.getByLabelText("Blue cube supply") as HTMLInputElement).value,
    ).toBe("24");
    fireEvent.change(screen.getByLabelText("Blue cube supply"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByLabelText("Default initial infection cards"), {target:{value:"2"}});
    fireEvent.click(button("Save configuration"));
    expect(
      JSON.parse(localStorage.getItem(CONFIGURATION_KEY)!).cubeSettings.supply
        .Blue,
    ).toBe(30);
    fireEvent.click(button("Game flow"));
    expect(screen.queryByLabelText("Blue cube supply")).toBeNull();
    fireEvent.click(button("Begin setup"));
    expect(stored().game.config.cubeSettings?.supply.Blue).toBe(30);
    expect(stored().game.config.cubeSettings?.initial).toEqual([3, 3]);
    expect(
      JSON.parse(localStorage.getItem(CONFIGURATION_KEY)!).cubeSettings.supply
        .Blue,
    ).toBe(30);
  });
  it("shows ordered physical placement instructions after a digital setup draw and allows a correction with undo", () => {
    const save = E.fresh(cfg(2));
    const first = save.game.config.cities.find(
      (c) => c.id === save.game.digitalInfection!.order[0],
    )!;
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(save));
    render(<App />);
    fireEvent.click(button("Infection deck"));
    const result = screen.getByLabelText("Physical cube placements");
    expect(within(result).getByText(first.name)).toBeTruthy();
    expect(within(result).getAllByText(/Place 1/)).toHaveLength(2);
    fireEvent.click(button("Board"));
    const cubes=within(screen.getByRole("region",{name:"Cities"}));
    fireEvent.change(cubes.getByLabelText("Find city"), {
      target: { value: first.name },
    });
    fireEvent.click(
      cubes.getByRole("button", {
        name: new RegExp("^" + first.name + "\\b"),
      }),
    );
    fireEvent.click(
      button(`Remove ${first.color.toLowerCase()} cube from ${first.name}`),
    );
    expect(B.cubeCount(stored().game, first.id, first.color)).toBe(0);
    fireEvent.click(button("↶ Undo"));
    expect(B.cubeCount(stored().game, first.id, first.color)).toBe(1);
  });
  it("populates an older waiting setup and regenerates initial cube placements with undo", () => {
    const save = E.fresh(cfg(9));
    E.confirmSetupStep(save.game, "infection-deck");
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(save));
    render(<App />);
    fireEvent.click(button("Infection deck"));
    expect(stored().game.initialDrawn).toBe(9);
    const original = stored();
    expect(original.game.cubes?.placements).toHaveLength(9);
    fireEvent.click(button("Regenerate initial infections"));
    const regenerated = stored().game;
    expect(regenerated.initialDrawn).toBe(9);
    expect(regenerated.cubes?.placements).toHaveLength(9);
    expect(regenerated.cubes?.placements.map((p) => p.city)).toEqual(
      regenerated.infectionDiscard,
    );
    expect(
      E.COLORS.reduce((sum, color) => sum + B.usedCubes(regenerated, color), 0),
    ).toBe(18);
    fireEvent.click(button("↶ Undo"));
    expect(stored()).toEqual(original);
  });
  it("guides the player to reconcile an exceptional batch rather than advancing the turn", () => {
    const game = E.init(cfg(0));
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    const city = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[0],
    )!;
    B.setCubeCount(game, city.id, city.color, 3);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.getByText(/city limit/)).toBeTruthy();
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(button("Board"));
    fireEvent.click(button("Confirm cube reconciliation"));
    expect(stored().game.cubes?.needsReview).toBe(false);
    fireEvent.click(button("Game flow"));
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
  it("reconciles affected cities from the guided turn and resumes without navigating", () => {
    const game = E.init(cfg(0));
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    const city = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[0],
    )!;
    const affected = game.config.cities.find(
      (c) => c.id !== city.id && c.color === city.color,
    )!;
    B.setCubeCount(game, city.id, city.color, 3);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    fireEvent.click(button("Acknowledge & continue"));
    expect(
      screen.getByRole("heading", { name: "Resolve remaining infections" }),
    ).toBeTruthy();
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(button("Reconcile cubes here"));
    const editor = within(
      screen.getByRole("region", { name: "Reconcile physical cube counts" }),
    );
    fireEvent.change(editor.getByLabelText("Find affected city"), {
      target: { value: affected.name },
    });
    fireEvent.click(editor.getByRole("button", { name: affected.name }));
    fireEvent.click(
      editor.getByRole("button", {
        name: `Add ${affected.color.toLowerCase()} cube to ${affected.name}`,
      }),
    );
    expect(B.cubeCount(stored().game, affected.id, affected.color)).toBe(1);
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(
      editor.getByRole("button", { name: "Confirm cube reconciliation" }),
    );
    expect(stored().game.cubes?.needsReview).toBe(false);
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(button("Start Two's turn"));
    expect(stored().game.guide?.player).toBe(1);
  });
  it("resolves an overflowing digital infection inline without blocking the next turn", () => {
    const game = E.init(cfg(0));
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    const source = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[0],
    )!;
    const second = game.config.cities.find(
      (c) => c.id === game.digitalInfection!.order[1],
    )!;
    const target = game.config.cities.find(
      (c) => c.color !== source.color && c.id !== second.id,
    )!;
    // Pair all remaining cities so the configured graph has no missing vertices.
    const rest = game.config.cities
      .map((c) => c.id)
      .filter((id) => id !== source.id && id !== target.id);
    game.config.connections = [[source.id, target.id]];
    for (let i = 0; i < rest.length; i += 2)
      game.config.connections.push([rest[i], rest[i + 1]]);
    B.setCubeCount(game, source.id, source.color, 3);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    expect(screen.getByText("1 outbreak")).toBeTruthy();
    const instructions = within(
      screen.getByRole("list", { name: "Resolution for " + source.name }),
    );
    expect(instructions.getByText("Outbreak · " + source.name)).toBeTruthy();
    expect(
      instructions.getByText(
        new RegExp("place 1 " + source.color.toLowerCase() + " cube"),
      ),
    ).toBeTruthy();
    expect(B.cubeCount(stored().game, target.id, source.color)).toBe(1);
    expect(B.cubeCount(stored().game, target.id, target.color)).toBe(0);
    expect(stored().game.cubes?.outbreaks).toBe(1);
    expect((button("Start Two's turn") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(
      screen.queryByRole("button", { name: "Reconcile cubes here" }),
    ).toBeNull();
    fireEvent.click(button("↶ Undo"));
    expect(stored().game.cubes?.outbreaks).toBe(0);
    expect(B.cubeCount(stored().game, target.id, source.color)).toBe(0);
  });
  it("gives a legacy active game an explicit, undoable way to enable new connection-based resolution and enter its physical marker", () => {
    const game = E.init(cfg(0));
    E.finishSetup(game);
    delete game.cubes!.outbreaks;
    const reference = configurationFromGame(game.config);
    reference.connections = [];
    for (let i = 0; i < game.config.cities.length; i += 2)
      reference.connections.push([
        game.config.cities[i].id,
        game.config.cities[i + 1].id,
      ]);
    localStorage.setItem(CONFIGURATION_KEY, JSON.stringify(reference));
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    fireEvent.click(button("Board"));
    expect(screen.getByText("Not recorded")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Current outbreak marker"), {
      target: { value: "2" },
    });
    fireEvent.click(button("Set marker"));
    fireEvent.click(button("Use saved connections for this game"));
    expect(stored().game.config.connections).toHaveLength(24);
    expect(B.automaticOutbreaks(stored().game)).toBe(true);
    expect(stored().game.cubes?.outbreaks).toBe(2);
    fireEvent.click(button("↶ Undo"));
    expect(stored().game.config.connections).toBeUndefined();
    expect(stored().game.cubes?.outbreaks).toBe(2);
  });
});

describe("outbreak selection UI",()=>{
  it("persists the random-choice configuration and uses it for a new game",()=>{
    render(<App/>);
    fireEvent.click(button("Configuration"));
    const choice=screen.getByRole("checkbox",{name:/Randomly select the next chained outbreak/}) as HTMLInputElement;
    expect(choice.checked).toBe(false);
    fireEvent.click(choice);
    fireEvent.click(button("Save configuration"));
    expect(P.activeProfile(JSON.parse(localStorage.getItem(P.PROFILES_KEY)!)).configuration.cubeSettings?.randomizeOutbreakChoice).toBe(true);
    fireEvent.click(button("Game flow"));fireEvent.click(button("Begin setup"));
    expect(stored().game.config.cubeSettings?.randomizeOutbreakChoice).toBe(true);
  });
  it("requires choosing a pending city after reload and displays the loss only after the choice",()=>{
    const config=cfg(0);
    config.connections=[["c0","c1"],["c0","c2"],["c1","c12"],["c2","c13"]];
    const rest=config.cities.map(c=>c.id).filter(id=>!["c0","c1","c2","c12","c13"].includes(id));
    for(let i=0;i<rest.length;i+=2)config.connections.push([rest[i],rest[i+1]??rest[i-1]]);
    config.boardSettings=R.defaultBoardSettings(config.cities);
    const game=E.init(config);E.finishSetup(game);
    E.alignGuide(game,0,"infection",2,0,7);
    game.digitalInfection!.order=["c0","c12",...game.digitalInfection!.order.filter(id=>id!=="c0"&&id!=="c12")];
    for(const id of ["c0","c1","c2"])B.setCubeCount(game,id,"Blue",3);
    B.setOutbreakCount(game,6);
    localStorage.setItem(E.STORAGE_KEY,JSON.stringify({version:1,game,history:[]}));
    const view=render(<App/>);
    expect(screen.getByRole("dialog",{name:"Choose the next outbreak"})).toBeTruthy();
    expect(stored().game.cubes?.outbreaks).toBe(7);
    view.unmount();render(<App/>);
    const dialog=within(screen.getByRole("dialog",{name:"Choose the next outbreak"}));
    expect(dialog.getByRole("button",{name:/City 1/})).toBeTruthy();
    fireEvent.click(dialog.getByRole("button",{name:/City 2/}));
    expect(stored().game.cubes?.outbreaks).toBe(8);
    expect(stored().game.boardState?.panic.c2).toBe(1);
    expect(stored().game.boardState?.panic.c1).toBe(0);
    expect(stored().game.cubes?.placements[1].result).toBe("cancelled");
    expect(screen.getByRole("alertdialog",{name:/Game over/})).toBeTruthy();
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.queryByRole("dialog",{name:"Choose the next outbreak"})).toBeNull();
    fireEvent.click(button("↶ Undo"));
    expect(screen.getByRole("dialog",{name:"Choose the next outbreak"})).toBeTruthy();
    expect(stored().game.cubes?.outbreaks).toBe(7);
  });
});
