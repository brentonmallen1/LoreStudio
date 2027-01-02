import type { ComponentType } from "react";
import type { LLMParams, StoryFormat } from "../../types";
import { AI_FEATURES_BY_ID, aiFeatureFits } from "./features.generated";

/**
 * How much story context to include in the AI's context window.
 * - current-scene: Only the active scene (default for scene-focused modes)
 * - entire-story: Full lorebook + story structure (default for story-level modes)
 * - lorebook-only: World/character data only, no manuscript content
 */
export type ContextScope = "current-scene" | "entire-story" | "lorebook-only";

export const SCOPE_LABELS: Record<ContextScope, string> = {
  "current-scene": "Scene",
  "entire-story": "Full story",
  "lorebook-only": "Story Identity",
};

/**
 * The runtime context for an AI session.
 * All fields are optional — each session type uses a subset.
 */
export interface SessionContext {
  storyId?: string;
  characterId?: string;
  nodeId?: string;
  characterIds?: string[]; // For panel interviews
  selectedText?: string; // For writing-coach sessions: the highlighted text
  tonePrefs?: string[]; // For writing-coach sessions: e.g. ["darker", "direct"]
  contextScope?: ContextScope; // How much story context to include
  /**
   * For interviews: how much of the story the character may draw on (doc 06 §6).
   * "profile" is a conversation outside the story; "as_of" pins them to `nodeId`.
   */
  knowledgeScope?: import("../../types").KnowledgeScope;
  contextOptions?: import("../../types").ContextOptions; // Selective context toggles
  attributeType?: string; // For attribute-generator sessions
}

/** A single context option shown in the context picker dropdown */
export interface ContextOption {
  id: string;
  label: string;
  indent?: number; // Visual indentation level for nested items
}

/**
 * Defines all behavior for a session type.
 * Register new types in SESSION_TYPE_REGISTRY below.
 */
export interface SessionTypeConfig {
  id: string;
  /** Short display label, e.g. "Interview" */
  label: string;
  /** Full contextual title, shown in the panel header */
  contextTitle: (ctx: SessionContext, resolvedNames: ResolvedNames) => string;
  icon: ComponentType<{ size?: number; className?: string }>;
  /** CSS variable name for the accent color, e.g. "--color-accent" */
  accentVar: string;
  /**
   * The gateway feature this session calls (see lib/ai/features.generated.ts). Drives the
   * context meter's denominator — the call is capped at the feature's budget, not at the
   * model's maximum — and the transparency link.
   */
  backendFeatureId: string;

  // ── Context requirements ──
  /** If true, a story must be selected before starting */
  requiresStory: boolean;
  /** If true, a character must be selected */
  requiresCharacter: boolean;
  /** If true, a scene/node must be selected */
  requiresNode: boolean;

  /**
   * Infer the default context from the current view state.
   * Called when the user opens this session type from the command palette.
   * Receives the current story/node IDs from the UI.
   */
  getDefaultContext: (currentView: { storyId?: string; nodeId?: string }) => Partial<SessionContext>;

  /**
   * Build the list of selectable contexts shown in the panel's context picker.
   * For interview: characters. For scene-assistant: scenes. Etc.
   */
  getContextItems: (opts: { storyId?: string }) => Promise<ContextOption[]> | ContextOption[];

  /**
   * How to display the selected context item in the header.
   * e.g. the character name, or the scene title.
   */
  contextItemLabel: (ctx: SessionContext, resolvedNames: ResolvedNames) => string;

  // ── Backend integration ──
  /**
   * Called once when a session is created.
   * Return the backendSessionId if one is created (e.g. interview), or null.
   * Return initial messages to pre-populate (e.g. resuming an existing session).
   */
  initSession: (
    ctx: SessionContext,
    params?: { title?: string },
  ) => Promise<{
    backendSessionId?: string;
    messages?: import("../../types").ChatMessage[];
    interviewNotes?: string;
    chronicleSessionId?: string;
    /** When set, the user should be asked Continue/Start Fresh before loading messages. */
    pendingResume?: {
      chronicleSessionId: string;
      messages: import("../../types").ChatMessage[];
      preview: string;
      messageCount: number;
    };
  }>;

  /**
   * Send a message in this session. Returns a streaming Response.
   */
  sendMessage: (
    session: {
      backendSessionId?: string;
      /** The Chronicle conversation this continues, once the server has named one. */
      chronicleSessionId?: string;
      context: SessionContext;
      messages: import("../../types").ChatMessage[];
      /** What the author @-mentioned in this session (doc 11 P6); added to the server's own context. */
      mentionedRefs?: import("../../types/mentions").MentionedRef[];
      /** The analysis this session was opened to show, for the one type that asks about it. */
      result?: import("../../types").PromptPreviewRequest["report"];
    },
    content: string,
    signal?: AbortSignal,
    llmParams?: LLMParams,
  ) => Promise<Response>;

  /** Whether this session type persists messages in the backend (interviews) vs client-only */
  persistsInBackend: boolean;

  /**
   * Sessions whose history lives on the server (interviews, group interviews) start over and
   * compact there (doc 13 P1); without these the panel only forgets its own copy.
   * `compactHistory` returns the summary and how many recent messages it kept.
   */
  clearHistory?: (backendSessionId: string) => Promise<void>;
  compactHistory?: (backendSessionId: string) => Promise<{ summary: string; keep: number }>;

  /**
   * Hidden from the panel's New menu: some sessions are opened by a page with a result in
   * hand (doc 06 §2.1) and make no sense to start empty.
   */
  hiddenFromNewMenu?: boolean;

  /** Whether the context can be changed in the panel header (before first message) */
  allowContextSwitch: boolean;

  /** Default context scope for this mode. If omitted, no scope selector is shown. */
  defaultScope?: ContextScope;
  /** Scopes the user can choose from. Selector only shown if length > 1. */
  allowedScopes?: ContextScope[];
}

/** Resolved display names for context IDs */
export interface ResolvedNames {
  characterName?: string;
  nodeName?: string;
  storyTitle?: string;
}

// ── Registry ──────────────────────────────────────────────────────────────────

const registry = new Map<string, SessionTypeConfig>();

export function registerSessionType(config: SessionTypeConfig) {
  registry.set(config.id, config);
}

export function getSessionType(id: string): SessionTypeConfig | undefined {
  return registry.get(id);
}

export function getAllSessionTypes(): SessionTypeConfig[] {
  return Array.from(registry.values()).filter((t) => !t.hiddenFromNewMenu);
}

/** The session types a story of this format offers (doc 25, P7): a script has no use for
 *  dialogue attribution, its cues say who speaks. */
export function sessionTypesFor(format: StoryFormat): SessionTypeConfig[] {
  return getAllSessionTypes().filter((t) => aiFeatureFits(t.backendFeatureId, format));
}

/** A session type's name for a story of this format ("Unfilmables" for a script). */
export function sessionTypeLabel(type: SessionTypeConfig, format: StoryFormat): string {
  const feature = type.backendFeatureId ? AI_FEATURES_BY_ID[type.backendFeatureId] : undefined;
  if (format === "stage_play" && feature?.stageLabel) return feature.stageLabel;
  return (format !== "prose" && feature?.scriptLabel) || type.label;
}
