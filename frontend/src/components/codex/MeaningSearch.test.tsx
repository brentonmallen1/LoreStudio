import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeaningSearch as SearchOut } from "../../api/codex";
import { useAuthStore } from "../../stores/authStore";
import type { User } from "../../types";
import MeaningSearch from "./MeaningSearch";

const reply: { out: SearchOut } = { out: { results: [], indexed: 0, available: true, model: "nomic" } };
const search = vi.fn(() => Promise.resolve(reply.out));
const reindex = vi.fn(() => Promise.resolve({ job_id: "j1" }));
vi.mock("../../api/codex", () => ({
  codexApi: { search: () => search(), reindex: () => reindex() },
}));

function ask(words: string) {
  render(
    <MemoryRouter>
      <MeaningSearch storyId="s1" />
    </MemoryRouter>,
  );
  fireEvent.change(screen.getByLabelText("What to search for"), { target: { value: words } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
}

describe("Search by meaning", () => {
  beforeEach(() => {
    search.mockClear();
    reindex.mockClear();
    useAuthStore.setState({ user: null });
  });
  afterEach(() => useAuthStore.setState({ user: null }));

  it("shows each passage with where it is from, linked to its scene", async () => {
    // Given a search that finds a note tied to a scene
    reply.out = {
      indexed: 3,
      available: true,
      model: "nomic",
      results: [
        {
          kind: "note",
          ref_id: "x",
          label: "Check the tide",
          text: "The tide turns at six.",
          why: "A note: “Check the tide”",
          score: 0.9,
          scene_id: "n4",
        },
      ],
    };
    // When the writer searches
    ask("when the sea comes in");
    // Then the result names its source and opens the scene
    await screen.findByText("The tide turns at six.");
    expect(screen.getByText("A note: “Check the tide”")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Check the tide" }).getAttribute("href")).toBe(
      "/stories/s1/write/n4",
    );
  });

  it("says quietly when the embedding model is not answering", async () => {
    // Given the model cannot be reached / When the writer searches / Then one quiet line says so
    reply.out = { results: [], indexed: 3, available: false, model: "nomic" };
    ask("lamp");
    await screen.findByText(/embedding model is not answering/);
  });

  it("offers to index the story when nothing is indexed", async () => {
    // Given nothing indexed with the model / When the writer searches and presses Index the story
    reply.out = { results: [], indexed: 0, available: true, model: "nomic" };
    ask("lamp");
    fireEvent.click(await screen.findByRole("button", { name: "Index the story" }));
    // Then indexing is queued and the line says to search again
    await screen.findByText(/Indexing has started/);
    expect(reindex).toHaveBeenCalledOnce();
  });

  it("shows nothing at all in Writer mode", () => {
    // Given Writer mode / When it renders / Then there is no search box
    useAuthStore.setState({ user: { settings: { ui: { mode: "writer" } } } as unknown as User });
    const { container } = render(
      <MemoryRouter>
        <MeaningSearch storyId="s1" />
      </MemoryRouter>,
    );
    expect(container.textContent).toBe("");
  });
});
