import { useState } from "react";
import {
  Archive,
  BookOpen,
  CheckSquare,
  Eye,
  Feather,
  GitBranch,
  GitFork,
  Layers,
  Loader,
  Map,
  MessageSquare,
  Orbit,
  Pencil,
  Square,
  Trash2,
  Users,
} from "lucide-react";
import type { ChronicleSession } from "../../types";
import { relativeTime } from "../../utils/relativeTime";
import { sessionTitle } from "./sessions";
import type { Conversations } from "./useConversations";
import styles from "./Conversations.module.css";
import timeline from "./Timeline.module.css";
import own from "./ConversationList.module.css";

const CONTEXT_ICONS: Record<string, React.ReactNode> = {
  scene: <BookOpen size={12} />,
  "scene-plan": <Map size={12} />,
  character: <Users size={12} />,
  interview: <Users size={12} />,
  story: <Layers size={12} />,
  panel: <GitBranch size={12} />,
};

interface Props {
  sessions: ChronicleSession[];
  conversations: Conversations;
  /** The Assistant's short form: one line of detail under each title, no preview. */
  compact?: boolean;
  /** The row to mark: the one read beside the list, or the one the Assistant shows. */
  currentId?: string | null;
  /** Chronicle only: read a conversation back beside the list. */
  onRead?: (id: string) => void;
  /** Chronicle only: the rows picked for archiving or deleting together. */
  picked?: Set<string>;
  onToggle?: (id: string) => void;
  /** After a row opens in the Assistant (the Assistant closes its menu). */
  onResumed?: () => void;
}

const plural = (n: number) => `${n} ${n === 1 ? "message" : "messages"}`;

/**
 * One conversation list for the whole app: Chronicle › Conversations draws it in full and
 * the Assistant draws its recent few. Choosing a row opens it in the Assistant.
 */
export default function ConversationList({
  sessions,
  conversations: c,
  compact = false,
  currentId,
  onRead,
  picked,
  onToggle,
  onResumed,
}: Props) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const selecting = !!picked && picked.size > 0;

  async function open(s: ChronicleSession) {
    await c.resume(s);
    onResumed?.();
  }

  return (
    <div className={`${timeline.rows} ${compact ? own.compact : ""}`}>
      {sessions.map((s) => {
        const title = sessionTitle(s);
        const act = (fn: () => void) => (e: React.MouseEvent) => {
          e.stopPropagation();
          fn();
        };
        return (
          <div
            key={s.id}
            role="button"
            tabIndex={0}
            aria-current={currentId === s.id || undefined}
            className={`${timeline.row} ${currentId === s.id ? timeline.rowSelected : ""}`}
            onClick={() => (selecting && onToggle ? onToggle(s.id) : renaming !== s.id && open(s))}
            onKeyDown={(e) => {
              if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                open(s);
              }
            }}
            title={compact ? title : "Open it in the Assistant"}
          >
            {onToggle && (
              <button
                type="button"
                className={`${styles.check} ${selecting ? styles.checkVisible : ""}`}
                onClick={act(() => onToggle(s.id))}
                aria-label={`Select ${title}`}
                aria-pressed={picked?.has(s.id)}
              >
                {picked?.has(s.id) ? <CheckSquare size={14} /> : <Square size={14} />}
              </button>
            )}
            <span className={timeline.rowIcon}>
              {CONTEXT_ICONS[s.context_type] ?? <MessageSquare size={12} />}
            </span>
            <span className={timeline.rowMain}>
              {renaming === s.id ? (
                <input
                  className={own.renameInput}
                  defaultValue={s.title}
                  placeholder={title}
                  aria-label="Name this conversation"
                  autoFocus
                  onClick={(e) => e.stopPropagation()}
                  onBlur={(e) => {
                    setRenaming(null);
                    if (e.target.value.trim() !== s.title) c.rename(s.id, e.target.value);
                  }}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setRenaming(null);
                  }}
                />
              ) : (
                <span className={timeline.rowTitle}>{title}</span>
              )}
              <span className={timeline.rowSummary}>
                {compact
                  ? `${plural(s.message_count)} · ${relativeTime(s.updated_at)}`
                  : s.last_message_preview}
              </span>
            </span>
            {!compact && (
              <span className={timeline.rowMeta}>
                <span className={timeline.metaQuiet}>{plural(s.message_count)}</span>
                <span className={timeline.time}>{relativeTime(s.updated_at)}</span>
              </span>
            )}
            <span className={timeline.rowActions}>
              {!compact && (
                <RowButton label="Open in the Assistant" onClick={act(() => open(s))} ai>
                  <Feather size={12} />
                </RowButton>
              )}
              {onRead && (
                <RowButton label="Read it here" onClick={act(() => onRead(s.id))}>
                  <Eye size={12} />
                </RowButton>
              )}
              <RowButton label="Rename" onClick={act(() => setRenaming(s.id))}>
                <Pencil size={12} />
              </RowButton>
              {!s.title && (
                <RowButton
                  label="Name it with the Assistant"
                  onClick={act(() => c.generateTitle(s))}
                  disabled={c.titling === s.id}
                  ai
                >
                  {c.titling === s.id ? <Loader size={12} className={timeline.spin} /> : <Orbit size={12} />}
                </RowButton>
              )}
              <RowButton label="Fork: a copy to take somewhere new" onClick={act(() => c.fork(s))}>
                <GitFork size={12} />
              </RowButton>
              {!s.archived && (
                <RowButton label="Archive" onClick={act(() => c.archive([s.id]))}>
                  <Archive size={12} />
                </RowButton>
              )}
              <RowButton label="Delete" onClick={act(() => c.remove([s.id]))} danger>
                <Trash2 size={12} />
              </RowButton>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function RowButton({
  label,
  onClick,
  children,
  disabled,
  ai,
  danger,
}: {
  label: string;
  onClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
  disabled?: boolean;
  ai?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`${timeline.iconBtn} ${timeline.revealOnHover} ${ai ? styles.ai : ""} ${danger ? styles.danger : ""}`}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
