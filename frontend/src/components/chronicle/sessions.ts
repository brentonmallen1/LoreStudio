import { api } from "../../api/client";
import { sessionLabel } from "../../lib/ai/sessionLabel";
import { useAIStore, type AISession } from "../../stores/aiStore";
import { usePanelStore } from "../../stores/panelStore";
import { toast } from "../../stores/toastStore";
import type { ChronicleSession } from "../../types";

export const CONTEXT_LABELS: Record<string, string> = {
  scene: "Scene",
  "scene-plan": "Scene plan",
  character: "Character",
  story: "Story",
  panel: "Group Interview",
  interview: "Interview",
};

export function sessionTitle(s: ChronicleSession): string {
  if (s.title) return s.title;
  const label = CONTEXT_LABELS[s.context_type] ?? s.context_type;
  return s.context_label ? `${label}: ${s.context_label}` : label;
}

/**
 * Carry on with a kept conversation in the Assistant, from wherever it was listed. One
 * already open there is brought forward rather than opened twice. The page stays put:
 * the Assistant is in the side panel on every page of the story.
 */
export async function resumeConversation(s: ChronicleSession): Promise<void> {
  const store = useAIStore.getState();
  const open = store.sessions.find((x) => x.chronicleSessionId === s.id);
  if (open) {
    store.setActiveSession(open.id);
    usePanelStore.getState().openAssistant();
    return;
  }
  try {
    const detail = await api.getChronicleSession(s.id);
    const messages = detail.messages.map((m) => ({ role: m.role, content: m.content }));
    await store.resumeFromChronicle(
      s.id,
      s.context_type,
      s.context_id,
      s.story_id,
      s.context_label,
      messages,
      s.title || undefined,
    );
  } catch {
    // A conversation that cannot be reopened stays readable in the Chronicle.
    toast.error("That conversation could not be opened in the Assistant.");
  }
}

/**
 * A name typed in the Assistant's header, kept with the session and, one history, with its
 * conversation in the Chronicle. Leaving the field as it was, or empty, changes nothing, so
 * opening the field and clicking away never overwrites a name with the derived label.
 */
export function renameConversation(session: AISession, typed: string): void {
  const name = typed.trim();
  if (!name || name === sessionLabel(session)) return;
  useAIStore.getState().renameSession(session.id, name);
  if (session.chronicleSessionId)
    api
      .updateChronicleSession(session.chronicleSessionId, { title: name })
      .catch(() => toast.error("The new name could not be kept with the conversation."));
}
