import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const saved = {
  temperature: 1,
  top_p: 0.95,
  top_k: 64,
  thinking_enabled: false,
  image_token_budget: 280,
  num_ctx_max: null,
  is_default: false,
  ollama_url: "http://lamp:11434",
  ollama_model: null,
  effective_ollama_url: "http://lamp:11434",
  effective_ollama_model: "gemma4",
};

/** What the server answers with: the Ollama account above, or one on an OpenAI-compatible server. */
let current: object = saved;
const update = vi.fn().mockImplementation(() => Promise.resolve(current));
vi.mock("../../api/client", () => ({
  api: {
    getLLMSettings: () => Promise.resolve(current),
    updateLLMSettings: (...args: unknown[]) => update(...args),
  },
}));

import { useModelSettings } from "./useModelSettings";

afterEach(() => {
  update.mockClear();
  current = saved;
});

describe("useModelSettings", () => {
  it("does not save what it just loaded", async () => {
    const { result } = renderHook(() => useModelSettings());
    await waitFor(() => expect(result.current.params).not.toBeNull());
    await new Promise((r) => setTimeout(r, 900)); // past both debounces
    expect(update).not.toHaveBeenCalled();
  });

  it("saves a change, and Default clears the image budget", async () => {
    const { result } = renderHook(() => useModelSettings());
    await waitFor(() => expect(result.current.params).not.toBeNull());
    act(() => result.current.setParam("image_token_budget", 0));
    await waitFor(() => expect(update).toHaveBeenCalledOnce(), { timeout: 1500 });
    expect(update.mock.calls[0][0]).toEqual({ image_token_budget: null });
  });

  it("on an OpenAI-compatible server saves only the account's model, never an address", async () => {
    // Given a server set to LLM_PROVIDER=openai with a key
    current = {
      ...saved,
      provider: "openai",
      openai_model: null,
      effective_openai_url: "http://studio:1234/v1",
      effective_openai_model: "qwen3",
      openai_key_set: true,
    };
    const { result } = renderHook(() => useModelSettings());
    await waitFor(() => expect(result.current.provider).toBe("openai"));
    // Then the page shows the server's address, the key only as set, and no Ollama address
    expect(result.current.serverDefaults).toEqual({ url: "http://studio:1234/v1", model: "qwen3" });
    expect(result.current.keySet).toBe(true);
    expect(result.current.ollamaUrl).toBe("");
    // When the author picks a model
    act(() => result.current.setOllamaModel("llama3"));
    await waitFor(() => expect(update).toHaveBeenCalledOnce(), { timeout: 1500 });
    expect(update.mock.calls[0][0]).toEqual({ openai_model: "llama3" });
  });
});
