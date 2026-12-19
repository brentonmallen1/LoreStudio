import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import CompendiumIndex from "./CompendiumIndex";

vi.mock("../../api/client", () => {
  const lists: Record<string, unknown> = {
    listCompendiumEntries: [
      {
        id: "r1",
        title: "Keeper duties",
        entry_type: "note",
        preview: "",
        tags: [],
        attachment_count: 0,
        updated_at: "2026-01-02T00:00:00",
      },
    ],
    listAssets: [],
    listDiagrams: [
      {
        id: "d1",
        title: "Who knew what",
        description: "",
        diagram_type: "mindmap",
        updated_at: "2026-01-01T00:00:00",
      },
    ],
  };
  // An open entry is never found here: the bodies go back to their list, which these tests do not need.
  const api = new Proxy(
    {},
    {
      get: (_t, name: string) => () => (name in lists ? Promise.resolve(lists[name]) : new Promise(() => {})),
    },
  );
  return { api, default: api };
});

/** Where the page sent the reader. */
function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/stories/:storyId/compendium/:entryId?"
          element={
            <>
              <CompendiumIndex storyId="s1" />
              <Where />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

const where = () => screen.getByTestId("where").textContent;

describe("Compendium › Everything", () => {
  afterEach(() => localStorage.clear());

  it("lists every kind under its own heading on a first visit, each row opening under its kind", async () => {
    // Given a story never opened on the Compendium
    renderAt("/stories/s1/compendium");
    // Then All is chosen, and research and diagrams each have a heading
    const row = await screen.findByRole("link", { name: /Keeper duties/ });
    expect(screen.getByRole("button", { name: /^All/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("region", { name: /Research/ })).toBeTruthy();
    expect(screen.getByRole("region", { name: /Diagrams/ })).toBeTruthy();
    // And a row opens where it is kept, its kind named
    expect(row.getAttribute("href")).toBe("/stories/s1/compendium/r1?kind=research");
  });

  it("offers every kind from one Add", async () => {
    renderAt("/stories/s1/compendium");
    await screen.findByRole("link", { name: /Keeper duties/ });
    // When Add is opened with no kind chosen
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    // Then it lists each thing the Compendium keeps
    const items = screen.getAllByRole("menuitem").map((b) => b.textContent);
    expect(items).toEqual(["Research note", "Link", "Document", "Image", "Diagram"]);
  });

  it("shows one kind when chosen, remembers it, and makes that kind first with Add", async () => {
    // Given the Compendium on All
    const first = renderAt("/stories/s1/compendium");
    await screen.findByRole("link", { name: /Keeper duties/ });
    // When Diagrams is chosen
    fireEvent.click(screen.getByRole("button", { name: /^Diagrams/ }));
    // Then the address names it, and the button adds a diagram in one click
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium?kind=diagrams"));
    expect(screen.queryByRole("region", { name: /Research/ })).toBeNull();
    // And the caret beside it still offers everything else
    fireEvent.click(screen.getByRole("button", { name: "Other things to add" }));
    expect(screen.getAllByRole("menuitem")).toHaveLength(5);
    fireEvent.click(screen.getByRole("button", { name: /Add diagram/ }));
    expect(screen.getByRole("dialog", { name: "New diagram" })).toBeTruthy();
    first.unmount();
    // When the Compendium is opened again with no kind in the address
    renderAt("/stories/s1/compendium");
    // Then it opens on Diagrams
    expect(await screen.findByRole("button", { name: /Add diagram/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Diagrams/ }).getAttribute("aria-pressed")).toBe("true");
  });

  it("opens an entry linked without its kind under the kind it belongs to", async () => {
    // Given Research remembered, and a link to a diagram that names no kind
    localStorage.setItem("ls_kind_compendium_s1", "research");
    renderAt("/stories/s1/compendium/d1");
    // Then the diagram opens among the diagrams
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium/d1?kind=diagrams"));
  });

  it("opens the research dialog from the palette's address, and leaves the kind in it", async () => {
    renderAt("/stories/s1/compendium?kind=research&new=1");
    expect(await screen.findByRole("dialog", { name: "Add research" })).toBeTruthy();
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium?kind=research"));
  });
});
