import { useState } from "react";
import { Link } from "react-router-dom";
import { sectionPath } from "../../lib/routes";
import { formatDay, paceLine, signed, useDailyGoal, useWriting } from "../../lib/writingGoals";
import styles from "./Overview.module.css";
import own from "./WritingCard.module.css";

/**
 * The Overview's writing (backend services/writing_days.py): today against the daily goal, the
 * pace a deadline asks for with the rule it assumes, and the last thirty days as quiet bars.
 * The words of a day are the net change the author's saves made; a day of cutting is a dashed
 * outline. No streaks and nothing that scolds: a day with no writing is just a gap.
 */
export function WritingCard({ storyId }: { storyId: string }) {
  const { writing: w, stale } = useWriting(storyId);
  const daily = useDailyGoal((s) => s.goal);
  const [pointed, setPointed] = useState<string | null>(null);
  if (!w) return null;
  const total = w.days.reduce((n, d) => n + d.words, 0);
  const written = w.days.filter((d) => d.words > 0).length;
  const max = Math.max(1, ...w.days.map((d) => Math.abs(d.words)));
  const pace = paceLine(w);
  const shown = w.days.find((d) => d.day === pointed);
  const summary = written
    ? `Last 30 days: ${signed(total)} words, on ${written} ${written === 1 ? "day" : "days"}`
    : "Nothing saved in the last 30 days yet";
  return (
    <section className={styles.card} aria-label="Your writing">
      <div className={styles.cardHead}>
        <h2 className={styles.label}>Your writing</h2>
        <Link to={sectionPath(storyId, "lorebook", "identity")} className={styles.headLink}>
          {w.word_target ? "Target" : "Set a target"}
        </Link>
      </div>
      <p className={own.today}>
        <span className={own.figure}>{signed(w.today_words)}</span> today
        {daily &&
          ` · ${Math.max(0, w.today_everywhere).toLocaleString()} of ${daily.toLocaleString()} across your stories`}
        {stale && <span className={own.stale}> · last known</span>}
      </p>
      {pace && (
        <p className={own.pace}>
          {pace}
          {w.per_day !== null && <span className={own.rule}>{w.per_day_rule}</span>}
        </p>
      )}
      <div className={own.days} role="img" aria-label={summary} onMouseLeave={() => setPointed(null)}>
        {w.days.map((d) => (
          <span
            key={d.day}
            className={own.day}
            data-cut={d.words < 0 || undefined}
            data-today={d.day === w.today || undefined}
            style={{ height: d.words ? `${Math.max(6, (Math.abs(d.words) / max) * 100)}%` : 0 }}
            onMouseEnter={() => setPointed(d.day)}
            title={`${formatDay(d.day)}: ${signed(d.words)}`}
          />
        ))}
      </div>
      <p className={styles.barsCaption}>
        {shown ? (
          <>
            <span className={styles.barsName}>{formatDay(shown.day)}</span>
            {" · "}
            {shown.words ? `${signed(shown.words)} words` : "no writing saved"}
          </>
        ) : (
          summary
        )}
      </p>
    </section>
  );
}
