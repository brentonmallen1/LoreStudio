import { act, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import type { AIJob } from "../../api/jobs";
import { server } from "../../test/mocks/server";
import { JOB_FINISHED_EVENT, useJobsStore } from "../../stores/jobsStore";
import { useStoryStore } from "../../stores/storyStore";
import type { StructureNode } from "../../types";
import SummaryOverviewView from "./SummaryOverviewView";

const scene = {
  id: "a",
  story_id: "s1",
  title: "The storm",
  level: 0,
  level_type: "scene",
  parent_id: null,
  position: 0,
  children: [],
  content: "Rain.",
  content_summary: "",
} as unknown as StructureNode;

const job = (over: Partial<AIJob>): AIJob =>
  ({
    id: "j1",
    kind: "scene-summaries",
    status: "running",
    story_id: "s1",
    progress: 2,
    total: 10,
    result: null,
    ...over,
  }) as AIJob;

function serve(jobs: AIJob[]) {
  let structureLoads = 0;
  server.use(
    http.get("/api/jobs", () => HttpResponse.json(jobs)),
    http.get("/api/jobs/live", () => HttpResponse.json([])),
    http.get("/api/stories/s1/structure", () => {
      structureLoads += 1;
      return HttpResponse.json([{ ...scene, content_summary: "Eleanor tends the light." }]);
    }),
  );
  return () => structureLoads;
}

function draw() {
  render(
    <MemoryRouter>
      <SummaryOverviewView storyId="s1" />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useJobsStore.setState({ jobs: [], live: [], loaded: false });
  useStoryStore.setState({ structure: [scene] });
});

describe("Outline › Summaries and the batch started from the header's ⋯", () => {
  it("shows how far a running batch has got, with no button of its own to start one", async () => {
    // Given a batch running for this story
    serve([job({})]);
    // When Summaries opens
    draw();
    // Then it says how far the batch has got, and the body has no Generate all missing
    expect((await screen.findByRole("status")).textContent).toBe("Generating summaries: 3 of 10…");
    expect(screen.queryByRole("button", { name: /Generate all missing/ })).toBeNull();
  });

  it("says how the batch went and shows the new summaries when it ends", async () => {
    // Given no batch running
    const loads = serve([]);
    draw();
    // When this story's batch finishes
    act(() => {
      window.dispatchEvent(
        new CustomEvent(JOB_FINISHED_EVENT, {
          detail: job({ status: "done", result: { summarized_count: 4, total_scenes: 5 } }),
        }),
      );
    });
    // Then it says so, and the summaries are read again
    expect(await screen.findByText("Generated 4 of 5 scenes.")).toBeTruthy();
    await waitFor(() => expect(loads()).toBe(1));
  });

  it("ignores a batch that ends for another story", async () => {
    // Given another story's batch
    const loads = serve([]);
    draw();
    // When it finishes
    act(() => {
      window.dispatchEvent(
        new CustomEvent(JOB_FINISHED_EVENT, { detail: job({ status: "done", story_id: "s2" }) }),
      );
    });
    // Then nothing here changes
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/Generated/)).toBeNull();
    expect(loads()).toBe(0);
  });
});
