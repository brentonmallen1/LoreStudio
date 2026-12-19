import { useState } from "react";
import { jobsApi } from "../../api/jobs";
import { useJobs } from "../../hooks/useJobs";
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
