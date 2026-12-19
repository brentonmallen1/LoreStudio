import { describe, expect, it } from "vitest";
import { defaultRefs, thingPath } from "./questions";

describe("thingPath", () => {
  it("opens a scene in the editor and an entry on its sheet", () => {
    // Given things of several kinds / When their pages are asked for / Then each leads home
    expect(thingPath("s1", { kind: "scene", ref_id: "n1" })).toBe("/stories/s1/write/n1");
    expect(thingPath("s1", { kind: "character", ref_id: "c1" })).toBe("/stories/s1/lorebook/characters/c1");
    expect(thingPath("s1", { kind: "location", ref_id: "l1" })).toBe("/stories/s1/lorebook/places/l1");
    expect(thingPath("s1", { kind: "thread", ref_id: "t1" })).toBe("/stories/s1/promises/threads/t1");
    expect(thingPath("s1", { kind: "research", ref_id: "r1" })).toBe(
      "/stories/s1/compendium/r1?kind=research",
    );
    expect(thingPath("s1", { kind: "event", ref_id: "e1" })).toBe(
      "/stories/s1/lorebook/world/e1?kind=history",
    );
  });

  it("opens a note's scene, or the Notes page when it has none", () => {
    // Given two notes, one tied to a scene / When their pages are asked for
    const tied = thingPath("s1", { kind: "note", ref_id: "x", scene_id: "n2" });
    const loose = thingPath("s1", { kind: "note", ref_id: "y", scene_id: null });
    // Then the tied one opens the scene and the loose one the Notes page
    expect(tied).toBe("/stories/s1/write/n2");
    expect(loose).toBe("/stories/s1/compendium/notes");
  });
});

describe("defaultRefs", () => {
  it("fills a repeated blank with different things", () => {
    // Given two characters and a place
    const byKind = { character: [{ ref_id: "a" }, { ref_id: "b" }], location: [{ ref_id: "p" }] };
    // When a two-character question and a place question are filled / Then no blank repeats
    expect(defaultRefs(["character", "character"], byKind)).toEqual(["a", "b"]);
    expect(defaultRefs(["location"], byKind)).toEqual(["p"]);
  });

  it("leaves a blank empty when the story has too few", () => {
    // Given one character / When a two-character question is filled / Then the second is empty
    expect(defaultRefs(["character", "character"], { character: [{ ref_id: "a" }] })).toEqual(["a", ""]);
  });
});
