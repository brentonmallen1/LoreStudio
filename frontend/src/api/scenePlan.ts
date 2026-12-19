import type { ChatMessage, LLMParams, StructuredResult } from "../types";
import { request } from "./request";

/**
 * The Scene Planner, an Assistant session (places idea 6): each plan and follow-up is kept in
 * the Chronicle as one conversation, whose id comes back to continue it.
 */
export const scenePlanApi = {
  send: (
    storyId: string,
    nodeId: string,
    messages: ChatMessage[],
    opts: { initialNotes?: string; llmParams?: LLMParams; chronicleSessionId?: string } = {},
  ) =>
    request<StructuredResult & { chronicle_session_id: string }>(`/stories/${storyId}/scene-plan`, {
      method: "POST",
      body: JSON.stringify({
        node_id: nodeId,
        messages,
        initial_notes: opts.initialNotes ?? null,
        llm_params: opts.llmParams ?? null,
        chronicle_session_id: opts.chronicleSessionId ?? null,
      }),
    }),
};
