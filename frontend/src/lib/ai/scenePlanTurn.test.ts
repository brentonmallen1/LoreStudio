import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../stores/aiStore";
import { askScenePlan, setPlanNotes } from "./scenePlanTurn";

const send = vi.fn();
vi.mock("../../api/scenePlan", () => ({ scenePlanApi: { send: (...a: unknown[]) => send(...a) } }));

const planner: AISession = {
  id: "sess1",
  type: "scene-plan",
  context: { storyId: "s1", nodeId: "n1" },
  resolvedNames: {},
  messages: [],
  contextLocked: false,
  isStreaming: false,
  createdAt: "2026-12-19T10:00:00Z",
};
const ask = { role: "user" as const, content: "Help me plan this scene." };
const current = () => useAIStore.getState().sessions[0];

describe("the scene planner's turns", () => {
  beforeEach(() => {
    send.mockReset();
    useAIStore.setState({ sessions: [planner], activeSessionId: planner.id });
  });

  it("asks once while a plan is on its way", async () => {
    // Given a plan being asked for
    let answer: (v: unknown) => void = () => {};
    send.mockReturnValue(new Promise((r) => (answer = r)));
    const first = askScenePlan("sess1", ask);
    expect(current().pendingTurn).toEqual(ask);
    // When it is asked for again before it lands
    await askScenePlan("sess1", ask);
    // Then only one request went out, and the turn is kept once it lands
    answer({ success: false, raw_text: "Plain words", chronicle_session_id: "c1" });
    await first;
    expect(send).toHaveBeenCalledTimes(1);
    expect(current().pendingTurn).toBeUndefined();
    expect(current().messages).toEqual([ask, { role: "assistant", content: "Plain words" }]);
  });

  it("keeps the question and says so when the model cannot be reached", async () => {
    send.mockRejectedValue(new Error("offline"));
    await askScenePlan("sess1", ask);
    expect(current().messages.at(-1)?.content).toBe("⚠ Error reaching the model.");
  });

  it("keeps the author's notes with their own session", () => {
    setPlanNotes("sess1", "A storm");
    expect(current().planNotes).toBe("A storm");
  });
});
