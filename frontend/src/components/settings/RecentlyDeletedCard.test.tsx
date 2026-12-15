import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../test/mocks/server";
import RecentlyDeletedCard from "./RecentlyDeletedCard";

const GONE = {
  story_id: "s1",
  title: "The Last Lighthouse",
  deleted_at: "2026-12-14T21:00:00",
  word_count: 3528,
  kept_until: "2027-01-13T21:00:00",
};

describe("recently deleted stories", () => {
  it("lists them and brings one back", async () => {
    let restored = "";
    server.use(
      http.get("/api/deleted-stories", () => HttpResponse.json([GONE])),
      http.post("/api/deleted-stories/:id/restore", ({ params }) => {
        restored = String(params.id);
        return HttpResponse.json({ story_id: GONE.story_id, title: GONE.title });
      }),
      http.get("/api/stories", () => HttpResponse.json([])),
    );
    render(<RecentlyDeletedCard />);

    expect(await screen.findByText("The Last Lighthouse")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Bring it back" }));

    await waitFor(() => expect(restored).toBe("s1"));
    await waitFor(() => expect(screen.getByText("Nothing deleted in the last 30 days.")).toBeTruthy());
  });
});
