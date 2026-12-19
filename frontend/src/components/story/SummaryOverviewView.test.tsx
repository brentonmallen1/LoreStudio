import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import type { AIJob } from "../../api/jobs";
import { server } from "../../test/mocks/server";
import { JOB_FINISHED_EVENT, useJobsStore } from "../../stores/jobsStore";
import { useStoryStore } from "../../stores/storyStore";
import type { Story, StructureNode } from "../../types";
import SummaryOverviewView from "./SummaryOverviewView";
import { useReloadOnSummaries } from "./useSummaryBatch";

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
  useStoryStore.setState({ structure: [scene], activeStory: { id: "s1" } as Story });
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
    // Then it says so; the story's workspace reads the summaries again, not this view
    expect(await screen.findByText("Generated 4 of 5 scenes.")).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(loads()).toBe(0);
  });

  it("shows the new summaries of a batch that ended while Summaries was closed", async () => {
    // Given the story open (its workspace listening) and Summaries not on screen
    const loads = serve([]);
    renderHook(() => useReloadOnSummaries("s1"));
    // When this story's batch finishes
    act(() => {
      window.dispatchEvent(new CustomEvent(JOB_FINISHED_EVENT, { detail: job({ status: "done" }) }));
    });
    await waitFor(() => expect(loads()).toBe(1));
    // Then Summaries, opened afterwards, shows the new summary
    draw();
    fireEvent.click(screen.getByRole("button", { name: /The storm/ }));
    expect(screen.getByText("Eleanor tends the light.")).toBeTruthy();
  });

  it("does not read the tree again for another story's batch or a stopped one", async () => {
    // Given the story open
    const loads = serve([]);
    renderHook(() => useReloadOnSummaries("s1"));
    // When another story's batch finishes, and this story's is stopped
    act(() => {
      window.dispatchEvent(
        new CustomEvent(JOB_FINISHED_EVENT, { detail: job({ status: "done", story_id: "s2" }) }),
      );
      window.dispatchEvent(new CustomEvent(JOB_FINISHED_EVENT, { detail: job({ status: "cancelled" }) }));
    });
    // Then the tree is not read again
    await new Promise((r) => setTimeout(r, 20));
    expect(loads()).toBe(0);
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
