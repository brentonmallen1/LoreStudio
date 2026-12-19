import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../stores/aiStore";
import { closeAsking } from "./closeSession";

function session(id: string, extra: Partial<AISession> = {}): AISession {
  return {
    id,
    type: "whatif",
    context: { storyId: "s1" },
    resolvedNames: {},
    messages: [
      { role: "user", content: "What if the lamp never failed?" },
      { role: "assistant", content: "Then nobody climbs." },
    ],
    contextLocked: true,
    isStreaming: false,
    createdAt: "2026-12-19T10:00:00Z",
    ...extra,
  };
}

const openIds = () => useAIStore.getState().sessions.map((s) => s.id);

describe("closing a session", () => {
  const confirm = vi.fn();
  beforeEach(() => {
    confirm.mockReset();
    vi.stubGlobal("confirm", confirm);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks before closing a conversation the Chronicle does not keep, and keeps it open on No", () => {
    // Given a What-If conversation, which is not kept in the Chronicle
    useAIStore.setState({ sessions: [session("a")], activeSessionId: "a" });
    confirm.mockReturnValue(false);
    // When the author closes it and then says No
    closeAsking(useAIStore.getState().sessions[0]);
    // Then they were asked, and it is still open
    expect(confirm).toHaveBeenCalledWith("This conversation isn't kept in the Chronicle. Close it anyway?");
    expect(openIds()).toEqual(["a"]);
    // And Yes closes it
    confirm.mockReturnValue(true);
    closeAsking(useAIStore.getState().sessions[0]);
    expect(openIds()).toEqual([]);
  });

  it("closes without asking when the conversation is kept, or there is nothing in it", () => {
    // Given one kept in the Chronicle, an interview held on the server, and an empty one
    useAIStore.setState({
      sessions: [
        session("chronicle", { type: "scene-assistant", chronicleSessionId: "c1" }),
        session("interview", { type: "interview", backendSessionId: "i1" }),
        session("empty", { messages: [] }),
      ],
      activeSessionId: "empty",
    });
    // When each is closed
    for (const s of useAIStore.getState().sessions) closeAsking(s);
    // Then none of them asked, and all are closed
    expect(confirm).not.toHaveBeenCalled();
    expect(openIds()).toEqual([]);
  });
});
