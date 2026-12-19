import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../../test/mocks/server";
import { useStoryStore } from "../../stores/storyStore";
import type { Story, StoryStructureTemplate, StructureNode } from "../../types";
import type { Note } from "../../types/notes";
import { InPanelPage } from "../panel/inPanelPage";
import NotesBoard from "./NotesBoard";

const scene = (id: string, position: number) =>
  ({
    id,
    story_id: "s1",
    title: `Scene ${id}`,
    synopsis: "",
    word_count: 0,
    status: "planned",
    level: 0,
    level_type: "scene",
    parent_id: null,
    position,
    children: [],
  }) as unknown as StructureNode;

const note = (id: string, nodeId: string) =>
  ({ id, story_id: "s1", kind: "note", content: `note ${id}`, node_id: nodeId, done: false }) as Note;

const FLAT = {
  id: "flat",
  levels: [{ name: "Scene", plural: "Scenes" }],
  flat: true,
} as StoryStructureTemplate;
const TAB = {
  id: "page:compendium",
  kind: "page" as const,
  routeId: "compendium",
  path: "/compendium/notes",
};

/** The board's group headings, top to bottom. */
const headings = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);

describe("NotesBoard", () => {
  beforeEach(() => {
    const structure = [scene("a", 0), scene("b", 1)];
    useStoryStore.setState({
      activeStory: { id: "s1" } as Story,
      structure,
      activeTemplate: FLAT,
      activeNode: structure[1],
      characters: [],
      locations: [],
    });
    server.use(http.get("/api/stories/s1/notes", () => HttpResponse.json([note("1", "a"), note("2", "b")])));
  });

  it("lists the scenes in reading order on the Compendium page", async () => {
    // Given the board on its page, with scene b open in the editor
    render(
      <MemoryRouter>
        <NotesBoard />
      </MemoryRouter>,
    );
    // Then scene a still comes first
    await screen.findByText("note 2");
    expect(headings()).toEqual(["Scene a", "Scene b"]);
  });

  it("puts the open scene's notes first beside the prose, marked as this scene", async () => {
    // Given the same board opened from the rail, as a page tab beside the prose
    render(
      <MemoryRouter>
        <InPanelPage.Provider value={TAB}>
          <NotesBoard />
        </InPanelPage.Provider>
      </MemoryRouter>,
    );
    // Then the open scene, b, leads
    await screen.findByText("note 2");
    expect(headings()).toEqual(["Scene b", "Scene a"]);
    expect(screen.getByText("This scene")).toBeTruthy();
  });
});
