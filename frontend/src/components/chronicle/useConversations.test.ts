import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../stores/aiStore";
import type { ChronicleSession } from "../../types";
import { deleteQuestion, fetchConversations, useConversations } from "./useConversations";

const listChronicleSessions = vi.fn();
const searchChronicle = vi.fn();
const updateChronicleSession = vi.fn();

vi.mock("../../api/client", () => ({
  api: {
    listChronicleSessions: (...a: unknown[]) => listChronicleSessions(...a),
    searchChronicle: (...a: unknown[]) => searchChronicle(...a),
    updateChronicleSession: (...a: unknown[]) => updateChronicleSession(...a),
  },
}));

function row(id: string, extra: Partial<ChronicleSession> = {}): ChronicleSession {
  return {
    id,
    story_id: "s1",
    user_id: "u1",
    context_type: "scene",
    context_id: "n1",
    context_label: "The Lamp Room",
    title: "",
    archived: false,
    created_at: "2026-12-19T10:00:00Z",
    updated_at: "2026-12-19T10:00:00Z",
    message_count: 2,
    last_message_preview: null,
    ...extra,
  };
}

describe("one reader of conversation history", () => {
  beforeEach(() => {
    listChronicleSessions.mockReset();
    searchChronicle.mockReset();
    updateChronicleSession.mockReset();
  });

  it("asks the list for one subject's conversations, unarchived unless told", async () => {
    // Given a scene's conversations on the server
    listChronicleSessions.mockResolvedValue({ sessions: [row("a")], total: 1 });
    // When the Assistant asks for its recent few about that scene
    const page = await fetchConversations({ storyId: "s1", contextType: "scene", contextId: "n1", limit: 8 });
    // Then it reads the same list the Chronicle does, narrowed to the scene
    expect(listChronicleSessions).toHaveBeenCalledWith({
      story_id: "s1",
      context_type: "scene",
      context_id: "n1",
      archived: false,
      page: 1,
      page_size: 8,
    });
    expect(page).toEqual({ sessions: [row("a")], total: 1 });
  });

  it("searches message text, keeping only conversations", async () => {
    // Given a search that finds a conversation and an activity row
    searchChronicle.mockResolvedValue({
      results: [
        { type: "session", session: row("a"), log: null, excerpt: "" },
        { type: "activity", session: null, log: {}, excerpt: "" },
      ],
    });
    // When the list is searched
    const page = await fetchConversations({ storyId: "s1", q: "lamp", limit: 20 });
    // Then only the conversation is listed, and the list endpoint is not asked
    expect(page.sessions.map((s) => s.id)).toEqual(["a"]);
    expect(page.total).toBe(1);
    expect(listChronicleSessions).not.toHaveBeenCalled();
  });

  it("lists nothing without a story", async () => {
    expect(await fetchConversations({ storyId: undefined, limit: 8 })).toEqual({ sessions: [], total: 0 });
    expect(listChronicleSessions).not.toHaveBeenCalled();
  });

  it("warns that deleting a live interview removes it from the Assistant", () => {
    const rows = [row("a", { context_type: "interview" }), row("b")];
    expect(deleteQuestion(rows, ["a"])).toBe(
      "Delete this conversation? This cannot be undone. An interview deleted here is gone from the Assistant too.",
    );
    expect(deleteQuestion(rows, ["a", "b"])).toContain("Delete 2 conversations?");
    expect(deleteQuestion(rows, ["b"])).toBe("Delete this conversation? This cannot be undone.");
  });

  it("renaming a conversation renames it where the Assistant has it open", async () => {
    // Given a conversation open in the Assistant and listed in the Chronicle
    useAIStore.setState({
      sessions: [{ id: "tab1", type: "scene-assistant", chronicleSessionId: "a", context: {} } as AISession],
    });
    listChronicleSessions.mockResolvedValue({ sessions: [row("a")], total: 1 });
    updateChronicleSession.mockResolvedValue(row("a", { title: "The lamp fails" }));
    const { result } = renderHook(() => useConversations({ storyId: "s1", limit: 20 }));
    await waitFor(() => expect(result.current.sessions).toHaveLength(1));
    // When it is renamed from the list
    await act(() => result.current.rename("a", "  The lamp fails "));
    // Then the server, the list and the open session all carry the name
    expect(updateChronicleSession).toHaveBeenCalledWith("a", { title: "The lamp fails" });
    expect(result.current.sessions?.[0].title).toBe("The lamp fails");
    expect(useAIStore.getState().sessions[0].title).toBe("The lamp fails");
  });
});
