import { create } from "zustand";
import { PREFS_ADOPTED_EVENT, rememberPref } from "../lib/preferences/accountPrefs";

/**
 * How the prose sits on the page while you write, kept on the account (`rememberPref`):
 *
 * - **Line spacing:** the prose's line height, set as `--editor-line-height` (SceneEditor.module.css).
 * - **Typewriter scrolling:** the line being written stays at the same height on screen, the
 *   page moving under it (components/editor/TypewriterExtension.ts). Off by default.
 * - **Formatting toolbar on selection:** bold, italic and strikethrough in the selection
 *   toolbar over selected prose (components/editor/formatMarks.ts). On by default.
 */
export type LineSpacing = "snug" | "normal" | "airy" | "double";

export const LINE_SPACINGS: { value: LineSpacing; label: string; height: number }[] = [
  { value: "snug", label: "Snug", height: 1.6 },
  { value: "normal", label: "Normal", height: 1.95 },
  { value: "airy", label: "Airy", height: 2.2 },
  { value: "double", label: "Double", height: 2.5 },
];

interface WritingComfortState {
  lineSpacing: LineSpacing;
  setLineSpacing: (spacing: LineSpacing) => void;
  typewriter: boolean;
  setTypewriter: (on: boolean) => void;
  formatToolbar: boolean;
  setFormatToolbar: (on: boolean) => void;
}

type Saved = Pick<WritingComfortState, "lineSpacing" | "typewriter" | "formatToolbar">;

function readSaved(): Saved {
  try {
    const spacing = localStorage.getItem("ls_line_spacing");
    return {
      lineSpacing: (LINE_SPACINGS.some((s) => s.value === spacing) ? spacing : "normal") as LineSpacing,
      typewriter: localStorage.getItem("ls_typewriter") === "on",
      formatToolbar: localStorage.getItem("ls_format_toolbar") !== "off",
    };
  } catch {
    return { lineSpacing: "normal", typewriter: false, formatToolbar: true };
  }
}

function apply(lineSpacing: LineSpacing, typewriter: boolean) {
  const root = document.documentElement;
  const height = LINE_SPACINGS.find((s) => s.value === lineSpacing)?.height ?? 1.95;
  root.style.setProperty("--editor-line-height", String(height));
  root.dataset.typewriter = typewriter ? "on" : "off";
}

const saved = readSaved();
apply(saved.lineSpacing, saved.typewriter);

export const useWritingComfortStore = create<WritingComfortState>((set, get) => ({
  ...saved,
  setLineSpacing: (lineSpacing) => {
    rememberPref("ls_line_spacing", lineSpacing);
    apply(lineSpacing, get().typewriter);
    set({ lineSpacing });
  },
  setTypewriter: (typewriter) => {
    rememberPref("ls_typewriter", typewriter ? "on" : "off");
    apply(get().lineSpacing, typewriter);
    set({ typewriter });
  },
  setFormatToolbar: (formatToolbar) => {
    rememberPref("ls_format_toolbar", formatToolbar ? "on" : "off");
    set({ formatToolbar });
  },
}));

// The account's choices replaced the browser's (another device chose them): show them.
window.addEventListener(PREFS_ADOPTED_EVENT, () => {
  const next = readSaved();
  apply(next.lineSpacing, next.typewriter);
  useWritingComfortStore.setState(next);
});
