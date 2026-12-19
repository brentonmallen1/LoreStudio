import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { useStoryStore } from "../../stores/storyStore";
import { setUndoStory, useUndoStore } from "../../stores/undoStore";
import { toolsApi } from "../../api/tools";
import { liveScene } from "../../lib/undo/sceneHistory";
import { EMPTY_TIMELINE } from "../../lib/undo/timeline";
import type { Story, StructureNode } from "../../types";
import ManuscriptView from "./ManuscriptView";

const STAMP = { a: "2026-12-14T10:00:00", b: "2026-12-14T11:00:00" } as const;

function node(id: "a" | "b", content: string, word_count: number): StructureNode {
  return {
    id,
    story_id: "s1",
    title: `Scene ${id}`,
    content,
    updated_at: STAMP[id],
    word_count,
  } as StructureNode;
}

let saves: { id: string; body: Record<string, unknown> }[] = [];
let stored: Record<string, StructureNode> = {};

beforeEach(() => {
  saves = [];
  stored = { a: node("a", "<p>The lamp was lit.</p>", 4), b: node("b", "<p>Morning came.</p>", 2) };
  server.use(
    http.get("/api/stories/s1/manuscript", () =>
      HttpResponse.json({
        title: "The Last Lighthouse",
        total_words: stored.a.word_count + stored.b.word_count,
        sections: (["a", "b"] as const).map((id) => ({
          id,
          heading: `Scene ${id}`,
          level: 3,
          is_leaf: true,
          content: stored[id].content,
          word_count: stored[id].word_count,
          status: "draft",
        })),
      }),
    ),
    http.get("/api/structure/:id", ({ params }) => HttpResponse.json(stored[String(params.id)])),
    http.patch("/api/structure/:id", async ({ params, request }) => {
      const id = String(params.id);
      const body = (await request.json()) as Record<string, unknown>;
      saves.push({ id, body });
      stored[id] = { ...stored[id], ...body, updated_at: "2026-12-14T12:00:00" } as StructureNode;
      return HttpResponse.json(stored[id]);
    }),
    http.get("/api/scenes/:id/dialogue", () => HttpResponse.json([])),
  );
  vi.spyOn(toolsApi, "undoState").mockResolvedValue({
    can_undo: false,
    undo_label: null,
    can_redo: false,
    redo_label: null,
  });
  // The test DOM lays nothing out: no point under a click, no boxes to scroll to.
  document.elementFromPoint = () => null;
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  useUndoStore.setState({ storyId: null, timeline: EMPTY_TIMELINE, busy: false, error: null });
  setUndoStory("s1");
  useStoryStore.setState({
    activeStory: { id: "s1", format: "prose" } as unknown as Story,
    activeNode: null,
    characters: [],
  });
});

afterEach(() => {
  useStoryStore.setState({ activeNode: null, activeStory: null });
  vi.restoreAllMocks();
});

function renderView() {
  return render(
    <MemoryRouter>
      <ManuscriptView storyId="s1" />
    </MemoryRouter>,
  );
}

/** The scene being written in place, once its own text is in and it takes typing. */
async function editorIn(id: string): Promise<Editor> {
  let found: Editor | undefined;
  await waitFor(() => {
    const dom = document.querySelector(`[data-editing-scene="${id}"] .ProseMirror`) as
      (HTMLElement & { editor?: Editor }) | null;
    expect(dom?.getAttribute("contenteditable")).toBe("true");
    found = dom!.editor;
  });
  return found!;
}

function typeAtEnd(editor: Editor, text: string) {
  act(() => {
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.commands.insertContent(text);
  });
}

const editable = () => document.querySelectorAll('[contenteditable="true"]');

describe("writing a scene in place", () => {
  it("opens a scene's text for writing on a click, and Escape gives it back to reading", async () => {
    renderView();
    fireEvent.click(await screen.findByText("The lamp was lit."));

    const editor = await editorIn("a");
    expect(editor.getHTML()).toBe("<p>The lamp was lit.</p>");
    expect(editable()).toHaveLength(1);

    fireEvent.keyDown(editor.view.dom, { key: "Escape" });
    await waitFor(() => expect(editable()).toHaveLength(0));
    expect(screen.getByText("The lamp was lit.")).toBeTruthy();
  });

  it("opens from Edit here, and Done gives it back to reading", async () => {
    renderView();
    await screen.findByText("The lamp was lit.");
    fireEvent.click(screen.getAllByRole("button", { name: "Edit here" })[1]);

    await editorIn("b");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(editable()).toHaveLength(0));
  });

  it("keeps one scene open at a time", async () => {
    renderView();
    fireEvent.click(await screen.findByText("The lamp was lit."));
    await editorIn("a");

    fireEvent.mouseDown(screen.getByText("Morning came."));
    fireEvent.click(screen.getByText("Morning came."));

    await editorIn("b");
    expect(editable()).toHaveLength(1);
    expect(document.querySelector('[data-editing-scene="a"]')).toBeNull();
  });

  it("saves the scene being left at once when another is opened, from the stamp it was opened with", async () => {
    renderView();
    fireEvent.click(await screen.findByText("The lamp was lit."));
    typeAtEnd(await editorIn("a"), " It burned all night.");

    // Within the autosave's pause: nothing has gone yet.
    fireEvent.mouseDown(screen.getByText("Morning came."));
    fireEvent.click(screen.getByText("Morning came."));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].id).toBe("a");
    expect(saves[0].body.content).toBe("<p>The lamp was lit. It burned all night.</p>");
    expect(saves[0].body.expected_updated_at).toBe(STAMP.a);
    // The page reads the scene again as saved, with its figures.
    await waitFor(() => expect(screen.getByText("The lamp was lit. It burned all night.")).toBeTruthy());
    expect(screen.getByText("8 words")).toBeTruthy();
  });

  it("autosaves after a pause through the scene editor's save, and the figures follow", async () => {
    renderView();
    fireEvent.click(await screen.findByText("Morning came."));
    typeAtEnd(await editorIn("b"), " Gulls cried overhead.");

    await waitFor(() => expect(saves).toHaveLength(1), { timeout: 3000 });
    expect(saves[0]).toMatchObject({
      id: "b",
      body: {
        content: "<p>Morning came. Gulls cried overhead.</p>",
        word_count: 5,
        expected_updated_at: STAMP.b,
      },
    });
    // The book's figures, and the scene's beside its text and in the save light's corner.
    await waitFor(() => expect(screen.getByText(/^9 words ·/)).toBeTruthy());
    expect(screen.getAllByText("5 words")).toHaveLength(2);
  });

  it("puts typing on the one undo timeline: ⌘Z takes it back", async () => {
    renderView();
    fireEvent.click(await screen.findByText("The lamp was lit."));
    const editor = await editorIn("a");
    expect(liveScene()?.nodeId).toBe("a");

    typeAtEnd(editor, " Still.");
    expect(useUndoStore.getState().timeline.done.map((s) => s.kind)).toEqual(["editor"]);
    // The test DOM is not a Mac: Mod is Control.
    fireEvent.keyDown(editor.view.dom, { key: "z", ctrlKey: true });

    expect(editor.getText()).toBe("The lamp was lit.");
  });
});
