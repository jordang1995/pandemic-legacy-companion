// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { App } from "./main";
import * as E from "./engine";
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
    fireEvent.change(screen.getByLabelText("Selected event names"), {
      target: { value: "Observed Event" },
    });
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
