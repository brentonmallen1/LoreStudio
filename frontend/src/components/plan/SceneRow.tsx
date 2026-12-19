import { useEffect, useLayoutEffect, useRef } from "react";
import { PenLine } from "lucide-react";
import { api } from "../../api/client";
import { useStoryStore } from "../../stores/storyStore";
import type { StructureNode } from "../../types";
import { useAutosaveField } from "./useAutosaveField";
import styles from "./Plan.module.css";

export interface RowProps {
  scene: StructureNode;
  number: number;
  autoFocus: boolean;
  /** A new scene's title is selected once, so typing replaces "Scene 4". */
  onFocused: () => void;
  onOpen: () => void;
  onEnterAtEnd?: () => void;
}

/**
 * A scene's title and line of what happens, typed in place, on a classic pattern's moment step
 * (BeatStep). The Scene list step shows the Outline itself instead.
 */
export function SceneRow({ scene, number, autoFocus, onFocused, onOpen, onEnterAtEnd }: RowProps) {
  const patchNode = useStoryStore((s) => s.patchNode);
  const save = (field: "title" | "synopsis") => async (value: string) => {
    const updated = await api.updateNode(scene.id, { [field]: value });
    patchNode(scene.id, { [field]: updated[field], updated_at: updated.updated_at });
  };
  const title = useAutosaveField(scene.title, save("title"));
  const synopsis = useAutosaveField(scene.synopsis ?? "", save("synopsis"));
  // The row mounts while the store updates, before the list knows it is the new one, so
  // focus follows the flag rather than autoFocus (which only acts at mount).
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!autoFocus || !titleRef.current) return;
    titleRef.current.focus();
    titleRef.current.select();
    onFocused();
  }, [autoFocus, onFocused]);
  // One line when empty, as tall as its text otherwise, without a scrollbar.
  const synopsisRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = synopsisRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [synopsis.value]);

  const state =
    scene.word_count > 0
      ? `${scene.word_count.toLocaleString()} words`
      : scene.status === "planned"
        ? "Planned"
        : "Empty";

  return (
    <div className={`${styles.sceneRow} ${scene.status === "planned" ? styles.scenePlanned : ""}`}>
      <span className={styles.sceneNum}>{number}</span>
      <div className={styles.sceneMain}>
        <input
          className={styles.sceneTitle}
          value={title.value}
          onChange={(e) => title.change(e.target.value)}
          onBlur={title.flush}
          ref={titleRef}
          aria-label={`Scene ${number} title`}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              (e.currentTarget.nextElementSibling as HTMLTextAreaElement | null)?.focus();
            }
          }}
        />
        <textarea
          ref={synopsisRef}
          className={styles.sceneSynopsis}
          value={synopsis.value}
          onChange={(e) => synopsis.change(e.target.value)}
          onBlur={synopsis.flush}
          rows={1}
          placeholder="What happens in this scene?"
          aria-label={`Scene ${number}: what happens`}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && onEnterAtEnd) {
              e.preventDefault();
              synopsis.flush();
              onEnterAtEnd();
            }
          }}
        />
      </div>
      <span className={styles.sceneState}>{state}</span>
      <button
        className={styles.iconBtn}
        onClick={onOpen}
        title="Write this scene"
        aria-label={`Write ${scene.title}`}
      >
        <PenLine size={14} />
      </button>
    </div>
  );
}
