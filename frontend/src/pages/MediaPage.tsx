import { parseServerDate } from "../lib/serverDate";
import { useState, useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { GitBranch, Trash2, Network } from "lucide-react";
import { api } from "../api/client";
import { sectionPath } from "../lib/routes";
import type { StoryAsset, Diagram, DiagramSummary } from "../types";
import MediaLibrary from "../components/media/MediaLibrary";
import DiagramEditor from "../components/media/DiagramEditor";
import ImageSheet from "../components/media/ImageSheet";
import styles from "./MediaPage.module.css";
import SharedWithSeries from "../components/series/SharedWithSeries";
import { useReloadOnUndo } from "../hooks/useUndoRedo";
import { onSharedDelete } from "../lib/series/shared";

type Tab = "media" | "diagrams";

/**
 * The Compendium's images and diagrams (Everything filtered to Images or Diagrams; doc 12 P1,
 * places audit idea 3), and an image's sheet or a diagram's editor when one is open. The
 * Compendium's header, filter and Add sit above the list. `onChanged` hears of every upload,
 * edit and delete of an image and every diagram deleted from the list, so the Compendium's All
 * and counts read again (a diagram renamed in its editor reaches them when the editor closes).
 */
export default function MediaPage({
  kind,
  onChanged,
}: {
  kind: "images" | "diagrams";
  onChanged: () => void;
}) {
  const { storyId, entryId } = useParams<{ storyId: string; entryId?: string }>();
  const navigate = useNavigate();
  const tab: Tab = kind === "diagrams" ? "diagrams" : "media";
  const [assets, setLoadedAssets] = useState<StoryAsset[] | null>(null);
  // Changes made here (not reads) go through this, and the Compendium hears of them.
  const setAssets = (next: StoryAsset[] | ((prev: StoryAsset[] | null) => StoryAsset[])) => {
    setLoadedAssets(next);
    onChanged();
  };
  const [diagrams, setDiagrams] = useState<DiagramSummary[]>([]);
  const [loadedDiagram, setLoadedDiagram] = useState<Diagram | null>(null);
  const activeDiagram = tab === "diagrams" && entryId && loadedDiagram?.id === entryId ? loadedDiagram : null;
  const setActiveDiagram = setLoadedDiagram;
  const [loadingDiagrams, setLoadingDiagrams] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    if (!storyId) return;
    api
      .listAssets(storyId)
      .then(setLoadedAssets)
      .catch(() => setLoadedAssets([]));
    loadDiagrams();
  }, [storyId]);

  // Undo reaches images and diagrams, and what a series shares (v1.5): read them again.
  useReloadOnUndo(["story_asset", "asset_attachment", "diagram", "series_element_member"], () => {
    if (!storyId) return;
    void api.listAssets(storyId).then(setLoadedAssets, () => {});
    void loadDiagrams();
  });

  async function loadDiagrams() {
    if (!storyId) return;
    setLoadingDiagrams(true);
    try {
      const list = await api.listDiagrams(storyId);
      setDiagrams(list);
    } finally {
      setLoadingDiagrams(false);
    }
  }

  // An image or a diagram has its own address (doc 13 P5): the index and links open it.
  function openDiagram(id: string) {
    if (storyId) navigate(sectionPath(storyId, "compendium", "diagrams", id));
  }
  const closeDiagram = () => storyId && navigate(sectionPath(storyId, "compendium", "diagrams"));
  useEffect(() => {
    if (tab === "diagrams" && entryId) api.getDiagram(entryId).then(setLoadedDiagram, () => closeDiagram());
  }, [tab, entryId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function deleteDiagram(id: string) {
    const said = onSharedDelete(id, diagrams.find((d) => d.id === id)?.title ?? "It");
    await api.deleteDiagram(id);
    said();
    setDiagrams((prev) => prev.filter((d) => d.id !== id));
    onChanged();
    if (activeDiagram?.id === id) closeDiagram();
    setConfirmDelete(null);
  }

  const asset = tab === "media" && entryId ? assets?.find((a) => a.id === entryId) : undefined;
  // An image that is not there (deleted, or another story's): back to the list.
  const gone = tab === "media" && !!entryId && assets !== null && !asset;
  useEffect(() => {
    if (gone && storyId) navigate(sectionPath(storyId, "compendium", "images"), { replace: true });
  }, [gone, storyId, navigate]);

  if (activeDiagram) {
    return (
      <div className={styles.page}>
        <div className={styles.diagramFullscreen}>
          <DiagramEditor
            diagram={activeDiagram}
            onSave={(updated) => {
              setActiveDiagram(updated);
              setDiagrams((prev) =>
                prev.map((d) =>
                  d.id === updated.id ? { ...d, title: updated.title, updated_at: updated.updated_at } : d,
                ),
              );
            }}
            onClose={closeDiagram}
          />
        </div>
      </div>
    );
  }

  if (asset && storyId) {
    return (
      <ImageSheet
        storyId={storyId}
        asset={asset}
        onChange={(next) => {
          setAssets((prev) =>
            next
              ? (prev ?? []).map((a) => (a.id === next.id ? next : a))
              : (prev ?? []).filter((a) => a.id !== asset.id),
          );
          // A deleted image's address has nothing left to show: back to the list.
          if (!next) navigate(sectionPath(storyId, "compendium", "images"), { replace: true });
        }}
      />
    );
  }

  // The entry the address names, until it loads: nothing, not the list under it.
  if (entryId) return null;

  return (
    <div className={styles.page}>
      <div className={styles.content}>
        {tab === "media" && storyId && (
          <MediaLibrary storyId={storyId} assets={assets ?? []} onAssetsChange={setAssets} />
        )}

        {tab === "diagrams" && (
          <div className={styles.diagramsView}>
            {loadingDiagrams ? (
              <p className={styles.hint}>Loading…</p>
            ) : diagrams.length === 0 ? (
              <div className={styles.emptyDiagrams}>
                <Network size={36} />
                <p>No diagrams yet</p>
                <p className={styles.hintSub}>Create mindmaps and flowcharts to plan your story</p>
              </div>
            ) : (
              <div className={styles.diagramGrid}>
                {diagrams.map((d) => (
                  <div key={d.id} className={styles.diagramCard}>
                    <button className={styles.diagramCardMain} onClick={() => openDiagram(d.id)}>
                      <div className={styles.diagramThumb}>
                        {d.diagram_type === "mindmap" ? <Network size={24} /> : <GitBranch size={24} />}
                      </div>
                      <div className={styles.diagramInfo}>
                        <span className={styles.diagramTitle}>{d.title}</span>
                        {d.description && <span className={styles.diagramDesc}>{d.description}</span>}
                        <span className={styles.diagramMeta}>
                          {d.diagram_type} · {parseServerDate(d.updated_at).toLocaleDateString()}
                        </span>
                      </div>
                    </button>
                    <div className={styles.diagramShared}>
                      <SharedWithSeries kind="diagram" refId={d.id} name={d.title} />
                    </div>
                    {confirmDelete === d.id ? (
                      <div className={styles.deleteConfirm}>
                        <span>Delete?</span>
                        <button onClick={() => deleteDiagram(d.id)} className={styles.confirmYes}>
                          Yes
                        </button>
                        <button onClick={() => setConfirmDelete(null)} className={styles.confirmNo}>
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        className={styles.diagramDeleteBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDelete(d.id);
                        }}
                        title="Delete diagram"
                        aria-label="Delete diagram"
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
