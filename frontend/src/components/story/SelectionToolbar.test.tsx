import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SelectionToolbar from "./SelectionToolbar";
import { FORMAT_MARKS } from "../editor/formatMarks";
import { SHORTCUTS, formatCombo } from "../../lib/keyboard/shortcuts";

const rect = { top: 200, bottom: 220, left: 100, width: 80, height: 20 } as DOMRect;

function toolbar(props: Partial<Parameters<typeof SelectionToolbar>[0]> = {}) {
  return render(
    <SelectionToolbar
      selectionRect={rect}
      onOpenCoach={vi.fn()}
      onAddNote={vi.fn()}
      showAI={false}
      {...props}
    />,
  );
}

describe("formatting in the selection toolbar", () => {
  it("shows each mark as a named button whose tooltip gives its key, pressed when the words have it", () => {
    // Given selected words that are already italic
    toolbar({ formats: [...FORMAT_MARKS], isFormatActive: (m) => m === "italic", onFormat: vi.fn() });
    // Then each mark is a button named for it, the tooltip naming the key from the table
    const bold = screen.getByRole("button", { name: "Bold" });
    expect(bold.title).toBe(`Bold (${formatCombo(SHORTCUTS.bold.combo)})`);
    expect(bold.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Italic" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Strikethrough" })).toBeTruthy();
  });

  it("applies the mark on a click without taking focus from the prose", () => {
    // Given the toolbar over selected prose
    const onFormat = vi.fn();
    toolbar({ formats: [...FORMAT_MARKS], onFormat });
    const bold = screen.getByRole("button", { name: "Bold" });
    // When the button is pressed
    const press = createEvent.mouseDown(bold);
    fireEvent(bold, press);
    fireEvent.click(bold);
    // Then the press never moves focus, and the mark is applied
    expect(press.defaultPrevented).toBe(true);
    expect(onFormat).toHaveBeenCalledWith("bold");
  });

  it("shows no formatting when there is none to offer (a script, or the toolbar turned off)", () => {
    toolbar({ formats: [], onFormat: vi.fn() });
    expect(screen.queryByRole("button", { name: "Bold" })).toBeNull();
    expect(screen.getByRole("button", { name: /Note/ })).toBeTruthy();
  });

  it("shows nothing at all without a selection", () => {
    toolbar({ selectionRect: null, formats: [...FORMAT_MARKS], onFormat: vi.fn() });
    expect(screen.queryByRole("toolbar")).toBeNull();
  });
});
