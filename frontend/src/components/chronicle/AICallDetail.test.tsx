import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiCallsApi, type AICall } from "../../api/aiCalls";
import AICallDetail from "./AICallDetail";

const call: AICall = {
  id: "c1",
  feature: "pacing",
  feature_label: "Pacing check",
  classification: "analyse",
  story_id: null,
  created_at: "2026-10-15T00:00:00Z",
  status: "cancelled",
  model: "gemma4",
  tokens_in: null,
  tokens_out: null,
  latency_ms: null,
  starred: false,
  payload: null,
};
const show = (over: Partial<AICall> = {}) => {
  vi.spyOn(aiCallsApi, "get").mockResolvedValue({ ...call, ...over });
  render(<AICallDetail logId="c1" />);
};

describe("one AI call in the Chronicle", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("says what kind of feature it was in words, not as it is stored", async () => {
    show();
    expect(await screen.findByText("Analyzes")).toBeTruthy();
    expect(screen.queryByText("analyse")).toBeNull();
  });

  it("shows a kind it does not know as it is", async () => {
    show({ classification: "older-kind" });
    expect(await screen.findByText("older-kind")).toBeTruthy();
  });

  it("copies the status in words", async () => {
    const writeText = vi.fn();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    show();
    fireEvent.click(await screen.findByRole("button", { name: /Copy as Markdown/ }));
    expect(writeText.mock.calls[0][0]).toContain("gemma4 · You stopped this call · ");
    vi.unstubAllGlobals();
  });
});
