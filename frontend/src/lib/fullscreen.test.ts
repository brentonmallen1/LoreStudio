import { afterEach, describe, expect, it, vi } from "vitest";
import { canFullscreen, toggleFullscreen } from "./fullscreen";

afterEach(() => vi.restoreAllMocks());

describe("full screen", () => {
  it("asks the browser for the whole page, and gives it back", async () => {
    const enter = vi.fn().mockResolvedValue(undefined);
    const leave = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, "fullscreenEnabled", { configurable: true, value: true });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: enter,
    });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: leave });

    expect(canFullscreen()).toBe(true);
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    await toggleFullscreen();
    expect(enter).toHaveBeenCalled();

    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.documentElement,
    });
    await toggleFullscreen();
    expect(leave).toHaveBeenCalled();
  });

  it("stays quiet when the browser refuses", async () => {
    Object.defineProperty(document, "fullscreenElement", { configurable: true, value: null });
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error("no gesture")),
    });

    await expect(toggleFullscreen()).resolves.toBeUndefined();
  });
});
