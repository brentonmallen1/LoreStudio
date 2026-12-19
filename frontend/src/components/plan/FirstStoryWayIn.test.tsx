import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { writeProgress } from "../../lib/firstStory/progress";
import { useSeriesStore } from "../../stores/seriesStore";
import { useStoryStore } from "../../stores/storyStore";
import type { Story } from "../../types";
import FirstStoryWayIn from "./FirstStoryWayIn";

function draw() {
  render(
    <MemoryRouter>
      <FirstStoryWayIn storyId="s1" />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  useStoryStore.setState({ activeStory: { id: "s1", story_format: "prose" } as Story });
  useSeriesStore.setState({ storyId: null, series: null, position: null });
});

describe("the First story guide's way in on Plan with questions", () => {
  it("offers to start the guide, prominently, when it was never opened", () => {
    // Given a story whose guide was never opened
    // When Plan with questions opens
    draw();
    // Then it asks whether the writer is new, says Not started, and links to the guide
    const box = screen.getByRole("region", { name: "New to this? Start the First story guide" });
    expect(box.textContent).toContain("Not started");
    expect(screen.getByRole("link", { name: "Start the guide" }).getAttribute("href")).toBe(
      "/stories/s1/first-story",
    );
  });

  it("says which step the writer is on while the guide is unfinished", () => {
    // Given a guide left at its third step
    writeProgress("s1", { step: 2, done: ["idea", "who"] });
    draw();
    // Then the box stays, with the step and a way to go on
    expect(screen.getByRole("region").textContent).toContain("Step 3 of 7");
    expect(screen.getByRole("link", { name: "Go on with the guide" })).toBeTruthy();
  });

  it("is one quiet line once the guide is done", () => {
    // Given a guide whose first scene is written
    writeProgress("s1", { step: 6, done: ["idea", "write"] });
    draw();
    // Then there is no box, only a line that says Done with the way back
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByText(/First story guide · Done/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open it again" }).getAttribute("href")).toBe(
      "/stories/s1/first-story",
    );
  });

  it("goes quiet on Not now, for every story in this browser, before the guide is done", () => {
    // Given a guide never opened, its way in standing out
    draw();
    // When the writer chooses Not now
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    // Then the box is one quiet line with the way in
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByText(/First story guide ·/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Start it" }).getAttribute("href")).toBe(
      "/stories/s1/first-story",
    );
    // And another story's Plan with questions remembers it
    render(
      <MemoryRouter>
        <FirstStoryWayIn storyId="s2" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Start it" }).map((a) => a.getAttribute("href"))).toEqual([
      "/stories/s1/first-story",
      "/stories/s2/first-story",
    ]);
  });

  it("is only the quiet line for a script, which the guide is not written for", () => {
    // Given a screenplay whose guide was never opened
    useStoryStore.setState({ activeStory: { id: "s1", story_format: "screenplay" } as Story });
    // When Plan with questions opens
    draw();
    // Then there is no box, only the quiet line with the way in
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("link", { name: "Start it" }).getAttribute("href")).toBe(
      "/stories/s1/first-story",
    );
  });

  it("is only the quiet line for a later book in a series", () => {
    // Given the second book of a series
    useSeriesStore.setState({ storyId: "s1", position: 1 });
    draw();
    // Then there is no box
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getByRole("link", { name: "Start it" })).toBeTruthy();
  });

  it("still offers the box for the first book of a series", () => {
    // Given the first book of a series
    useSeriesStore.setState({ storyId: "s1", position: 0 });
    draw();
    // Then the box stands out as for any book of its own
    expect(screen.getByRole("region", { name: "New to this? Start the First story guide" })).toBeTruthy();
  });
});
