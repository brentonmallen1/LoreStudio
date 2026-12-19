import { afterEach, describe, expect, it } from "vitest";
import { useWritingComfortStore } from "./writingComfortStore";
import { ACCOUNT_PREFS, PREFS_ADOPTED_EVENT } from "../lib/preferences/accountPrefs";
import { typewriterOffset, WRITING_LINE } from "../components/editor/TypewriterExtension";

afterEach(() => {
  useWritingComfortStore.getState().setLineSpacing("normal");
  useWritingComfortStore.getState().setTypewriter(false);
  useWritingComfortStore.getState().setFormatToolbar(true);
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

describe("the formatting toolbar on selection", () => {
  it("is on until the writer turns it off, and the choice follows the account", () => {
    // Given a browser that has never chosen
    localStorage.removeItem("ls_format_toolbar");
    // Then the toolbar is on
    expect(useWritingComfortStore.getState().formatToolbar).toBe(true);
    // When the writer turns it off
    useWritingComfortStore.getState().setFormatToolbar(false);
    // Then it is off and kept under an account pref
    expect(useWritingComfortStore.getState().formatToolbar).toBe(false);
    expect(localStorage.getItem("ls_format_toolbar")).toBe("off");
    expect(ACCOUNT_PREFS).toContain("ls_format_toolbar");
  });

  it("takes another device's choice when the account's prefs arrive", () => {
    // Given the account chose off on another device
    localStorage.setItem("ls_format_toolbar", "off");
    // When the account's prefs replace the browser's
    window.dispatchEvent(new Event(PREFS_ADOPTED_EVENT));
    // Then the toolbar is off here too
    expect(useWritingComfortStore.getState().formatToolbar).toBe(false);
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
