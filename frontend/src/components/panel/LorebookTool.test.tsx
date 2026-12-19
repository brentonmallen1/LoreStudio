import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { usePanelStore } from "../../stores/panelStore";
import { useStoryStore } from "../../stores/storyStore";
import type { Character, Location, Story } from "../../types";
import LorebookTool from "./LorebookTool";

/** The list's kind headings, top to bottom. */
const headings = () => screen.getAllByRole("heading", { level: 4 }).map((h) => h.textContent);

function draw() {
  render(
    <MemoryRouter>
      <LorebookTool />
    </MemoryRouter>,
  );
}

describe("the rail's Lorebook", () => {
  beforeEach(() => {
    localStorage.clear();
    useStoryStore.setState({
      activeStory: { id: "s1" } as Story,
      activeNode: null,
      structure: [],
      sceneCast: null,
      characters: [{ id: "c1", name: "Eleanor", role: "lead" } as Character],
      locations: [{ id: "l1", name: "Harrow Island", location_type: "island" } as Location],
      threads: [],
    });
    usePanelStore.setState({ storyId: "s1", tabs: [], lorebookKind: "all" });
  });

  it("shows every kind on All, under a heading each, with an empty kind saying where to add one", () => {
    // Given a story with a character, a place and no threads, on All
    draw();
    // Then all three kinds are there without a click
    expect(headings()).toEqual(["Characters", "Places", "Threads"]);
    expect(screen.getByText("Eleanor")).toBeTruthy();
    expect(screen.getByText("Harrow Island")).toBeTruthy();
    expect(screen.getByText("Open Threads")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "All 2" }).getAttribute("aria-checked")).toBe("true");
  });

  it("narrows to one kind with the switch, and the story remembers it", () => {
    draw();
    // When the writer switches to Places
    fireEvent.click(screen.getByRole("radio", { name: "Places 1" }));
    // Then only places are listed, and the choice is kept for this story
    expect(headings()).toEqual(["Places"]);
    expect(screen.queryByText("Eleanor")).toBeNull();
    expect(usePanelStore.getState().lorebookKind).toBe("places");
    expect(localStorage.getItem("ls_panel_lorebook:s1")).toBe('"places"');
  });

  it("opens a row's sheet as a tab", () => {
    draw();
    fireEvent.click(screen.getByText("Eleanor"));
    expect(usePanelStore.getState().tabs.map((t) => t.id)).toEqual(["entity:character:c1"]);
  });
});
