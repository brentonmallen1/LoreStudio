import { act, renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import type { AIJob } from "../../api/jobs";
import { server } from "../../test/mocks/server";
import { useJobsStore } from "../../stores/jobsStore";
import { useSummaryBatch } from "./useSummaryBatch";

const job = (over: Partial<AIJob>): AIJob =>
  ({
    id: "j1",
    kind: "scene-summaries",
    label: "Scene summaries",
    status: "running",
    story_id: "s1",
    params: {},
    progress: 2,
    total: 10,
    result: null,
    error: null,
    created_at: "2026-12-19T10:00:00Z",
    started_at: null,
    finished_at: null,
    ...over,
  }) as AIJob;

/** The jobs routes, answering with the list given; returns the starts it was sent. */
function serve(list: { jobs: AIJob[] }) {
  const started: string[] = [];
  server.use(
    http.get("/api/jobs", () => HttpResponse.json(list.jobs)),
    http.get("/api/jobs/live", () => HttpResponse.json([])),
    http.post("/api/stories/:storyId/jobs/scene-summaries", ({ params }) => {
      started.push(String(params.storyId));
      const queued = job({ id: "j2", status: "queued", story_id: String(params.storyId) });
      list.jobs = [queued];
      return HttpResponse.json(queued);
    }),
  );
  return started;
}

beforeEach(() => useJobsStore.setState({ jobs: [], live: [], loaded: false }));

describe("the scene summaries batch the Outline's ⋯ and Summaries share", () => {
  it("is running while this story has the job, not when another story does", async () => {
    // Given a run for another story, then one for this story
    const list = { jobs: [job({ story_id: "s2" })] };
    serve(list);
    const { result } = renderHook(() => useSummaryBatch("s1"));
    await waitFor(() => expect(useJobsStore.getState().loaded).toBe(true));
    // Then another story's run does not count
    expect(result.current.running).toBe(false);
    // When this story's run is in the list
    list.jobs = [job({})];
    await act(() => useJobsStore.getState().refresh());
    // Then it is running, and the job says how far it has got
    expect(result.current.running).toBe(true);
    expect(result.current.job?.progress).toBe(2);
  });

  it("starts the job for this story and runs once the queue has it", async () => {
    // Given no run
    const started = serve({ jobs: [] });
    const { result } = renderHook(() => useSummaryBatch("s1"));
    expect(result.current.running).toBe(false);
    // When it is started
    await act(() => result.current.start());
    // Then the job was asked for this story, and it is running
    expect(started).toEqual(["s1"]);
    expect(result.current.running).toBe(true);
  });
});
