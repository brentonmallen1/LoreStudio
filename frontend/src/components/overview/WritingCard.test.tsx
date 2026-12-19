import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDailyGoal } from "../../lib/writingGoals";
import { localDay } from "../../lib/writingToday";
import type { WritingOut } from "../../types/writing";
import { WritingCard } from "./WritingCard";

const get = vi.fn();
vi.mock("../../api/writing", () => ({ writingApi: { get: (id: string) => get(id) } }));

const TODAY = localDay(Date.now());
const figures = (over: Partial<WritingOut> = {}): WritingOut => ({
  today: TODAY,
  today_words: 380,
  today_everywhere: 380,
  days: [
    { day: "2026-12-16", words: 640 },
    { day: "2026-12-17", words: -220 },
    { day: TODAY, words: 380 },
  ],
  current: 5_000,
  word_target: 15_000,
  deadline: "2027-01-31",
  words_left: 10_000,
  days_left: 45,
  per_day: 223,
  per_day_rule: "The words left, spread evenly over the days to the deadline, today included.",
  ...over,
});

function show() {
  return render(
    <MemoryRouter>
      <WritingCard storyId="s1" />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  get.mockReset();
  useDailyGoal.setState({ goal: null });
});

describe("WritingCard", () => {
  it("shows today, the pace with its rule, and thirty days in a sentence", async () => {
    // Given the server's figures and a daily goal
    get.mockResolvedValue(figures());
    useDailyGoal.setState({ goal: 500 });
    show();
    // Then today's words, the goal, the pace and what it assumes are all said
    expect(await screen.findByText("+380")).toBeTruthy();
    expect(screen.getByText(/380 of 500 across your stories/)).toBeTruthy();
    expect(screen.getByText(/About 223 words a day to reach it by January 31/)).toBeTruthy();
    expect(screen.getByText(/spread evenly over the days to the deadline/)).toBeTruthy();
    // And the bars read as one sentence, net of the day of cutting
    expect(screen.getByRole("img", { name: "Last 30 days: +800 words, on 2 days" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Target" })).toBeTruthy();
  });

  it("names a day when its bar is pointed at", async () => {
    get.mockResolvedValue(figures());
    const { container } = show();
    await screen.findByText("+380");
    const bars = container.querySelectorAll("[data-cut]");
    expect(bars).toHaveLength(1);
    fireEvent.mouseEnter(bars[0]);
    expect(screen.getByText("December 17")).toBeTruthy();
    expect(screen.getByText(/−220 words/)).toBeTruthy();
  });

  it("invites a target, says nothing about pace, and is calm with no writing yet", async () => {
    get.mockResolvedValue(
      figures({
        today_words: 0,
        days: [],
        word_target: null,
        deadline: null,
        words_left: null,
        per_day: null,
      }),
    );
    show();
    expect(await screen.findByRole("link", { name: "Set a target" })).toBeTruthy();
    expect(screen.queryByText(/words a day/)).toBeNull();
    expect(screen.getAllByText("Nothing saved in the last 30 days yet").length).toBeGreaterThan(0);
  });
});
