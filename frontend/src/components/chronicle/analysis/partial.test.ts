import { describe, expect, it } from "vitest";
import { usableFirstPass, usableSections } from "./partial";
import { PACING_SCHEMA } from "./schemas";

const ID = "0c9d3c1e-1111-4222-8333-444455556666";

describe("usableSections", () => {
  it("keeps a section in whichever readable shape it came", () => {
    const raw = { act_balance: "Act two sags", tension_curve: ["It climbs", 4], slow_spots: "The ferry" };
    expect(usableSections(raw, PACING_SCHEMA)).toEqual({
      act_balance: { summary: "Act two sags", details: [] },
      tension_curve: { summary: "", details: ["It climbs"] },
      slow_spots: ["The ferry"],
    });
  });

  it.each([
    ["no reply", null],
    ["a list", ["Act two sags"]],
    ["another shape", { pacing: "slow" }],
    ["empty sections", { act_balance: { summary: "", details: [] }, slow_spots: [], recommendations: " " }],
    ["a flag, a stored name and an id", { act_balance: true, tension_curve: "needs_work", slow_spots: [ID] }],
    ["JSON inside a section", { act_balance: '{"summary": "Act two sags"}' }],
  ])("finds nothing to draw in %s", (_name, raw) => {
    expect(usableSections(raw, PACING_SCHEMA)).toBeNull();
  });

  it("keeps a sentence that only looks like a list, and a title of one word", () => {
    const raw = { slow_spots: ["[The ferry] drags", "Epilogue"] };
    expect(usableSections(raw, PACING_SCHEMA)).toEqual(raw);
  });

  it("keeps a scene title that looks like a stored name, and drops the name anywhere else", () => {
    const names = ["Chapter_3", "the_ferry", ID];
    const raw = {
      slow_spots: names,
      pacing_strengths: [...names, "needs_work"],
      tension_curve: "needs_work",
    };
    expect(usableSections(raw, PACING_SCHEMA)).toEqual({
      slow_spots: ["Chapter_3", "the_ferry"],
      pacing_strengths: ["Chapter_3"],
    });
  });
});

describe("usableFirstPass", () => {
  const gap = (fields: object) => ({
    area: "",
    severity: undefined,
    finding: "",
    scene_references: [],
    suggestion: "",
    ...fields,
  });

  it.each([
    [
      "a sentence in a list",
      ["Her arc stalls after the storm", "overall_rating"],
      { finding: "Her arc stalls after the storm" },
    ],
    ["a sentence alone", "Her arc stalls after the storm", { finding: "Her arc stalls after the storm" }],
    ["one gap with no list", { area: "tone", finding: "Too light" }, { area: "tone", finding: "Too light" }],
    [
      "a gap in scenes that look like stored names",
      [{ finding: "needs_work" }, { finding: "Too light", scene_references: ["Chapter_3", "the_ferry", ID] }],
      { finding: "Too light", scene_references: ["Chapter_3", "the_ferry"] },
    ],
  ])("keeps %s", (_name, gaps, kept) => {
    expect(usableFirstPass({ gaps }, [])).toEqual({ gaps: [gap(kept)] });
  });

  it("keeps the gaps that say what they found", () => {
    const raw = {
      gaps: [
        { finding: "Her arc stalls", area: 3, scene_references: [ID, "The Light"] },
        { area: "tone" },
        1,
      ],
    };
    expect(usableFirstPass(raw, [])).toEqual({
      gaps: [
        {
          finding: "Her arc stalls",
          area: "",
          severity: undefined,
          scene_references: ["The Light"],
          suggestion: "",
        },
      ],
    });
  });

  it.each([
    "None",
    "No gaps found.",
    "N/A",
    "There are no significant gaps.",
    "No intent gaps were identified",
    "No significant intent gaps found.",
  ])("does not count %s as a gap", (nothing) => {
    expect(usableFirstPass({ gaps: nothing }, [])).toBeNull();
    expect(usableFirstPass({ gaps: [nothing] }, [])).toBeNull();
    expect(usableFirstPass({ gaps: [{ area: "none", finding: nothing }] }, [])).toBeNull();
  });

  it.each([
    "No scene shows why she stays",
    "None of the scenes show why she stays",
    "No gaps in the log explain it",
  ])("keeps the gap %s", (finding) => {
    expect(usableFirstPass({ gaps: finding }, [])).toEqual({ gaps: [gap({ finding })] });
    expect(usableFirstPass({ gaps: [finding] }, [])).toEqual({ gaps: [gap({ finding })] });
  });

  it("finds nothing when no gap does", () => {
    expect(usableFirstPass({ gaps: [{}] }, [])).toBeNull();
    expect(usableFirstPass({ gaps: ["overall_rating"] }, [])).toBeNull();
    expect(usableFirstPass("gaps", [])).toBeNull();
  });
});
