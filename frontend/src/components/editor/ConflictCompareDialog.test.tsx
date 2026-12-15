import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ConflictCompareDialog from "./ConflictCompareDialog";
import type { AutosaveState } from "./useSceneAutosave";

function autosave(): AutosaveState {
  return {
    conflict: { node: { id: "s1", content: "<p>The tide went out.</p>" } },
    mine: () => "<p>The tide came in.</p>",
    keepMine: vi.fn(),
    takeTheirs: vi.fn(),
  } as unknown as AutosaveState;
}

describe("a save conflict, compared before choosing", () => {
  it("shows both copies with what differs, and either choice closes it", () => {
    const state = autosave();
    const onClose = vi.fn();
    render(<ConflictCompareDialog autosave={state} onClose={onClose} />);

    expect(screen.getByText("Your text")).toBeTruthy();
    expect(screen.getByText("Saved elsewhere")).toBeTruthy();
    expect(document.querySelector("del")?.textContent).toContain("came in");
    expect(document.querySelector("ins")?.textContent).toContain("went out");

    fireEvent.click(screen.getByRole("button", { name: "Take theirs" }));
    expect(state.takeTheirs).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
