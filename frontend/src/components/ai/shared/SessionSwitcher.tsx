import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, MessageSquareMore } from "lucide-react";
import type { AISession } from "../../../stores/aiStore";
import { sectionPath } from "../../../lib/routes";
import ConversationList from "../../chronicle/ConversationList";
import { useConversations } from "../../chronicle/useConversations";
import styles from "./SessionSwitcher.module.css";

/** What a session is about, as Chronicle files it. */
function contextOf(session: AISession): { contextType: string; contextId: string | null } {
  const { nodeId, characterId } = session.context;
  const contextType =
    session.type === "scene-plan" ? "scene-plan" : nodeId ? "scene" : characterId ? "character" : "story";
  return { contextType, contextId: nodeId ?? characterId ?? null };
}

interface Props {
  session: AISession;
  onClose: () => void;
}

/**
 * The Assistant's recent conversations about what this session is about: the Chronicle's
 * list, cut to a few, with a way to the whole of it.
 */
export default function SessionSwitcher({ session, onClose }: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const storyId = session.context.storyId;
  const conversations = useConversations({ storyId, ...contextOf(session), archived: false, limit: 8 });
  const { sessions } = conversations;

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  return (
    <div className={styles.wrapper} ref={wrapperRef}>
      <div className={styles.header}>Recent conversations</div>
      {sessions === null ? (
        <div className={styles.empty}>Loading…</div>
      ) : sessions.length === 0 ? (
        <div className={styles.empty}>Nothing kept about this yet</div>
      ) : (
        <ConversationList
          compact
          sessions={sessions}
          conversations={conversations}
          currentId={session.chronicleSessionId}
          onResumed={onClose}
        />
      )}
      {storyId && (
        <Link
          className={styles.allLink}
          to={sectionPath(storyId, "chronicle", "conversations")}
          onClick={onClose}
        >
          <MessageSquareMore size={12} /> All conversations
        </Link>
      )}
    </div>
  );
}

/** Trigger badge that opens/closes the switcher */
export function SessionIndicator({ session }: { session: AISession }) {
  const [open, setOpen] = useState(false);
  const contextName = session.resolvedNames.nodeName || session.resolvedNames.storyTitle || "Session";
  const hasSession = Boolean(session.chronicleSessionId);

  return (
    <div className={styles.indicatorWrap}>
      <button className={styles.indicatorBtn} onClick={() => setOpen((v) => !v)} title="Recent conversations">
        <span className={styles.indicatorName}>{contextName}</span>
        <span className={styles.indicatorStatus}>{hasSession ? "saved" : "new"}</span>
        <ChevronDown size={10} className={styles.chevron} />
      </button>
      {open && <SessionSwitcher session={session} onClose={() => setOpen(false)} />}
    </div>
  );
}
