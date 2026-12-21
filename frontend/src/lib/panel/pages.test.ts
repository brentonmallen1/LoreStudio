import { describe, expect, it } from "vitest";
import {
  besidePath,
  besideRoutes,
  pageTabLabel,
  routeAt,
  sectionAt,
  staysInPage,
  storyRelative,
} from "./pages";
import { findRoute } from "../routes";

describe("pages beside the prose", () => {
  it("offers every page but the prose, and Studio's only in Studio", () => {
    const writer = besideRoutes("writer", false).map((r) => r.id);
    const studio = besideRoutes("studio", true).map((r) => r.id);
    expect(writer).not.toContain("write");
    expect(writer).toContain("freewrite"); // the rail opens it as a tab
    expect(writer).not.toContain("summaries"); // an Outline view now
    expect(writer).toContain("outline"); // the same lines, narrow, with the scene being written marked
    expect(writer).toContain("manuscript");
    expect(studio).toContain("manuscript");
  });

  it("finds the page and the section a path is on", () => {
    expect(routeAt("")?.id).toBe("overview");
    expect(routeAt("/")?.id).toBe("overview");
    expect(routeAt("/outline")?.id).toBe("outline");
    expect(routeAt("/lorebook/places/p1")?.id).toBe("lorebook");
    expect(routeAt("/write/n1/sheet")?.id).toBe("write");
    const lorebook = findRoute("lorebook")!;
    expect(sectionAt(lorebook, "/lorebook")?.id).toBe("identity");
    expect(sectionAt(lorebook, "/lorebook/places/p1")?.id).toBe("places");
  });

  it("keeps a move inside the page in the tab, and sends the rest to the main window", () => {
    expect(staysInPage("lorebook", "/lorebook/characters/c1")).toBe(true);
    expect(staysInPage("outline", "/write/n1")).toBe(false);
    expect(staysInPage("overview", "/outline")).toBe(false);
    expect(staysInPage("overview", "")).toBe(true);
  });

  it("reads a path relative to its story", () => {
    expect(storyRelative("s1", "/stories/s1")).toBe("");
    expect(storyRelative("s1", "/stories/s1/outline")).toBe("/outline");
    expect(storyRelative("s1", "/stories/s10/outline")).toBeNull();
    expect(storyRelative("s1", "/settings")).toBeNull();
  });

  it("names a page tab for the section it is on, with the page in the tooltip", () => {
    // Compendium › Notes is the rail's Notes: its tab reads "Notes", not "Compendium".
    expect(pageTabLabel("compendium", "/compendium/notes")).toMatchObject({
      label: "Notes",
      title: "Compendium › Notes",
      icon: findRoute("compendium")!.sections!.find((s) => s.id === "notes")!.icon,
    });
    expect(pageTabLabel("lorebook", "/lorebook/places/p1")).toMatchObject({
      label: "Places",
      title: "Lorebook › Places",
    });
  });

  it("names a page tab for the kind it shows behind a section's filter", () => {
    // The Compendium on Images is "Images", not "Compendium"; World on Cultures is "Cultures".
    const compendium = findRoute("compendium")!.sections!.find((s) => s.id === "everything")!;
    expect(pageTabLabel("compendium", "/compendium?kind=images")).toEqual({
      label: "Images",
      title: "Compendium › Images",
      icon: compendium.kinds!.find((k) => k.id === "images")!.icon,
    });
    expect(pageTabLabel("lorebook", "/lorebook/world/cul1?kind=cultures")).toMatchObject({
      label: "Cultures",
      title: "Lorebook › World › Cultures",
    });
    expect(pageTabLabel("lorebook", "/lorebook/world?kind=cultures")).toMatchObject({ label: "Cultures" });
    // A kind the section does not have names the section, as without one.
    expect(pageTabLabel("lorebook", "/lorebook/world?kind=nope")).toMatchObject({ label: "World" });
  });

  it("finds the section of a path with a query", () => {
    expect(sectionAt(findRoute("lorebook")!, "/lorebook/world?kind=systems")?.id).toBe("world");
  });

  it("names a page tab for its page on the page's own first section, or with none", () => {
    expect(pageTabLabel("lorebook", "/lorebook")).toMatchObject({
      label: "Lorebook",
      title: "Lorebook › Story Identity",
      icon: findRoute("lorebook")!.icon,
    });
    expect(pageTabLabel("compendium", "/compendium")).toMatchObject({ label: "Compendium" });
    expect(pageTabLabel("outline", "/outline")).toMatchObject({ label: "Outline", title: "Outline" });
    expect(pageTabLabel("gone", "/gone")).toEqual({ label: "gone", title: "gone" });
  });

  it("opens at the page or one of its sections", () => {
    expect(besidePath("outline")).toBe("/outline");
    expect(besidePath("lorebook", "places")).toBe("/lorebook/places");
    expect(besidePath("overview")).toBe("");
    expect(besidePath("write")).toBeNull();
  });
});
