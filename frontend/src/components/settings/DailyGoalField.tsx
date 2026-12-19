import { useState } from "react";
import { parseGoal, useDailyGoal } from "../../lib/writingGoals";
import styles from "../../pages/Settings.module.css";

/**
 * The daily word goal (lib/writingGoals.ts), kept on the account. Shown beside today's count in
 * the status corner and on the Overview; left empty, there is none.
 */
export default function DailyGoalField() {
  const goal = useDailyGoal((s) => s.goal);
  const setGoal = useDailyGoal((s) => s.setGoal);
  // Null while untouched, so the field shows the account's goal until the writer types.
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft === null) return;
    const next = parseGoal(draft);
    setDraft(null);
    if (next !== goal) setGoal(next);
  };
  return (
    <div className={styles.toggleRow}>
      <div className={styles.toggleLabel}>
        <label className={styles.label} htmlFor="daily-goal">
          Daily word goal
        </label>
        <span className={styles.toggleHint}>
          Words a day you would like to write, across all your stories. Today's count shows against it in the
          corner of the page. Leave it empty for none.
        </span>
      </div>
      <input
        id="daily-goal"
        type="number"
        min={0}
        step={50}
        inputMode="numeric"
        placeholder="none"
        className={styles.numberInput}
        value={draft ?? (goal ? String(goal) : "")}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </div>
  );
}
