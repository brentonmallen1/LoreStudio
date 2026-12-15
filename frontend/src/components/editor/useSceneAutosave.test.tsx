import { act, renderHook, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { useStoryStore } from "../../stores/storyStore";
import type { StructureNode } from "../../types";
import { useSceneAutosave } from "./useSceneAutosave";

function scene(id: string, updated_at: string): StructureNode {
  return {
    id,
    story_id: "story-1",
    title: id,
    content: "<p>Before.</p>",
    updated_at,
    word_count: 1,
  } as StructureNode;
}

/** Just enough of an editor for `handleUpdate`: what it holds, as HTML and as text. */
function typed(html: string): Editor {
  const text = new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
  return { getHTML: () => html, getText: () => text } as unknown as Editor;
}

let saves: { id: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  saves = [];
  server.use(
    http.patch("/api/structure/:id", async ({ params, request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      saves.push({ id: String(params.id), body });
      return HttpResponse.json({ ...scene(String(params.id), "2026-12-14T10:00:05"), ...body });
    }),
  );
  useStoryStore.setState({ activeNode: scene("a", "2026-12-14T10:00:00"), activeStory: null });
});

afterEach(() => {
  useStoryStore.setState({ activeNode: null });
  vi.restoreAllMocks();
});

describe("a save the server refuses", () => {
  it("says why and is not tried again until the next change", async () => {
    let calls = 0;
    server.use(
      http.patch("/api/structure/:id", () => {
        calls += 1;
        return HttpResponse.json({ detail: "Too large" }, { status: 413 });
      }),
    );
    const { result } = renderHook(() => useSceneAutosave(null));
    act(() => result.current.handleUpdate(typed("<p>A very long scene.</p>")));

    await waitFor(() => expect(result.current.saveState).toBe("refused"), { timeout: 3000 });
    expect(result.current.refusal).toBe("Too large");
    await new Promise((r) => setTimeout(r, 200));
    expect(calls).toBe(1);
  });
});

describe("typing saved before it is left", () => {
  it("saves the scene being left at once, with the stamp it was loaded with", async () => {
    const { result } = renderHook(() => useSceneAutosave(null));
    act(() => result.current.handleUpdate(typed("<p>Before. And after.</p>")));

    // Leaving within the pause: before the save's own timer would have run.
    act(() => useStoryStore.setState({ activeNode: scene("b", "2026-12-14T09:00:00") }));

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].id).toBe("a");
    expect(saves[0].body.content).toBe("<p>Before. And after.</p>");
    expect(saves[0].body.expected_updated_at).toBe("2026-12-14T10:00:00");
  });

  it("saves typing left waiting when the editor closes", async () => {
    const { result, unmount } = renderHook(() => useSceneAutosave(null));
    act(() => result.current.handleUpdate(typed("<p>Last words.</p>")));

    unmount();

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].body.content).toBe("<p>Last words.</p>");
  });

  it("saves typing left waiting when the tab is hidden or closed, in a request that outlives the page", async () => {
    // The test environment's Request drops `keepalive`, so it is read off the fetch call.
    const fetched = vi.spyOn(globalThis, "fetch");
    const { result } = renderHook(() => useSceneAutosave(null));
    act(() => result.current.handleUpdate(typed("<p>Closing now.</p>")));

    act(() => {
      window.dispatchEvent(new Event("pagehide"));
    });

    await waitFor(() => expect(saves).toHaveLength(1));
    expect(saves[0].body.content).toBe("<p>Closing now.</p>");
    expect(fetched.mock.calls[0][1]?.keepalive).toBe(true);
  });

  it("saves nothing when there is nothing waiting", async () => {
    const { unmount } = renderHook(() => useSceneAutosave(null));

    act(() => useStoryStore.setState({ activeNode: scene("b", "2026-12-14T09:00:00") }));
    unmount();
    window.dispatchEvent(new Event("pagehide"));

    await new Promise((r) => setTimeout(r, 50));
    expect(saves).toHaveLength(0);
  });
});
