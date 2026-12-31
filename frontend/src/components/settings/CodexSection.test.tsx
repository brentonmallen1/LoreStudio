import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CodexSection from "./CodexSection";
import { useStoryStore } from "../../stores/storyStore";
import type { Story } from "../../types";

vi.mock("../../api/client", () => ({ api: { ollamaModels: () => Promise.resolve({ models: [] }) } }));
vi.mock("../../hooks/useJobs", () => ({
  useJobs: () => ({ jobs: [], refresh: () => {} }),
  useOnJobFinished: () => {},
}));
vi.mock("../../api/codex", () => ({
  codexApi: {
    settings: () => Promise.resolve({ embed_model: null, effective_embed_model: "nomic-embed-text" }),
    indexStats: () =>
      Promise.resolve({
        chunks: 4,
        embedded: 0,
        pending: 4,
        bytes: 0,
        dim: 0,
        models: [],
        backend: "python",
      }),
  },
}));

describe("Settings › Codex", () => {
  it("does not say a story is indexed when none of its passages is embedded", async () => {
    useStoryStore.setState({ stories: [{ id: "s", title: "The Last Lighthouse" } as Story] });
    render(<CodexSection />);
    expect(await screen.findByText(/No passage is embedded/)).toBeTruthy();
    expect(screen.queryByText(/Indexed with/)).toBeNull();
  });
});
