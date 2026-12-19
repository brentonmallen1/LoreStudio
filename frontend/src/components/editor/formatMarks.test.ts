import { Editor, getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { FORMAT_MARKS, formatMarksFor, formatTitle } from "./formatMarks";
import { proseStarterKit } from "./starterKit";
import { SHORTCUTS, formatCombo } from "../../lib/keyboard/shortcuts";

const prose = getSchema([proseStarterKit()]);
const marks = (list: { mark: string }[]) => list.map((m) => m.mark);

describe("the selection toolbar's formatting", () => {
  it("offers bold, italic and strikethrough over prose, and no underline, which the prose leaves out", () => {
    // Given the prose editor's own schema, with the toolbar on
    // When the marks to offer are asked for
    const offered = formatMarksFor(prose, "prose", true);
    // Then the three kept marks are offered, and underline is not in the schema to offer
    expect(marks(offered)).toEqual(["bold", "italic", "strike"]);
    expect(prose.marks.underline).toBeUndefined();
  });

  it("offers nothing while the writer has the toolbar off", () => {
    expect(formatMarksFor(prose, "prose", false)).toEqual([]);
  });

  it("offers nothing in a screenplay or a play, whose elements keep their own style", () => {
    expect(formatMarksFor(prose, "screenplay", true)).toEqual([]);
    expect(formatMarksFor(prose, "stage_play", true)).toEqual([]);
  });

  it("offers only the marks the editor's schema has", () => {
    // Given a schema without strikethrough
    const noStrike = getSchema([proseStarterKit({ strike: false })]);
    // Then strikethrough is not offered
    expect(marks(formatMarksFor(noStrike, "prose", true))).toEqual(["bold", "italic"]);
  });

  it("names each mark's key from the shortcut table in its tooltip", () => {
    const bold = FORMAT_MARKS.find((m) => m.mark === "bold")!;
    expect(formatTitle(bold)).toBe(`Bold (${formatCombo(SHORTCUTS.bold.combo)})`);
  });

  it("lists the keys TipTap actually binds, so the tooltip never names a key that does nothing", () => {
    const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
    for (const m of FORMAT_MARKS) {
      // Given selected prose
      const editor = new Editor({ extensions: [proseStarterKit()], content: "<p>The tide went out.</p>" });
      editor.commands.selectAll();
      // When the table's combo is pressed
      const parts = SHORTCUTS[m.shortcut].combo.split("+");
      const event = new KeyboardEvent("keydown", {
        key: parts[parts.length - 1],
        metaKey: isMac && parts.includes("mod"),
        ctrlKey: !isMac && parts.includes("mod"),
        shiftKey: parts.includes("shift"),
        altKey: parts.includes("alt"),
      });
      editor.view.someProp("handleKeyDown", (f) => f(editor.view, event));
      // Then the words take the mark
      expect(editor.isActive(m.mark), `${m.mark} from ${SHORTCUTS[m.shortcut].combo}`).toBe(true);
      editor.destroy();
    }
  });
});
