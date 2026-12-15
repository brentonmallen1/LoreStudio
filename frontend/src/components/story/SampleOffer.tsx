import { useExampleStories } from "../../hooks/useExampleStories";
import { sampleParts, samplesToOffer } from "../../lib/samples";
import type { StoryFormat } from "../../types";
import styles from "./CreateStoryDialog.module.css";

/**
 * In the New story dialog, under the format: a sample written the same way, to see one filled
 * in before starting your own. Shown only while one is not in the library; loading it closes
 * the dialog, so the sample can be opened from the Dashboard.
 */
export default function SampleOffer({ format, onLoaded }: { format: StoryFormat; onLoaded: () => void }) {
  const { samples, loading, add } = useExampleStories();
  const sample = samplesToOffer(samples, format)[0];
  if (!sample) return null;
  const [kind, name] = sampleParts(sample.title);

  return (
    <p className={styles.questionHint}>
      Want to see one filled in first?{" "}
      <button
        type="button"
        className={styles.linkBtn}
        disabled={loading !== null}
        onClick={async () => {
          await add(sample.title);
          onLoaded();
        }}
      >
        {loading ? "Loading…" : `Load the sample ${kind.toLowerCase()}, “${name}”`}
      </button>
    </p>
  );
}
