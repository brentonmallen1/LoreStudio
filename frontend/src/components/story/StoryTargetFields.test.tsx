import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useStoryStore } from "../../stores/storyStore";
import { useToastStore } from "../../stores/toastStore";
import type { Story } from "../../types";
import StoryTargetFields from "./StoryTargetFields";

const updateStory = vi.fn();
vi.mock("../../api/client", () => ({ api: { updateStory: (...a: unknown[]) => updateStory(...a) } }));

const story = { id: "s1", title: "The Last Lighthouse", word_target: 15_000, deadline: null } as Story;

beforeEach(() => {
  updateStory.mockReset();
  useStoryStore.setState({ activeStory: story });
  useToastStore.setState({ toasts: [] });
});

describe("StoryTargetFields", () => {
  it("saves a new word target and shows the story the server returns", async () => {
    // Given a target of 15,000
    updateStory.mockResolvedValue({ ...story, word_target: 20_000 });
    render(<StoryTargetFields storyId="s1" />);
    const field = screen.getByLabelText("Word target");
    expect((field as HTMLInputElement).value).toBe("15000");
    // When the writer raises it
    fireEvent.change(field, { target: { value: "20000" } });
    fireEvent.blur(field);
    // Then it is saved and the story carries it
    await waitFor(() => expect(updateStory).toHaveBeenCalledWith("s1", { word_target: 20_000 }));
    await waitFor(() => expect(useStoryStore.getState().activeStory?.word_target).toBe(20_000));
  });

  it("sets and clears the deadline", async () => {
    updateStory.mockImplementation((_id: string, patch: Partial<Story>) =>
      Promise.resolve({ ...story, ...patch }),
    );
    render(<StoryTargetFields storyId="s1" />);
    const day = screen.getByLabelText("Deadline");
    fireEvent.change(day, { target: { value: "2027-02-01" } });
    await waitFor(() => expect(updateStory).toHaveBeenCalledWith("s1", { deadline: "2027-02-01" }));
    await waitFor(() => expect((day as HTMLInputElement).value).toBe("2027-02-01"));
    fireEvent.change(day, { target: { value: "" } });
    await waitFor(() => expect(updateStory).toHaveBeenLastCalledWith("s1", { deadline: null }));
  });

  it("asks nothing for an unchanged target, and says so when a save fails", async () => {
    updateStory.mockRejectedValue(new Error("down"));
    render(<StoryTargetFields storyId="s1" />);
    const field = screen.getByLabelText("Word target");
    fireEvent.blur(field);
    expect(updateStory).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    await waitFor(() => expect(updateStory).toHaveBeenCalledWith("s1", { word_target: null }));
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.text)).toContain("The target was not saved."),
    );
  });
});
