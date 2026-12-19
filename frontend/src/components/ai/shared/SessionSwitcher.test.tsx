import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { AISession } from "../../../stores/aiStore";
import SessionSwitcher from "./SessionSwitcher";

const listChronicleSessions = vi.fn();
vi.mock("../../../api/client", () => ({
  api: { listChronicleSessions: (...a: unknown[]) => listChronicleSessions(...a) },
}));

const plan = {
  id: "tab1",
  type: "scene-plan",
  context: { storyId: "s1", nodeId: "n1" },
  resolvedNames: {},
  messages: [],
} as unknown as AISession;

describe("the Assistant's recent conversations", () => {
  it("lists this subject's kept conversations and links to all of them in the Chronicle", async () => {
    // Given one scene plan kept for this scene
    listChronicleSessions.mockResolvedValue({
      sessions: [
        {
          id: "c1",
          story_id: "s1",
          context_type: "scene-plan",
          context_id: "n1",
          context_label: "The Lamp Room",
          title: "",
          archived: false,
          updated_at: "2026-12-19T10:00:00Z",
          message_count: 2,
          last_message_preview: null,
        },
      ],
      total: 1,
    });
    // When the Assistant's recent list opens on a scene plan session
    render(
      <MemoryRouter>
        <SessionSwitcher session={plan} onClose={() => {}} />
      </MemoryRouter>,
    );
    // Then it reads the scene's scene plans from the one history, and links to the whole of it
    expect(await screen.findByText("Scene plan: The Lamp Room")).toBeTruthy();
    await waitFor(() =>
      expect(listChronicleSessions).toHaveBeenCalledWith(
        expect.objectContaining({
          story_id: "s1",
          context_type: "scene-plan",
          context_id: "n1",
          page_size: 8,
        }),
      ),
    );
    expect(screen.getByRole("link", { name: /All conversations/ }).getAttribute("href")).toBe(
      "/stories/s1/chronicle/conversations",
    );
  });
});
