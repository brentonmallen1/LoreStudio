import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CompendiumIndex from "./CompendiumIndex";

// What the server holds; a test can change it, as a delete or upload in another view would.
const server = vi.hoisted(() => ({
  lists: {} as Record<string, unknown>,
  writes: {} as Record<string, (...args: unknown[]) => unknown>,
}));
const fresh = (): Record<string, unknown> => ({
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
});

vi.mock("../../api/client", () => {
  // An open entry is never found here: the bodies go back to their list, which these tests do not need.
  const api = new Proxy(
    {},
    {
      get:
        (_t, name: string) =>
        (...args: unknown[]) =>
          name in server.writes
            ? Promise.resolve(server.writes[name](...args))
            : name in server.lists
              ? Promise.resolve(server.lists[name])
              : new Promise(() => {}),
    },
  );
  return { api, default: api };
});

// What the image list asks for besides the images: nothing kept.
vi.mock("../../api/assistantResults", () => ({ assistantResultsApi: { list: () => Promise.resolve([]) } }));

/** Where the page sent the reader. */
function Where() {
  const loc = useLocation();
  return (
    <output data-testid="where" data-key={loc.key}>
      {loc.pathname + loc.search}
    </output>
  );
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
  beforeEach(() => {
    server.lists = fresh();
    server.writes = {};
  });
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

  it("names the remembered kind in the address, so a panel tab on it is named for it", async () => {
    // Given Diagrams remembered, and the Compendium opened with no kind in the address
    localStorage.setItem("ls_kind_compendium_s1", "diagrams");
    renderAt("/stories/s1/compendium");
    // Then the address names Diagrams
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium?kind=diagrams"));
  });

  it("goes back to All when an entry opened from All closes", async () => {
    // Given All, and a diagram that cannot be opened, so it closes to the Diagrams list
    server.writes.getDiagram = () => Promise.reject(new Error("gone"));
    renderAt("/stories/s1/compendium");
    // When the diagram is opened from All
    fireEvent.click(await screen.findByRole("link", { name: /Who knew what/ }));
    // Then closing it lands on All, not on Diagrams
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium"));
    expect((await screen.findByRole("button", { name: /^All/ })).getAttribute("aria-pressed")).toBe("true");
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

  it("reads again on leaving a kind, so All and the counts lose what was deleted there", async () => {
    // Given the Compendium on Diagrams, one diagram counted
    renderAt("/stories/s1/compendium?kind=diagrams");
    const chip = () => screen.getByRole("button", { name: /^Diagrams/ });
    await waitFor(() => expect(chip().textContent).toBe("Diagrams1"));
    // When the diagram is deleted in that view
    server.lists = { ...server.lists, listDiagrams: [] };
    // And All is chosen
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    // Then the diagram is gone from All, and the counts say so
    await waitFor(() => expect(chip().textContent).toBe("Diagrams0"));
    expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe("All1");
    expect(screen.queryByRole("link", { name: /Who knew what/ })).toBeNull();
    expect(screen.getByRole("link", { name: /Keeper duties/ })).toBeTruthy();
  });

  it("says it is uploading, and holds Add › Image, until the upload is done", async () => {
    renderAt("/stories/s1/compendium");
    await screen.findByRole("link", { name: /Keeper duties/ });
    // When an image is picked from Add › Image (the upload never finishes here)
    const picked = new File(["x"], "map.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("compendium-upload"), { target: { files: [picked] } });
    // Then the header says so, and Image cannot be chosen again meanwhile
    expect(await screen.findByText("Uploading…")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect((screen.getByRole("menuitem", { name: /Image/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("menuitem", { name: /Diagram/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("changes nothing when the kind already shown is chosen again", async () => {
    // Given Diagrams shown, reached from All
    renderAt("/stories/s1/compendium");
    await screen.findByRole("link", { name: /Keeper duties/ });
    fireEvent.click(screen.getByRole("button", { name: /^Diagrams/ }));
    await waitFor(() => expect(where()).toBe("/stories/s1/compendium?kind=diagrams"));
    const visit = screen.getByTestId("where").dataset.key;
    // When Diagrams is chosen again
    fireEvent.click(screen.getByRole("button", { name: /^Diagrams/ }));
    // Then the reader goes nowhere: no new visit to the same address
    expect(screen.getByTestId("where").dataset.key).toBe(visit);
  });

  it("counts an image dropped on the Images list straight away", async () => {
    // Given the Compendium on Images, none yet, with uploads kept on the server
    server.writes.uploadAsset = (_story, file) => {
      const asset = {
        id: "a1",
        story_id: "s1",
        original_filename: (file as File).name,
        mime_type: "image/png",
        size_bytes: 1,
        alt_text: "",
        description: "",
        created_at: "2026-01-03T00:00:00",
        updated_at: "2026-01-03T00:00:00",
        attachments: [],
      };
      server.lists = { ...server.lists, listAssets: [asset] };
      return asset;
    };
    renderAt("/stories/s1/compendium?kind=images");
    const chips = () => within(screen.getByRole("group", { name: "Show in the Compendium" }));
    const chip = () => chips().getByRole("button", { name: /^Images/ });
    const zone = await screen.findByText(/Drop images or documents here/);
    await waitFor(() => expect(chip().textContent).toBe("Images0"));
    // When an image is dropped on the list
    const picked = new File(["x"], "map.png", { type: "image/png" });
    fireEvent.drop(zone, { dataTransfer: { files: [picked] } });
    // Then its chip and All count it without leaving Images
    await waitFor(() => expect(chip().textContent).toBe("Images1"));
    expect(chips().getByRole("button", { name: /^All/ }).textContent).toBe("All3");
  });

  it("uncounts a diagram deleted from the Diagrams list straight away", async () => {
    // Given the Compendium on Diagrams, one diagram counted
    server.writes.deleteDiagram = () => {
      server.lists = { ...server.lists, listDiagrams: [] };
    };
    renderAt("/stories/s1/compendium?kind=diagrams");
    const chip = () => screen.getByRole("button", { name: /^Diagrams/ });
    await waitFor(() => expect(chip().textContent).toBe("Diagrams1"));
    // When it is deleted from the list
    fireEvent.click(screen.getByRole("button", { name: "Delete diagram" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    // Then its chip and All say so without leaving Diagrams
    await waitFor(() => expect(chip().textContent).toBe("Diagrams0"));
    expect(screen.getByRole("button", { name: /^All/ }).textContent).toBe("All1");
  });
});
