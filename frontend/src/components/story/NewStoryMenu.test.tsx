import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import NewStoryMenu from "./NewStoryMenu";

const SAMPLES = {
  available: true,
  missing: ["Sample: Screenplay · The Last Lighthouse"],
  samples: [
    { title: "Sample: Novel · The Last Lighthouse", loaded: true, needs: [] },
    {
      title: "Sample: Screenplay · The Last Lighthouse",
      loaded: false,
      needs: ["Sample: Novel · The Last Lighthouse"],
    },
  ],
};

describe("New story and its menu", () => {
  it("starts a story with one click, and offers a series and each missing sample by kind", async () => {
    let asked: unknown = null;
    server.use(
      http.get("/api/system/examples", () => HttpResponse.json(SAMPLES)),
      http.post("/api/system/examples", async ({ request }) => {
        asked = await request.json();
        return HttpResponse.json({
          ...SAMPLES,
          missing: [],
          added: ["Sample: Screenplay · The Last Lighthouse"],
        });
      }),
      http.get("/api/stories", () => HttpResponse.json([])),
    );
    const onNewStory = vi.fn();
    render(<NewStoryMenu onNewStory={onNewStory} onNewSeries={() => {}} />);

    fireEvent.click(screen.getByRole("button", { name: "New story" }));
    expect(onNewStory).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /More ways to start/ }));
    expect(await screen.findByRole("menuitem", { name: /New series/ })).toBeTruthy();
    const screenplay = await screen.findByRole("menuitem", { name: /Screenplay: The Last Lighthouse/ });
    expect(screen.queryByRole("menuitem", { name: /Novel: The Last Lighthouse/ })).toBeNull();

    fireEvent.click(screenplay);
    await waitFor(() => expect(asked).toEqual({ titles: ["Sample: Screenplay · The Last Lighthouse"] }));
  });
});
