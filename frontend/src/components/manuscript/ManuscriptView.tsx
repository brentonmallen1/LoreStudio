/**
 * ManuscriptView — assembled prose reader.
 *
 * Renders the full story in reading order with act/chapter headings and
 * scene breaks. TipTap content is already HTML so we render it directly.
 * One scene at a time can be written in place (`InPlaceScene`); the rest stays read-only.
 *
 * The Export panel is built in — click the Export button in the toolbar to reveal it.
 */
import { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { BookOpen, RefreshCw, Download, X, Feather, Orbit, ListTree } from "lucide-react";
import { api } from "../../api/client";
import type { Manuscript, StoryFormat } from "../../types";
import ManuscriptSections, { type Editing } from "./ManuscriptSections";
import { liveScene } from "../../lib/undo/sceneHistory";
import { useStoryStore } from "../../stores/storyStore";
import { useReloadOnUndo } from "../../hooks/useUndoRedo";
import ExportPanel from "./ExportPanel";
import ScriptExportPanel from "./ScriptExportPanel";
import ScriptPages from "./ScriptPages";
import { pagesSummary, useScriptPreview } from "./useScriptPreview";
import PageHeader from "../layout/PageHeader";
import { useAIAvailable } from "../../lib/mode";
import CompTitlesSuggester from "../publish/CompTitlesSuggester";
import { useAIStore } from "../../stores/aiStore";
import { aiFeatureLabel } from "../../lib/ai/features.generated";
import { READING_RULE, readingTime, runningTimeRule, useStoryFormat } from "../../lib/storyFormat";
import styles from "./ManuscriptView.module.css";
import EmptyState from "../common/EmptyState";
import { EMPTY } from "../../lib/emptyStates";

type StatusFilter = "all" | "revised_final" | "final";

interface Props {
  storyId: string;
  /** Called when the user clicks a scene title — omit for read-only mode */
  onNavigateToScene?: (sectionId: string) => void;
}

const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  all: "All scenes",
  revised_final: "Revised & final",
  final: "Final only",
};

const STATUS_FILTER_VALUES: Record<StatusFilter, string | undefined> = {
  all: undefined,
  revised_final: "revised,final",
  final: "final",
};

/** The manuscript with a scene's words counted again after a save; the same object when unchanged. */
function withWords(m: Manuscript | null, id: string, words: number): Manuscript | null {
  const was = m?.sections.find((s) => s.id === id);
  if (!m || !was || was.word_count === words) return m;
  return {
    ...m,
    total_words: m.total_words - was.word_count + words,
    sections: m.sections.map((s) => (s.id === id ? { ...s, word_count: words } : s)),
  };
}

/** How the publication tools speak of the work, by format (doc 25, P7 and P9). */
const PITCH: Record<StoryFormat, { intro: string; query: string; comps: string; compsHint: string }> = {
  prose: {
    intro:
      "Feedback on the submission pages you write, for querying or self-publishing. You write them; the Assistant reads them.",
    query: "Feedback on your query, and what agents expect",
    comps: "Comp Titles",
    compsHint: "Suggest comparable published books",
  },
  screenplay: {
    intro: "Feedback on the pages you write to send your script to managers, producers and contests.",
    query: "Feedback on your query to a manager or producer",
    comps: aiFeatureLabel("comp-titles", "screenplay"),
    compsHint: "Suggest films and series it sits beside",
  },
  stage_play: {
    intro: "Feedback on the pages you write to send your play to theaters, literary managers and contests.",
    query: "Feedback on your query to a theater or literary manager",
    comps: aiFeatureLabel("comp-titles", "stage_play"),
    compsHint: "Suggest plays it sits beside",
  },
};

