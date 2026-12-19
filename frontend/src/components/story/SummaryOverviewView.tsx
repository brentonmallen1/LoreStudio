import type { AIJob } from "../../api/jobs";
import { streamAnswer } from "../../lib/ai/eventStream";
import React, { useCallback, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Orbit, Square, ListTree } from "lucide-react";
import { api } from "../../api/client";
import { useStoryStore } from "../../stores/storyStore";
import type { StructureNode } from "../../types";
import { formatRelative, formatDate } from "../../lib/utils";
import styles from "./SummaryOverviewView.module.css";
import AIOnly from "../ai/AIOnly";
import { useAIAvailable, useMode } from "../../lib/mode";
import EmptyState from "../common/EmptyState";
import { EMPTY } from "../../lib/emptyStates";
import { useOnJobFinished } from "../../hooks/useJobs";
import { SUMMARY_JOB, useSummaryBatch } from "./useSummaryBatch";

function flattenNodes(nodes: StructureNode[]): StructureNode[] {
  const result: StructureNode[] = [];
  function walk(n: StructureNode) {
    result.push(n);
    if (n.children) n.children.forEach(walk);
  }
  nodes.forEach(walk);
  return result;
}

/**
 * The Outline's Summaries view (once a page of its own): every act, chapter and scene in a few
 * lines. In Studio, the Assistant's summary of the prose, written one at a time here, or all the
 * missing at once from the Outline header's ⋯ (`useSummaryBatch`), whose progress shows here; in
 * Writer mode, each one's line of what happens.
 */
