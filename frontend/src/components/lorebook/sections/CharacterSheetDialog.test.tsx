import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStoryStore } from "../../../stores/storyStore";
import { useToastStore } from "../../../stores/toastStore";
import { server } from "../../../test/mocks/server";
import type { Character } from "../../../types";
import CharactersSection from "./CharactersSection";

const listAssets = vi.hoisted(() => vi.fn());
vi.mock("../../../api/client", () => {
  const api = new Proxy(
    {},
    { get: (_, name) => (name === "listAssets" ? listAssets : () => Promise.resolve([])) },
  );
  return { api, default: api };
});
// The sheet's own cards load their data and are tested where they live.
vi.mock("../EntitySheet", async (original) => ({
  ...(await original<typeof import("../EntitySheet")>()),
  default: ({ more }: { more: { label: string; onSelect: () => void }[] }) => (
    <div>
      {more.map((m) => (
        <button key={m.label} type="button" onClick={m.onSelect}>
          {m.label}
        </button>
      ))}
    </div>
  ),
}));

const STARTING = ["Key facts", "Looks and manner", "Background", "Wants"];
const ALL = [
  ...STARTING,
  "Relationships",
  "Arc",
  "What they hide",
  "Identity",
  "In their own words",
  "Planning notes",
];

let asked: URL[] = [];
let sent: Headers[] = [];
let saved: string[] = [];