export default function ManuscriptView({ storyId, onNavigateToScene }: Props) {
  const [manuscript, setManuscript] = useState<Manuscript | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [exportOpen, setExportOpen] = useState(false);
  const aiAvailable = useAIAvailable();
  const [pubPrepOpen, setPubPrepOpen] = useState(false);
  const [showCompTitles, setShowCompTitles] = useState(false);
  const { createSession } = useAIStore();
  // A screenplay reads as its printed pages (doc 25, P3).
  const preview = useScriptPreview(storyId, STATUS_FILTER_VALUES[statusFilter]);
  const storyFormat = useStoryFormat();
  const pitch = PITCH[preview.script ? storyFormat : "prose"];
  const reloadPreview = preview.reload;
  // One scene written in place at a time; the save light goes in the reading area's corner.
  const [editing, setEditing] = useState<Editing | null>(null);
  const editingRef = useRef<string | null>(null);
  const [cornerHost, setCornerHost] = useState<HTMLDivElement | null>(null);
  const activeNode = useStoryStore((s) => s.activeNode);

  const load = useCallback(() => {
    reloadPreview();
    setLoading(true);
    editingRef.current = null;
    setEditing(null);
    // What is typed in a scene being written saves before the page reads the book again.
    Promise.resolve(liveScene()?.flush())
      .then(() => api.getManuscript(storyId, STATUS_FILTER_VALUES[statusFilter]))
      .then(setManuscript)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [storyId, statusFilter, reloadPreview]);

  useEffect(() => {
    load();
  }, [load]);

  /** The book read again in place, without the loading state (after a scene is left, or an undo). */
  const refresh = useCallback(
    () =>
      api
        .getManuscript(storyId, STATUS_FILTER_VALUES[statusFilter])
        .then(setManuscript)
        .catch(() => {}),
    [storyId, statusFilter],
  );
  useReloadOnUndo(["structure_node"], refresh);

  /** Write in another scene, or none: the scene left saves what is typed first, then reads as saved. */
  function edit(next: Editing | null) {
    const leaving = editingRef.current;
    if (leaving === (next?.id ?? null)) return;
    editingRef.current = next?.id ?? null;
    setEditing(next);
    const live = liveScene();
    if (leaving && live?.nodeId === leaving) void live.flush().then(refresh);
  }

  // A save counts the scene being written again: the page's figures follow it.
  const saved = editing && activeNode?.id === editing.id ? activeNode : null;
  const book = saved ? withWords(manuscript, saved.id, saved.word_count) : manuscript;

  const filterSelect = (
    <select
      className={styles.filterSelect}
      value={statusFilter}
      onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
      aria-label="Which scenes to show"
    >
      {(Object.keys(STATUS_FILTER_LABELS) as StatusFilter[]).map((k) => (
        <option key={k} value={k}>
          {STATUS_FILTER_LABELS[k]}
        </option>
      ))}
    </select>
  );

  const isEmpty = !manuscript || manuscript.sections.filter((s) => s.is_leaf).length === 0;

  return (
    <div className={styles.wrap}>
      {/* Toolbar */}
      <PageHeader
        title="Manuscript"
        summary={
          preview.script && preview.layout ? (
            <span title={runningTimeRule(storyFormat)}>
              {pagesSummary(preview.layout.page_count, storyFormat)} · the script as it prints
            </span>
          ) : book ? (
            <span title={READING_RULE}>
              {book.total_words.toLocaleString()} words · {readingTime(book.total_words)} · the manuscript as
              a reader will see it
            </span>
          ) : (
            "The manuscript as a reader will see it"
          )
        }
        aside={filterSelect}
        primary={{
          label: exportOpen ? "Close export" : "Export…",
          icon: Download,
          onClick: () => {
            setExportOpen((v) => !v);
            setPubPrepOpen(false);
          },
        }}
        more={[
          { label: "Refresh", icon: RefreshCw, onSelect: load },
          ...(aiAvailable
            ? [
                {
                  label: pubPrepOpen ? "Close publication prep" : "Publication prep",
                  icon: Feather,
                  ai: true,
                  onSelect: () => {
                    setPubPrepOpen((v) => !v);
                    setExportOpen(false);
                  },
                },
              ]
            : []),
        ]}
      />

      {/* Body: prose + optional export drawer */}
      <div className={styles.body}>
        <div className={styles.reading} ref={setCornerHost}>
          <div
            className={styles.content}
            onMouseDown={(e) => {
              // A click on the page outside the scene being written goes back to reading. The save
              // light's corner sits outside this area, though React carries its clicks through here.
              const target = e.target as HTMLElement;
              if (e.currentTarget.contains(target) && !target.closest("[data-editing-scene]")) edit(null);
            }}
          >
            {loading ? (
              <div className={styles.loading}>Loading manuscript…</div>
            ) : isEmpty && statusFilter === "all" ? (
              <EmptyState
                copy={EMPTY.manuscript}
                action={{
                  label: "Add scenes in the Outline",
                  icon: ListTree,
                  to: `/stories/${storyId}/outline`,
                }}
              />
            ) : isEmpty ? (
              <div className={styles.empty}>
                <BookOpen size={32} opacity={0.3} />
                <p>No scenes with this status.</p>
                {statusFilter !== "all" && (
                  <button className={styles.clearFilter} onClick={() => setStatusFilter("all")}>
                    Show all scenes
                  </button>
                )}
              </div>
            ) : preview.script ? (
              preview.layout && (
                <>
                  <p className={styles.scriptNote}>
                    The script reads here as it prints.{" "}
                    <Link to={`/stories/${storyId}/write`}>Open in the editor</Link> to change it.
                  </p>
                  <ScriptPages layout={preview.layout} />
                </>
              )
            ) : (
              <div className={styles.document}>
                <h1 className={styles.documentTitle}>{manuscript?.title}</h1>
                <ManuscriptSections
                  sections={book!.sections}
                  onNavigate={onNavigateToScene}
                  editing={editing}
                  onEdit={edit}
                  cornerHost={cornerHost}
                />
              </div>
            )}
          </div>
        </div>

        {pubPrepOpen && aiAvailable && (
          <div className={styles.exportDrawer}>
            <div className={styles.exportDrawerHeader}>
              <span className={styles.exportDrawerTitle}>Publication prep</span>
              <button
                className={styles.exportDrawerClose}
                onClick={() => setPubPrepOpen(false)}
                title="Close"
                aria-label="Close"
              >
                <X size={13} />
              </button>
            </div>
            <div className={styles.pubPrepBody}>
              <p className={styles.pubPrepDesc}>{pitch.intro}</p>
              <div className={styles.pubPrepActions}>
                <button
                  className={styles.pubPrepBtn}
                  onClick={() => {
                    createSession("book-description", { storyId });
                    setPubPrepOpen(false);
                  }}
                >
                  <Feather size={14} className={styles.pubPrepBtnIcon} />
                  <div>
                    <div className={styles.pubPrepBtnLabel}>
                      {aiFeatureLabel("book-description", preview.script ? storyFormat : "prose")}
                    </div>
                    <div className={styles.pubPrepBtnDesc}>
                      {preview.script
                        ? "Feedback on the logline and synopsis you wrote"
                        : "Feedback on the back-cover copy you wrote"}
                    </div>
                  </div>
                </button>
                <button
                  className={styles.pubPrepBtn}
                  onClick={() => {
                    createSession("query-letter", { storyId });
                    setPubPrepOpen(false);
                  }}
                >
                  <Feather size={14} className={styles.pubPrepBtnIcon} />
                  <div>
                    <div className={styles.pubPrepBtnLabel}>{aiFeatureLabel("query-letter")}</div>
                    <div className={styles.pubPrepBtnDesc}>{pitch.query}</div>
                  </div>
                </button>
                <button
                  className={`${styles.pubPrepBtn} ${showCompTitles ? styles.pubPrepBtnActive : ""}`}
                  onClick={() => setShowCompTitles((v) => !v)}
                >
                  <Orbit size={14} className={styles.pubPrepBtnIcon} />
                  <div>
                    <div className={styles.pubPrepBtnLabel}>{pitch.comps}</div>
                    <div className={styles.pubPrepBtnDesc}>{pitch.compsHint}</div>
                  </div>
                </button>
              </div>
              {showCompTitles && (
                <CompTitlesSuggester storyId={storyId} onClose={() => setShowCompTitles(false)} />
              )}
            </div>
          </div>
        )}

        {exportOpen && (
          <div className={styles.exportDrawer}>
            <div className={styles.exportDrawerHeader}>
              <span className={styles.exportDrawerTitle}>Export</span>
              <button
                className={styles.exportDrawerClose}
                onClick={() => setExportOpen(false)}
                title="Close"
                aria-label="Close"
              >
                <X size={13} />
              </button>
            </div>
            {preview.script ? (
              <ScriptExportPanel
                storyId={storyId}
                choices={preview.choices}
                onChoices={preview.setChoices}
                statusFilter={STATUS_FILTER_VALUES[statusFilter]}
                onTitlePage={preview.reload}
              />
            ) : (
              <ExportPanel storyId={storyId} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
