import { describe, expect, it } from "vitest";
import {
  STORY_REDIRECTS,
  STORY_ROUTES,
  findRoute,
  flatRoutes,
  kindHost,
  movedTo,
  routesFor,
  sectionPath,
} from "./routes";
import { routeAt } from "./panel/pages";
import type { UIMode } from "./mode";

/**
 * The places a writer can land on from the logo menu: a page without sections, or a section.
 * Writer mode shows no AI, so an AI section (Chronicle › Conversations) is not one there.
 */
function destinations(mode: UIMode): string[] {
  return flatRoutes(mode)
    .filter((e) => e.route.menu !== false)
    .filter((e) => e.section || !e.route.sections)
    .filter((e) => mode === "studio" || !e.ai)
    .map((e) => e.key);
}

describe("how many places a story has", () => {
  // A ratchet, like the file-length budget: lower these when a place goes, and raise them only
  // for a new place that earns it. Fewer places keeps the prose the room (feature/fewer-places).
  it("keeps the logo menu to its count of pages", () => {
    expect(STORY_ROUTES.filter((r) => r.menu !== false)).toHaveLength(13);
  });

  it("keeps the destinations to their count in each mode", () => {
    expect(destinations("studio")).toHaveLength(30);
    expect(destinations("writer")).toHaveLength(29);
  });

  it("has the First story guide as a way in on Plan with questions, not a menu row", () => {
    // Given the story's pages
    // Then the guide keeps its page and address, and neither mode's logo menu lists it
    expect(findRoute("first-story")?.path).toBe("/first-story");
    expect(routesFor("studio").map((r) => r.id)).not.toContain("first-story");
    expect(routesFor("writer").map((r) => r.id)).not.toContain("first-story");
  });

  it("has the Lorebook's world as one World section, its five kinds behind a filter", () => {
    // Given the Lorebook
    const lorebook = STORY_ROUTES.find((r) => r.id === "lorebook");
    // Then it has six sections, and Systems to Travel are kinds of World, not sections
    expect(lorebook?.sections?.map((s) => s.id)).toEqual([
      "identity",
      "characters",
      "places",
      "world",
      "connections",
      "series",
    ]);
    expect(kindHost("lorebook", "travel")?.kinds?.map((k) => k.id)).toEqual([
      "systems",
      "cultures",
      "history",
      "calendars",
      "travel",
    ]);
  });

  it("has Summaries as an Outline view, not a page", () => {
    expect(STORY_ROUTES.map((r) => r.id)).not.toContain("summaries");
    expect(STORY_ROUTES.find((r) => r.id === "outline")?.keywords).toContain("summaries");
  });
});

describe("addresses that moved", () => {
  it("never moves an address a page still has", () => {
    // Given every old address
    // Then none of them is a live page's own path, which the redirect would shadow
    const live = new Set(flatRoutes().map((e) => e.path));
    expect(Object.keys(STORY_REDIRECTS).filter((from) => live.has(from))).toEqual([]);
  });

  it("sends every old address to a page that exists", () => {
    const lost = Object.entries(STORY_REDIRECTS)
      .filter(([, to]) => !routeAt(to.split("?")[0]))
      .map(([from]) => from);
    expect(lost).toEqual([]);
  });

  it.each([
    ["/lorebook/threads", "/stories/s1/promises/threads"],
    ["/lorebook/twists", "/stories/s1/promises/twists"],
    ["/proposals", "/stories/s1/discoveries"],
    ["/storyboard", "/stories/s1/outline?view=cards"],
    ["/publish", "/stories/s1/manuscript"],
    ["/summaries", "/stories/s1/outline?view=summaries"],
    ["/lorebook/systems", "/stories/s1/lorebook/world?kind=systems"],
    ["/lorebook/cultures", "/stories/s1/lorebook/world?kind=cultures"],
    ["/lorebook/history", "/stories/s1/lorebook/world?kind=history"],
    ["/lorebook/calendars", "/stories/s1/lorebook/world?kind=calendars"],
    ["/lorebook/travel", "/stories/s1/lorebook/world?kind=travel"],
  ])("sends %s to %s", (from, to) => {
    // Given an old address with nothing after it
    // When it is followed
    // Then it lands on its new home
    expect(movedTo("s1", STORY_REDIRECTS[from])).toBe(to);
  });

  it("carries an entry over, before the query the new home names", () => {
    expect(movedTo("s1", STORY_REDIRECTS["/lorebook/threads"], "t1")).toBe("/stories/s1/promises/threads/t1");
    expect(movedTo("s1", "/outline?view=summaries", "x")).toBe("/stories/s1/outline/x?view=summaries");
    expect(movedTo("s1", STORY_REDIRECTS["/lorebook/history"], "e1")).toBe(
      "/stories/s1/lorebook/world/e1?kind=history",
    );
  });

  it("covers every redirect with a case above", () => {
    expect(Object.keys(STORY_REDIRECTS).sort()).toEqual(
      [
        "/lorebook/threads",
        "/lorebook/twists",
        "/proposals",
        "/storyboard",
        "/publish",
        "/summaries",
        "/lorebook/systems",
        "/lorebook/cultures",
        "/lorebook/history",
        "/lorebook/calendars",
        "/lorebook/travel",
      ].sort(),
    );
  });
});

describe("a kind behind a section's filter", () => {
  it("is linked to as its section was, landing on the host with the kind named", () => {
    // Given a link to a kind that was once a section, with and without an entry
    // Then it opens its host section with the kind in the query, the entry before it
    expect(sectionPath("s1", "lorebook", "systems")).toBe("/stories/s1/lorebook/world?kind=systems");
    expect(sectionPath("s1", "lorebook", "systems", "w1")).toBe("/stories/s1/lorebook/world/w1?kind=systems");
  });

  it("still fails loudly on a name that is neither a section nor a kind", () => {
    expect(() => sectionPath("s1", "lorebook", "nowhere")).toThrow("Unknown section lorebook.nowhere");
  });
});
