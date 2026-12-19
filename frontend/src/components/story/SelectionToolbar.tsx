import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Bold,
  CircleHelp,
  Diamond,
  Orbit,
  Feather,
  Italic,
  ListTodo,
  MessageSquare,
  Quote,
  Strikethrough,
  Triangle,
} from "lucide-react";
import { SHORTCUTS, formatCombo } from "../../lib/keyboard/shortcuts";
import { formatTitle, type FormatMark } from "../editor/formatMarks";
import type { NoteKind } from "../../types/notes";
import { offerTip } from "../../stores/tipStore";
import styles from "./SelectionToolbar.module.css";

const MARK_ICONS = { bold: Bold, italic: Italic, strike: Strikethrough } as const;

interface Props {
  /** DOMRect of the current text selection, or null if nothing is selected */
  selectionRect: DOMRect | null;
  onOpenCoach: () => void;
  /** A note, question or to-do on the selected words (doc 15). */
  onAddNote: (kind: NoteKind) => void;
  onAttributeDialogue?: () => void;
  /** The selected words as a clue toward (or away from) a twist's truth (doc 18 C6). */
  onPlantClue?: () => void;
  /** This scene as where a twist is revealed. */
  onRevealTwist?: () => void;
  onAnalyzeShowTell?: () => void;
  onAnalyzeAudience?: () => void;
  onClicheCoach?: () => void;
  /** Writer mode renders no AI entries at all. */
  showAI?: boolean;
  /** The marks to offer first (formatMarksFor): none in a script or with the toolbar turned off. */
  formats?: FormatMark[];
  /** Whether the selection already has the mark, shown as pressed. */
  isFormatActive?: (mark: FormatMark["mark"]) => boolean;
  onFormat?: (mark: FormatMark["mark"]) => void;
}

export default function SelectionToolbar({
  selectionRect,
  onOpenCoach,
  onAddNote,
  onAttributeDialogue,
  onPlantClue,
  onRevealTwist,
  onAnalyzeShowTell,
  onAnalyzeAudience,
  onClicheCoach,
  showAI = true,
  formats = [],
  isFormatActive,
  onFormat,
}: Props) {
  const toolbarRef = useRef<HTMLDivElement>(null);

  // Keep toolbar position in sync with selectionRect
  useEffect(() => {
    const el = toolbarRef.current;
    if (!el || !selectionRect) return;

    const OFFSET = 8;
    const toolbarWidth = el.offsetWidth || 170;
    const toolbarHeight = el.offsetHeight || 36;

    let top = selectionRect.top + window.scrollY - toolbarHeight - OFFSET;
    let left = selectionRect.left + window.scrollX + selectionRect.width / 2 - toolbarWidth / 2;

    // Clamp to viewport
    left = Math.max(8, Math.min(left, window.innerWidth - toolbarWidth - 8));
    if (top < 8) {
      // Flip below if not enough space above
      top = selectionRect.bottom + window.scrollY + OFFSET;
    }

    el.style.top = `${top}px`;
    el.style.left = `${left}px`;
  }, [selectionRect]);

  if (!selectionRect) return null;

  return createPortal(
    <div ref={toolbarRef} className={styles.toolbar} role="toolbar" aria-label="Text actions">
      {formats.length > 0 && onFormat && (
        <>
          {formats.map((m) => {
            const Icon = MARK_ICONS[m.mark];
            return (
              <button
                key={m.mark}
                type="button"
                className={`${styles.btn} ${styles.markBtn}`}
                aria-label={m.label}
                aria-pressed={isFormatActive?.(m.mark) ?? false}
                title={formatTitle(m)}
                // A press keeps the caret and the selection in the prose: the button never takes focus.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onFormat(m.mark)}
              >
                <Icon size={14} />
              </button>
            );
          })}
          <div className={styles.divider} />
        </>
      )}
      {showAI && (
        <>
          <button
            className={`${styles.btn} ${styles.coachBtn}`}
            onClick={onOpenCoach}
            title="Writing Coach: feedback and alternative directions"
          >
            <Feather size={12} />
            Writing Coach
          </button>
          <div className={styles.divider} />
        </>
      )}
      <button
        className={styles.btn}
        onClick={() => {
          onAddNote("note");
          offerTip("note");
        }}
        title={`Add a note (${formatCombo(SHORTCUTS.inlineNote.combo)})`}
      >
        <MessageSquare size={12} />
        Note
      </button>
      <button className={styles.btn} onClick={() => onAddNote("question")} title="Something undecided here">
        <CircleHelp size={12} />
        Question
      </button>
      <button
        className={styles.btn}
        onClick={() => {
          onAddNote("todo");
          offerTip("todo");
        }}
        title="Something to do here"
      >
        <ListTodo size={12} />
        To-do
      </button>
      {onPlantClue && onRevealTwist && (
        <>
          <div className={styles.divider} />
          <button className={styles.btn} onClick={onPlantClue} title="These words as a clue for a twist">
            <Triangle size={12} />
            Plant a clue for…
          </button>
          <button
            className={styles.btn}
            onClick={onRevealTwist}
            title="Mark this scene as where a twist is revealed"
          >
            <Diamond size={12} />
            Reveal a twist here…
          </button>
        </>
      )}
      {showAI && onAnalyzeShowTell && (
        <>
          <div className={styles.divider} />
          <button className={styles.btn} onClick={onAnalyzeShowTell} title="Show Don't Tell analysis">
            <Orbit size={12} />
            Show/Tell
          </button>
        </>
      )}
      {showAI && onAnalyzeAudience && (
        <>
          <div className={styles.divider} />
          <button className={styles.btn} onClick={onAnalyzeAudience} title="Check target audience fit">
            <Orbit size={12} />
            Audience
          </button>
        </>
      )}
      {onAttributeDialogue && (
        <>
          <div className={styles.divider} />
          <button
            className={styles.btn}
            onClick={onAttributeDialogue}
            title={`Attribute dialogue to a character (${formatCombo(SHORTCUTS.attributeDialogue.combo)})`}
          >
            <Quote size={12} />
            Attribute
          </button>
        </>
      )}
      {showAI && onClicheCoach && (
        <>
          <div className={styles.divider} />
          <button
            className={styles.btn}
            onClick={onClicheCoach}
            title="Cliché Coach: discuss and address clichés in this passage"
          >
            <Feather size={12} />
            Cliche
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
