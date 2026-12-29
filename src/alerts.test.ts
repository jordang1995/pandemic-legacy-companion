import { describe, it, expect } from "vitest";
import * as A from "./alerts";
import * as E from "./engine";

function config(): E.Config {
  return {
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
  };
}
const definition = (id: string, trigger: A.Trigger): A.AlertDefinition => ({
  id,
  title: id,
  message: "Check the observed condition.",
  trigger,
});
const metric = (
  metric: keyof typeof A.METRICS,
  value: number,
  comparison: "atLeast" | "atMost" | "equals" = "atLeast",
): A.Condition => ({ kind: "metric", metric, value, comparison });
const alert = (
  definition: A.AlertDefinition,
  source: A.ActiveAlert["source"] = "campaign",
): A.ActiveAlert => ({ definition, source });

describe("extensible alert conditions", () => {
  it("supports setup and lifecycle triggers without reading a hidden deck", () => {
    const g = E.init(config());
    expect(A.matchesCondition({ kind: "stage", value: "before-setup" })).toBe(
      true,
    );
    expect(A.matchesCondition({ kind: "stage", value: "setup" }, g)).toBe(true);
    expect(
      A.matchesCondition({ kind: "setup", step: "board", status: "next" }, g),
    ).toBe(true);
    E.confirmSetupStep(g, "board");
    expect(
      A.matchesCondition(
        { kind: "setup", step: "board", status: "confirmed" },
        g,
      ),
    ).toBe(true);
    expect(
      A.matchesCondition(
        { kind: "setup", step: "special-rules", status: "next" },
        g,
      ),
    ).toBe(true);
    expect(A.matchesCondition(metric("epidemics", 0, "equals"), g)).toBe(false);
    E.finishSetup(g);
    expect(A.matchesCondition({ kind: "stage", value: "playing" }, g)).toBe(
      true,
    );
    expect(A.matchesCondition({ kind: "phase", value: "actions" }, g)).toBe(
      true,
    );
  });
  it("combines conditions and evaluates at-least thresholds after paired draws", () => {
    const g = E.init(config());
    E.finishSetup(g);
    const all = definition("all", {
      kind: "all",
      conditions: [
        metric("playerDrawn", 1),
        { kind: "phase", value: "epidemic" },
      ],
    });
    const any = definition("any", {
      kind: "any",
      conditions: [metric("playerDrawn", 1), metric("turn", 20)],
    });
    const store = A.freshAlerts();
    expect(A.pendingAlerts(store, [all, any], g)).toEqual([]);
    E.drawPlayer(g, 0, "c0");
    E.drawPlayer(g, 0, E.EPIDEMIC);
    expect(
      A.pendingAlerts(store, [all, any], g).map((a) => a.definition.id),
    ).toEqual(["all", "any"]);
    expect(A.matchesCondition(metric("playerDrawn", 1, "equals"), g)).toBe(
      false,
    );
    expect(A.matchesCondition(metric("playerDrawn", 2, "atMost"), g)).toBe(
      true,
    );
    E.recordEpidemicBottom(g, "c1");
    expect(A.matchesCondition({ kind: "phase", value: "intensify" }, g)).toBe(
      true,
    );
    expect(A.matchesCondition(metric("epidemicsResolved", 1), g)).toBe(false);
    E.intensify(g);
    expect(A.matchesCondition(metric("epidemicsResolved", 1), g)).toBe(true);
    expect(A.matchesCondition({ kind: "phase", value: "hand" }, g)).toBe(true);
  });
  it("detects observed card locations by configured name, never by hidden order", () => {
    const g = E.init(config());
    E.finishSetup(g);
    const hand: A.Condition = {
      kind: "card",
      name: "CITY 0",
      location: "hand",
    };
    const infection: A.Condition = {
      kind: "card",
      name: "City 1",
      location: "infection-discard",
    };
    expect(A.matchesCondition(hand, g)).toBe(false);
    E.drawPlayer(g, 0, "c0");
    expect(A.matchesCondition(hand, g)).toBe(true);
    // Seeing a player card does not expose its separate infection card.
    expect(
      A.matchesCondition(
        { kind: "card", name: "City 0", location: "infection-discard" },
        g,
      ),
    ).toBe(false);
    E.drawInfection(g, "c1");
    expect(A.matchesCondition(infection, g)).toBe(true);
  });
  it("keeps campaign acknowledgement and reusable custom definitions across reset, not game-only custom alerts", () => {
    const persistent = definition("same-id", { kind: "manual" });
    const custom = { ...persistent, lifetime: "reusable" as const };
    const temp = {
      ...definition("temporary", { kind: "manual" }),
      lifetime: "game" as const,
    };
    let store = A.saveCustomAlert(
      A.saveCustomAlert(A.freshAlerts(), custom),
      temp,
    );
    store = A.triggerAlert(store, alert(persistent));
    store = A.triggerAlert(store, alert(custom, "custom"));
    expect(A.pendingAlerts(store, [persistent])).toHaveLength(2);
    store = A.acknowledgeAlert(store, alert(persistent));
    expect(A.pendingAlerts(store, [persistent]).map((a) => a.source)).toEqual([
      "custom",
    ]);
    store = A.acknowledgeAlert(store, alert(custom, "custom"));
    store = A.resetGameAlerts(A.restoreAlerts(JSON.stringify(store)));
    expect(A.acknowledged(store, alert(persistent))).toBe(true);
    expect(A.acknowledged(store, alert(custom, "custom"))).toBe(false);
    expect(store.custom).toEqual([custom]);
    expect(A.pendingAlerts(store, [persistent])).toEqual([]);
  });
  it("supports rearming, deleting custom alerts and rejecting malformed definitions", () => {
    const custom = {
      ...definition("custom", { kind: "manual" }),
      lifetime: "game" as const,
    };
    let store = A.saveCustomAlert(A.freshAlerts(), custom);
    const a = alert(custom, "custom");
    store = A.acknowledgeAlert(A.triggerAlert(store, a), a);
    expect(A.pendingAlerts(store, [])).toEqual([]);
    store = A.rearmAlert(store, a);
    expect(A.acknowledged(store, a)).toBe(false);
    expect(A.pendingAlerts(store, [])).toEqual([]);
    store = A.deleteCustomAlert(A.triggerAlert(store, a), custom.id);
    expect(A.restoreAlerts(JSON.stringify(store))).toEqual(A.freshAlerts());
    expect(() =>
      A.validateDefinition(definition("bad", { kind: "all", conditions: [] })),
    ).toThrow();
    expect(() =>
      A.validateDefinition(
        definition("bad", { kind: "all", conditions: [metric("turn", -1)] }),
      ),
    ).toThrow();
    expect(() =>
      A.restoreAlerts(
        JSON.stringify({
          ...store,
          personal: { acknowledged: ["unknown"], manual: [] },
        }),
      ),
    ).toThrow();
  });
});
