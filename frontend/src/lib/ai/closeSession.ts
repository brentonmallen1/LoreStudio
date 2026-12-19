import { useAIStore, type AISession } from "../../stores/aiStore";

/**
 * Closing a session keeps it when its conversation is in the Chronicle (the Assistant, the
 * scene and story assistants, the Writing Coach, scene plans) or held on the server
 * (interviews, group interviews). Others (What-If, Cliché Coach, Scene Atmosphere, Query
 * Letter, Book Description, Story Identity and the like) live only in the open session, so
 * closing one with anything in it asks first.
 */
export function closeAsking(session: AISession): void {
  const kept = Boolean(session.chronicleSessionId || session.backendSessionId);
  if (!kept && session.messages.length > 0) {
    if (!window.confirm("This conversation isn't kept in the Chronicle. Close it anyway?")) return;
  }
  useAIStore.getState().closeSession(session.id);
}
