import { useEffect, useRef, useState } from "react";
import {
  Feather,
  FileText,
  GitBranch,
  HelpCircle,
  List,
  LogIn,
  LogOut,
  Map,
  Orbit,
  Target,
  Users,
} from "lucide-react";
import type { AISession } from "../../../stores/aiStore";
import { useAIStore } from "../../../stores/aiStore";
import { useStoryStore } from "../../../stores/storyStore";
import { toast } from "../../../stores/toastStore";
import { useAIModeState } from "../../../hooks/useAIModeState";
import { api } from "../../../api/client";
import { scenePlanApi } from "../../../api/scenePlan";
import type { ChatMessage, StructuredResult } from "../../../types";
import {
  PLAN_FIELDS,
  confirmText,
  planOf,
  updateFor,
  updateForAll,
  type PlanField,
} from "../../../lib/ai/scenePlan";
import { findNode } from "../../../lib/ai/sessionNames";
import { SHORTCUTS, formatCombo } from "../../../lib/keyboard/shortcuts";
import AIModeWrapper from "../AIModeWrapper";
import StructuredResponseRenderer, { type SectionConfig } from "../StructuredResponseRenderer";
import ChatImagePicker from "../../layout/ChatImagePicker";
import styles from "./ScenePlanMode.module.css";

/** The plan's cards: what the sheet takes has an Apply, the rest is for the author to weigh. */
const SCHEMA: SectionConfig[] = [
  {
    key: "synopsis",
    label: PLAN_FIELDS.synopsis,
    icon: FileText,
    color: "var(--color-accent)",
    type: "text",
    applyable: true,
  },
  { key: "purpose", label: "Why it's here", icon: Target, color: "var(--color-warning)", type: "text" },
  {
    key: "entry_state",
    label: PLAN_FIELDS.entry_state,
    icon: LogIn,
    color: "var(--segment-part)",
    type: "text",
    applyable: true,
  },
  {
    key: "exit_state",
    label: PLAN_FIELDS.exit_state,
    icon: LogOut,
    color: "var(--segment-beat)",
    type: "text",
    applyable: true,
  },
  {
    key: "key_events",
    label: PLAN_FIELDS.key_events,
    icon: List,
    color: "var(--segment-scene)",
    type: "list",
    applyable: true,
  },
  {
    key: "characters_to_feature",
    label: "Characters to feature",
    icon: Users,
    color: "var(--color-success)",
    type: "sublist",
    labelField: "name",
    descField: "reason",
  },
  {
    key: "threads_to_advance",
    label: "Threads to advance",
    icon: GitBranch,
    color: "var(--color-ai)",
    type: "sublist",
    labelField: "name",
    descField: "how",
  },
  {
    key: "questions",
    label: "Worth deciding",
    icon: HelpCircle,
    color: "var(--color-text-muted)",
    type: "list",
  },
];

const FOLLOW_UPS = [
  "Give me an alternative direction for this scene.",
  "What characters should be in this scene?",
  "Which threads should this scene advance?",
  "How does this scene connect to the next one?",
  "What's the emotional core of this scene?",
];

interface SelectedImage {
  base64: string;
  mimeType: string;
  filename: string;
  assetId?: string;
}

/**
 * Scene Planner (places idea 6): a plan for one scene, asked for in the Assistant and kept in
 * its history and the Chronicle. A plan is notes and questions, never prose (the rule since PR 108); its
 * fields reach the scene sheet only through Apply, which asks first and undoes with ⌘Z.
 */
