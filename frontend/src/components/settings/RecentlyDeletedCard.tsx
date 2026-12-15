import { useEffect, useState } from "react";
import { api } from "../../api/client";
import { parseServerDate } from "../../lib/serverDate";
import { useStoryStore } from "../../stores/storyStore";
import { toast } from "../../stores/toastStore";
import type { DeletedStory } from "../../types";
import styles from "../../pages/Settings.module.css";

/** Settings › Versions and backups: stories deleted in the last 30 days, each brought back as it was. */
export default function RecentlyDeletedCard() {
  const [deleted, setDeleted] = useState<DeletedStory[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    api
      .listDeletedStories()
      .then(setDeleted)
      .catch(() => setDeleted([]));
  }, []);

  async function bringBack(story: DeletedStory) {
    setBusy(story.story_id);
    try {
      await api.restoreDeletedStory(story.story_id);
      setDeleted((all) => (all ?? []).filter((d) => d.story_id !== story.story_id));
      useStoryStore.getState().setStories(await api.listStories());
      toast.success(`“${story.title}” is back in your library.`);
    } catch {
      toast.error(`“${story.title}” could not be brought back.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.settingGroupLabel}>Recently deleted</h3>
      <p className={styles.sectionHint}>
        A deleted story is kept for 30 days, then let go. Bringing one back restores it as it was when
        deleted; a book of a series comes back on its own, outside the series.
      </p>
      {deleted === null ? null : deleted.length === 0 ? (
        <p className={styles.hint}>Nothing deleted in the last 30 days.</p>
      ) : (
        <div className={styles.backupForm}>
          {deleted.map((story) => (
            <div key={story.story_id} className={styles.fieldRow}>
              <span className={styles.label}>{story.title}</span>
              <span>
                Deleted {parseServerDate(story.deleted_at).toLocaleDateString()} ·{" "}
                {story.word_count.toLocaleString()} words · kept until{" "}
                {parseServerDate(story.kept_until).toLocaleDateString()}
              </span>
              <button
                className={styles.saveBtn}
                onClick={() => void bringBack(story)}
                disabled={busy === story.story_id}
              >
                {busy === story.story_id ? "Bringing back…" : "Bring it back"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
