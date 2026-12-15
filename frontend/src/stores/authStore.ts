import { create } from "zustand";
import type { User } from "../types";
import { api, ApiError } from "../api/client";
import { adoptAccountPrefs } from "../lib/preferences/accountPrefs";
import { systemApi } from "../api/system";
import { useStoryStore } from "./storyStore";
import { toast } from "./toastStore";

/**
 * The first sign-in of an account: the two tutorial stories go into its library (doc 26, P6).
 * Asked once; the account remembers, so a deleted one is not brought back.
 */
async function welcome(user: User): Promise<void> {
  if ((user.settings as Record<string, unknown> | undefined)?.tutorial) return;
  try {
    const { made } = await systemApi.ensureTutorial();
    if (!made.length) return;
    useStoryStore.getState().setStories(await api.listStories());
    toast.success(`${made.join(" and ")} are in your library: a lesson a scene.`);
  } catch {
    /* offline or an older server: asked again at the next sign-in */
  }
}

/** How long to wait before asking an unreachable server again: soon, then less often. */
const RETRY_MS = [2_000, 5_000, 10_000, 30_000];
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

/** The server could not answer (no network, not running, a proxy's 502): the sign-in still holds. */
function isTransient(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  // Anything else never reached an answer: fetch's network failure (a TypeError, named
  // differently by each browser). A 401 is not one: `request` has already sent you to sign in.
  return !(err instanceof Error && err.message === "Unauthorized");
}

interface AuthState {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  /** Signed in, but the server has not answered yet: shown instead of a blank page, retried. */
  unreachable: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
  loadUser: () => Promise<void>;
  /** A new password; this window signs in again with it, so only the others are signed out. */
  changePassword: (current: string, next: string) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  token: localStorage.getItem("ls_token"),
  isLoading: false,
  unreachable: false,

  login: async (username, password) => {
    set({ isLoading: true });
    try {
      const { access_token } = await api.login(username, password);
      localStorage.setItem("ls_token", access_token);
      const user = await api.me();
      adoptAccountPrefs(user.settings);
      set({ token: access_token, user, isLoading: false });
      void welcome(user);
    } catch (err) {
      set({ isLoading: false });
      throw err;
    }
  },

  logout: () => {
    localStorage.removeItem("ls_token");
    set({ user: null, token: null });
  },

  changePassword: async (current, next) => {
    await api.changePassword(current, next);
    const username = useAuthStore.getState().user?.username;
    if (username) await useAuthStore.getState().login(username, next);
  },

  loadUser: async () => {
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    const token = localStorage.getItem("ls_token");
    if (!token) return;
    try {
      const user = await api.me();
      adoptAccountPrefs(user.settings);
      retries = 0;
      set({ user, token, unreachable: false });
      void welcome(user);
    } catch (err) {
      // A server that is down or restarting is not a reason to sign out: wait, and ask again.
      if (isTransient(err)) {
        set({ unreachable: true });
        const delay = RETRY_MS[Math.min(retries, RETRY_MS.length - 1)];
        retries += 1;
        retryTimer = setTimeout(() => void useAuthStore.getState().loadUser(), delay);
        return;
      }
      localStorage.removeItem("ls_token");
      set({ user: null, token: null, unreachable: false });
    }
  },
}));
