import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PageErrorBoundary } from "./AppTrouble";

let broken = true;
function Page() {
  if (broken) throw new Error("drawn wrong");
  return <p>The page</p>;
}

afterEach(() => {
  broken = true;
  vi.restoreAllMocks();
});

describe("a page that fails to draw", () => {
  it("says so in place of a blank window, and draws again on Try again", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <MemoryRouter>
        <PageErrorBoundary>
          <Page />
        </PageErrorBoundary>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: "This page stopped working" })).toBeTruthy();

    broken = false;
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));

    expect(screen.getByText("The page")).toBeTruthy();
  });
});