/** The pills that are on, in the order they stand in the dialog. */
const on = (group: string) =>
  within(screen.getByRole("group", { name: group }))
    .getAllByRole("button")
    .filter((b) => b.getAttribute("aria-pressed") === "true")
    .map((b) => b.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const open = () => press("Download character sheet");

const CANNOT_PRINT = "This portrait's file type can't be printed. Use a PNG or JPEG to include one.";
/** An asset of this type, attached to `object_id` in this role. */
const asset = (mime_type: string, role = "portrait", object_id = "c1", day = "01") => ({
  mime_type,
  attachments: [{ object_type: "character", object_id, role, created_at: `2027-01-${day}T09:00:00` }],
});

describe("Download character sheet", () => {
  beforeEach(() => {
    asked = [];
    sent = [];
    saved = [];
    listAssets.mockReset().mockResolvedValue([]);
    localStorage.setItem("ls_token", "a-token");
    useToastStore.setState({ toasts: [] });
    useStoryStore.setState({
      characters: [{ id: "c1", story_id: "s1", name: "Zoë Nguyễn" } as Character],
    });
    URL.createObjectURL = vi.fn(() => "blob:sheet");
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download);
    });
    server.use(
      http.get("/api/characters/c1/sheet", ({ request }) => {
        asked.push(new URL(request.url));
        sent.push(request.headers);
        const name = encodeURIComponent("Zoë Nguyễn - character sheet.pdf");
        return new HttpResponse("%PDF", {
          headers: { "Content-Disposition": `attachment; filename*=UTF-8''${name}` },
        });
      }),
    );
    render(
      <MemoryRouter initialEntries={["/stories/s1/lorebook/characters/c1"]}>
        <Routes>
          <Route path="/stories/:storyId/lorebook/characters/:entryId?" element={<CharactersSection />} />
        </Routes>
      </MemoryRouter>,
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    useStoryStore.setState({ characters: [] });
  });

  it("opens with ten parts, the first four on, and Letter paper", () => {
    open();
    expect(screen.getByRole("dialog", { name: "Zoë Nguyễn: character sheet" })).toBeTruthy();
    const pills = within(screen.getByRole("group", { name: "On the sheet" })).getAllByRole("button");
    expect(pills.map((b) => b.textContent)).toEqual(ALL);
    expect(on("On the sheet")).toEqual(STARTING);
    expect(on("Paper")).toEqual(["Letter"]);
    expect(
      screen.getByText(
        "The parts that start off give away the most. Background and the traits you added can also give the story away.",
      ),
    ).toBeTruthy();
  });

  it("asks for exactly the parts that are on", async () => {
    open();
    press("Arc");
    press("Wants");
    press("Download PDF");
    await waitFor(() => expect(saved).toEqual(["Zoë Nguyễn - character sheet.pdf"]));
    expect(asked[0].searchParams.getAll("parts")).toEqual(["key_facts", "looks", "background", "arc"]);
    expect(asked[0].searchParams.get("page_size")).toBe("letter");
    expect(sent[0].get("Authorization")).toBe("Bearer a-token");
    expect(sent[0].get("X-Local-Day")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("names every part the way the server does", async () => {
    open();
    for (const name of ALL.slice(4)) press(name);
    press("Download PDF");
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].searchParams.getAll("parts")).toEqual([
      "key_facts",
      "looks",
      "background",
      "wants",
      "relationships",
      "arc",
      "hides",
      "identity",
      "own_words",
      "planning",
    ]);
  });

  it("prints on A4 when it is chosen", async () => {
    open();
    press("A4");
    expect(on("Paper")).toEqual(["A4"]);
    press("Download PDF");
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0].searchParams.get("page_size")).toBe("a4");
  });

  it("opens with the starting parts again, whatever was chosen last", () => {
    open();
    press("Arc");
    press("Key facts");
    press("A4");
    expect(on("On the sheet")).not.toEqual(STARTING);
    press("Close dialog");
    expect(screen.queryByRole("dialog")).toBeNull();
    open();
    expect(on("On the sheet")).toEqual(STARTING);
    expect(on("Paper")).toEqual(["Letter"]);
  });

  it("says so when the sheet could not be made", async () => {
    server.use(
      http.get("/api/characters/c1/sheet", () =>
        HttpResponse.json({ detail: "Character not found" }, { status: 404 }),
      ),
    );
    open();
    press("Download PDF");
    await waitFor(() =>
      expect(useToastStore.getState().toasts.map((t) => t.text)).toEqual(["Character not found"]),
    );
    expect(saved).toEqual([]);
    expect(screen.getByRole("button", { name: "Download PDF" })).toHaveProperty("disabled", false);
  });

  it.each(["image/svg+xml", "image/tiff"])(
    "says that a portrait stored as %s can't be printed",
    async (type) => {
      listAssets.mockResolvedValue([asset("image/png", "reference"), asset(type)]);
      open();
      expect(await screen.findByText(CANNOT_PRINT)).toBeTruthy();
      expect(listAssets).toHaveBeenCalledWith("s1");
    },
  );

  it.each([
    ["a PNG portrait", [asset("image/png")]],
    ["an animated PNG portrait", [asset("image/apng")]],
    ["a JPEG portrait", [asset("image/jpeg")]],
    ["a WebP portrait", [asset("image/webp")]],
    ["a GIF portrait", [asset("image/gif")]],
    ["an AVIF portrait", [asset("image/avif")]],
    ["no portrait", []],
    [
      "an SVG that is not their portrait",
      [asset("image/svg+xml", "reference"), asset("image/svg+xml", "portrait", "c2")],
    ],
  ])("says nothing about the file type with %s", async (_, assets) => {
    listAssets.mockResolvedValue(assets);
    open();
    await act(async () => {});
    expect(listAssets).toHaveBeenCalledWith("s1");
    expect(screen.queryByText(CANNOT_PRINT)).toBeNull();
  });

  it("speaks of the portrait the sheet prints, the one set first, when there are two", async () => {
    listAssets.mockResolvedValue([
      asset("image/png", "portrait", "c1", "02"),
      asset("image/svg+xml", "portrait", "c1", "01"),
    ]);
    open();
    expect(await screen.findByText(CANNOT_PRINT)).toBeTruthy();
    press("Close dialog");
    listAssets
      .mockClear()
      .mockResolvedValue([
        asset("image/svg+xml", "portrait", "c1", "02"),
        asset("image/png", "portrait", "c1", "01"),
      ]);
    open();
    await act(async () => {});
    expect(listAssets).toHaveBeenCalledWith("s1");
    expect(screen.queryByText(CANNOT_PRINT)).toBeNull();
  });

  it("still downloads, and says nothing, when the portrait's type can't be read", async () => {
    listAssets.mockRejectedValue(new Error("Offline"));
    open();
    await act(async () => {});
    expect(listAssets).toHaveBeenCalled();
    expect(screen.queryByText(CANNOT_PRINT)).toBeNull();
    press("Download PDF");
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(useToastStore.getState().toasts).toEqual([]);
  });
});
