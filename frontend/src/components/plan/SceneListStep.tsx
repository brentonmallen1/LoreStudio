import { useState } from "react";
import { Link } from "react-router-dom";
import { sceneLeaves } from "../../lib/planning/methods";
import { isBlank, shapeOf } from "../../lib/outline/tree";
import { useStoryStore } from "../../stores/storyStore";
import type { StructureNode } from "../../types";
import OutlineEmpty from "../outliner/OutlineEmpty";
import OutlineList from "../outliner/OutlineList";
import styles from "./Plan.module.css";

/**
 * The scene list: the Outline's own list, so in this step a scene's title and line of what
 * happens are edited as they are in the Outline (the beat step still edits them in its own
 * rows). Every line is a real scene in the structure tree, marked planned
 * until it has prose, so the plan becomes the book. An empty story starts with the Outline's
 * first line, as the Outline does.
 */
export default function SceneListStep({ storyId }: { storyId: string }) {
  const structure = useStoryStore((s) => s.structure);
  const template = useStoryStore((s) => s.activeTemplate);
  const [started, setStarted] = useState<string | null>(null);
  const blank = !started && isBlank(structure, shapeOf(template));
  const scenes = sceneLeaves(structure, template);
  return (
    <div className={styles.stepBody}>
      {blank ? (
        <OutlineEmpty storyId={storyId} style="plan" inPlan onStarted={setStarted} />
      ) : (
        <OutlineList key={started ?? "list"} storyId={storyId} startAfter={started} />
      )}
      {!blank && scenes.length > 0 && <InOutline storyId={storyId} scenes={scenes} />}
    </div>
  );
}

/** These lines are the Outline (doc 29 D4): it says so, with the way to its Cards and tray. */
function InOutline({ storyId, scenes }: { storyId: string; scenes: StructureNode[] }) {
  const planned = scenes.filter((s) => !s.word_count).length;
  const written = scenes.length - planned;
  const counts = [
    planned ? `${planned} planned scene${planned === 1 ? "" : "s"}, no words yet` : "",
    written ? `${written} with words` : "",
  ].filter(Boolean);
  return (
    <div className={styles.inOutline} role="note">
      <span className={styles.inOutlineTitle}>This list is your Outline</span>
      <span className={styles.inOutlineCount}>{counts.join(" · ")}</span>
      <Link to={`/stories/${storyId}/outline`}>Open the Outline</Link>
    </div>
  );
}
