import { describe, expect, it } from "vitest";
import { SHEET_PAGES, sheetPageOf } from "./sheetPages";

describe("the Scene sheet's pages", () => {
  it("opens the page the address names", () => {
    // Given an address naming a page
    // When the sheet reads it
    // Then that page opens
    expect(sheetPageOf("#notes")).toBe("notes");
    expect(sheetPageOf("#facts")).toBe("facts");
  });

  it("opens The plan for no page or an unknown one", () => {
    expect(sheetPageOf("")).toBe("plan");
    expect(sheetPageOf("#nowhere")).toBe("plan");
  });

  it("sends the old addresses to where their pages went", () => {
    // Given the old Assistant page and the old links anchor
    // Then they land on Who, where, when and on Promises
    expect(sheetPageOf("#assistant")).toBe("facts");
    expect(sheetPageOf("#links")).toBe("promises");
  });

  it("has six pages in every mode, and no Assistant page", () => {
    expect(SHEET_PAGES.map((p) => p.id)).toEqual([
      "plan",
      "promises",
      "notes",
      "findings",
      "images",
      "facts",
    ]);
  });
});
