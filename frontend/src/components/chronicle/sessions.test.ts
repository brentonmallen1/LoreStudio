import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../stores/aiStore";
import type { ChronicleSession } from "../../types";
import "../../lib/ai/sessions";
import { renameConversation, resumeConversation, sessionTitle } from "./sessions";

const getChronicleSession = vi.fn();
const updateChronicleSession = vi.fn();
vi.mock("../../api/client", () => ({
  api: {
    getChronicleSession: (...a: unknown[]) => getChronicleSession(...a),
    updateChronicleSession: (...a: unknown[]) => updateChronicleSession(...a),
  },
}));

const kept = {
  id: "c1",
  story_id: "s1",
  context_type: "scene",
  context_id: "n1",
  context_label: "The Lamp Room",
  title: "",
} as ChronicleSession;

describe("carrying on with a kept conversation", () => {
  const resumeFromChronicle = vi.fn();
  beforeEach(() => {
    getChronicleSession.mockReset();
    resumeFromChronicle.mockReset();
    useAIStore.setState({ sessions: [], activeSessionId: null, resumeFromChronicle });
  });

  it("brings forward the one already open in the Assistant instead of opening it twice", async () => {
    // Given the conversation is already a session in the Assistant
    useAIStore.setState({
      sessions: [{ id: "tab1", chronicleSessionId: "c1" } as AISession, { id: "tab2" } as AISession],
      activeSessionId: "tab2",
    });
    // When it is opened from a list
    await resumeConversation(kept);
    // Then that session is shown and nothing new is fetched or created
    expect(useAIStore.getState().activeSessionId).toBe("tab1");
    expect(getChronicleSession).not.toHaveBeenCalled();
    expect(resumeFromChronicle).not.toHaveBeenCalled();
  });

  it("opens one not yet open with its messages", async () => {
    getChronicleSession.mockResolvedValue({ messages: [{ role: "user", content: "Why the lamp?" }] });
    await resumeConversation(kept);
    expect(resumeFromChronicle).toHaveBeenCalledWith(
      "c1",
      "scene",
      "n1",
      "s1",
      "The Lamp Room",
      [{ role: "user", content: "Why the lamp?" }],
      undefined,
    );
  });

  it("opens a named conversation under the name the author gave it", async () => {
    // Given a conversation the author named in the Chronicle
    getChronicleSession.mockResolvedValue({ messages: [] });
    // When it is opened in the Assistant
    await resumeConversation({ ...kept, title: "Why the lamp" });
    // Then the session carries that name
    expect(resumeFromChronicle.mock.calls[0][6]).toBe("Why the lamp");
  });

  it("names an untitled conversation by what it is about", () => {
    expect(sessionTitle(kept)).toBe("Scene: The Lamp Room");
    expect(sessionTitle({ ...kept, title: "Lamp" })).toBe("Lamp");
  });
});

describe("renaming a conversation from the Assistant's header", () => {
  const open = {
    id: "tab1",
    type: "scene-assistant",
    context: { storyId: "s1", nodeId: "n1" },
    resolvedNames: { nodeName: "The Lamp Room" },
    messages: [],
    contextLocked: true,
    isStreaming: false,
    createdAt: "2026-12-19T10:00:00Z",
    chronicleSessionId: "c1",
    title: "Why the lamp",
  } as AISession;
  beforeEach(() => {
    updateChronicleSession.mockReset();
    updateChronicleSession.mockResolvedValue({});
    useAIStore.setState({ sessions: [open], activeSessionId: open.id });
  });

  it("leaves the name alone when nothing was edited or the field was emptied", () => {
    // When the header is left with the name as it was, padded, or blank
    renameConversation(open, "Why the lamp");
    renameConversation(open, "  Why the lamp ");
    renameConversation(open, "   ");
    // Then nothing is written anywhere
    expect(updateChronicleSession).not.toHaveBeenCalled();
    expect(useAIStore.getState().sessions[0].title).toBe("Why the lamp");
  });

  it("keeps a new name with the session and the conversation in the Chronicle", () => {
    renameConversation(open, " The keeper's lamp ");
    expect(useAIStore.getState().sessions[0].title).toBe("The keeper's lamp");
    expect(updateChronicleSession).toHaveBeenCalledWith("c1", { title: "The keeper's lamp" });
  });
});
