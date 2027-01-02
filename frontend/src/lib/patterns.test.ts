import { describe, expect, it } from "vitest";
import type { StructureNode } from "../types";
import { inPatternOrder, momentsByPart, patternStanding, whereWords } from "./patterns";

const scene = (id: string, over: Partial<StructureNode> = {}) =>
  ({ id, title: id, word_count: 0, beat_id: null, ...over }) as StructureNode;

const sheet = {
  beats: [
    { id: "mid", name: "Midpoint", position_pct: 50, description: "" },
    { id: "open", name: "Opening image", position_pct: 1, description: "" },
    { id: "end", name: "Final image", position_pct: 99, description: "" },
  ],
};

describe("where a story stands against a pattern", () => {
  it("lists the moments in order, each with the scenes that carry it", () => {
    const scenes = [
      scene("a", { beat_id: "open" }),
      scene("b"),
      scene("c", { beat_id: "mid" }),
      scene("d", { beat_id: "mid" }),
    ];
    expect(patternStanding(sheet, scenes).map((m) => [m.beat.id, m.carriers.map((n) => n.id)])).toEqual([
      ["open", ["a"]],
      ["mid", ["c", "d"]],
      ["end", []],
    ]);
  });
});

describe("the moments by part", () => {
  const at = (...pcts: number[]) =>
    patternStanding(
      { beats: pcts.map((p) => ({ id: `${p}`, name: `${p}`, position_pct: p, description: "" })) },
      [],
    );
  const parts = (moments: ReturnType<typeof at>) =>
    momentsByPart(moments).map((p) => [p.part, p.moments.map((m) => m.beat.position_pct)]);

  it("puts both quarter turns in the middle", () => {
    expect(parts(at(1, 24, 25, 75, 76))).toEqual([
      ["Beginning", [1, 24]],
      ["Middle", [25, 75]],
      ["End", [76]],
    ]);
  });

  it("leaves out a part with no moments", () => {
    expect(parts(at(50))).toEqual([["Middle", [50]]]);
  });
});

describe("a moment's place in words", () => {
  it("says roughly where it falls", () => {
    expect(whereWords(1)).toBe("At the very start");
    expect(whereWords(48)).toBe("About halfway through");
    expect(whereWords(75)).toBe("About three quarters of the way in");
    expect(whereWords(99)).toBe("At the very end");
  });
});

describe("the pickers' order", () => {
  it("puts the plain patterns first, simplest first, then the writer's own by name", () => {
    const sheets = [
      { id: "mine-b", name: "Zebra" },
      { id: "save-the-cat", name: "Save the Cat" },
      { id: "mine-a", name: "Apple" },
      { id: "three-act-beats", name: "Three turning points" },
    ];
    expect(inPatternOrder(sheets).map((s) => s.id)).toEqual([
      "three-act-beats",
      "save-the-cat",
      "mine-a",
      "mine-b",
    ]);
  });
});
