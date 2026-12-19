import { scenePlanApi } from "../../api/scenePlan";
import { useAIStore, type AISession } from "../../stores/aiStore";
import type { ChatMessage, LLMParams } from "../../types";

/**
 * The scene planner's turns, held on its session in the store rather than in the view: a plan
 * still being asked for survives the panel closing or another session being opened, is asked
 * for once, and lands in the session that asked. A plan is structured, not streamed, so it
 * calls its own endpoint instead of the store's sendMessage.
 */
function patch(sessionId: string, change: (s: AISession) => Partial<AISession>) {
  useAIStore.setState((st) => ({
    sessions: st.sessions.map((s) => (s.id === sessionId ? { ...s, ...change(s) } : s)),
  }));
}

/** What the author already knows about the scene, kept with its own session as they type. */
export function setPlanNotes(sessionId: string, planNotes: string) {
  patch(sessionId, () => ({ planNotes }));
}

/** Ask for a plan or a follow-up; does nothing while one is already on its way. */
export async function askScenePlan(
  sessionId: string,
  userMsg: ChatMessage,
  opts: { initialNotes?: string; llmParams?: LLMParams } = {},
): Promise<void> {
  const session = useAIStore.getState().sessions.find((s) => s.id === sessionId);
  const { storyId, nodeId } = session?.context ?? {};
  if (!session || session.pendingTurn || !storyId || !nodeId) return;
  patch(sessionId, () => ({ pendingTurn: userMsg }));
  let answer: string;
  try {
    const result = await scenePlanApi.send(storyId, nodeId, [...session.messages, userMsg], {
      ...opts,
      chronicleSessionId: session.chronicleSessionId,
    });
    if (result.chronicle_session_id)
      useAIStore.getState()._setChronicleSessionId(sessionId, result.chronicle_session_id);
    answer = result.success && result.data ? JSON.stringify(result.data) : (result.raw_text ?? "");
  } catch {
    answer = "⚠ Error reaching the model.";
  }
  patch(sessionId, (s) => ({
    pendingTurn: undefined,
    messages: [...s.messages, userMsg, { role: "assistant", content: answer }],
    contextLocked: true,
    lastActiveAt: new Date().toISOString(),
  }));
}
