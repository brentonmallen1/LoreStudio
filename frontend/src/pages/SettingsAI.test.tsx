import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SettingsAI from "./SettingsAI";

vi.mock("../api/client", () => ({
  api: {
    getAISettings: () =>
      Promise.resolve({ core_prompt: "", core_prompt_is_custom: false, feature_prompts: {} }),
    getAISettingsDefaults: () =>
      Promise.resolve({ core_prompt: "", feature_labels: {}, feature_defaults: {} }),
  },
}));

describe("the core prompt's description", () => {
  it("names the features that go without it", async () => {
    render(<SettingsAI />);
    const text = (await screen.findByText(/Opens the system prompt/)).textContent;
    expect(text).toMatch(/except .*Character Interview.*Panel Interview.*Import Extraction/);
    expect(text).not.toContain("Scene Assistant");
  });
});
