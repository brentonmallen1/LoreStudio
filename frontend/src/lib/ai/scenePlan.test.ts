import { describe, expect, it } from "vitest";
import { confirmText, planOf, updateFor, updateForAll } from "./scenePlan";

describe("planOf", () => {
  it("draws a kept plan as cards again", () => {
    expect(planOf('{"synopsis":"The lamp fails."}')).toEqual({
      success: true,
      data: { synopsis: "The lamp fails." },
    });
  });

  it("shows anything else as the words that came back", () => {
    expect(planOf("Sorry, no plan.")).toEqual({ success: false, raw_text: "Sorry, no plan." });
    expect(planOf("[1, 2]")).toEqual({ success: false, raw_text: "[1, 2]" });
  });
});

describe("updateFor", () => {
  it("writes key events one per line", () => {
    expect(updateFor("key_events", ["Lamp fails", "Keeper climbs"])).toEqual({
      key_events: "Lamp fails\nKeeper climbs",
    });
  });

  it("writes nothing for a field the old planner never applied, or an empty one", () => {
    expect(updateFor("purpose", "Because.")).toBeNull();
    expect(updateFor("synopsis", "  ")).toBeNull();
  });
});

describe("updateForAll", () => {
  it("takes every applyable field the plan filled, and nothing else", () => {
    expect(
      updateForAll({ synopsis: "S", entry_state: "", exit_state: "E", key_events: ["K"], purpose: "P" }),
    ).toEqual({ synopsis: "S", exit_state: "E", key_events: "K" });
  });
});

describe("confirmText", () => {
  it("names each field by its sheet name, and what it replaces", () => {
    const text = confirmText({ synopsis: "New", entry_state: "Calm" }, { synopsis: "Old" });
    expect(text).toContain("What happens, replacing “Old”");
    expect(text).toContain("Starts (empty now)");
  });
});
