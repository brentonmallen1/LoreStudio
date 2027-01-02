import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { useStoryStore } from "../../stores/storyStore";
import type { BeatSheet, Story, StoryStructureTemplate, StructureNode } from "../../types";
import OutlineList from "./OutlineList";
import PatternMoments from "./PatternMoments";
import { MomentsShown } from "./usePattern";

const beat = (id: string, name: string, position_pct: number) => ({
  id,
  name,
  position_pct,
  description: "",
});

const scene = (id: string, over: Partial<StructureNode>) =>
  ({
    id,
    story_id: "s1",
    title: id,
    synopsis: "",
    word_count: 0,
    status: "planned",
    level: 0,
    level_type: "scene",
    parent_id: null,
    position: 0,
    children: [],
    ...over,
  }) as unknown as StructureNode;

/** The Outline's line, moments and list, as the page puts them together. */
function Outline() {
  const [shown, setShown] = useState(false);
  return (
    <MemoryRouter>
      <PatternMoments shown={shown} onShown={setShown} onReveal={() => {}} />
      <MomentsShown.Provider value={shown}>
        <OutlineList storyId="s1" />
      </MomentsShown.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  useStoryStore.setState({
    activeStory: { id: "s1", beat_sheet_id: "p" } as Story,
    activeTemplate: {
      id: "flat",
      levels: [{ name: "Scene", plural: "Scenes" }],
      flat: true,
    } as StoryStructureTemplate,
    beatSheets: [
      {
        id: "p",
        name: "A pattern",
        beats: [beat("open", "Opening", 1), beat("mid", "Midpoint", 50)],
      } as BeatSheet,
    ],
    structure: [
      scene("The Light", { beat_id: "open", word_count: 200, status: "final" }),
      scene("The Gap", { position: 1 }),
    ],
  });
});

describe("the moments of the pattern turned on", () => {
  it("opens on one line, with no moment and no tag until asked", () => {
    render(<Outline />);
    expect(screen.getByText("1 of 2 moments have a scene")).toBeTruthy();
    expect(screen.queryByText("Opening")).toBeNull();
    expect(screen.getByRole("button", { name: "Show moments" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("names the scene that carries each moment, and tags the scene, once shown", () => {
    render(<Outline />);
    fireEvent.click(screen.getByRole("button", { name: "Show moments" }));
    expect(screen.getByRole("button", { name: "Opening: The Light" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Midpoint: open, no scene carries it yet" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Carries the moment Opening, from A pattern" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide moments" }));
    expect(screen.queryByRole("button", { name: /Opening/ })).toBeNull();
  });

  it("opens a moment's card, to give it a scene", () => {
    render(<Outline />);
    fireEvent.click(screen.getByRole("button", { name: "Show moments" }));
    fireEvent.click(screen.getByRole("button", { name: /^Midpoint:/ }));
    expect(screen.getByRole("button", { name: "Give it to a scene…" })).toBeTruthy();
    expect(screen.getByText("About halfway through")).toBeTruthy();
  });
});

describe("a pattern with no moments", () => {
  it("says so, and has none to show", () => {
    useStoryStore.setState({
      beatSheets: [{ id: "p", name: "A pattern", beats: [] } as unknown as BeatSheet],
    });
    render(<Outline />);
    expect(screen.getByText("No moments in this pattern yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show moments" })).toBeNull();
  });

  it("opens no empty box when the moments were left showing", () => {
    useStoryStore.setState({
      beatSheets: [{ id: "p", name: "A pattern", beats: [] } as unknown as BeatSheet],
    });
    render(
      <MemoryRouter>
        <PatternMoments shown onShown={() => {}} onReveal={() => {}} />
      </MemoryRouter>,
    );
    expect(screen.getByText("A pattern")).toBeTruthy();
    expect(screen.queryByText(/Open moments aren't mistakes/)).toBeNull();
  });
});

describe("the same list in Plan with questions", () => {
  it("tags its scenes always, as it has no moments to show", () => {
    render(
      <MemoryRouter>
        <OutlineList storyId="s1" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Carries the moment Opening, from A pattern" })).toBeTruthy();
  });
});

describe("a scene's status on its line", () => {
  it("is a word, and a planned scene says so once", () => {
    render(<Outline />);
    expect(screen.getByText("Final")).toBeTruthy();
    expect(screen.getAllByText(/planned/i)).toHaveLength(1);
  });
});
