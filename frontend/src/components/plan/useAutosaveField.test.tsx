import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import { useToastStore } from "../../stores/toastStore";
import { useAutosaveField } from "./useAutosaveField";

beforeEach(() => {
  vi.useFakeTimers();
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a field that saves itself", () => {
  it("says when a save fails, and saves the words again until one lands", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("Server unavailable")).mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosaveField("", save, 600));

    act(() => result.current.change("The keeper's log"));
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe("failed");
    expect(useToastStore.getState().toasts.map((t) => t.tone)).toContain("error");

    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith("The keeper's log");
    expect(result.current.state).toBe("saved");
  });

  it("does not save older words over newer ones typed while a retry waits", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosaveField("", save, 600));

    act(() => result.current.change("first"));
    await act(() => vi.advanceTimersByTimeAsync(600));
    act(() => result.current.change("second"));
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(save.mock.calls.map((c) => c[0])).toEqual(["first", "second"]);
  });

  it("does not ask again when the server refused the words, and gives its reason", async () => {
    const save = vi.fn().mockRejectedValueOnce(new ApiError(422, "Too long")).mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosaveField("", save, 600));

    act(() => result.current.change("x".repeat(10)));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual(["A change did not save: Too long"]);

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(save).toHaveBeenCalledTimes(1);

    act(() => result.current.change("shorter"));
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(save).toHaveBeenLastCalledWith("shorter");
  });

  it("saves once and quietly when all is well", async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useAutosaveField("", save, 600));

    act(() => result.current.change("Calm"));
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(save).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe("saved");
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
