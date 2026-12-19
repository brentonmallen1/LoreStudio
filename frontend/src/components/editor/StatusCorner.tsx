import { useEffect, useRef, useState, type ReactNode } from "react";
import type { StructureNode } from "../../types";
import { useHostFocusExit } from "../../lib/focusExit";
import { useStoryStore } from "../../stores/storyStore";
import { useUIStore } from "../../stores/uiStore";
import FocusExit from "../layout/FocusExit";
import KeysCard from "./script/KeysCard";
import TypeHere from "../typing/TypeHere";
import TipLine from "../typing/TipLine";
import type { HelperContext } from "../../lib/typing/helpers";
import SprintTimer from "../story/SprintTimer";
import type { AutosaveState } from "./useSceneAutosave";
import { goalFor, ledFor, statusFigures } from "./statusFigures";
import ConflictCompareDialog from "./ConflictCompareDialog";
import { useTodayWords, type TodayWords } from "./useTodayWords";
import { Goals, SceneTarget, TodayRow } from "./GoalFigures";
import { eighths, elementLabel, formatEighths, type ScriptElement } from "../../lib/script/syntax";
import { useStoryFormat } from "../../lib/storyFormat";
import styles from "./StatusCorner.module.css";

interface Props {
  node: StructureNode;
  autosave: AutosaveState;
  wordCount: number;
  /** In a script (doc 25): the element the cursor is in, and the scene's length in lines. */
  script?: { element: ScriptElement; lines: number } | null;
  /** Where the cursor is, for what you can type there (doc 26, P3). */
  contexts?: HelperContext[];
}

/**
 * The bottom right of the page (doc 24 D6): a save light (green saved, yellow unsaved or
 * saving, red offline or a conflict) and the scene's words. A click opens the figures for
 * the scene, its chapter, the book and today, and the goal; a conflict opens it by itself
 * with Keep mine and Take theirs. A running sprint shows beside it, and in focus mode so
 * does the way out, which GlobalLayout then leaves to it. At the card's foot, what you can type
 * where the cursor is (doc 26, P3); above the corner, a tip at a pause (P4).
 */
