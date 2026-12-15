import { useEffect, useState } from "react";
import { History } from "lucide-react";
import Modal from "../../common/Modal";
import ProseCompare from "../compare/ProseCompare";
import { placesDiffering } from "../../../lib/takes/diff";
import { sceneHistoryApi, type SceneVersion } from "../../../api/sceneHistory";
import { parseServerDate } from "../../../lib/serverDate";
import { announceScenesRewritten } from "../../../lib/sceneEvents";
import { liveScene } from "../../../lib/undo/sceneHistory";
import { formatCombo, SHORTCUTS } from "../../../lib/keyboard/shortcuts";
import { toast } from "../../../stores/toastStore";
import styles from "./SceneHistoryDialog.module.css";

const when = (iso: string) =>
  parseServerDate(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const words = (n: number) => `${n.toLocaleString()} ${n === 1 ? "word" : "words"}`;

/**
 * The scene's history (every save is kept): one version a sitting, the earliest known text
 * too. The chosen version beside the scene as it is now; "Put this version back" makes it the
 * scene's text as one change ⌘Z can take back.
 */
export default function SceneHistoryDialog({
  nodeId,
  current,
  onClose,
}: {
  nodeId: string;
  /** The scene's prose as the editor holds it now. */
  current: string;
  onClose: () => void;
}) {
  const [versions, setVersions] = useState<SceneVersion[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [content, setContent] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    sceneHistoryApi
      .list(nodeId)
      .then((all) => {
        setVersions(all);
        setChosen(all.find((v) => !v.current)?.id ?? null);
      })
      .catch(() => setVersions([]));
  }, [nodeId]);

  useEffect(() => {
    if (!chosen) return;
    let live = true;
    sceneHistoryApi
      .read(nodeId, chosen)
      .then((v) => live && setContent(v.content))
      .catch(() => live && setContent(null));
    return () => {
      live = false;
    };
  }, [nodeId, chosen]);

  const version = versions?.find((v) => v.id === chosen);
  const same = content !== null && placesDiffering(content, current) === 0;

  async function putBack() {
    if (!chosen) return;
    setRestoring(true);
    try {
      // What is typed but not saved goes first, so the change ⌘Z takes back is this one alone.
      await liveScene()?.flush();
      await sceneHistoryApi.restore(nodeId, chosen);
      announceScenesRewritten([nodeId]);
      toast.success(`The earlier version is back. ${formatCombo(SHORTCUTS.undo.combo)} takes it back.`);
      onClose();
    } catch {
      toast.error("The version could not be put back.");
    } finally {
      setRestoring(false);
    }
  }

  return (
    <Modal isOpen onClose={onClose} title="History of this scene" icon={<History size={16} />} size="xl">
      {versions === null ? null : versions.filter((v) => !v.current).length === 0 ? (
        <p className={styles.none}>
          No earlier versions yet. Each sitting you write in this scene is kept here, going back as far as the
          story's change history does.
        </p>
      ) : (
        <div className={styles.layout}>
          <ul className={styles.list} aria-label="Versions">
            {versions.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  className={styles.version}
                  aria-pressed={v.id === chosen}
                  disabled={v.current}
                  onClick={() => setChosen(v.id)}
                >
                  <span className={styles.when}>{when(v.at)}</span>
                  <span className={styles.meta}>
                    {words(v.words)}
                    {v.label ? ` · ${v.label}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <section className={styles.compare} aria-label="This version beside the scene now">
            {content !== null && version && (
              <>
                <div className={styles.head}>
                  <span />
                  <button
                    type="button"
                    className={styles.putBack}
                    onClick={() => void putBack()}
                    disabled={restoring || same}
                  >
                    {restoring ? "Putting it back…" : "Put this version back"}
                  </button>
                </div>
                <ProseCompare
                  a={content}
                  b={current}
                  aTitle={`${when(version.at)} · ${words(version.words)}`}
                  bTitle="Now"
                  aOnly="only in this version"
                  bOnly="only now"
                />
              </>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
