import { useId, useState } from "react";
import { X } from "lucide-react";
import { momentsByPart, whereWords, type Moment } from "../../lib/patterns";
import type { StructureNode } from "../../types";
import { usePattern } from "./usePattern";
import styles from "./Pattern.module.css";

/**
 * Where the story stands against the pattern turned on (doc 29 D5): one line saying how many of
 * its moments have a scene, and a button for the moments themselves, so the Outline opens on the
 * story. Each moment names the scene that carries it, or says it is open, and opens a card: what
 * it is in plain words, roughly where it falls, and how to give it a scene.
 */
export default function PatternMoments({
  shown,
  onShown,
  onReveal,
}: {
  shown: boolean;
  onShown: (shown: boolean) => void;
  onReveal: (nodeId: string) => void;
}) {
  const { sheet, moments, scenes, carry } = usePattern();
  const [chosen, setChosen] = useState<string | null>(null);
  const box = useId();
  if (!sheet) return null;
  const open = moments.find((m) => m.beat.id === chosen) ?? null;
  const carried = moments.filter((m) => m.carriers.length).length;

  return (
    <section className={styles.pattern} aria-label={`${sheet.name}: where your story stands`}>
      <div className={styles.bar}>
        <h2 className={styles.barTitle}>{sheet.name}</h2>
        <span className={styles.barCount}>
          {moments.length
            ? `${carried} of ${moments.length} moments have a scene`
            : "No moments in this pattern yet"}
        </span>
        {moments.length > 0 && (
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={shown}
            aria-controls={shown ? box : undefined}
            onClick={() => onShown(!shown)}
          >
            {shown ? "Hide moments" : "Show moments"}
          </button>
        )}
      </div>
      {shown && moments.length > 0 && (
        <div id={box} className={styles.moments}>
          <div className={styles.parts}>
            {momentsByPart(moments).map(({ part, moments: inPart }) => (
              <div key={part}>
                <h3 className={styles.partName}>{part}</h3>
                <ul className={styles.partList}>
                  {inPart.map(({ beat, carriers }) => {
                    const by = carriers.map((n) => n.title || "Untitled").join(", ");
                    return (
                      <li key={beat.id}>
                        <button
                          type="button"
                          className={styles.moment}
                          data-carried={by ? "" : undefined}
                          aria-pressed={beat.id === chosen}
                          aria-label={`${beat.name}: ${by || "open, no scene carries it yet"}`}
                          onClick={() => setChosen(beat.id === chosen ? null : beat.id)}
                        >
                          <span>{beat.name}</span>
                          <span className={styles.by} title={by || undefined}>
                            {by || "open"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
          {open && (
            <MomentCard
              key={open.beat.id}
              moment={open}
              scenes={scenes}
              onClose={() => setChosen(null)}
              onReveal={onReveal}
              onCarry={carry}
            />
          )}
          <p className={styles.notMistakes}>
            Open moments aren't mistakes. A pattern is a map of what often works, not a rule.
          </p>
        </div>
      )}
    </section>
  );
}

/** One moment: what it is, roughly where it falls, and the scene that carries it here. */
function MomentCard({
  moment,
  scenes,
  onClose,
  onReveal,
  onCarry,
}: {
  moment: Moment;
  scenes: StructureNode[];
  onClose: () => void;
  onReveal: (nodeId: string) => void;
  onCarry: (nodeId: string, beatId: string | null) => Promise<void>;
}) {
  const { beat, carriers } = moment;
  const [giving, setGiving] = useState(false);
  const [pick, setPick] = useState("");
  return (
    <section className={styles.card} aria-label={beat.name}>
      <button type="button" className={styles.close} onClick={onClose} aria-label={`Close ${beat.name}`}>
        <X size={14} aria-hidden />
      </button>
      <span className={styles.where}>{whereWords(beat.position_pct)}</span>
      <h3 className={styles.cardTitle}>{beat.name}</h3>
      {beat.description && <p className={styles.cardWhat}>{beat.description}</p>}
      <div className={styles.inStory}>
        <span className={styles.inStoryLabel}>In your story</span>
        {carriers.length ? (
          carriers.map((node) => (
            <div key={node.id} className={styles.carrier}>
              <span>
                <strong>{node.title || "Untitled"}</strong>, scene {scenes.indexOf(node) + 1} of{" "}
                {scenes.length}
                {node.synopsis ? `: ${node.synopsis}` : ""}
              </span>
              <span className={styles.cardButtons}>
                <button type="button" className={styles.btn} onClick={() => onReveal(node.id)}>
                  Open in the Outline
                </button>
                <button type="button" className={styles.btn} onClick={() => void onCarry(node.id, null)}>
                  Not this one
                </button>
              </span>
            </div>
          ))
        ) : (
          <span className={styles.nothing}>
            Nothing carries it yet. That's fine: not every story needs it.
          </span>
        )}
      </div>
      {giving ? (
        <div className={styles.give}>
          <label className={styles.giveLabel}>
            Which scene carries it?
            <select
              autoFocus
              className={styles.select}
              value={pick}
              onChange={(e) => setPick(e.target.value)}
            >
              <option value="">Choose a scene…</option>
              {scenes.map((s, i) => (
                <option key={s.id} value={s.id}>
                  {i + 1}. {s.title || "Untitled"}
                </option>
              ))}
            </select>
          </label>
          <span className={styles.cardButtons}>
            <button
              type="button"
              className={styles.btn}
              disabled={!pick}
              onClick={() => {
                void onCarry(pick, beat.id);
                setGiving(false);
                setPick("");
              }}
            >
              Give it to this scene
            </button>
            <button type="button" className={styles.btn} onClick={() => setGiving(false)}>
              Cancel
            </button>
          </span>
        </div>
      ) : (
        <button type="button" className={styles.btn} onClick={() => setGiving(true)}>
          {carriers.length ? "Give it to another scene…" : "Give it to a scene…"}
        </button>
      )}
    </section>
  );
}
