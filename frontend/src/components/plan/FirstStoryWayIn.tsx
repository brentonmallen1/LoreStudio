import { useState } from "react";
import { Link } from "react-router-dom";
import { Footprints } from "lucide-react";
import { guideQuiet, guideStatus, offersFirstStory, quietGuide } from "../../lib/firstStory/progress";
import { formatOf } from "../../lib/storyFormat";
import { useSeriesStore } from "../../stores/seriesStore";
import { useStoryStore } from "../../stores/storyStore";
import styles from "./Plan.module.css";

/**
 * The First story guide's way in, at the top of Plan with questions (places audit, idea 5): the
 * two guided flows overlap, so the guide is reached from here instead of a logo-menu row. It
 * stands out in a tone box while the guide is unfinished, with how far it has got, and is one
 * quiet line once it is done, or once "Not now" says so (remembered in this browser, for every
 * story). A script or a later book in a series, which the guide is not written for (and a new
 * story's dialog does not offer it to), only ever gets the quiet line.
 */
export default function FirstStoryWayIn({ storyId }: { storyId: string }) {
  const status = guideStatus(storyId);
  const [quietChosen, setQuiet] = useState(guideQuiet);
  const format = formatOf(useStoryStore((s) => s.activeStory));
  const laterBook = useSeriesStore((s) => s.storyId === storyId && (s.position ?? 0) > 0);
  const quiet = quietChosen || !offersFirstStory(format, laterBook);
  const to = `/stories/${storyId}/first-story`;
  if (status === "Done")
    return (
      <p className={styles.guideDone}>
        First story guide · Done · <Link to={to}>Open it again</Link>
      </p>
    );
  const started = status !== "Not started";
  if (quiet)
    return (
      <p className={styles.guideDone}>
        First story guide ·{" "}
        {started ? (
          <>
            {status} · <Link to={to}>Go on with it</Link>
          </>
        ) : (
          <Link to={to}>Start it</Link>
        )}
      </p>
    );
  return (
    <section className={styles.guideWayIn} aria-labelledby="first-story-way-in">
      <Footprints size={18} className={styles.guideIcon} aria-hidden />
      <div className={styles.guideText}>
        <h2 id="first-story-way-in" className={styles.guideTitle}>
          New to this? Start the First story guide
        </h2>
        <p className={styles.guideWhat}>
          Seven guided steps from an idea to a first scene.{" "}
          <span className={styles.guideStatus}>{status}</span>
        </p>
      </div>
      <Link to={to} className={styles.guideGo}>
        {started ? "Go on with the guide" : "Start the guide"}
      </Link>
      <button
        type="button"
        className={styles.quietBtn}
        onClick={() => {
          quietGuide();
          setQuiet(true);
        }}
      >
        Not now
      </button>
    </section>
  );
}
