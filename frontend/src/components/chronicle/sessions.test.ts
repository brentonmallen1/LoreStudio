import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../stores/aiStore";
import type { ChronicleSession } from "../../types";
import { resumeConversation, sessionTitle } from "./sessions";

const getChronicleSession = vi.fn();
vi.mock("../../api/client", () => ({
  api: { getChronicleSession: (...a: unknown[]) => getChronicleSession(...a) },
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
    expect(resumeFromChronicle).toHaveBeenCalledWith("c1", "scene", "n1", "s1", "The Lamp Room", [
      { role: "user", content: "Why the lamp?" },
    ]);
  });

  it("names an untitled conversation by what it is about", () => {
    expect(sessionTitle(kept)).toBe("Scene: The Lamp Room");
    expect(sessionTitle({ ...kept, title: "Lamp" })).toBe("Lamp");
  });
});
