import { useState } from "react";
import { Archive, CheckSquare, Clock, Trash2, X } from "lucide-react";
import ConversationList from "./ConversationList";
import { CONTEXT_LABELS } from "./sessions";
import { useConversations } from "./useConversations";
import styles from "./Conversations.module.css";
import timeline from "./Timeline.module.css";

const TYPES = ["", "scene", "scene-plan", "character", "story", "panel"];
const PAGE = 20;

interface Props {
  storyId: string;
  q: string;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Chronicle › Conversations: every conversation kept for this story, the same list the
 * Assistant shows its recent few from. A row opens in the Assistant; the eye reads it here.
 */
export default function ConversationsView({ storyId, q, selectedId, onSelect }: Props) {
  const [limit, setLimit] = useState(PAGE);
  const [type, setType] = useState("");
  const [archived, setArchived] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const conversations = useConversations({ storyId, q, contextType: type, archived, limit });
  const { sessions, total, working } = conversations;

  async function bulk(action: "archive" | "remove") {
    if (await conversations[action]([...picked])) setPicked(new Set());
  }

  function toggle(id: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <>
      <div className={timeline.filters}>
        {TYPES.map((t) => (
          <button
            key={t || "all"}
            type="button"
            className={`${timeline.filter} ${type === t ? timeline.filterOn : ""}`}
            onClick={() => {
              setType(t);
              setPicked(new Set());
            }}
            disabled={!!q}
          >
            {t ? CONTEXT_LABELS[t] : "All"}
          </button>
        ))}
        <label className={styles.archivedToggle}>
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => {
              setArchived(e.target.checked);
              setPicked(new Set());
            }}
            disabled={!!q}
          />
          Archived
        </label>
        {sessions && (
          <span className={timeline.count}>
            {total} {total === 1 ? "conversation" : "conversations"}
          </span>
        )}
      </div>

      {picked.size > 0 && (
        <div className={styles.bulkBar}>
          <span className={styles.bulkCount}>{picked.size} selected</span>
          <button
            className={styles.bulkBtn}
            onClick={() => setPicked(new Set(sessions?.map((s) => s.id)))}
            disabled={working}
          >
            <CheckSquare size={13} /> Select all ({sessions?.length ?? 0})
          </button>
          <button className={styles.bulkBtn} onClick={() => bulk("archive")} disabled={working}>
            <Archive size={13} /> Archive
          </button>
          <button
            className={`${styles.bulkBtn} ${styles.bulkDanger}`}
            onClick={() => bulk("remove")}
            disabled={working}
          >
            <Trash2 size={13} /> Delete
          </button>
          <button
            className={styles.bulkClear}
            onClick={() => setPicked(new Set())}
            title="Clear selection"
            aria-label="Clear selection"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {sessions === null ? (
        <p className={timeline.empty}>Loading…</p>
      ) : sessions.length === 0 ? (
        <p className={timeline.empty}>
          {q
            ? `No conversation mentions “${q}”.`
            : "No conversations yet. Talk to a character or use the scene assistant, and it will be kept here."}
        </p>
      ) : (
        <ConversationList
          sessions={sessions}
          conversations={conversations}
          currentId={selectedId}
          onRead={onSelect}
          picked={picked}
          onToggle={toggle}
        />
      )}

      {!q && sessions && sessions.length < total && (
        <button type="button" className={timeline.loadMore} onClick={() => setLimit((n) => n + PAGE)}>
          <Clock size={13} /> Show older
        </button>
      )}
    </>
  );
}
