import { afterEach, describe, expect, it } from "vitest";
import { useWritingComfortStore } from "./writingComfortStore";
import { typewriterOffset, WRITING_LINE } from "../components/editor/TypewriterExtension";

afterEach(() => {
  useWritingComfortStore.getState().setLineSpacing("normal");
  useWritingComfortStore.getState().setTypewriter(false);
});

describe("how the prose sits on the page", () => {
  it("sets the prose's line height, and keeps the choice for next time", () => {
    useWritingComfortStore.getState().setLineSpacing("double");

    expect(document.documentElement.style.getPropertyValue("--editor-line-height")).toBe("2.5");
    expect(localStorage.getItem("ls_line_spacing")).toBe("double");
  });

  it("marks the page for typewriter scrolling, and keeps it", () => {
    useWritingComfortStore.getState().setTypewriter(true);

    expect(document.documentElement.dataset.typewriter).toBe("on");
    expect(localStorage.getItem("ls_typewriter")).toBe("on");
  });
});

describe("typewriter scrolling", () => {
  it("scrolls the caret to the writing line, a little under the middle of the area", () => {
    const line = 100 + 800 * WRITING_LINE;
    expect(typewriterOffset(line, 100, 800)).toBe(0);
    expect(typewriterOffset(line + 40, 100, 800)).toBe(40);
    expect(typewriterOffset(line - 25, 100, 800)).toBe(-25);
  });
});
