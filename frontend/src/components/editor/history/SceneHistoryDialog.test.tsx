import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../../test/mocks/server";
import { SCENES_REWRITTEN_EVENT } from "../../../lib/sceneEvents";
import SceneHistoryDialog from "./SceneHistoryDialog";

const VERSIONS = [
  { id: "a9", at: "2026-12-15T09:00:00", words: 3, current: true, label: "As it is now" },
  { id: "a4", at: "2026-12-14T21:00:00", words: 4, current: false, label: "" },
];

describe("a scene's history", () => {
  it("opens on the latest earlier version beside the scene now, and puts it back", async () => {
    let restored = "";
    server.use(
      http.get("/api/structure/:id/history", () => HttpResponse.json(VERSIONS)),
      http.get("/api/structure/:id/history/:v", ({ params }) =>
        HttpResponse.json({ id: params.v, content: "<p>The storm came early.</p>" }),
      ),
      http.post("/api/structure/:id/history/:v/restore", ({ params }) => {
        restored = String(params.v);
        return HttpResponse.json({
          id: "s1",
          content: "<p>The storm came early.</p>",
          word_count: 4,
          updated_at: "",
        });
      }),
    );
    const rewritten = vi.fn();
    window.addEventListener(SCENES_REWRITTEN_EVENT, rewritten);
    const onClose = vi.fn();

    render(<SceneHistoryDialog nodeId="s1" current="<p>The storm came.</p>" onClose={onClose} />);

    expect(await screen.findByText(/place differs|places differ/)).toBeTruthy();
    expect(document.querySelector("del")?.textContent).toContain("early");
    fireEvent.click(screen.getByRole("button", { name: "Put this version back" }));

    await waitFor(() => expect(restored).toBe("a4"));
    await waitFor(() => expect(rewritten).toHaveBeenCalled());
    expect(onClose).toHaveBeenCalled();
    window.removeEventListener(SCENES_REWRITTEN_EVENT, rewritten);
  });

  it("says so when there is nothing earlier yet", async () => {
    server.use(http.get("/api/structure/:id/history", () => HttpResponse.json([VERSIONS[0]])));

    render(<SceneHistoryDialog nodeId="s1" current="<p>x</p>" onClose={() => {}} />);

    expect(await screen.findByText(/No earlier versions yet/)).toBeTruthy();
  });
});
