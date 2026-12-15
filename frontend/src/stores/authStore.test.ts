import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/mocks/server";
import { useAuthStore } from "./authStore";

const ME = {
  id: "u1",
  username: "keeper",
  display_name: "Keeper",
  is_admin: false,
  settings: { tutorial: true },
};

beforeEach(() => {
  localStorage.setItem("ls_token", "a-token");
  useAuthStore.setState({ user: null, token: "a-token", unreachable: false });
});

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe("signing back in on opening", () => {
  it.each([
    ["the server cannot be reached", () => HttpResponse.error()],
    ["the server fails", () => HttpResponse.json({ detail: "boom" }, { status: 502 })],
  ])("keeps the sign-in when %s, and says so", async (_, reply) => {
    server.use(http.get("/api/auth/me", reply));

    await useAuthStore.getState().loadUser();

    expect(localStorage.getItem("ls_token")).toBe("a-token");
    expect(useAuthStore.getState().token).toBe("a-token");
    expect(useAuthStore.getState().unreachable).toBe(true);
  });

  it("tries again by itself, and carries on once the server answers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let up = false;
    server.use(http.get("/api/auth/me", () => (up ? HttpResponse.json(ME) : HttpResponse.error())));

    await useAuthStore.getState().loadUser();
    expect(useAuthStore.getState().unreachable).toBe(true);

    up = true;
    await vi.advanceTimersByTimeAsync(30_000); // the longest wait between tries

    await vi.waitFor(() => expect(useAuthStore.getState().user?.id).toBe("u1"));
    expect(useAuthStore.getState().unreachable).toBe(false);
  });

  it("signs out when the server refuses the account", async () => {
    server.use(http.get("/api/auth/me", () => HttpResponse.json({ detail: "gone" }, { status: 403 })));

    await useAuthStore.getState().loadUser();

    expect(localStorage.getItem("ls_token")).toBeNull();
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().unreachable).toBe(false);
  });
});
