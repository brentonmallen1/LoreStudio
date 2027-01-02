import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { useStoryStore } from "../stores/storyStore";
import { server } from "../test/mocks/server";
import type { BeatSheet, Story, StoryStructureTemplate, StructureNode } from "../types";
import OutlinePage from "./OutlinePage";

const LEVELS = [
  { name: "Chapter", plural: "Chapters" },
  { name: "Scene", plural: "Scenes" },
];

const node = (id: string, over: Partial<StructureNode>) =>
  ({
    id,
    story_id: "s1",
    title: id,
    synopsis: "",
    word_count: 200,
    status: "draft",
    level: 1,
    level_type: "scene",
    parent_id: null,
    position: 0,
    children: [],
    ...over,
  }) as unknown as StructureNode;

beforeEach(() => {
  localStorage.clear();
  // The tray's ideas and the eras: none.
  server.use(http.get("/api/*", () => HttpResponse.json([])));
  useStoryStore.setState({
    activeStory: { id: "s1", beat_sheet_id: "p" } as Story,
    activeTemplate: { id: "t", levels: LEVELS, flat: false } as StoryStructureTemplate,
    beatSheets: [
      {
        id: "p",
        name: "A pattern",
        beats: [{ id: "open", name: "Opening", position_pct: 1, description: "" }],
      } as BeatSheet,
    ],
    structure: [
      node("One", {
        level: 0,
        level_type: "chapter",
        children: [node("The Light", { parent_id: "One", beat_id: "open" })],
      }),
    ],
  });
});

const open = () =>
  render(
    <MemoryRouter>
      <OutlinePage storyId="s1" />
    </MemoryRouter>,
  );

const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const rowTag = () => screen.queryByRole("button", { name: "Carries the moment Opening, from A pattern" });
/** The tag on a card only reads, so it is text and not a button's name. */
const cardTag = () =>
  screen.queryAllByText("Opening").filter((el) => !el.closest("section[aria-label^='A pattern']"));

describe("the moments on the Outline page", () => {
  it("are away at first, and stay as they were left", () => {
    open();
    expect(rowTag()).toBeNull();
    press("Show moments");
    expect(rowTag()).toBeTruthy();
    cleanup();
    open();
    expect(rowTag()).toBeTruthy();
    press("Hide moments");
    expect(rowTag()).toBeNull();
  });

  it.each([
    ["List", "As it happens"],
    ["Cards", "As the reader meets it"],
    ["Cards", "As it happens"],
  ])("tag the scenes in %s, %s, only while they show", async (view, order) => {
    open();
    fireEvent.click(screen.getByRole("tab", { name: view }));
    press(order);
    await screen.findByText("The Light");
    expect(cardTag()).toHaveLength(0);
    press("Show moments");
    await waitFor(() => expect(cardTag()).toHaveLength(1));
  });
});