export default function ScenePlanMode({ session }: Props) {
  const state = useAIModeState(session);
  const { appendMessages, _setChronicleSessionId } = useAIStore();
  const { activeNode, setActiveNode, structure } = useStoryStore();
  const [notes, setNotes] = useState("");
  const [pending, setPending] = useState<ChatMessage | null>(null);
  const [image, setImage] = useState<SelectedImage | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  // What was last asked and answered, for the call's transparency view.
  const lastAsked = useRef("");
  const lastAnswer = useRef("");
  const storyId = session.context.storyId ?? "";
  const nodeId = session.context.nodeId ?? "";
  const busy = pending !== null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [session.messages.length, busy]);

  async function ask(content: string, initialNotes?: string, images?: string[]) {
    if (busy || !storyId || !nodeId) return;
    const userMsg: ChatMessage = { role: "user", content, ...(images?.length ? { images } : {}) };
    setPending(userMsg);
    lastAsked.current = content;
    let answer: string;
    try {
      const result = await scenePlanApi.send(storyId, nodeId, [...session.messages, userMsg], {
        initialNotes,
        llmParams: state.sessionParams,
        chronicleSessionId: session.chronicleSessionId,
      });
      if (result.chronicle_session_id) _setChronicleSessionId(session.id, result.chronicle_session_id);
      answer = result.success && result.data ? JSON.stringify(result.data) : (result.raw_text ?? "");
    } catch {
      answer = "⚠ Error reaching the model.";
    }
    lastAnswer.current = answer;
    appendMessages(session.id, [userMsg, { role: "assistant", content: answer }]);
    setPending(null);
  }

  function start() {
    const known = notes.trim();
    void ask(
      known ? `Help me plan this scene. Here's what I know so far: ${known}` : "Help me plan this scene.",
      known || undefined,
    );
  }

  function send(text?: string) {
    const content = (text ?? state.input).trim();
    if (!content) return;
    state.setInput("");
    const images = image ? [image.base64] : undefined;
    setImage(null);
    void ask(content, undefined, images);
  }

  /** Every Apply asks first, naming what it replaces; the update is an ordinary undoable save. */
  async function apply(update: Partial<Record<PlanField, string>> | null) {
    if (!update || Object.keys(update).length === 0) return;
    const current = activeNode?.id === nodeId ? activeNode : findNode(structure, nodeId);
    if (!window.confirm(confirmText(update, current))) return;
    try {
      const updated = await api.updateNode(nodeId, update);
      if (useStoryStore.getState().activeNode?.id === nodeId) setActiveNode(updated);
      toast.success(`Written to the scene sheet. ${formatCombo(SHORTCUTS.undo.combo)} undoes it.`);
    } catch {
      toast.error("The scene sheet could not be changed. Nothing was written.");
    }
  }

  const transparency = () =>
    state.transparency.open(
      {
        context_type: "scene-plan",
        story_id: storyId,
        node_id: nodeId,
        user_message: lastAsked.current,
      },
      lastAnswer.current,
      state.callLookup,
    );

  const wrap = (body: React.ReactNode) => (
    <AIModeWrapper
      session={session}
      state={state}
      icon={Map}
      title="Scene Planner"
      hideTokenBadge
      onTransparencyClick={transparency}
    >
      {body}
    </AIModeWrapper>
  );

  if (!storyId || !nodeId) return wrap(<p className={styles.empty}>Open a scene to plan it.</p>);

  if (session.messages.length === 0 && !busy) {
    return wrap(
      <div className={styles.notesForm}>
        <p className={styles.intro}>
          I'll suggest ideas for how this scene might work (what happens, why it's here, how it starts and
          ends, key events), from your story so far. They are starting points for your own thinking, never
          prose to paste.
        </p>
        <label className={styles.notesLabel}>
          What do you already know about this scene?
          <textarea
            className={styles.textarea}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional: a character moment you have in mind, a plot point that needs to happen, the general vibe…"
            rows={4}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) start();
            }}
          />
        </label>
        <div className={styles.actions}>
          <button type="button" className={styles.skipBtn} onClick={start}>
            Skip, plan from the story
          </button>
          <button type="button" className={`${styles.aiBtn} ${styles.start}`} onClick={start}>
            <Orbit size={13} aria-hidden /> Plan this scene
          </button>
        </div>
      </div>,
    );
  }

  const shown = pending ? [...session.messages, pending] : session.messages;

  return wrap(
    <>
      <div className={styles.messages}>
        {shown.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className={styles.user}>
              {m.images?.map((b64, j) => (
                <img
                  key={j}
                  src={`data:image/jpeg;base64,${b64}`}
                  alt="attached"
                  className={styles.userImage}
                />
              ))}
              {m.content}
            </div>
          ) : (
            <PlanTurn
              key={i}
              result={planOf(m.content)}
              onApply={(k, v) => void apply(updateFor(k, v))}
              onApplyAll={(d) => void apply(updateForAll(d))}
            />
          ),
        )}
        {busy && <p className={styles.waiting}>Planning…</p>}
        <div ref={bottomRef} />
      </div>
      {!busy && (
        <div className={styles.followUps}>
          {FOLLOW_UPS.map((p) => (
            <button key={p} type="button" className={styles.followUp} onClick={() => send(p)}>
              {p}
            </button>
          ))}
        </div>
      )}
      <div className={styles.inputRow}>
        <ChatImagePicker storyId={storyId} selected={image} onSelect={setImage} disabled={busy} />
        <textarea
          value={state.input}
          onChange={(e) => state.setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          placeholder="Ask a follow-up… (Enter to send)"
          aria-label="Ask a follow-up"
          className={styles.input}
          rows={2}
          disabled={busy}
        />
        <button
          type="button"
          className={styles.aiBtn}
          onClick={() => send()}
          disabled={busy || (!state.input.trim() && !image)}
        >
          <Feather size={13} aria-hidden /> Ask
        </button>
      </div>
    </>,
  );
}

interface Props {
  session: AISession;
}

/** One plan: its cards with an Apply on each field the sheet takes, and Apply all under them. */
function PlanTurn({
  result,
  onApply,
  onApplyAll,
}: {
  result: StructuredResult;
  onApply: (key: string, value: unknown) => void;
  onApplyAll: (data: Record<string, unknown>) => void;
}) {
  const applyable = result.success && Object.keys(updateForAll(result.data)).length > 0;
  return (
    <div className={styles.plan}>
      <StructuredResponseRenderer
        result={result}
        schema={SCHEMA}
        onApply={onApply}
        applyLabel="Apply to the scene sheet"
      />
      {applyable && result.data && (
        <div className={styles.planFoot}>
          <button type="button" className={styles.aiBtn} onClick={() => onApplyAll(result.data!)}>
            Apply all to the scene sheet
          </button>
        </div>
      )}
    </div>
  );
}
