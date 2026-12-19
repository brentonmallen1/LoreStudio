import { useCallback, useState } from "react";
import { api } from "../../api/client";
import { jobsApi, type AIJob } from "../../api/jobs";
import { useJobs, useOnJobFinished } from "../../hooks/useJobs";
import { useStoryStore } from "../../stores/storyStore";
import { toast } from "../../stores/toastStore";

/** The job that writes every missing and out-of-date scene summary (Numbers starts it too). */
export const SUMMARY_JOB = "scene-summaries";

/**
 * The batch of scene summaries, shared by the Outline header's ⋯, which starts it, and the
 * Summaries view, which shows how far it has got. Its state is the one jobs store, so a run
 * started from Numbers shows here as well; `starting` covers the moment before the queue has it.
 */
export function useSummaryBatch(storyId: string) {
  const { active, refresh } = useJobs(storyId);
  const job = active.find((j) => j.kind === SUMMARY_JOB) ?? null;
  const [starting, setStarting] = useState(false);
  async function start() {
    setStarting(true);
    try {
      await jobsApi.sceneSummaries(storyId);
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The summaries could not be started.");
    } finally {
      setStarting(false);
    }
  }
  return { job, running: starting || !!job, start };
}

/**
 * Read the open story's tree again when its batch ends, wherever the writer is, so a run that
 * finishes while Summaries (or the Outline) is closed is not shown as missing. The story's
 * workspace mounts this; the header's jobs list keeps the jobs store looking meanwhile.
 */
export function useReloadOnSummaries(storyId: string | undefined) {
  const reload = useCallback(
    async (job: AIJob) => {
      if (!storyId || job.story_id !== storyId || job.status === "cancelled") return;
      const structure = await api.getStructure(storyId);
      // The writer may have opened another story meanwhile.
      const store = useStoryStore.getState();
      if (store.activeStory?.id === storyId) store.setStructure(structure);
    },
    [storyId],
  );
  useOnJobFinished([SUMMARY_JOB], reload);
}
