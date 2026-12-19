import { useState } from "react";
import { api } from "../../api/client";
import { formatMinutes } from "../../lib/writingToday";
import { formatDay, paceLine, parseGoal, pctOf, signed, useDailyGoal } from "../../lib/writingGoals";
import { useStoryStore } from "../../stores/storyStore";
import { toast } from "../../stores/toastStore";
import type { StructureNode } from "../../types";
import type { TodayWords } from "./useTodayWords";
import styles from "./StatusCorner.module.css";

/**
 * The goals in the status corner's figures: today's words against the daily goal, the book
 * against its target (the writer's own, or the length form's ceiling) with the pace a deadline
 * asks for, and the words to aim for in this scene. Figures to read, never a nag.
 */

/** "Today" in the figures' grid: the server's count, the minutes in its tooltip. */
export function TodayRow({ today }: { today: TodayWords }) {
  const tip = `${formatMinutes(today.seconds)} writing today in this story, on this device`;
  return (
    <>
      <dt title={tip}>Today</dt>
      <dd
        className={styles.today}
        title={today.stale ? "The last count this browser had; it updates when the server answers" : tip}
      >
        {signed(today.words)}
        {today.stale && <span className={styles.staleMark}> (last known)</span>}
      </dd>
    </>
  );
}

function Bar({ label, value, pct, title }: { label: string; value: string; pct: number; title?: string }) {
  return (
    <div className={styles.goal} title={title}>
      <div className={styles.goalLine}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className={styles.bar} aria-hidden>
        <div className={styles.barFill} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** The daily goal and the book's target, each a quiet bar; the pace under the target. */
export function Goals({
  today,
  book,
  formGoal,
}: {
  today: TodayWords;
  book: number;
  formGoal: number | null;
}) {
  const daily = useDailyGoal((s) => s.goal);
  const story = useStoryStore((s) => s.activeStory);
  const own = story?.word_target ?? null;
  const goal = own ?? formGoal;
  const w = today.writing;
  const pace = w && own ? paceLine(w) : null;
  return (
    <>
      {daily && (
        <Bar
          label={`Today's goal: ${Math.max(0, today.everywhere).toLocaleString()} of ${daily.toLocaleString()}`}
          value={today.everywhere >= daily ? "met" : `${pctOf(today.everywhere, daily)}%`}
          pct={pctOf(today.everywhere, daily)}
          title="Words saved today across all your stories. Set the goal in Settings › Writing"
        />
      )}
      {goal && (
        <Bar
          label={`Toward ${goal.toLocaleString()}${own ? "" : ", the form's upper end"}`}
          value={`${pctOf(book, goal)}%`}
          pct={pctOf(book, goal)}
          title={own && story?.deadline ? `Your target, by ${formatDay(story.deadline, true)}` : undefined}
        />
      )}
      {pace && (
        <p className={styles.pace}>
          {pace}
          {w?.per_day !== null && <span className={styles.rule}>{w?.per_day_rule}</span>}
        </p>
      )}
    </>
  );
}

/** The words to aim for in this scene: kept on the scene, cleared by emptying the field. */
export function SceneTarget({ node }: { node: StructureNode }) {
  const shown = node.target_words ? String(node.target_words) : "";
  // Null while untouched, so the field follows the scene until the writer types.
  const [draft, setDraft] = useState<string | null>(null);

  async function save() {
    if (draft === null) return;
    const next = parseGoal(draft);
    setDraft(null);
    if (next === (node.target_words ?? null)) return;
    try {
      const saved = await api.updateNode(node.id, { target_words: next });
      const { activeNode, setActiveNode, patchNode } = useStoryStore.getState();
      const target_words = saved.target_words ?? null;
      // The new stamp goes on the open scene, so the next autosave is not taken for a conflict.
      if (activeNode?.id === saved.id)
        setActiveNode({ ...activeNode, target_words, updated_at: saved.updated_at });
      patchNode(saved.id, { target_words });
    } catch {
      toast.error("The scene's target was not saved.");
    }
  }

  return (
    <label className={styles.targetRow}>
      <span>Aim for</span>
      <input
        type="number"
        min={0}
        step={100}
        inputMode="numeric"
        className={styles.targetInput}
        placeholder="any"
        aria-label="Words to aim for in this scene"
        value={draft ?? shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void save()}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <span>words in this scene</span>
    </label>
  );
}
