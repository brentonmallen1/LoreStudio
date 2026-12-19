import { afterEach, describe, expect, it, vi } from "vitest";
import { loadKind, saveKind, shownKind } from "./kindFilter";

const KINDS = ["systems", "cultures", "history"];

describe("which kind a filtered section shows", () => {
  it("shows the kind the address asks for, over the one remembered", () => {
    expect(shownKind("cultures", undefined, "systems", KINDS)).toBe("cultures");
    expect(shownKind("cultures", "e1", null, KINDS)).toBe("cultures");
  });

  it("shows All for an entry named without its kind, so All can find it", () => {
    expect(shownKind(null, "e1", "systems", KINDS)).toBeNull();
  });

  it("shows the kind remembered when the address names none", () => {
    expect(shownKind(null, undefined, "history", KINDS)).toBe("history");
  });

  it("shows All on a first visit, and for a kind the section does not have", () => {
    expect(shownKind(null, undefined, null, KINDS)).toBeNull();
    expect(shownKind("images", undefined, "travel", KINDS)).toBeNull();
  });
});

describe("remembering the kind chosen", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("keeps a choice per story, and All as no choice", () => {
    // Given a kind chosen in one story
    saveKind("world", "s1", "cultures");
    // Then that story remembers it and another does not
    expect(loadKind("world", "s1")).toBe("cultures");
    expect(loadKind("world", "s2")).toBeNull();
    // When All is chosen
    saveKind("world", "s1", null);
    // Then nothing is remembered
    expect(loadKind("world", "s1")).toBeNull();
  });

  it("carries on without site data", () => {
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveKind("world", "s1", "systems")).not.toThrow();
    expect(loadKind("world", "s1")).toBeNull();
  });
});
