import { afterEach, describe, expect, it, vi } from "vitest";
import { aiChatApi } from "./aiChat";

describe("a chat message on the wire", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function sent(report?: Parameters<typeof aiChatApi.sendChatMessage>[9]) {
    const fetchMock = vi.fn().mockResolvedValue(new Response(""));
    vi.stubGlobal("fetch", fetchMock);
    const none = undefined;
    await aiChatApi.sendChatMessage("s1", "__story__", [], none, none, none, none, none, none, report);
    return JSON.parse(fetchMock.mock.calls[0][1].body);
  }

  it("holds the report it is about", async () => {
    const report = { feature: "plot-holes", heading: "Plot Holes", data: { holes: ["The bell"] } };
    expect((await sent(report)).report).toEqual(report);
  });

  it("has none for any other chat", async () => {
    expect((await sent()).report).toBeNull();
  });
});
