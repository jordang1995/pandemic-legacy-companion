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
import * as A from "./alerts";
import * as E from "./engine";
import { configurationFromGame, newGameConfig } from "./configuration";

function fixture() {
  const game = E.init({
    cities: Array.from({ length: 48 }, (_, i) => ({
      id: "c" + i,
      name: "City " + i,
      color: E.COLORS[Math.floor(i / 12)],
    })),
    events: [],
    players: ["One", "Two"],
    handSize: 0,
    initialInfections: 0,
    rates: [2, 2, 2, 3, 3, 4],
  });
  E.finishSetup(game);
  localStorage.setItem(
    E.STORAGE_KEY,
    JSON.stringify({ version: 1, game, history: [] }),
  );
}
const button = (name: string) => screen.getByRole("button", { name });
const campaign: A.AlertDefinition[] = [
  {
    id: "fixture-1",
    title: "Revealed test instruction",
    message: "Read the instruction.",
    trigger: { kind: "all", conditions: [{ kind: "stage", value: "playing" }] },
  },
  {
    id: "fixture-2",
    title: "Second test instruction",
    message: "Complete the next instruction.",
    trigger: { kind: "all", conditions: [{ kind: "stage", value: "playing" }] },
  },
];
const saved = () => A.restoreAlerts(localStorage.getItem(A.ALERT_STORAGE_KEY)!);
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("blocking alerts UI", () => {
  it("requires every queued campaign acknowledgement, survives reload and reset", () => {
    fixture();
    const view = render(<App campaignAlerts={campaign} />);
    expect(
      within(screen.getByRole("alertdialog")).getByRole("heading").textContent,
    ).toBe(campaign[0].title);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Player deck" })).toBeNull();
    fireEvent.click(button("Acknowledge & continue"));
    expect(
      screen.getByRole("heading", { name: campaign[1].title }),
    ).toBeTruthy();
    view.unmount();
    render(<App campaignAlerts={campaign} />);
    expect(
      screen.getByRole("heading", { name: campaign[1].title }),
    ).toBeTruthy();
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(saved().campaign.acknowledged).toEqual(["fixture-1", "fixture-2"]);
    fireEvent.click(button("Reset"));
    expect(
      screen.getByRole("button", { name: "Confirm game details" }),
    ).toBeTruthy();
    expect(saved().campaign.acknowledged).toEqual(["fixture-1", "fixture-2"]);
    fixture();
    cleanup();
    render(<App campaignAlerts={campaign} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("creates an immediate compound custom alert separate from campaign progress", () => {
    fixture();
    render(<App />);
    fireEvent.click(button("Alerts"));
    fireEvent.click(button("+ New alert"));
    fireEvent.change(screen.getByLabelText("Alert title"), {
      target: { value: "My reminder" },
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Check the table." },
    });
    fireEvent.click(button("All conditions match"));
    fireEvent.click(button("Game stage"));
    fireEvent.click(button("Game started"));
    fireEvent.click(button("+ Add condition"));
    fireEvent.change(screen.getByLabelText("Threshold"), {
      target: { value: "0" },
    });
    fireEvent.click(button("Save alert"));
    expect(screen.getByRole("heading", { name: "My reminder" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Guided turn" })).toBeNull();
    fireEvent.click(button("Acknowledge & continue"));
    expect(saved().campaign.acknowledged).toEqual([]);
    expect(saved().custom).toHaveLength(1);
    expect(saved().personal.acknowledged).toEqual([saved().custom[0].id]);
    expect(screen.getByText("Acknowledged")).toBeTruthy();
    fireEvent.click(button("Reset"));
    expect(saved().custom).toEqual([]);
  });
  it("checks automatic triggers as recorded gameplay changes", () => {
    fixture();
    const alert: A.AlertDefinition = {
      id: "draw",
      title: "Draw step alert",
      message: "Read your note.",
      trigger: { kind: "all", conditions: [{ kind: "phase", value: "draw" }] },
    };
    render(<App campaignAlerts={[alert]} />);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // The actions-to-draw transition is a recorded action.
    fireEvent.click(
      screen.getByRole("button", { name: /finish actions & draw/i }),
    );
    expect(
      screen.getByRole("heading", { name: "Draw step alert" }),
    ).toBeTruthy();
    fireEvent.click(button("Acknowledge & continue"));
    expect(saved().campaign.acknowledged).toEqual(["draw"]);
    fireEvent.click(button("↶ Undo"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  it("pauses automatic digital setup draws until a prerequisite alert is acknowledged", () => {
    const save = E.fresh(newGameConfig(configurationFromGame()));
    localStorage.setItem(E.STORAGE_KEY, JSON.stringify(save));
    const alert: A.AlertDefinition = {
      id: "before-initial",
      title: "Check before initial infections",
      message: "Check the setup.",
      trigger: {
        kind: "all",
        conditions: [
          { kind: "setup", step: "infection-deck", status: "confirmed" },
        ],
      },
    };
    render(<App campaignAlerts={[alert]} />);
    fireEvent.click(button("Infection setup"));
    fireEvent.click(button("Confirm infection deck ready"));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(
      E.restore(localStorage.getItem(E.STORAGE_KEY)!).game.initialDrawn,
    ).toBe(0);
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(
      E.restore(localStorage.getItem(E.STORAGE_KEY)!).game.initialDrawn,
    ).toBe(9);
  });
  it("keeps a manual reusable alert separate, and refuses acknowledgement if saving fails", () => {
    render(<App />);
    fireEvent.click(button("Alerts"));
    fireEvent.click(button("+ New alert"));
    fireEvent.change(screen.getByLabelText("Alert title"), {
      target: { value: "Manual reminder" },
    });
    fireEvent.change(screen.getByLabelText("Message"), {
      target: { value: "Check physical component." },
    });
    fireEvent.click(button("Every game"));
    fireEvent.click(button("Save alert"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    fireEvent.click(button("Trigger now"));
    const spy = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementationOnce(() => {
        throw Error("full");
      });
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.getByRole("alertdialog")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Could not save alerts",
    );
    spy.mockRestore();
    fireEvent.click(button("Acknowledge & continue"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(saved().custom[0].lifetime).toBe("reusable");
    expect(saved().personal.acknowledged).toEqual([saved().custom[0].id]);
  });
});
