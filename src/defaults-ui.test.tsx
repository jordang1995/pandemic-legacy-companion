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
import { App } from "./main";
import * as E from "./engine";
import * as B from "./cubes";
import {
  CONFIGURATION_KEY,
  configurationFromGame,
  newGameConfig,
  restoreConfiguration,
} from "./configuration";
import { neighbors } from "./connections";
import { INITIAL_EVENTS } from "./eventCatalogue";

const button = (name: string) => screen.getByRole("button", { name });
const mode = (group: string, name: string) =>
  within(screen.getByRole("group", { name: group })).getByRole("button", {
    name,
  });
const stored = () => E.restore(localStorage.getItem(E.STORAGE_KEY)!);
const preferences = () =>
  restoreConfiguration(localStorage.getItem(CONFIGURATION_KEY)!);
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("saved automatic setup preferences", () => {
  it("starts a new installation with automatic cube placement and both digital decks, randomly selects exact funding, roles and order", () => {
    const view = render(<App />);
    expect(
      mode("Infection deck mode", "Digital deck").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      mode("Player deck mode", "Digital deck").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.queryByLabelText("Blue cube supply")).toBeNull();
    const defaults = preferences();
    expect(defaults.cubeSettings).toEqual(B.defaultCubeSettings(9));
    expect(defaults.setupRandomization).toEqual({
      events: true,
      characters: true,
      order: true,
    });
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 4 },
    });
    const group = within(
      screen.getByRole("group", { name: "Funded event choices" }),
    );
    const selected = group
      .getAllByRole("button", { pressed: true })
      .map((b) => b.textContent);
    expect(selected).toHaveLength(4);
    expect(new Set(selected).size).toBe(4);
    // Players can override the automatically chosen set.
    fireEvent.click(group.getByRole("button", { name: selected[0]! }));
    const replacement = INITIAL_EVENTS.find(
      (name) => !selected.includes(name),
    )!;
    fireEvent.click(group.getByRole("button", { name: replacement }));
    fireEvent.click(button("Confirm game details"));
    const save = stored();
    expect(save.game.config.events.map((e) => e.name)).toContain(replacement);
    expect(save.game.config.events).toHaveLength(4);
    expect(save.game.digitalPlayer).toBeTruthy();
    expect(save.game.digitalInfection).toBeTruthy();
    expect(save.game.cubes).toBeTruthy();
    expect([...save.game.setup!.order].sort()).toEqual([0, 1]);
    const assigned = E.getCharacterAssignments(save.game);
    expect(assigned.every(Boolean)).toBe(true);
    expect(new Set(assigned).size).toBe(2);
    expect(save.game.setup!.confirmed).toEqual([]);
    fireEvent.click(button("Board & players"));
    expect(stored()).toEqual(save);
    fireEvent.click(button("Review & start"));
    expect(stored()).toEqual(save);
    view.unmount();
    render(<App />);
    expect(stored()).toEqual(save);
    // Funded-event setup also automatically adjusts the selection when funding changes.
    fireEvent.click(button("Player deck setup"));
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 2 },
    });
    expect(
      within(
        screen.getByRole("group", { name: "Funded event choices" }),
      ).getAllByRole("button", { pressed: true }),
    ).toHaveLength(2);
    fireEvent.click(button("Save funded events"));
    expect(stored().game.config.events).toHaveLength(2);
    expect(stored().game.setup?.order).toEqual(save.game.setup?.order);
    expect(E.getCharacterAssignments(stored().game)).toEqual(assigned);
  });

  it("persists independent opt-outs, keeps all default controls in Configuration, and does not reroll on reset of configuration", () => {
    render(<App />);
    fireEvent.click(button("Configuration"));
    fireEvent.click(mode("Default player deck mode", "Physical deck"));
    fireEvent.click(mode("Default cube tracking", "Off"));
    fireEvent.click(screen.getByLabelText("Randomize funded events"));
    fireEvent.click(screen.getByLabelText("Randomize character assignments"));
    fireEvent.click(button("Save configuration"));
    expect(preferences().playerMode).toBe("physical");
    expect(preferences().infectionMode).toBe("digital");
    expect(preferences().cubeSettings).toBeUndefined();
    expect(preferences().setupRandomization).toEqual({
      events: false,
      characters: false,
      order: true,
    });
    cleanup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    expect(screen.getByText("0 / 1 selected")).toBeTruthy();
    fireEvent.click(button("Forecast"));
    fireEvent.click(button("Confirm game details"));
    expect(stored().game.digitalPlayer).toBeUndefined();
    expect(stored().game.cubes).toBeUndefined();
    expect(E.getCharacterAssignments(stored().game)).toEqual([null, null]);
    expect(stored().game.setup!.order).toHaveLength(2);
    fireEvent.click(button("Reset"));
    expect(
      mode("Player deck mode", "Physical deck").getAttribute("aria-pressed"),
    ).toBe("true");
    expect(preferences().setupRandomization?.characters).toBe(false);
    expect(preferences().cubeSettings).toBeUndefined();
  });

  it("upgrades previous saved defaults only once, preserves a customized supply, and never changes the existing game", () => {
    const prior = {
      ...configurationFromGame(),
      infectionMode: "physical" as const,
      playerMode: "physical" as const,
      setupRandomization: undefined,
    };
    prior.cubeSettings!.supply.Red = 31;
    localStorage.setItem(CONFIGURATION_KEY, JSON.stringify(prior));
    const game = E.fresh({
      ...newGameConfig(prior),
      infectionMode: "physical",
      playerMode: "physical",
      setupRandomization: undefined,
      cubeSettings: undefined,
    });
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(game));
    render(<App />);
    expect(stored()).toEqual(game);
    expect(preferences().infectionMode).toBe("digital");
    expect(preferences().playerMode).toBe("digital");
    expect(preferences().cubeSettings!.supply.Red).toBe(31);
    expect(preferences().setupRandomization).toEqual({
      events: true,
      characters: true,
      order: true,
    });
    fireEvent.click(button("Configuration"));
    fireEvent.click(mode("Default infection deck mode", "Physical deck"));
    fireEvent.click(screen.getByLabelText("Randomize turn order"));
    fireEvent.click(button("Save configuration"));
    cleanup();
    render(<App />);
    expect(stored()).toEqual(game);
    expect(preferences().infectionMode).toBe("physical");
    expect(preferences().setupRandomization?.order).toBe(false);
    expect(preferences().cubeSettings!.supply.Red).toBe(31);
  });
  it("prefills editable connections and inherits saved changes only for new games", () => {
    render(<App />);
    const original = preferences();
    expect(original.connections).toHaveLength(93);
    fireEvent.click(button("Confirm game details"));
    const game = stored();
    fireEvent.click(button("Configuration"));
    fireEvent.click(screen.getByText("Review or edit connections"));
    const cityGroup = within(
      screen.getByRole("group", { name: "Select connection city" }),
    );
    fireEvent.change(screen.getByLabelText("Find city"), {
      target: { value: "Beijing" },
    });
    fireEvent.click(cityGroup.getByRole("button", { name: /Beijing/ }));
    const nearby = within(
      screen.getByRole("group", { name: "Connections for Beijing" }),
    );
    const seoul = nearby.getByRole("button", { name: "Seoul" });
    expect(seoul.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(seoul);
    fireEvent.change(screen.getByLabelText("Find city"), {
      target: { value: "Seoul" },
    });
    fireEvent.click(cityGroup.getByRole("button", { name: /Seoul/ }));
    expect(
      within(screen.getByRole("group", { name: "Connections for Seoul" }))
        .getByRole("button", { name: "Beijing" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
    fireEvent.click(button("Save configuration"));
    const edited = preferences();
    expect(edited.connections).toHaveLength(92);
    const id = (name: string) => edited.cities.find((c) => c.name === name)!.id;
    expect(neighbors(edited.connections, id("Beijing"))).not.toContain(
      id("Seoul"),
    );
    expect(stored()).toEqual(game);
    fireEvent.click(button("Reset"));
    fireEvent.click(button("Confirm game details"));
    expect(stored().game.config.connections).toEqual(edited.connections);
  });
});
