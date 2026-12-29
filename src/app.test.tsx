// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { App } from "./main";
import * as E from "./engine";
import { INITIAL_EVENTS } from "./eventCatalogue";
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
    render(<App />);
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
    fireEvent.change(screen.getByLabelText("Starting cards per player"), {
      target: { value: 0 },
    });
    fireEvent.change(screen.getByLabelText("Initial infection cards"), {
      target: { value: 1 },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Record starting cards" }),
    );
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Infection cities" }),
      { target: { value: "Sao Paulo" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Yellow São Paulo" }));
    expect(stored().game.infectionDiscard).toHaveLength(1);
    expect(stored().game.config.cities).toHaveLength(48);
  });
  it("selects only the requested number of photographed events and retains the chosen catalogue", () => {
    render(<App />);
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
    expect(
      screen.getByText("Deselect 1 event(s) to match funding."),
    ).toBeTruthy();
    fireEvent.click(btn("Airlift"));
    expect(screen.getByText("1 / 1 selected")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "Record starting cards" }),
    );
    expect(stored().game.config.events.map((e) => e.name)).toEqual([
      "One Quiet Night",
    ]);
    expect(stored().game.playerDeck).toHaveLength(49);
    fireEvent.click(screen.getByRole("button", { name: "Change setup" }));
    expect(btn("One Quiet Night").getAttribute("aria-pressed")).toBe("true");
    expect(btn("Forecast").getAttribute("aria-pressed")).toBe("false");
  });
  it("keeps manually entered event names available when editing existing setup", () => {
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(E.fresh(cfg())));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Change setup" }));
    expect(
      screen
        .getByRole("button", { name: "Observed Event" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByText("1 / 1 selected")).toBeTruthy();
  });
  it("configures catalogue, records initial observations, tracks draws, restores & undoes", () => {
    const view = render(<App />);
    expect(
      screen.getByRole("heading", { name: "Set up your decks" }),
    ).toBeTruthy();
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
    fireEvent.change(screen.getByLabelText("Starting cards per player"), {
      target: { value: 0 },
    });
    fireEvent.change(screen.getByLabelText("Initial infection cards"), {
      target: { value: 1 },
    });
    fireEvent.change(screen.getByLabelText("Funding / selected events"), {
      target: { value: 1 },
    });
    fireEvent.click(screen.getByRole("button", { name: "Forecast" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Record starting cards" }),
    );
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Infection cities" }),
      { target: { value: "City 00" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 00" }));
    fireEvent.click(screen.getByRole("button", { name: "Start tracking" }));
    expect(screen.getByRole("heading", { name: "Deck tracker" })).toBeTruthy();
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
    expect(screen.getByRole("heading", { name: "Deck tracker" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.pending).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(
      screen.getByRole("heading", { name: "Record the starting cards" }),
    ).toBeTruthy();
    expect(stored().game.config.cities).toHaveLength(48);
    expect(stored().history).toHaveLength(0);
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
      name: "Discard / play / spend",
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
      screen.getByRole("button", { name: "Discard / play / spend" }),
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
      screen.queryByRole("heading", { name: "Advance infection-rate marker" }),
    ).toBeNull();
    expect(stored().game.guide?.drawn).toBe(1);
    expect(stored().game.pending).toBe(1);
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Player card" }),
      { target: { value: "City 01" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 01" }));
    expect(
      screen.getByRole("heading", { name: "Advance infection-rate marker" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Two 1" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Event One Quiet Night" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Discard / play / spend" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Skip next phase" }));
    expect(stored().game.skip).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Marker advanced" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 47" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 47" }));
    expect(stored().game.intensifying).toBe(true);
    expect(E.guideCheckpoint(stored().game)?.kind).toBe("epidemic-board");
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(
      screen.getByRole("heading", { name: "Epidemic complete" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(stored().game.guide?.drawn).toBe(2);
    expect(stored().game.guide?.phase).toBe("hand");
    const proceed = screen.getByRole("button", {
      name: "Continue to infections",
    }) as HTMLButtonElement;
    expect(proceed.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "One 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Blue City 00" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Discard / play / spend" }),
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
      screen.queryByRole("heading", { name: "Advance infection-rate marker" }),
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
      screen.getByRole("heading", { name: "Advance infection-rate marker" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Marker advanced" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 47" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 47" }));
    expect(stored().game.intensifying).toBe(true);
    expect(E.guideCheckpoint(stored().game)?.kind).toBe("epidemic-board");
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(
      screen.getByRole("heading", { name: "Epidemic complete" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(stored().game.pending).toBe(1);
    expect(stored().game.rateIndex).toBe(1);
    expect(
      screen.getByRole("heading", { name: "Advance infection-rate marker" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Marker advanced" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Bottom card" }),
      { target: { value: "City 46" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Red City 46" }));
    expect(stored().game.intensifying).toBe(true);
    expect(E.guideCheckpoint(stored().game)?.kind).toBe("epidemic-board");
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Record intensify" }));
    expect(
      screen.getByRole("heading", { name: "Epidemic complete" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(stored().game.pending).toBe(0);
    expect(stored().game.rateIndex).toBe(2);
    expect(
      screen.getByRole("heading", { name: "Review hand sizes" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.pending).toBe(0);
    expect(stored().game.rateIndex).toBe(2);
    expect(
      screen.getByRole("heading", { name: "Epidemic complete" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(stored().game.pending).toBe(1);
    expect(stored().game.intensifying).toBe(true);
    expect(
      screen.getByRole("heading", { name: "Shuffle infection discard" }),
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
    fireEvent.click(screen.getByRole("button", { name: "Guided turn" }));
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
    expect(
      screen.queryByRole("searchbox", { name: "Search Top card" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Infection deck" }));
    fireEvent.change(
      screen.getByRole("searchbox", { name: "Search Top card" }),
      { target: { value: "City 04" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 04" }));
    fireEvent.click(screen.getByRole("button", { name: "Guided turn" }));
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
  });
  it("requires separate physical confirmations after every guided infection and restores the step on reload and undo", () => {
    const game = E.init(cfg());
    E.drawInfection(game, "c0");
    E.finishSetup(game);
    E.alignGuide(game, 0, "infection", 2, 0, 7);
    localStorage.setItem(
      E.STORAGE_KEY,
      JSON.stringify({ version: 1, game, history: [] }),
    );
    const view = render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Blue City 01" }));
    expect(
      screen.getByRole("heading", { name: "Resolve infection on the board" }),
    ).toBeTruthy();
    expect(stored().game.infectionDiscard).toEqual(["c0", "c1"]);
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    view.unmount();
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Resolve any outbreaks" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Undo/ }));
    expect(
      screen.getByRole("heading", { name: "Resolve infection on the board" }),
    ).toBeTruthy();
    expect(stored().game.infectionDiscard).toEqual(["c0", "c1"]);
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Blue City 02" }));
    expect(stored().game.guide?.infected).toBe(2);
    expect(stored().game.guide?.phase).toBe("infection");
    expect(
      screen.queryByRole("button", { name: "Start Two's turn" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Infection resolved" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Outbreaks resolved / none" }),
    );
    expect(screen.getByRole("heading", { name: "Turn complete" })).toBeTruthy();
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
    expect(
      screen.getByRole("heading", { name: "Set up your decks" }),
    ).toBeTruthy();
  });
});
