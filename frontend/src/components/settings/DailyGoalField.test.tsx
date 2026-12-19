import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDailyGoal } from "../../lib/writingGoals";
import DailyGoalField from "./DailyGoalField";

beforeEach(() => {
  localStorage.clear();
  useDailyGoal.setState({ goal: null });
});

describe("DailyGoalField", () => {
  it("keeps the goal the writer types, and clears it when emptied", () => {
    // Given no goal
    render(<DailyGoalField />);
    const field = screen.getByLabelText("Daily word goal");
    expect((field as HTMLInputElement).value).toBe("");
    // When the writer sets 750
    fireEvent.change(field, { target: { value: "750" } });
    fireEvent.blur(field);
    // Then the account keeps it
    expect(useDailyGoal.getState().goal).toBe(750);
    // When they empty the field / Then there is no goal
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    expect(useDailyGoal.getState().goal).toBeNull();
  });

  it("follows a goal set elsewhere, and keeps it when retyped", () => {
    useDailyGoal.setState({ goal: 500 });
    render(<DailyGoalField />);
    const field = screen.getByLabelText("Daily word goal");
    act(() => useDailyGoal.setState({ goal: 900 }));
    expect((field as HTMLInputElement).value).toBe("900");
    fireEvent.change(field, { target: { value: "900" } });
    fireEvent.blur(field);
    expect(useDailyGoal.getState().goal).toBe(900);
  });
});
