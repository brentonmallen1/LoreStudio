import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDailyGoal } from "../../lib/writingGoals";
import { useStoryStore } from "../../stores/storyStore";
import { useToastStore } from "../../stores/toastStore";
import type { Story, StructureNode } from "../../types";
import type { WritingOut } from "../../types/writing";
import { Goals, SceneTarget, TodayRow } from "./GoalFigures";
import type { TodayWords } from "./useTodayWords";

const updateNode = vi.fn();
vi.mock("../../api/client", () => ({ api: { updateNode: (...a: unknown[]) => updateNode(...a) } }));

const writing: WritingOut = {
  today: "2026-12-18",
  today_words: 120,
  today_everywhere: 400,
  days: [],
  current: 5_000,
  word_target: 10_000,
  deadline: "2027-01-31",
  words_left: 5_000,
  days_left: 45,
  per_day: 112,
  per_day_rule: "The words left, spread evenly over the days to the deadline, today included.",
};
const today = (over: Partial<TodayWords> = {}): TodayWords => ({
  words: 120,
  everywhere: 400,
  seconds: 600,
  stale: false,
  writing,
  ...over,
});
const scene = { id: "n1", story_id: "s1", target_words: 1200, updated_at: "t0" } as StructureNode;

beforeEach(() => {
  updateNode.mockReset();
  useDailyGoal.setState({ goal: null });
  useStoryStore.setState({ activeStory: null, activeNode: null });
  useToastStore.setState({ toasts: [] });
});

describe("TodayRow", () => {
  it("shows the server's count, and marks it while it is the last known", () => {
    const { rerender } = render(
      <dl>
        <TodayRow today={today()} />
      </dl>,
    );
    expect(screen.getByText("+120")).toBeTruthy();
    expect(screen.queryByText("(last known)")).toBeNull();
    rerender(
      <dl>
        <TodayRow today={today({ stale: true })} />
      </dl>,
    );
    expect(screen.getByText("(last known)")).toBeTruthy();
  });
});

describe("Goals", () => {
  it("measures today against the daily goal across all stories", () => {
    // Given a daily goal of 500 and 400 words saved today everywhere
    useDailyGoal.setState({ goal: 500 });
    render(<Goals today={today()} book={5_000} formGoal={null} />);
    // Then the bar says how far along it is, and "met" only at the goal
    expect(screen.getByText("Today's goal: 400 of 500")).toBeTruthy();
    expect(screen.getByText("80%")).toBeTruthy();
  });

  it("says met once today's words reach the goal", () => {
    useDailyGoal.setState({ goal: 400 });
    render(<Goals today={today()} book={5_000} formGoal={null} />);
    expect(screen.getByText("met")).toBeTruthy();
  });

  it("measures the book against the writer's own target, with the pace and its rule", () => {
    // Given the story's own target and deadline
    useStoryStore.setState({
      activeStory: { id: "s1", word_target: 10_000, deadline: "2027-01-31" } as Story,
    });
    render(<Goals today={today()} book={5_000} formGoal={90_000} />);
    // Then the own target wins over the form's, and the estimate names its rule
    expect(screen.getByText("Toward 10,000")).toBeTruthy();
    expect(screen.getByText("About 112 words a day to reach it by January 31")).toBeTruthy();
    expect(screen.getByText(writing.per_day_rule)).toBeTruthy();
  });

  it("falls back to the form's upper end, named as such, with no pace", () => {
    useStoryStore.setState({ activeStory: { id: "s1", word_target: null } as Story });
    render(<Goals today={today()} book={45_000} formGoal={90_000} />);
    expect(screen.getByText("Toward 90,000, the form's upper end")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.queryByText(/words a day/)).toBeNull();
  });
});

describe("SceneTarget", () => {
  it("saves a new target on Enter and puts it on the open scene with the new stamp", async () => {
    // Given the open scene
    useStoryStore.setState({ activeNode: scene });
    updateNode.mockResolvedValue({ ...scene, target_words: 1500, updated_at: "t1" });
    render(<SceneTarget node={scene} />);
    const field = screen.getByLabelText("Words to aim for in this scene");
    expect((field as HTMLInputElement).value).toBe("1200");
    // When the writer types 1500 and presses Enter
    field.focus();
    fireEvent.change(field, { target: { value: "1500" } });
    fireEvent.keyDown(field, { key: "Enter" });
    // Then the scene keeps it, and the open scene carries the new stamp
    await waitFor(() => expect(updateNode).toHaveBeenCalledWith("n1", { target_words: 1500 }));
    await waitFor(() => expect(useStoryStore.getState().activeNode?.updated_at).toBe("t1"));
    expect(useStoryStore.getState().activeNode?.target_words).toBe(1500);
  });

  it("clears the target when the field is emptied, and asks nothing when unchanged", async () => {
    updateNode.mockResolvedValue({ ...scene, target_words: null, updated_at: "t1" });
    render(<SceneTarget node={scene} />);
    const field = screen.getByLabelText("Words to aim for in this scene");
    fireEvent.blur(field);
    expect(updateNode).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    await waitFor(() => expect(updateNode).toHaveBeenCalledWith("n1", { target_words: null }));
  });

  it("says so when the target was not saved", async () => {
    updateNode.mockRejectedValue(new Error("down"));
    render(<SceneTarget node={scene} />);
    const field = screen.getByLabelText("Words to aim for in this scene");
    fireEvent.change(field, { target: { value: "900" } });
    await act(async () => {
      fireEvent.blur(field);
    });
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.text)).toContain(
        "The scene's target was not saved.",
      ),
    );
    expect((field as HTMLInputElement).value).toBe("1200");
  });
});