export default function StatusCorner({ node, autosave, wordCount, script, contexts = ["anywhere"] }: Props) {
  const { saveState, conflict } = autosave;
  const [open, setOpen] = useState(false);
  const [comparing, setComparing] = useState(false);
  // A conflict opens the popover; closing it hides that conflict, not the next one.
  const [dismissed, setDismissed] = useState<AutosaveState["conflict"]>(null);
  const shown = open || (saveState === "conflict" && !!conflict && dismissed !== conflict);
  const wrap = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const structure = useStoryStore((s) => s.structure);
  const activeTemplate = useStoryStore((s) => s.activeTemplate);
  const intended = useStoryStore((s) => s.activeStory?.intended_length);
  const focused = useUIStore((s) => s.viewState === "focus");
  const sprintActive = useUIStore((s) => s.sprintActive);
  const today = useTodayWords(node.story_id, node.word_count ?? 0);
  useHostFocusExit();

  const { led, label } = ledFor(saveState, !!conflict?.take, autosave.refusal);

  function close() {
    setOpen(false);
    setDismissed(conflict);
    trigger.current?.focus();
  }

  useEffect(() => {
    if (!shown) return;
    function onDown(e: MouseEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) {
        setOpen(false);
        setDismissed(conflict);
      }
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [shown, conflict]);

  const format = useStoryFormat();
  const words = wordCount.toLocaleString();
  // A script shows where the cursor is and how long the scene runs; the words are a click away.
  const length = script ? formatEighths(eighths(script.lines)) || "no pages yet" : "";
  // A scene's own target sits beside its count: "820 of 1,500 words".
  const aim = node.target_words ? ` of ${node.target_words.toLocaleString()}` : "";
  const chipText = script ? `${elementLabel(script.element, format)} · ${length}` : `${words}${aim} words`;
  return (
    <div
      className={styles.corner}
      ref={wrap}
      onKeyDown={(e) => {
        if (e.key === "Escape" && shown) {
          e.stopPropagation();
          close();
        }
      }}
    >
      <TipLine hidden={shown} />
      {sprintActive && <SprintTimer currentWordCount={wordCount} />}
      {focused && <FocusExit inline />}
      <button
        ref={trigger}
        type="button"
        className={`${styles.chip} ${shown ? styles.chipOpen : ""}`}
        title={label}
        aria-label={`${label}. ${chipText} in this scene. Show the figures`}
        aria-haspopup="dialog"
        aria-expanded={shown}
        onClick={() => (shown ? close() : setOpen(true))}
      >
        <span className={`${styles.led} ${styles[led]}`} aria-hidden />
        <span className={styles.words}>{chipText}</span>
      </button>
      {shown && (
        <Figures
          node={node}
          autosave={autosave}
          label={label}
          led={led}
          wordCount={wordCount}
          structure={structure}
          levelName={activeTemplate?.levels}
          goal={goalFor(intended)}
          today={today}
          prose={!script}
          keys={script ? <KeysCard element={script.element} format={format} /> : null}
          typing={<TypeHere format={format} contexts={contexts} />}
          onCompare={() => setComparing(true)}
        />
      )}
      {comparing && autosave.conflict && (
        <ConflictCompareDialog autosave={autosave} onClose={() => setComparing(false)} />
      )}
      <span className={styles.srOnly} role="status">
        {saveState === "offline" || saveState === "conflict" ? label : ""}
      </span>
    </div>
  );
}

function Figures({
  node,
  autosave,
  label,
  led,
  wordCount,
  structure,
  levelName,
  goal,
  today,
  prose,
  keys,
  typing,
  onCompare,
}: {
  node: StructureNode;
  autosave: AutosaveState;
  label: string;
  led: string;
  wordCount: number;
  structure: StructureNode[];
  levelName: { name: string }[] | undefined;
  goal: number | null;
  today: TodayWords;
  /** Prose has a scene target; a script is measured in pages. */
  prose: boolean;
  /** In a script, the keys from the line being written (doc 25, P3½). */
  keys: ReactNode;
  /** What you can type where the cursor is (doc 26, P3). */
  typing: ReactNode;
  /** A conflict: see the two copies side by side before choosing. */
  onCompare: () => void;
}) {
  const f = statusFigures(structure, node.id, wordCount);
  const parentKind = f.parent ? (levelName?.[f.parent.node.level]?.name ?? f.parent.node.level_type) : "";
  return (
    <div className={styles.pop} role="dialog" aria-label="Words and saving">
      {keys}
      <div className={styles.saveLine}>
        <span className={`${styles.led} ${styles[led]}`} aria-hidden />
        <span>{label}</span>
      </div>
      {autosave.saveState === "conflict" && (
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.primary}
            onClick={autosave.keepMine}
            title="Overwrite the saved copy with the text in this editor"
          >
            Keep mine
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={autosave.takeTheirs}
            title="Load the other version and drop these edits"
          >
            Take theirs
          </button>
          <button
            type="button"
            className={styles.secondary}
            onClick={onCompare}
            title="See your text beside the saved copy before choosing"
          >
            Compare first
          </button>
        </div>
      )}
      <dl className={styles.grid}>
        <dt>This scene</dt>
        <dd>{f.scene.toLocaleString()}</dd>
        {f.parent && (
          <>
            <dt className={styles.ellipsis} title={f.parent.node.title}>
              This {parentKind.toLowerCase()}
            </dt>
            <dd>{f.parent.words.toLocaleString()}</dd>
          </>
        )}
        <dt>The book</dt>
        <dd>{f.book.toLocaleString()}</dd>
        {today.writing && <TodayRow today={today} />}
      </dl>
      {prose && <SceneTarget key={node.id} node={node} />}
      <Goals today={today} book={f.book} formGoal={goal} />
      {typing}
    </div>
  );
}
