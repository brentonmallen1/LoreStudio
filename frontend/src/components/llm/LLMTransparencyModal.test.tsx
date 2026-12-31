import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import LLMTransparencyModal from "./LLMTransparencyModal";

describe("what the AI would be sent", () => {
  it("shows the whole system prompt, not only the feature's part of it", () => {
    const preview = {
      context_type: "scene-chat",
      system_prompt: "FEATURE PART",
      composed_prompt: "CORE AND RULES, then FEATURE PART",
      user_message: "Hello",
      model: "m",
      sources: [],
    };
    render(<LLMTransparencyModal isOpen onClose={() => {}} data={{ preview, response: "" }} />);
    expect(screen.getByText("CORE AND RULES, then FEATURE PART")).toBeTruthy();
  });
});
