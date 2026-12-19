import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../../stores/aiStore";
import { useStoryStore } from "../../../stores/storyStore";
import type { StructureNode } from "../../../types";
import ScenePlanMode from "./ScenePlanMode";

const PLAN = {
  synopsis: "The lamp fails.",
  entry_state: "Calm",
  key_events: ["Lamp fails", "Keeper climbs"],
};
const sendScenePlanMessage = vi.fn();
const updateNode = vi.fn();

vi.mock("../../../api/scenePlan", () => ({
  scenePlanApi: { send: (...a: unknown[]) => sendScenePlanMessage(...a) },
}));
// Every other call the session's shell makes (model info, recent sessions) answers emptily.
vi.mock("../../../api/client", () => ({
  api: new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "updateNode") return (...a: unknown[]) => updateNode(...a);
        return () => Promise.resolve({ sessions: [], total: 0 });
      },
    },
  ),
}));

const node = { id: "n1", title: "The Lamp Room", synopsis: "Old line" } as unknown as StructureNode;

function seed(messages: AISession["messages"] = []): AISession {
  const session: AISession = {
    id: "sess1",
    type: "scene-plan",
    context: { storyId: "s1", nodeId: "n1" },
    resolvedNames: { nodeName: "The Lamp Room" },
    messages,
    contextLocked: messages.length > 0,
    isStreaming: false,
    createdAt: "2026-12-19T10:00:00Z",
  };
  useAIStore.setState({ sessions: [session], activeSessionId: session.id });
  return session;
}

function Mode() {
  const session = useAIStore((s) => s.sessions[0]);
  return <ScenePlanMode session={session} />;
}

describe("Scene Planner as an Assistant session", () => {
  beforeEach(() => {
    sendScenePlanMessage.mockReset();
    updateNode.mockReset();
    useStoryStore.setState({ activeNode: node, structure: [node] });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks for a plan with the author's notes and keeps the turn in the session", async () => {
    // Given a new planner session and a model that answers with a plan
    seed();
    sendScenePlanMessage.mockResolvedValue({ success: true, data: PLAN, chronicle_session_id: "c1" });
    render(<Mode />);

    // When the author says what they know and asks for a plan
    fireEvent.change(screen.getByLabelText(/What do you already know/), { target: { value: "A storm" } });
    fireEvent.click(screen.getByRole("button", { name: /Plan this scene/ }));

    // Then the plan is asked for this scene with the notes, and kept with its Chronicle id
    await screen.findByText("The lamp fails.");
    expect(sendScenePlanMessage.mock.calls[0].slice(0, 2)).toEqual(["s1", "n1"]);
    expect(sendScenePlanMessage.mock.calls[0][3]).toMatchObject({ initialNotes: "A storm" });
    const kept = useAIStore.getState().sessions[0];
    expect(kept.chronicleSessionId).toBe("c1");
    expect(kept.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("writes a field to the scene sheet only after the author confirms", async () => {
    // Given a plan in the session
    seed([
      { role: "user", content: "Help me plan this scene." },
      { role: "assistant", content: JSON.stringify(PLAN) },
    ]);
    updateNode.mockResolvedValue({ ...node, synopsis: "The lamp fails." });
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    vi.stubGlobal("confirm", confirm);
    render(<Mode />);
    const [applyWhatHappens] = screen.getAllByRole("button", { name: "Apply to the scene sheet" });

    // When the author declines once, then confirms
    fireEvent.click(applyWhatHappens);
    fireEvent.click(applyWhatHappens);

    // Then the question named what it replaces, and only the confirmed Apply wrote
    await waitFor(() => expect(updateNode).toHaveBeenCalledTimes(1));
    expect(confirm.mock.calls[0][0]).toContain("What happens, replacing “Old line”");
    expect(updateNode).toHaveBeenCalledWith("n1", { synopsis: "The lamp fails." });
  });

  it("applies every field the sheet takes at once", async () => {
    // Given a plan in the session
    seed([
      { role: "user", content: "Help me plan this scene." },
      { role: "assistant", content: JSON.stringify(PLAN) },
    ]);
    updateNode.mockResolvedValue(node);
    vi.stubGlobal(
      "confirm",
      vi.fn(() => true),
    );
    render(<Mode />);

    // When the author chooses Apply all
    fireEvent.click(screen.getByRole("button", { name: "Apply all to the scene sheet" }));

    // Then one update carries every filled field
    await waitFor(() =>
      expect(updateNode).toHaveBeenCalledWith("n1", {
        synopsis: "The lamp fails.",
        entry_state: "Calm",
        key_events: "Lamp fails\nKeeper climbs",
      }),
    );
  });

  it("keeps a plan being asked for when the session is put away and opened again", async () => {
    // Given a plan asked for that has not come back yet
    seed();
    let answer: (v: unknown) => void = () => {};
    sendScenePlanMessage.mockReturnValue(new Promise((r) => (answer = r)));
    const first = render(<Mode />);
    fireEvent.click(screen.getByRole("button", { name: /Plan this scene/ }));
    await screen.findByText("Planning…");

    // When the panel is closed and opened again while it is still planning
    first.unmount();
    render(<Mode />);

    // Then it is still planning, with no form to send a second request from
    expect(screen.getByText("Planning…")).toBeTruthy();
    expect(screen.queryByLabelText(/What do you already know/)).toBeNull();

    // And the plan lands in the session once, kept with its Chronicle id
    answer({ success: true, data: PLAN, chronicle_session_id: "c1" });
    await screen.findByText("The lamp fails.");
    expect(sendScenePlanMessage).toHaveBeenCalledTimes(1);
    const kept = useAIStore.getState().sessions[0];
    expect(kept.chronicleSessionId).toBe("c1");
    expect(kept.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("keeps each scene's notes to its own planner session", () => {
    // Given two planner sessions, for two scenes
    const a = seed();
    const b = { ...a, id: "sess2", context: { storyId: "s1", nodeId: "n2" } };
    useAIStore.setState({ sessions: [a, b], activeSessionId: a.id });
    function Active() {
      const session = useAIStore((s) => s.sessions.find((x) => x.id === s.activeSessionId)!);
      return <ScenePlanMode session={session} />;
    }
    render(<Active />);

    // When the author writes notes in the first, then switches to the second
    fireEvent.change(screen.getByLabelText(/What do you already know/), { target: { value: "A storm" } });
    act(() => useAIStore.getState().setActiveSession("sess2"));

    // Then the second starts empty, and the first still has its notes
    expect((screen.getByLabelText(/What do you already know/) as HTMLTextAreaElement).value).toBe("");
    act(() => useAIStore.getState().setActiveSession("sess1"));
    expect((screen.getByLabelText(/What do you already know/) as HTMLTextAreaElement).value).toBe("A storm");
  });
});