export default function SummaryOverviewView({ storyId }: { storyId: string }) {
  const structure = useStoryStore((s) => s.structure);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [streamText, setStreamText] = useState("");
  const [localUpdates, setLocalUpdates] = useState<
    Record<string, { summary: string; stale: boolean; updatedAt: string | null }>
  >({});
  const { job: batch } = useSummaryBatch(storyId);
  const [batchResult, setBatchResult] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Without the Assistant a summary is never drafted, so a row shows the writer's own words.
  const aiAvailable = useAIAvailable();
  const writerMode = useMode() === "writer";

  const allNodes = flattenNodes(structure);

  function toggleExpand(id: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function expandAll() {
    setExpandedIds(new Set(allNodes.map((n) => n.id)));
  }

  function collapseAll() {
    setExpandedIds(new Set());
  }

  async function generate(node: StructureNode) {
    if (generatingId) return;
    setGeneratingId(node.id);
    setStreamText("");
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await api.summarizeNode(node.id, controller.signal);
      if (!res.ok || !res.body) throw new Error("Stream failed");

      const { text: full, error } = await streamAnswer(res, setStreamText);
      if (error) throw new Error(error);

      if (full && !full.startsWith("No content to summarize")) {
        setLocalUpdates((prev) => ({
          ...prev,
          [node.id]: { summary: full, stale: false, updatedAt: new Date().toISOString() },
        }));
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    } finally {
      setGeneratingId(null);
      setStreamText("");
      abortRef.current = null;
    }
  }

  function cancelGeneration() {
    abortRef.current?.abort();
  }

  // The batch ended, wherever it was started: say how it went. The story's workspace reads the
  // tree again (useReloadOnSummaries), so the new summaries show even if this view was closed.
  const batchDone = useCallback(
    (job: AIJob) => {
      if (job.story_id !== storyId || job.status === "cancelled") return;
      const result = (job.result ?? {}) as { summarized_count?: number; total_scenes?: number };
      setBatchResult(
        job.status === "done"
          ? `Generated ${result.summarized_count ?? 0} of ${result.total_scenes ?? 0} scenes.`
          : "Batch generation failed.",
      );
    },
    [storyId],
  );
  useOnJobFinished([SUMMARY_JOB], batchDone);

  function nodeHasContent(node: StructureNode): boolean {
    if (node.content?.trim()) return true;
    if (node.children?.length) return true;
    return false;
  }

  function renderNode(node: StructureNode, depth: number): React.ReactElement {
    const hasChildren = (node.children?.length ?? 0) > 0;
    const isExpanded = expandedIds.has(node.id);
    const isGenerating = generatingId === node.id;

    const update = localUpdates[node.id];
    const summary = update?.summary ?? node.content_summary ?? "";
    const isStale = update ? update.stale : node.summary_stale;
    const hasSummary = summary.length > 0;
    const canGenerate = nodeHasContent(node);
    const ownWords = !aiAvailable && !hasSummary ? (node.synopsis ?? "").trim() : "";

    return (
      <div key={node.id} className={styles.nodeWrapper}>
        <button
          className={styles.nodeHeader}
          style={{ paddingLeft: `${depth * 20 + 12}px` }}
          onClick={() => toggleExpand(node.id)}
        >
          <span className={styles.chevron}>
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown size={12} />
              ) : (
                <ChevronRight size={12} />
              )
            ) : (
              <span className={styles.chevronPlaceholder} />
            )}
          </span>
          <span
            className={styles.levelBadge}
            style={{ backgroundColor: `var(--segment-${node.level_type}, var(--color-text-muted))` }}
          >
            {node.level_type}
          </span>
          <span className={styles.nodeTitle}>{node.title}</span>
          <span
            className={!hasSummary ? styles.dotNone : isStale ? styles.dotStale : styles.dotFresh}
            title={!hasSummary ? "No summary" : isStale ? "Stale" : "Fresh"}
          />
          {hasSummary &&
            (() => {
              const updatedAt = update?.updatedAt ?? node.summary_updated_at;
              return updatedAt ? (
                <span className={styles.timestamp} title={formatDate(updatedAt)}>
                  {formatRelative(updatedAt)}
                </span>
              ) : null;
            })()}
        </button>

        {isExpanded && (
          <>
            <div className={styles.nodeContent} style={{ paddingLeft: `${depth * 20 + 40}px` }}>
              {isGenerating ? (
                <p className={styles.streamText}>{streamText || "Generating…"}</p>
              ) : hasSummary ? (
                <p className={styles.summaryText}>{summary}</p>
              ) : ownWords ? (
                <p className={styles.summaryText}>{ownWords}</p>
              ) : !aiAvailable ? (
                <p className={styles.noSummary}>
                  Nothing yet. What happens, written on its Scene sheet, shows here.
                </p>
              ) : (
                <p className={styles.noSummary}>
                  {canGenerate ? "No summary generated yet." : "No content to summarize."}
                </p>
              )}
              <div className={styles.nodeActions}>
                {isGenerating ? (
                  <button className={styles.cancelBtn} onClick={cancelGeneration}>
                    <Square size={10} />
                    Cancel
                  </button>
                ) : (
                  <AIOnly>
                    <button
                      className={styles.generateBtn}
                      data-ai
                      onClick={() => generate(node)}
                      disabled={!!generatingId || !canGenerate}
                    >
                      <Orbit size={10} />
                      {hasSummary ? "Regenerate" : "Generate"}
                    </button>
                  </AIOnly>
                )}
              </div>
            </div>
            {node.children?.map((child) => renderNode(child, depth + 1))}
          </>
        )}
      </div>
    );
  }

  if (allNodes.length === 0) {
    return (
      <EmptyState
        copy={EMPTY.summaries}
        action={{ label: "Add scenes in the Outline", icon: ListTree, to: `/stories/${storyId}/outline` }}
      />
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <div className={styles.toolbarRight}>
          <button className={styles.toolbarBtn} onClick={expandAll}>
            Expand all
          </button>
          <button className={styles.toolbarBtn} onClick={collapseAll}>
            Collapse all
          </button>
        </div>
      </div>

      {batch ? (
        <div className={styles.batchNotice} role="status">
          {batch.total > 0
            ? `Generating summaries: ${Math.min(batch.progress + 1, batch.total)} of ${batch.total}…`
            : "Generating summaries…"}
        </div>
      ) : (
        batchResult && <div className={styles.batchNotice}>{batchResult}</div>
      )}
      {writerMode && (
        <p className={styles.batchNotice}>
          Each row shows what happens, in your words from its Scene sheet. Summaries drawn from the prose come
          from the Assistant, in Studio mode.
        </p>
      )}

      <div className={styles.tree}>{structure.map((node) => renderNode(node, 0))}</div>
    </div>
  );
}
