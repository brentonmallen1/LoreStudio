import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { server } from "../../test/mocks/server";
import { useStoryStore } from "../../stores/storyStore";
import type { StoryStructureTemplate, StructureNode } from "../../types";
import SceneListStep from "./SceneListStep";

const node = (id: string, over: Partial<StructureNode> = {}, children: StructureNode[] = []) =>
  ({
    id,
    story_id: "s1",
    title: id,
    synopsis: "",
    word_count: 0,
    status: "planned",
    level: 0,
    level_type: "section",
    parent_id: null,
    position: 0,
    children: children.map((c, i) => ({ ...c, parent_id: id, position: i })),
    ...over,
  }) as StructureNode;

const scene = (id: string, over: Partial<StructureNode> = {}) =>
  node(id, { level: 1, level_type: "scene", ...over });

const FREEFORM = {
  id: "freeform",
  levels: [
    { name: "Section", plural: "Sections" },
    { name: "Scene", plural: "Scenes" },
  ],
  flat: false,
} as StoryStructureTemplate;

function draw() {
  render(
    <MemoryRouter>
      <SceneListStep storyId="s1" />
    </MemoryRouter>,
  );
}

const line = (id: string, field: "title" | "synopsis") =>
  document.querySelector<HTMLInputElement>(`[data-outline-line="${id}"][data-field="${field}"]`);

beforeEach(() => {
  localStorage.clear();
  useStoryStore.setState({ activeTemplate: FREEFORM, structure: [] });
});

describe("Plan with questions › Scene list", () => {
  it("shows the Outline's own lines, so a scene's line has one editor", () => {
    // Given a story with two planned scenes
    useStoryStore.setState({
      structure: [
        node("S1", {}, [scene("a", { title: "The storm" }), scene("b", { title: "The stranger" })]),
      ],
    });
    // When the Scene list step opens
    draw();
    // Then it is the Outline's tree, each scene a line to type, and it says so
    expect(screen.getByRole("tree", { name: "Outline" })).toBeTruthy();
    expect(line("a", "title")?.value).toBe("The storm");
    expect(line("b", "synopsis")).not.toBeNull();
    expect(screen.queryByPlaceholderText("What happens in this scene?")).toBeNull();
    expect(screen.getByRole("note").textContent).toContain(
      "This list is your Outline2 planned scenes, no words yet",
    );
  });

  it("saves a line typed here through the Outline's structure route", async () => {
    // Given a planned scene, and the route that saves it
    useStoryStore.setState({ structure: [node("S1", {}, [scene("a", { title: "The storm" })])] });
    const sent: Record<string, unknown>[] = [];
    server.use(
      http.patch("/api/structure/:id", async ({ request, params }) => {
        const body = (await request.json()) as Record<string, unknown>;
        sent.push(body);
        return HttpResponse.json({ id: params.id, ...body });
      }),
    );
    draw();
    // When the writer says what happens and leaves the line
    const what = line("a", "synopsis")!;
    fireEvent.change(what, { target: { value: "Eleanor tends the light" } });
    fireEvent.blur(what);
    // Then the scene's line is saved
    await waitFor(() => expect(sent).toEqual([{ synopsis: "Eleanor tends the light" }]));
  });

  it("starts an empty story with the Outline's first line, without the ways back to this page", () => {
    // Given a story whose only scene is the template's untouched one
    useStoryStore.setState({ structure: [node("S1", {}, [scene("x", { title: "Scene 1" })])] });
    // When the Scene list step opens
    draw();
    // Then it asks for what happens first, and offers no link to Plan with questions
    expect(screen.getByRole("textbox", { name: "What happens first" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Plan with questions" })).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });
});
