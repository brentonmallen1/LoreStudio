import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import WorldSection from "./WorldSection";

vi.mock("../../../api/client", () => {
  const lists: Record<string, unknown[]> = {
    listWorldSystems: [
      { id: "sys1", name: "The Light", system_type: "Duty", hierarchy_tiers: [] },
      { id: "sys2", name: "The Fog Bell", system_type: "Duty", hierarchy_tiers: [] },
    ],
    listCultures: [{ id: "cul1", name: "The Islanders", government_type: "" }],
    listEras: [],
    listHistoricalEvents: [],
    listCalendars: [],
    listLocationTravel: [],
  };
  const api = new Proxy({}, { get: (_t, name: string) => () => Promise.resolve(lists[name] ?? []) });
  return { api, default: api };
});

/** Where the section sent the reader. */
function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/stories/:storyId/lorebook/world/:entryId?"
          element={
            <>
              <WorldSection storyId="s1" />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Lorebook › World", () => {
  afterEach(() => localStorage.clear());

  it("lists every kind under its own heading on a first visit", async () => {
    // Given a story never opened on World
    renderAt("/stories/s1/lorebook/world");
    // Then All is chosen and each kind has its heading and its entries
    expect(await screen.findByText("The Light")).toBeTruthy();
    expect(screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed")).toBe("true");
    for (const heading of ["Systems", "Cultures", "History", "Calendars", "Routes"])
      expect(screen.getByRole("listbox", { name: heading })).toBeTruthy();
    expect(screen.getByText("The Islanders")).toBeTruthy();
  });

  it("opens an entry from All under its own kind, in one click", async () => {
    renderAt("/stories/s1/lorebook/world");
    fireEvent.click(await screen.findByRole("option", { name: /The Light/ }));
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/stories/s1/lorebook/world/sys1?kind=systems"),
    );
  });

  it("shows one kind when chosen, and remembers it for the story", async () => {
    // Given World open on All
    const first = renderAt("/stories/s1/lorebook/world");
    await screen.findByText("The Light");
    // When Cultures is chosen
    fireEvent.click(screen.getByRole("button", { name: /Cultures/ }));
    // Then the address names it and the first culture opens
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/stories/s1/lorebook/world/cul1?kind=cultures"),
    );
    expect(screen.queryByRole("listbox", { name: "Systems" })).toBeNull();
    first.unmount();
    // When World is opened again with no kind in the address
    renderAt("/stories/s1/lorebook/world");
    // Then it opens on Cultures
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/stories/s1/lorebook/world/cul1?kind=cultures"),
    );
  });

  it("opens an entry linked without its kind under the kind it belongs to", async () => {
    // Given Systems remembered, and a link to a culture that names no kind
    localStorage.setItem("ls_kind_world_s1", "systems");
    renderAt("/stories/s1/lorebook/world/cul1");
    // Then the culture opens among the cultures
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toBe("/stories/s1/lorebook/world/cul1?kind=cultures"),
    );
  });

  it("keeps the open entry when the kind already shown is chosen again", async () => {
    // Given the second system open
    renderAt("/stories/s1/lorebook/world/sys2?kind=systems");
    await screen.findAllByText("The Fog Bell");
    // When Systems is chosen again
    fireEvent.click(screen.getByRole("button", { name: /Systems/ }));
    // Then the same system stays open, not the first one
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByTestId("where").textContent).toBe("/stories/s1/lorebook/world/sys2?kind=systems");
  });
});
