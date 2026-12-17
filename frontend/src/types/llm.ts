/** The model server's settings and connection, as Settings › AI shows them. */

export type ModelProvider = "ollama" | "openai";

/** What GET /ollama/status found, for whichever provider the server chose. */
export interface ModelStatus {
  provider: ModelProvider;
  connected: boolean;
  model: string;
  model_available: boolean;
  model_in_list: boolean;
  error: string | null;
  base_url: string;
}

export type ImageTokenBudget = 70 | 140 | 280 | 560 | 1120;

export interface LLMParams {
  temperature?: number;
  /** Only meaningful when saving settings: the user's ceiling on the context window. */
  num_ctx_max?: number | null;
  top_p?: number;
  top_k?: number;
  thinking_enabled?: boolean;
  /** null clears a saved budget. */
  image_token_budget?: ImageTokenBudget | null;
  ollama_url?: string | null;
  ollama_model?: string | null;
  openai_model?: string | null;
}

export interface LLMSettings {
  temperature: number;
  top_p: number;
  top_k: number;
  thinking_enabled: boolean;
  image_token_budget: ImageTokenBudget | null;
  thinking_mode: import("../lib/ai/thinking").ThinkingMode;
  /** Ceiling on the context window, whatever a feature's budget asks for. null = no ceiling. */
  num_ctx_max: number | null;
  is_default: boolean;
  ollama_url: string | null;
  ollama_model: string | null;
  effective_ollama_url: string;
  /** This server's defaults (config, .env): what a value left unset follows. */
  server_defaults?: Partial<Record<"temperature" | "top_p" | "top_k" | "thinking_enabled", number | boolean>>;
  effective_ollama_model: string;
  /** Which server the AI talks to (LLM_PROVIDER, set on the server). */
  provider: ModelProvider;
  /** An OpenAI-compatible server: its address is the server's alone; the key is only "set" or not. */
  openai_model: string | null;
  effective_openai_url: string;
  effective_openai_model: string;
  openai_key_set: boolean;
}
