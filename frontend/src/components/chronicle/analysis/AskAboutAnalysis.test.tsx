import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useAIStore } from "../../../stores/aiStore";
import { usePanelStore } from "../../../stores/panelStore";
import type { ActivityLog } from "../../../types";
import AskAboutAnalysis from "./AskAboutAnalysis";

vi.mock("../../../lib/mode", () => ({ useAIAvailable: () => true }));

const log = {
  story_id: "s1",
  metadata_: { feature: "continuity-check", result: { success: true, data: { issues: [] } } },
} as unknown as ActivityLog;

describe("AskAboutAnalysis", () => {
  beforeEach(() => {
    useAIStore.setState({ sessions: [], activeSessionId: null });
    usePanelStore.setState({ open: false, showing: "scene" });
  });

  it("opens the Assistant on the analysis when the panel is shut", () => {
    // Given the side panel is shut
    render(<AskAboutAnalysis log={log} label="Continuity Check" />);
    // When the writer asks about the analysis
    fireEvent.click(screen.getByRole("button", { name: "Ask about this" }));
    // Then the panel is open on the Assistant, with that analysis in front
    const { sessions, activeSessionId } = useAIStore.getState();
    expect(sessions.find((s) => s.id === activeSessionId)?.title).toBe("Continuity Check");
    expect(usePanelStore.getState()).toMatchObject({ open: true, showing: "assistant" });
  });
});
