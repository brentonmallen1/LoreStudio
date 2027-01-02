import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "./index";
import { useAIStore } from "../../../stores/aiStore";
import { FEATURE_META } from "../../../components/chronicle/analysis/AnalysisResult";

/**
 * Through the real store and the real client, with only the network stubbed: a field dropped
 * anywhere between the session and the request fails here.
 */
describe("a question sent from Ask about this", () => {
  const fetchMock = vi.fn();
  const reply = (text: string) =>
    new Response(`event: token\ndata: ${JSON.stringify({ delta: text })}\n\nevent: done\ndata: {}\n\n`, {
      headers: { "Content-Type": "text/event-stream" },
    });

  beforeEach(() => {
    useAIStore.setState({ sessions: [], activeSessionId: null });
    fetchMock.mockReset().mockImplementation(() => Promise.resolve(reply("Because of the bell.")));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const store = () => useAIStore.getState();
  const session = (id: string) => store().sessions.find((s) => s.id === id)!;
  /** The chat requests made so far, in order. */
  const requests = () =>
    fetchMock.mock.calls
      .filter(([url]) => String(url).endsWith("/stories/s1/chat"))
      .map(([, init]) => JSON.parse(init.body));
  const settled = (id: string) => vi.waitFor(() => expect(session(id).isStreaming).toBe(false));
  const asked = (request: { messages: { role: string; content: string }[] }) =>
    request.messages.filter((m) => m.role === "user").map((m) => m.content);

  const open = (feature: string) => {
    const report = { feature, heading: "Kept", data: { success: true, data: { found: [feature] } } };
    return { report, id: store().openResultSession({ ...report, context: { storyId: "s1" } }).id };
  };

  it.each([...Object.keys(FEATURE_META), "what-exists"])("%s goes with its report", async (feature) => {
    const { report, id } = open(feature);
    store().sendMessage(id, "Why was this flagged?");
    await settled(id);
    expect(requests()).toHaveLength(1);
    expect(requests()[0]).toMatchObject({ node_id: "__story__", report });
  });

  it("carries the report with every later question, and when asked again", async () => {
    // Given a first question answered
    const { report, id } = open("plot-holes");
    store().sendMessage(id, "Why?");
    await settled(id);
    // When the author asks another, and then asks that one again
    store().sendMessage(id, "What did it miss?");
    await settled(id);
    store().regenerate(id);
    await settled(id);
    // Then each request holds the report
    expect(requests().map(asked)).toEqual([
      ["Why?"],
      ["Why?", "What did it miss?"],
      ["Why?", "What did it miss?"],
    ]);
    expect(requests().map((r) => r.report)).toEqual([report, report, report]);
  });

  it.each([
    ["a refused request", () => Promise.resolve(new Response("", { status: 500 }))],
    ["no network", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("carries the report when asked again after %s", async (_name, fail) => {
    const { report, id } = open("plot-holes");
    fetchMock.mockImplementationOnce(fail);
    store().sendMessage(id, "Why?");
    await settled(id);
    expect(session(id).messages.at(-1)!.content).toContain("Error reaching LLM");
    store().regenerate(id);
    await settled(id);
    expect(session(id).messages.at(-1)!.content).toBe("Because of the bell.");
    expect(requests().map((r) => r.report)).toEqual([report, report]);
  });
});
