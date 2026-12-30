// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  within,
} from "@testing-library/react";
import { App } from "./main";
import * as E from "./engine";
import { INITIAL_EVENTS } from "./eventCatalogue";
import { STARTING_CHARACTERS } from "./characterCatalogue";
import { CONFIGURATION_KEY, configurationFromGame } from "./configuration";
function cfg(): E.Config {
  return {
    cities: Array.from({ length: 48 }, (_, i) => ({
      id: "c" + i,
      name: "City " + String(i).padStart(2, "0"),
      color: E.COLORS[Math.floor(i / 12)],
    })),
    events: [{ id: "event-a", name: "Observed Event" }],
    players: ["One", "Two"],
    handSize: 0,
    initialInfections: 1,
    rates: [2, 2, 2, 3, 3, 4],
  };
}
// These cases explicitly exercise the still-supported manual setup/deck modes.
function manualDefaults() {
  localStorage.setItem(
    CONFIGURATION_KEY,
    JSON.stringify({
      ...configurationFromGame(),
      infectionMode: "physical",
      playerMode: "physical",
      cubeSettings: undefined,
      setupRandomization: { events: false, characters: false, order: false },
    }),
  );
}
function stored() {
  return E.restore(localStorage.getItem(E.STORAGE_KEY)!);
}
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
describe("tracker UI integration", () => {
  it("prefills 48 unique editable cities, twelve per color, and supports accent-insensitive search", () => {
    manualDefaults();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    expect(
      (
        screen
          .getByText("Edit city catalogue")
          .closest("details") as HTMLDetailsElement
      ).open,
    ).toBe(false);
    fireEvent.click(screen.getByText("Edit city catalogue"));
    const names = E.COLORS.flatMap((color) => {
      const input = screen.getByRole("textbox", {
        name: color + " cities",
      }) as HTMLTextAreaElement;
      const cities = input.value.split("\n");
      expect(cities).toHaveLength(12);
      return cities;
    });
    expect(new Set(names).size).toBe(48);
    expect(names).toContain("Montreal");
    fireEvent.change(screen.getByLabelText("2 players"), {
      target: { value: 0 },
    });
    fireEvent.change(screen.getByLabelText("Default initial infection cards"), {
      target: { value: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    fireEvent.click(screen.getByRole("button", { name: "Game flow" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Begin setup" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Infection deck" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Infection cities" }),
      { target: { value: "Sao Paulo" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Yellow São Paulo" }));
    expect(stored().game.infectionDiscard).toHaveLength(1);
    expect(stored().game.config.cities).toHaveLength(48);
  });
  it("selects only the requested number of photographed events and retains the chosen catalogue", () => {
    manualDefaults();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    const btn = (name: string) =>
      screen.getByRole("button", { name }) as HTMLButtonElement;
    for (const event of INITIAL_EVENTS) expect(btn(event).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 2 },
    });
    fireEvent.click(btn("Forecast"));
    fireEvent.click(btn("One Quiet Night"));
    expect(screen.getByText("2 / 2 selected")).toBeTruthy();
    expect(btn("Airlift").disabled).toBe(true);
    fireEvent.click(btn("Forecast"));
    expect(btn("Airlift").disabled).toBe(false);
    fireEvent.click(btn("Airlift"));
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    expect(screen.getByText("1 / 1 selected")).toBeTruthy();
    fireEvent.click(btn("Save configuration"));
    fireEvent.click(btn("Game flow"));
    fireEvent.click(
      screen.getByRole("button", { name: "Begin setup" }),
    );
    expect(stored().game.config.events.map((e) => e.name)).toEqual([
      "One Quiet Night",
    ]);
    expect(stored().game.playerDeck).toHaveLength(49);
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    expect(btn("One Quiet Night").getAttribute("aria-pressed")).toBe("true");
    expect(btn("Forecast").getAttribute("aria-pressed")).toBe("false");
  });
  it("keeps optional event names and the city editor collapsed while using numeric rate controls", () => {
    manualDefaults();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    const custom = screen.getByText("Additional event names");
    expect((custom.closest("details") as HTMLDetailsElement).open).toBe(false);
    fireEvent.click(custom);
    fireEvent.change(screen.getByLabelText("Additional event name"), {
      target: { value: "My revealed event" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add event" }));
    fireEvent.change(screen.getByLabelText("Infection rate step 1"), {
      target: { value: 3 },
    });
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: "My revealed event" }));
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    fireEvent.click(screen.getByRole("button", { name: "Game flow" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Begin setup" }),
    );
    expect(stored().game.config.rates[0]).toBe(3);
    expect(stored().game.config.events.map((event) => event.name)).toEqual([
      "My revealed event",
    ]);
    expect(stored().game.config.characters).toEqual([...STARTING_CHARACTERS]);
  });
  it("keeps manually entered event names available when editing existing setup", () => {
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(E.fresh(cfg())));
    render(<App />);
    fireEvent.click(screen.getByRole("button", {name:"Configuration"}));
    expect(JSON.parse(localStorage.getItem(CONFIGURATION_KEY)!).eventCatalogue).toContain("Observed Event");
  });
  it("saves configuration independently, leaving setup progress and observations intact", () => {
    const game = E.init(cfg());
    E.confirmSetupStep(game, "board");
    E.confirmSetupStep(game, "special-rules");
    E.drawInfection(game, "c0");
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    const button = (name: string) =>
      screen.getByRole("button", { name }) as HTMLButtonElement;
    fireEvent.click(button("Configuration"));
    expect(button("Save configuration").disabled).toBe(true);
    expect(screen.queryByLabelText("Player count")).toBeNull();
    expect(screen.getByLabelText("Funding / selected events")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Default initial infection cards"), {
      target: { value: 2 },
    });
    fireEvent.change(screen.getByLabelText("Default hand limit"), {
      target: { value: 6 },
    });
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {target:{value:0}});
    fireEvent.click(button("Save configuration"));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(stored().game).toEqual(game);
    expect(button("Save configuration").disabled).toBe(true);
    view.unmount();
    render(<App />);
    expect(stored().game).toEqual(game);
    fireEvent.click(button("Reset"));
    expect(localStorage.getItem(E.STORAGE_KEY)).toBeNull();
    expect(screen.queryByLabelText("Funding / selected events")).toBeNull();
    fireEvent.click(button("Begin setup"));
    const fresh = stored().game;
    expect(fresh.config.initialInfections).toBe(2);
    expect(fresh.config.handLimit).toBe(6);
    expect(fresh.config.events).toEqual([]);
    expect(fresh.config.eventCatalogue).toContain("Observed Event");
    expect(fresh.infectionDiscard).toEqual([]);
    expect(fresh.setup?.confirmed).toEqual([]);
    expect([...fresh.setup!.order].sort()).toEqual([0, 1]);
    expect(new Set(E.getCharacterAssignments(fresh)).size).toBe(2);
    expect(E.getCharacterAssignments(fresh).every(Boolean)).toBe(true);
    expect(fresh.digitalPlayer).toBeTruthy();
    expect(fresh.digitalInfection).toBeTruthy();
    expect(fresh.cubes).toBeTruthy();
  });
  it("keeps saved character availability but clears per-game choices on reset", () => {
    manualDefaults();
    render(<App />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Configuration");
    const roles = within(
      screen.getByRole("group", { name: "Default available characters" }),
    );
    fireEvent.click(roles.getByRole("button", { name: "Medic" }));
    fireEvent.click(screen.getByText("Add a revealed character"));
    fireEvent.change(screen.getByLabelText("Additional character name"), {
      target: { value: "My revealed role" },
    });
    click("Add character");
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    click("Forecast");
    click("Save configuration");
    click("Game flow");
    click("Begin setup");
    expect(stored().game.config.characters).not.toContain("Medic");
    expect(stored().game.config.characters).toContain("My revealed role");
    click("Board");
    click("Randomize characters");
    click("Reset");
    click("Begin setup");
    expect(E.getCharacterAssignments(stored().game)).toEqual([null, null]);
    expect(stored().game.config.events.map(e => e.name)).toEqual(["Forecast"]);
    expect(stored().game.config.characters).toContain("My revealed role");
    expect(
      JSON.parse(localStorage.getItem(CONFIGURATION_KEY)!).characters,
    ).not.toContain("Medic");
  });
  it("configures catalogue, records initial observations, tracks draws, restores & undoes", () => {
    manualDefaults();
    const view = render(<App />);
    expect(screen.getByRole("heading", { name: "Game setup" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    fireEvent.click(screen.getByText("Edit city catalogue"));
    for (const color of E.COLORS)
      fireEvent.change(
        screen.getByRole("textbox", { name: color + " cities" }),
        {
          target: {
            value: cfg()
              .cities.filter((c) => c.color === color)
              .map((c) => c.name)
              .join("\n"),
          },
        },
      );
    fireEvent.change(screen.getByLabelText("2 players"), {
      target: { value: 0 },
    });
    fireEvent.change(screen.getByLabelText("Default initial infection cards"), {
      target: { value: 1 },
    });
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forecast" }));
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    fireEvent.click(screen.getByRole("button", { name: "Game flow" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Begin setup" }),
    );
    for (const name of [
      "Confirm board ready",
      "Randomize characters",
      "Confirm players ready",
      "Confirm infection deck ready",
    ])
      fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Infection cities" }),
      { target: { value: "City 00" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 00" }));
    for (const name of [
      "Confirm initial infections",
      "Confirm player deck ready",
      "Confirm starting hands",
      "Confirm epidemic piles ready",
    ])
      fireEvent.click(screen.getByRole("button", { name }));
    fireEvent.click(screen.getByRole("button", { name: "Player 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Player 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm turn order" }));
    fireEvent.click(screen.getByRole("button", { name: "Start tracking" }));
    expect(screen.getByRole("heading", { name: "Game flow" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Player deck" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Player card" }),
      { target: { value: "City 02" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 02" }));
    expect(stored().game.hands[0]).toHaveLength(1);
    fireEvent.click(
      screen.getByRole("button", { name: "Record observed epidemic" }),
    );
    expect(stored().game.pending).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Go to infection" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 47" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 47" }));
    expect(stored().game.pending).toBe(0);
    expect(stored().game.layers[0].cards).toHaveLength(2);
    view.unmount();
    render(<App />);
    expect(screen.getByRole("heading", { name: "Game flow" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.pending).toBe(1);
    const beforeConfiguration = stored();
    fireEvent.click(screen.getByRole("button", { name: "Configuration" }));
    fireEvent.change(screen.getByLabelText("Default hand limit"), {
      target: { value: 8 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    expect(stored()).toEqual(beforeConfiguration);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.getByRole("heading", { name: "Game setup" })).toBeTruthy();
    expect(localStorage.getItem(E.STORAGE_KEY)).toBeNull();
    expect(
      JSON.parse(localStorage.getItem(CONFIGURATION_KEY)!).cities,
    ).toHaveLength(48);
    fireEvent.click(
      screen.getByRole("button", { name: "Begin setup" }),
    );
    expect(stored().history).toHaveLength(0);
  });
  it("guides setup one acknowledgement at a time and shares progress with manual sections", () => {
    const config = cfg();
    config.handSize = 1;
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(E.fresh(config)));
    const view = render(<App />);
    const button = (name: string) =>
      screen.getByRole("button", { name }) as HTMLButtonElement;
    const click = (name: string) => fireEvent.click(button(name));
    expect(
      screen.getByRole("heading", { name: "Prepare the board & markers" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Set starting markers" }),
    ).toBeNull();
    click("Review & start");
    expect(button("Start tracking").disabled).toBe(true);
    expect(button("Confirm turn order").disabled).toBe(true);
    click("Two");
    expect(button("Confirm turn order").disabled).toBe(true);
    click("One");
    click("Confirm turn order");
    expect(stored().game.setup?.order).toEqual([1, 0]);
    click("Infection deck");
    expect(button("Confirm initial infections").disabled).toBe(true);
    click("Confirm infection deck ready");
    click("Blue City 00");
    expect(button("Confirm initial infections").disabled).toBe(false);
    click("Confirm initial infections");
    click("Player deck");
    expect(button("Confirm starting hands").disabled).toBe(true);
    expect(button("Confirm epidemic piles ready").disabled).toBe(true);
    click("Confirm player deck ready");
    click("Blue City 01");
    click("Two 0/1");
    click("Blue City 02");
    click("Confirm starting hands");
    expect(screen.getByRole("row", { name: "Pile 1 10 1 11" })).toBeTruthy();
    click("Confirm epidemic piles ready");
    click("Game flow");
    expect(
      screen.getByRole("heading", { name: "Prepare the board & markers" }),
    ).toBeTruthy();
    click("Confirm board ready");
    expect(
      screen.getByRole("heading", { name: "Prepare players and pieces" }),
    ).toBeTruthy();
    view.unmount();
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Prepare players and pieces" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(
      screen.getByRole("heading", { name: "Prepare the board & markers" }),
    ).toBeTruthy();
    expect(stored().game.hands).toEqual([["c1"], ["c2"]]);
    expect(stored().game.infectionDiscard).toEqual(["c0"]);
    click("Confirm board ready");
    click("Randomize characters");
    click("Confirm players ready");
    expect(button("Start tracking").disabled).toBe(false);
    const sharedNav=screen.getByRole("navigation",{name:"Game sections"});
    click("Start tracking");
    expect(screen.getByRole("navigation",{name:"Game sections"})).toBe(sharedNav);
    expect(within(sharedNav).getByRole("button",{name:"Game flow"}).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("heading", { name: "Two's turn" })).toBeTruthy();
    expect(stored().game.piles.map((p) => p.remaining)).toEqual([
      11, 11, 10, 10, 10,
    ]);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(screen.getByRole("heading", { name: "Game setup" })).toBeTruthy();
    expect(stored().game.setup?.confirmed).toHaveLength(E.SETUP_STEPS.length);
    expect(button("Start tracking").disabled).toBe(false);
    click("Review & start");
    click("Move One earlier");
    expect(button("Start tracking").disabled).toBe(true);
    click("Confirm turn order");
    click("Start tracking");
    expect(screen.getByRole("heading", { name: "One's turn" })).toBeTruthy();
  });
  it("lets players configure and randomize setup choices without guessing physical deck order", () => {
    const config = cfg();
    config.players = ["One", "Two", "Three"];
    config.initialInfections = 0;
    config.specialRules = "Use our agreed setup exception.";
    config.extraSetupTasks = ["Check custom token","Place reminder card"];
    config.handLimit = 6;
    config.events = [{id:"evt1",name:"Forecast"},{id:"evt2",name:"Airlift"}];
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(E.fresh(config)));
    render(<App />);
    const button = (name: string) =>
      screen.getByRole("button", { name }) as HTMLButtonElement;
    const click = (name: string) => fireEvent.click(button(name));
    click("Board");
    expect(button("Confirm special rules").disabled).toBe(true);
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Check custom token" }),
    );
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Place reminder card" }),
    );
    click("Confirm special rules");
    expect(button("Confirm players ready").disabled).toBe(true);
    const group = within(
      screen.getByRole("group", { name: "Character for One" }),
    );
    for (const name of STARTING_CHARACTERS)
      expect(group.getByRole("button", { name })).toBeTruthy();
    fireEvent.click(group.getByRole("button", { name: "Medic" }));
    expect(stored().game.characterAssignments).toEqual(["Medic", null, null]);
    click("Two Unassigned");
    expect(
      (
        within(
          screen.getByRole("group", { name: "Character for Two" }),
        ).getByRole("button", { name: "Medic" }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByText(/Manage available characters/));
    const available = within(
      screen.getByRole("group", { name: "Available characters" }),
    );
    fireEvent.click(available.getByRole("button", { name: "Generalist" }));
    fireEvent.change(screen.getByLabelText("Additional character name"), {
      target: { value: "My revealed role" },
    });
    click("Add character");
    expect(stored().game.config.characters).toContain("My revealed role");
    expect(stored().game.config.characters).not.toContain("Generalist");
    click("Randomize characters");
    const roles = stored().game.characterAssignments!;
    expect(new Set(roles).size).toBe(3);
    expect(roles.every((role) => typeof role === "string")).toBe(true);
    expect(roles).not.toContain("Generalist");
    click("Confirm players ready");
    click("Confirm board ready");
    click("Player deck");
    expect(screen.queryByLabelText("Funding / selected events")).toBeNull();
    expect(stored().game.config.events).toHaveLength(2);
    expect(stored().game.playerDeck).toHaveLength(50);
    click("Confirm player deck ready");
    click("Confirm starting hands");
    click("Confirm epidemic piles ready");
    click("Infection deck");
    click("Confirm infection deck ready");
    click("Confirm initial infections");
    click("Review & start");
    click("Randomize order");
    expect(new Set(stored().game.setup?.order).size).toBe(3);
    click("Clear order");
    click("One");
    click("Three");
    click("Two");
    click("Confirm turn order");
    click("Start tracking");
    const started = stored().game;
    expect(started.turnOrder).toEqual([0, 2, 1]);
    expect(started.guide?.handLimit).toBe(6);
    expect(started.characterAssignments).toEqual(roles);
    expect(started.config.specialRules).toBe("Use our agreed setup exception.");
    expect(screen.getByText("Special rules & notes")).toBeTruthy();
    E.alignGuide(started, 0, "complete", 2, 0, 6);
    cleanup();
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game: started, history: [] }),
    );
    render(<App />);
    click("Start Three's turn");
    expect(screen.getByRole("heading", { name: "Three's turn" })).toBeTruthy();
  });
  it("moves selected hand cards with one direct action button and supports undo", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    E.drawPlayer(game, 0, "c1");
    E.drawPlayer(game, 0, "c2");
    E.drawPlayer(game, 0, "c3");
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Player deck" }));
    const discard = screen.getByRole("button", {
      name: "Discard / spend",
    }) as HTMLButtonElement;
    const remove = screen.getByRole("button", {
      name: "Remove from game",
    }) as HTMLButtonElement;
    const transfer = screen.getByRole("button", {
      name: "Give to Two",
    }) as HTMLButtonElement;
    expect(discard.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
    expect(transfer.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Blue City 01" }));
    expect(transfer.disabled).toBe(false);
    fireEvent.click(transfer);
    expect(stored().game.hands[1]).toContain("c1");
    expect(stored().game.hands[0]).not.toContain("c1");
    expect(discard.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Blue City 02" }));
    fireEvent.click(discard);
    expect(stored().game.playerDiscard).toContain("c2");
    fireEvent.click(screen.getByRole("button", { name: "Blue City 03" }));
    fireEvent.click(remove);
    expect(stored().game.playerRemoved).toContain("c3");
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.hands[0]).toContain("c3");
    expect(stored().game.playerRemoved).not.toContain("c3");
    expect(remove.disabled).toBe(true);
  });
  it("allows multiple hand cards to be toggled, moved together, and undone as one action", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    for (const id of ["c1", "c2", "c3", "c4", "c5", "c6"])
      E.drawPlayer(game, 0, id);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Player deck" }));
    const card = (i: number) =>
      screen.getByRole("button", { name: "Blue City 0" + i });
    const choose = (...ids: number[]) =>
      ids.forEach((id) => fireEvent.click(card(id)));
    choose(1, 2, 3, 3);
    expect(card(1).getAttribute("aria-pressed")).toBe("true");
    expect(card(2).getAttribute("aria-pressed")).toBe("true");
    expect(card(3).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("2 cards selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Give to Two" }));
    expect(stored().game.hands[1]).toEqual(["c1", "c2"]);
    expect(stored().history).toHaveLength(1);
    choose(3, 4);
    fireEvent.click(
      screen.getByRole("button", { name: "Discard / spend" }),
    );
    expect(stored().game.playerDiscard).toEqual(["c3", "c4"]);
    choose(5, 6);
    fireEvent.click(screen.getByRole("button", { name: "Remove from game" }));
    expect(stored().game.playerRemoved).toEqual(["c5", "c6"]);
    expect(stored().history).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.playerRemoved).toEqual([]);
    expect(stored().game.hands[0]).toEqual(["c5", "c6"]);
    expect(stored().history).toHaveLength(2);
    choose(5, 6);
    fireEvent.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(card(5).getAttribute("aria-pressed")).toBe("false");
    expect(card(6).getAttribute("aria-pressed")).toBe("false");
  });
  it("finishes an epidemic turn entirely in the guide, including an event and hand review", () => {
    const c = cfg();
    c.handSize = 1;
    c.events = [{ id: "event-a", name: "One Quiet Night" }];
    const game = E.init(c);
    E.setupHand(game, 0, "c0");
    E.setupHand(game, 1, "event-a");
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    E.setHandLimit(game, 1);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    expect(screen.getByRole("heading", { name: "One's turn" })).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Finish actions & draw" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Record observed epidemic" }),
    );
    expect(
      screen.queryByRole("heading", { name: "Resolve epidemic" }),
    ).toBeNull();
    expect(stored().game.guide?.drawn).toBe(1);
    expect(stored().game.pending).toBe(1);
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Player card" }),
      { target: { value: "City 01" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 01" }));
    expect(
      screen.getByRole("heading", { name: "Resolve epidemic" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Two 1" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Event One Quiet Night" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Discard / spend" }),
    );
    expect(screen.queryByRole("heading",{name:"Manual deck corrections"})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Activity / corrections"}));
    fireEvent.click(screen.getByRole("button", { name: "Skip next phase" }));
    fireEvent.click(screen.getByRole("button",{name:"Game flow"}));
    expect(stored().game.skip).toBe(true);
    expect(
      screen.getByText(/physical infection-rate marker has advanced/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Marker advanced" }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 47" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 47" }));
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.getByText(
        "Make sure the epidemic infection in City 47 is resolved.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Infection resolved" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(stored().game.guide?.drawn).toBe(2);
    expect(stored().game.guide?.phase).toBe("hand");
    const proceed = screen.getByRole("button", {
      name: "Continue to infections",
    }) as HTMLButtonElement;
    expect(proceed.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Blue City 00" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Discard / spend" }),
    );
    expect(proceed.disabled).toBe(false);
    fireEvent.click(proceed);
    fireEvent.click(
      screen.getByRole("button", { name: "Acknowledge skipped phase" }),
    );
    expect(stored().game.guide?.phase).toBe("complete");
    fireEvent.click(screen.getByRole("button", { name: "Start Two's turn" }));
    expect(screen.getByRole("heading", { name: "Two's turn" })).toBeTruthy();
    view.unmount();
    render(<App />);
    expect(screen.getByRole("heading", { name: "Two's turn" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
  });
  it("records two consecutive epidemics before resolving either, then resolves each in order", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    const ordinaryInFirstPile = game.piles[0].remaining - 1;
    for (let i = 0; i < ordinaryInFirstPile; i++)
      E.drawPlayer(game, 0, game.playerDeck[0]);
    E.alignGuide(game, 0, "draw", 0, 0, 9);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    fireEvent.click(
      screen.getByRole("button", { name: "Record observed epidemic" }),
    );
    expect(stored().game.pending).toBe(1);
    expect(stored().game.rateIndex).toBe(0);
    expect(
      screen.queryByRole("heading", { name: "Resolve epidemic" }),
    ).toBeNull();
    view.unmount();
    render(<App />);
    const epidemic = screen.getByRole("button", {
      name: "Record observed epidemic",
    }) as HTMLButtonElement;
    expect(epidemic.disabled).toBe(false);
    fireEvent.click(epidemic);
    expect(stored().game.pending).toBe(2);
    expect(stored().game.guide?.drawn).toBe(2);
    expect(stored().game.rateIndex).toBe(0);
    expect(
      screen.queryByRole("button", { name: "Record observed epidemic" }),
    ).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Resolve epidemic" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/physical infection-rate marker has advanced/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Marker advanced" }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 47" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 47" }));
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.getByText(
        "Make sure the epidemic infection in City 47 is resolved.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Infection resolved" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(stored().game.pending).toBe(1);
    expect(stored().game.rateIndex).toBe(1);
    expect(
      screen.getByRole("heading", { name: "Resolve epidemic" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/physical infection-rate marker has advanced/),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Marker advanced" }),
    ).toBeNull();
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 46" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 46" }));
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.getByText(
        "Make sure the epidemic infection in City 46 is resolved.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Infection resolved" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(stored().game.pending).toBe(0);
    expect(stored().game.rateIndex).toBe(2);
    expect(
      screen.getByRole("heading", { name: "Review hand sizes" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.pending).toBe(1);
    expect(stored().game.rateIndex).toBe(2);
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.getByRole("button", { name: "Record intensify" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.rateIndex).toBe(1);
    expect(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
    ).toBeTruthy();
  });
  it("aligns an existing game without clearing cards and keeps guide in sync when navigating manually", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    E.drawPlayer(game, 0, "c1");
    delete game.guide;
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Start guided tracking" }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Current step"), {
      target: { value: "draw" },
    });
    fireEvent.change(
      screen.getByLabelText("Player cards already recorded this turn"),
      { target: { value: "1" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Start guided turn" }));
    expect(stored().game.hands[0]).toEqual(["c1"]);
    fireEvent.click(screen.getByRole("button", { name: "Player deck" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Player card" }),
      { target: { value: "City 02" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 02" }));
    fireEvent.click(screen.getByRole("button", { name: "Game flow" }));
    expect(
      screen.getByRole("heading", { name: "Review hand sizes" }),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Continue to infections" }),
    );
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Top card" }),
      { target: { value: "City 03" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 03" }));
    expect(stored().game.guide?.infected).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Infection deck" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Top card" }),
      { target: { value: "City 04" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 04" }));
    fireEvent.click(screen.getByRole("button", { name: "Game flow" }));
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
  });
  it("shows reminders beside each infection picker without extra confirmations, including after reload and undo", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    expect(
      screen.getByText("Draw and record one infection card."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Blue City 01" }));
    expect(
      screen.getByText(/infection in City 01 and any resulting outbreaks/),
    ).toBeTruthy();
    expect(stored().history).toHaveLength(1);
    expect(
      screen.getByRole("searchbox", { name: "Search Top card" }),
    ).toBeTruthy();
    view.unmount();
    render(<App />);
    expect(
      screen.getByText(/infection in City 01 and any resulting outbreaks/),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Blue City 02" }));
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
    expect(
      screen.getByText(/infection in City 02 and any resulting outbreaks/),
    ).toBeTruthy();
    expect(stored().history).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Outbreaks resolved / none" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(
      screen.getByText(/infection in City 01 and any resulting outbreaks/),
    ).toBeTruthy();
    expect(
      screen.getByRole("searchbox", { name: "Search Top card" }),
    ).toBeTruthy();
  });
  it("offers a persistent digital deck default and draws initial infections without a card picker", () => {
    manualDefaults();
    const view = render(<App />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Configuration");
    const mode = () => within(screen.getByRole("group", {name:"Default infection deck mode"}));
    expect(mode().getByRole("button",{name:"Physical deck"}).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "Default infection deck mode" }),
      ).getByRole("button", { name: "Digital deck" }),
    );
    click("Save configuration");
    click("Game flow");
    click("Begin setup");
    const order = stored().game.digitalInfection!.order;
    click("Infection deck");
    expect(
      screen.queryByRole("searchbox", { name: "Search Infection cities" }),
    ).toBeNull();
    expect(stored().game.infectionDiscard).toEqual(order.slice(0, 9));
    expect(stored().game.digitalInfection!.order).toEqual(order.slice(9));
    expect(screen.getAllByText("3 cubes")).toHaveLength(3);
    expect(screen.getAllByText("2 cubes")).toHaveLength(3);
    expect(screen.getAllByText("1 cube")).toHaveLength(3);
    const generated = stored();
    click("Regenerate initial infections");
    expect(stored().game.initialDrawn).toBe(9);
    E.check(stored().game);
    click("↶ Undo");
    expect(stored()).toEqual(generated);
    view.unmount();
    render(<App />);
    expect(stored()).toEqual(generated);
    click("Infection deck");
    click("↶ Undo");
    expect(stored().game.infectionDiscard).toEqual([]);
    click("Generate initial infections");
    expect(stored().game.infectionDiscard).toEqual(order.slice(0, 9));
    click("Confirm initial infections");
    click("Reset");
    click("Configuration");
    expect(
      mode()
        .getByRole("button", { name: "Digital deck" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    fireEvent.click(mode().getByRole("button", { name: "Physical deck" }));
    click("Save configuration");
    click("Game flow");
    click("Begin setup");
    expect(stored().game.digitalInfection).toBeUndefined();
  });
  it("uses automatic bottom and regular draws in the guide and manual tab, with event effects and saved order", () => {
    const game = E.init({ ...cfg(), infectionMode: "digital" });
    E.drawDigitalInfection(game);
    E.finishSetup(game);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Finish actions & draw");
    click("Record observed epidemic");
    click("Infection deck");
    expect(
      screen.queryByRole("button", { name: "Draw epidemic bottom card" }),
    ).toBeNull();
    expect(
      screen.getByText(
        "Record both player cards before resolving any epidemic.",
      ),
    ).toBeTruthy();
    click("Game flow");
    click("Blue City 01");
    const bottom = stored().game.digitalInfection!.order.at(-1)!;
    click("Draw epidemic bottom card");
    expect(stored().game.digitalInfection!.lastDraw).toEqual({
      id: bottom,
      kind: "epidemic",
    });
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.queryByRole("searchbox", { name: "Search Bottom card" }),
    ).toBeNull();
    expect(screen.queryByRole("button",{name:"Remove from discard"})).toBeNull();
    click("Activity / corrections");
    click("Remove from discard");
    const city = game.config.cities.find((c) => c.id === bottom)!;
    const results = screen.getAllByRole("button", {
      name: city.color + " " + city.name,
    });
    // If the drawn city is also held as a player card, target the discard picker.
    fireEvent.click(results.at(-1)!);
    expect(stored().game.infectionRemoved).toContain(bottom);
    click("Game flow");
    click("Shuffle discard onto deck");
    expect(stored().game.pending).toBe(0);
    click("Activity / corrections");
    click("Reveal / reorder top");
    const observed = stored().game.digitalInfection!.order.slice(0, 6);
    click("Reveal top cards");
    expect(stored().game.layers[0]).toEqual({ cards: observed, known: true });
    const firstName = game.config.cities.find(
      (c) => c.id === observed[0],
    )!.name;
    click("Move " + firstName + " down");
    click("Apply new order");
    expect(stored().game.digitalInfection!.order.slice(0, 2)).toEqual([
      observed[1],
      observed[0],
    ]);
    click("Game flow");
    const before = stored();
    click("Continue to infections");
    expect(stored().game.guide?.infected).toBe(2);
    expect(stored().game.guide?.phase).toBe("complete");
    expect(stored().game.digitalInfection!.lastRegularDraw).toEqual([
      observed[1],
      observed[0],
    ]);
    expect(stored().history).toHaveLength(before.history.length + 2);
    const assertBatch = () => {
      const list = within(
        screen.getByRole("list", { name: "Drawn infection cards" }),
      ).getAllByRole("listitem");
      expect(list).toHaveLength(2);
      expect(list[0].textContent).toContain(
        game.config.cities.find((c) => c.id === observed[1])!.name,
      );
      expect(list[1].textContent).toContain(
        game.config.cities.find((c) => c.id === observed[0])!.name,
      );
    };
    assertBatch();
    click("Infection deck");
    assertBatch();
    expect(
      screen.queryByRole("button", { name: "Draw 2 infection cards" }),
    ).toBeNull();
    click("Game flow");
    assertBatch();
    view.unmount();
    render(<App />);
    assertBatch();
    click("↶ Undo");
    expect(stored()).toEqual(before);
    click("Continue to infections");
    click("Infection deck");
    assertBatch();
    expect(stored().game.digitalInfection!.lastRegularDraw).toEqual([
      observed[1],
      observed[0],
    ]);
    click("Game flow");
    assertBatch();
    click("Start Two's turn");
    expect(
      screen.queryByRole("list", { name: "Drawn infection cards" }),
    ).toBeNull();
  });
  it("supports independent digital deck defaults, deals all starting hands, and keeps deal and pile order after undo", () => {
    manualDefaults();
    const view = render(<App />);
    const button = (name: string) =>
      screen.getByRole("button", { name }) as HTMLButtonElement;
    const click = (name: string) => fireEvent.click(button(name));
    const mode = (group: string, name: string) =>
      within(screen.getByRole("group", { name: group })).getByRole("button", {
        name,
      });
    click("Configuration");
    fireEvent.click(mode("Default player deck mode", "Digital deck"));
    expect(mode("Default player deck mode","Digital deck").getAttribute("aria-pressed")).toBe("true");
    expect(mode("Default infection deck mode","Physical deck").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(mode("Default infection deck mode","Digital deck"));
    fireEvent.change(screen.getByLabelText("2 players"), {target:{value:2}});
    fireEvent.change(screen.getByLabelText("Default initial infection cards"), {target:{value:1}});
    click("Save configuration");
    click("Game flow");
    click("Begin setup");
    for (const name of [
      "Confirm board ready",
      "Randomize characters",
      "Confirm players ready",
    ])
      click(name);
    const before = stored();
    click("Confirm initial infections");
    expect(
      screen.queryByRole("searchbox", { name: "Search Starting cards" }),
    ).toBeNull();
    const dealt = stored();
    const order = before.game.digitalPlayer!.order;
    expect(dealt.game.hands).toEqual([
      [order[0], order[2]],
      [order[1], order[3]],
    ]);
    click("Regenerate starting hands");
    E.check(stored().game);
    expect(stored().game.hands.flat()).toHaveLength(4);
    click("↶ Undo");
    expect(stored()).toEqual(dealt);
    click("↶ Undo");
    expect(stored()).toEqual(before);
    click("Confirm initial infections");
    expect(stored()).toEqual(dealt);
    for (const name of [
      "Confirm starting hands",
      "Randomize order",
      "Confirm turn order",
      "Start tracking",
    ])
      click(name);
    const started = stored();
    expect(
      started.game.digitalPlayer!.order.filter((id) => id === E.EPIDEMIC),
    ).toHaveLength(5);
    expect(started.game.digitalInfection).toBeTruthy();
    click("↶ Undo");
    click("Start tracking");
    expect(stored()).toEqual(started);
    view.unmount();
    render(<App />);
    expect(stored()).toEqual(started);
    click("Reset");
    click("Configuration");
    expect(
      mode("Default player deck mode", "Digital deck").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      mode("Default infection deck mode", "Digital deck").getAttribute("aria-pressed"),
    ).toBe("true");
  });
  it("shows both digital player cards through epidemic resolution, hand review, manual navigation and undo", () => {
    const game = E.init({
      ...cfg(),
      playerMode: "digital",
      infectionMode: "digital",
      initialInfections: 0,
      handSize: 0,
      handLimit: 48,
    });
    const n = E.makePiles(game.playerDeck.length)[0].remaining;
    game.digitalPlayer!.epidemicSlots[0] = n - 1;
    game.digitalPlayer!.epidemicSlots[1] = 0;
    E.finishSetup(game);
    while (game.piles[0].remaining > 1)
      E.drawPlayer(game, 0, game.digitalPlayer!.order[0]);
    E.alignGuide(game, 0, "draw", 0, 0, 48);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    expect(
      screen.queryByRole("button", { name: "Record observed epidemic" }),
    ).toBeNull();
    expect(
      screen.queryByRole("searchbox", { name: "Search Player card" }),
    ).toBeNull();
    const before = stored();
    click("Draw 2 player cards");
    const drawn = stored();
    expect(drawn.game.pending).toBe(2);
    expect(drawn.game.guide?.drawn).toBe(2);
    expect(drawn.history).toHaveLength(before.history.length + 1);
    const assertPair = () => {
      const list = within(
        screen.getByRole("list", { name: "Drawn player cards" }),
      ).getAllByRole("listitem");
      expect(list).toHaveLength(2);
      expect(list.every((el) => el.textContent?.includes("Epidemic"))).toBe(
        true,
      );
    };
    assertPair();
    click("Player deck");
    assertPair();
    expect(
      screen.queryByRole("button", { name: "Draw 2 player cards" }),
    ).toBeNull();
    click("↶ Undo");
    expect(stored()).toEqual(before);
    click("Draw 2 player cards");
    expect(stored()).toEqual(drawn);
    click("Game flow");
    assertPair();
    click("Draw epidemic bottom card");
    click("Shuffle discard onto deck");
    expect(stored().game.pending).toBe(1);
    assertPair();
    view.unmount();
    render(<App />);
    assertPair();
    click("Draw epidemic bottom card");
    click("Shuffle discard onto deck");
    expect(stored().game.pending).toBe(0);
    expect(
      screen.getByRole("heading", { name: "Review hand sizes" }),
    ).toBeTruthy();
    assertPair();
    click("Continue to infections");
    expect(
      screen.getByRole("list", { name: "Drawn infection cards" }),
    ).toBeTruthy();
    click("Start Two's turn");
    expect(
      screen.queryByRole("list", { name: "Drawn player cards" }),
    ).toBeNull();
  });
  it("can draw digital player cards while recording infections from the physical deck", () => {
    const game = E.init({
      ...cfg(),
      playerMode: "digital",
      initialInfections: 0,
    });
    game.digitalPlayer!.epidemicSlots[0] = 0;
    E.finishSetup(game);
    const expected = game.digitalPlayer!.order.slice(0, 2);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    render(<App />);
    const click = (name: string) =>
      fireEvent.click(screen.getByRole("button", { name }));
    click("Finish actions & draw");
    click("Draw 2 player cards");
    expect(stored().game.digitalPlayer!.lastDraw?.cards).toEqual(expected);
    expect(stored().game.pending).toBe(1);
    expect(stored().game.digitalInfection).toBeUndefined();
    expect(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
    ).toBeTruthy();
    fireEvent.click(within(screen.getByRole("searchbox",{name:"Search Bottom card"}).closest(".picker")!).getByRole("button",{name:"Red City 47"}));
    click("Record intensify");
    expect(stored().game.pending).toBe(0);
    expect(
      screen.getByRole("heading", { name: "Review hand sizes" }),
    ).toBeTruthy();
    click("Continue to infections");
    expect(
      screen.getByRole("searchbox", { name: "Search Top card" }),
    ).toBeTruthy();
    fireEvent.click(within(screen.getByRole("searchbox",{name:"Search Top card"}).closest(".picker")!).getByRole("button",{name:"Red City 47"}));
    expect(stored().game.guide?.infected).toBe(1);
  });
  it("migrates legacy saves to compact history and keeps undo after remount", () => {
    const save = E.commit(E.fresh(cfg()), "Initial infection", g => E.drawInfection(g, "c0"));
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(save));
    const view = render(<App />);
    expect(JSON.parse(localStorage.getItem(E.STORAGE_KEY)!).version).toBe(2);
    expect(stored()).toEqual(E.restore(JSON.stringify(save)));
    view.unmount();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored()).toEqual(E.rewind(E.restore(JSON.stringify(save)), 0));
  });
  it("does not overwrite unreadable compact history", () => {
    const save = E.commit(E.fresh(cfg()), "Initial infection", g => E.drawInfection(g, "c0"));
    const invalid = JSON.parse(E.serializeSave(save));
    invalid.history[0].delta = ["bad"];
    const raw = JSON.stringify(invalid);
    localStorage.setItem(E.STORAGE_KEY, raw);
    render(<App />);
    expect(screen.getByRole("heading", { name: "Saved game could not be loaded" })).toBeTruthy();
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe(raw);
  });
  it("retains corrupt local save until explicitly cleared", () => {
    localStorage.setItem(E.STORAGE_KEY, "not valid json");
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Saved game could not be loaded" }),
    ).toBeTruthy();
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe("not valid json");
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(
      screen.getByRole("button", { name: "Clear unreadable save" }),
    );
    expect(localStorage.getItem(E.STORAGE_KEY)).toBe("not valid json");
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(
      screen.getByRole("button", { name: "Clear unreadable save" }),
    );
    expect(localStorage.getItem(E.STORAGE_KEY)).toBeNull();
    expect(screen.getByRole("heading", { name: "Game setup" })).toBeTruthy();
  });
});
