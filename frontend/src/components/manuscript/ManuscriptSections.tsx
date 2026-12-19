import { createElement, type HTMLAttributes, type ReactNode } from "react";
import type { ManuscriptSection } from "../../types";
import InPlaceScene, { type ClickPoint } from "./InPlaceScene";
import styles from "./ManuscriptView.module.css";

/** The one scene being written in place, and where the click that opened it landed. */
export interface Editing {
  id: string;
  at?: ClickPoint;
}

interface Props {
  sections: ManuscriptSection[];
  /** Called when the user clicks a scene title: omit for read-only mode. */
  onNavigate?: (id: string) => void;
  editing: Editing | null;
  onEdit: (next: Editing | null) => void;
  cornerHost: HTMLElement | null;
}

/** An act, chapter or scene title at its depth, h1 to h5. */
function heading(level: number, props: HTMLAttributes<HTMLHeadingElement>, text: string) {
  return createElement(`h${Math.min(Math.max(level, 1), 5)}`, props, text);
}

function SceneSection({
  section,
  onNavigate,
  editing,
  onEdit,
  cornerHost,
}: Omit<Props, "sections"> & {
  section: ManuscriptSection;
}) {
  const isEditing = editing?.id === section.id;
  // A click in the text writes there, unless it ended a selection made to copy.
  const writeHere = (e: React.MouseEvent) => {
    if (window.getSelection()?.isCollapsed === false) return;
    onEdit({ id: section.id, at: { x: e.clientX, y: e.clientY } });
  };

  return (
    <div className={styles.sceneBlock}>
      {section.heading &&
        section.heading !== "Untitled" &&
        heading(
          section.level,
          {
            className: `${styles.sceneTitle} ${onNavigate ? styles.sceneTitleClickable : ""}`,
            onClick: onNavigate ? () => onNavigate(section.id) : undefined,
            title: onNavigate ? "Click to open in editor" : undefined,
          },
          section.heading,
        )}
      {isEditing ? (
        <InPlaceScene
          sceneId={section.id}
          title={section.heading}
          html={section.content ?? ""}
          at={editing.at}
          cornerHost={cornerHost}
          onLeave={() => onEdit(null)}
        />
      ) : section.content ? (
        <div
          className={`${styles.prose} ${styles.writable}`}
          onClick={writeHere}
          dangerouslySetInnerHTML={{ __html: section.content }}
        />
      ) : (
        <p className={`${styles.emptyScene} ${styles.writable}`} onClick={writeHere}>
          <em>No content yet.</em>
        </p>
      )}
      <div className={styles.sceneMeta}>
        <span className={`${styles.statusBadge} ${styles[`status_${section.status}`]}`}>
          {section.status}
        </span>
        <span className={styles.wordCount}>{section.word_count.toLocaleString()} words</span>
        {isEditing ? (
          <button type="button" className={styles.doneEditing} onClick={() => onEdit(null)}>
            Done
          </button>
        ) : (
          <button
            type="button"
            className={styles.editHere}
            onClick={() => onEdit({ id: section.id })}
            title="Write in this scene without leaving the page"
          >
            Edit here
          </button>
        )}
      </div>
    </div>
  );
}

/** The book in reading order: act and chapter headings, and scenes with breaks between. */
export default function ManuscriptSections({ sections, ...rest }: Props) {
  const elements: ReactNode[] = [];
  let prevWasLeaf = false;

  for (const s of sections) {
    if (s.is_leaf) {
      if (prevWasLeaf) {
        elements.push(
          <div key={`break-${s.id}`} className={styles.sceneBreak}>
            * * *
          </div>,
        );
      }
      elements.push(<SceneSection key={s.id} section={s} {...rest} />);
      prevWasLeaf = true;
    } else {
      elements.push(
        heading(
          s.level,
          { key: s.id, className: styles.structureHeading } as HTMLAttributes<HTMLHeadingElement>,
          s.heading,
        ),
      );
      prevWasLeaf = false;
    }
  }

  return <>{elements}</>;
}
