import { useState } from "react";
import { api } from "../../api/client";
import { parseGoal } from "../../lib/writingGoals";
import { useStoryStore } from "../../stores/storyStore";
import { toast } from "../../stores/toastStore";
import styles from "./StoryIdentityPanel.module.css";

/**
 * The draft's own word target and the day the writer means to reach it (lib/writingGoals.ts).
 * The target measures the book in place of the length form's upper end; with a deadline, the
 * Overview and the status corner say about how many words a day it asks. Both optional.
 */
export default function StoryTargetFields({ storyId }: { storyId: string }) {
  const story = useStoryStore((s) => s.activeStory);
  const setActiveStory = useStoryStore((s) => s.setActiveStory);
  const target = story?.word_target ?? null;
  const deadline = story?.deadline ?? "";
  // Null while untouched, so the field shows the saved target until the writer types.
  const [draft, setDraft] = useState<string | null>(null);

  async function save(patch: { word_target?: number | null; deadline?: string | null }) {
    try {
      setActiveStory(await api.updateStory(storyId, patch));
    } catch {
      toast.error("The target was not saved.");
    }
  }

  return (
    <div>
      <p className={styles.subFieldLabel}>Word target and deadline</p>
      <p className={styles.fieldHint}>
        Optional. Your own number for this draft, in place of the form's upper end, and the day you mean to
        reach it. With both, the Overview says about how many words a day that asks.
      </p>
      <div className={styles.targetRow}>
        <input
          type="number"
          min={1}
          step={1000}
          inputMode="numeric"
          placeholder="Words"
          aria-label="Word target"
          className={styles.input}
          value={draft ?? (target ? String(target) : "")}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (draft === null) return;
            const next = parseGoal(draft);
            setDraft(null);
            if (next !== target) void save({ word_target: next });
          }}
        />
        <input
          type="date"
          aria-label="Deadline"
          className={styles.input}
          value={deadline}
          onChange={(e) => void save({ deadline: e.target.value || null })}
        />
      </div>
    </div>
  );
}
