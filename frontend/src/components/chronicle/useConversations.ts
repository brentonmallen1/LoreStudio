import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { streamAnswer } from "../../lib/ai/eventStream";
import { useAIStore } from "../../stores/aiStore";
import { toast } from "../../stores/toastStore";
import type { ChronicleSession } from "../../types";
import { resumeConversation } from "./sessions";

/** Which conversations a list shows: a story's, one subject's, or what a search finds. */
export interface ConversationQuery {
  storyId: string | undefined;
  q?: string;
  contextType?: string;
  contextId?: string | null;
  archived?: boolean;
  limit: number;
}

type Page = { sessions: ChronicleSession[]; total: number };

/**
 * The one reader of conversation history. Chronicle › Conversations and the Assistant's
 * recent list both come through here, so they can never disagree about what was kept.
 */
export async function fetchConversations(query: ConversationQuery): Promise<Page> {
  if (!query.storyId) return { sessions: [], total: 0 };
  if (query.q) {
    // Search reaches into message text, which the list endpoint does not.
    const res = await api.searchChronicle({ q: query.q, story_id: query.storyId, page_size: 100 });
    const found = res.results.filter((r) => r.type === "session" && r.session).map((r) => r.session!);
    return { sessions: found, total: found.length };
  }
  const res = await api.listChronicleSessions({
    story_id: query.storyId,
    context_type: query.contextType || undefined,
    context_id: query.contextId ?? undefined,
    archived: query.archived ?? false,
    page: 1,
    page_size: query.limit,
  });
  return { sessions: res.sessions, total: res.total };
}

/** Deleting the current transcript of an interview deletes the interview too (doc 13 P1). */
export function deleteQuestion(rows: ChronicleSession[], ids: string[]): string {
  const live = rows.some(
    (s) =>
      ids.includes(s.id) && !s.archived && (s.context_type === "interview" || s.context_type === "panel"),
  );
  const what = ids.length === 1 ? "this conversation" : `${ids.length} conversations`;
  return `Delete ${what}? This cannot be undone.${live ? " An interview deleted here is gone from the Assistant too." : ""}`;
}

/** A conversation open in the Assistant carries the name it was given anywhere else. */
function nameOpenSessions(chronicleId: string, title: string): void {
  const store = useAIStore.getState();
  for (const s of store.sessions) if (s.chronicleSessionId === chronicleId) store.renameSession(s.id, title);
}

/** A list of conversations and everything a row can do to one. */
export function useConversations(query: ConversationQuery) {
  const { storyId, q, contextType, contextId, archived, limit } = query;
  const [sessions, setSessions] = useState<ChronicleSession[] | null>(null);
  const [total, setTotal] = useState(0);
  const [working, setWorking] = useState(false);
  const [titling, setTitling] = useState<string | null>(null);
  // Bumped to re-read the list after archiving, deleting or forking.
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let live = true;
    fetchConversations({ storyId, q, contextType, contextId, archived, limit })
      .then((res) => {
        if (!live) return;
        setSessions(res.sessions);
        setTotal(res.total);
      })
      .catch(() => live && setSessions((prev) => prev ?? []));
    return () => {
      live = false;
    };
  }, [storyId, q, contextType, contextId, archived, limit, version]);

  function retitle(id: string, title: string) {
    setSessions((prev) => prev && prev.map((s) => (s.id === id ? { ...s, title } : s)));
    nameOpenSessions(id, title);
  }

  /** Archive or delete; true when it went through. Deleting asks first. */
  async function apply(action: "archive" | "delete", ids: string[]): Promise<boolean> {
    if (action === "delete" && !window.confirm(deleteQuestion(sessions ?? [], ids))) return false;
    setWorking(true);
    try {
      await Promise.all(
        ids.map((id) =>
          action === "archive"
            ? api.updateChronicleSession(id, { archived: true })
            : api.deleteChronicleSession(id),
        ),
      );
      return true;
    } catch {
      toast.error(`Some conversations could not be ${action === "archive" ? "archived" : "deleted"}.`);
      return false;
    } finally {
      setWorking(false);
      reload();
    }
  }

  async function rename(id: string, title: string) {
    try {
      const saved = await api.updateChronicleSession(id, { title: title.trim() });
      retitle(id, saved.title);
    } catch {
      toast.error("That conversation could not be renamed.");
    }
  }

  /** A copy to take somewhere new, opened in the Assistant; the original stays as it was. */
  async function fork(s: ChronicleSession) {
    try {
      await resumeConversation(await api.forkChronicleSession(s.id));
      reload();
    } catch {
      toast.error("That conversation could not be copied.");
    }
  }

  /** Ask the model for a name for an untitled conversation. */
  async function generateTitle(s: ChronicleSession) {
    if (titling) return;
    setTitling(s.id);
    try {
      const res = await api.generateSessionTitle(s.id);
      if (!res.ok || !res.body) return;
      const { text, error } = await streamAnswer(res);
      if (!error && text.trim()) retitle(s.id, text.trim());
    } catch {
      toast.error("No name came back for that conversation.");
    } finally {
      setTitling(null);
    }
  }

  return {
    sessions,
    total,
    working,
    titling,
    archive: (ids: string[]) => apply("archive", ids),
    remove: (ids: string[]) => apply("delete", ids),
    rename,
    fork,
    generateTitle,
    resume: resumeConversation,
  };
}

export type Conversations = ReturnType<typeof useConversations>;
