import type { AIFeatureInfo } from "./types";

/** Manuscript — the scene editor, the outline and story identity. */
export const SCENES_FEATURES: Record<string, AIFeatureInfo> = {
  "scene-plan": {
    id: "scene-plan",
    label: "Plan Scene",
    type: "ai",
    shortDescription: "Plan this scene with the Assistant before you write",
    fullDescription:
      "A session in the Assistant that plans a scene before you write it: what happens, why it's here, how it starts and ends, key events and questions only you can answer, from your story so far. Apply writes a field to the scene sheet after you confirm it, and Undo takes it back. It never writes prose.",
    contextSources: [
      "Scene title & synopsis",
      "Adjacent scenes",
      "Characters in scene",
      "Active threads",
      "Story structure",
    ],
    backendFeatureId: "scene-plan",
  },
  brainstorm: {
    id: "brainstorm",
    label: "What's Next?",
    type: "ai",
    shortDescription: "Brainstorm directions for this scene or next scene",
    fullDescription:
      "A brainstorming partner that suggests narrative directions, complications, and next moves based on where the scene currently stands, without writing the prose for you.",
    contextSources: [
      "Scene synopsis & why it's here",
      "Current scene prose",
      "Threads",
      "Character arcs",
      "Adjacent scenes",
    ],
    backendFeatureId: "brainstorm",
  },
  "auto-tag-dialogue": {
    id: "auto-tag-dialogue",
    label: "Auto-Tag Dialogue",
    type: "ai",
    shortDescription: "Suggest speaker tags for untagged dialogue lines",
    fullDescription:
      "Analyzes the scene's dialogue to suggest speaker tags for lines that aren't yet attributed to a character.",
    contextSources: ["Scene prose text", "Character names in scene"],
    // A script's cues say who speaks (doc 25).
    formats: ["prose"],
  },
  "extract-outline": {
    id: "extract-outline",
    label: "Fill the Tray from My Prose",
    type: "ai",
    shortDescription: "The key moments of your written scenes, as ideas for the Outline's tray",
    fullDescription:
      "Reads the written scenes and lists their key moments, one line each. You pick the ones to keep; they go in the Outline's Not placed yet tray, to place where they belong. For writers who drafted first and want to see the shape after.",
    contextSources: ["Scene prose text (all scenes)", "Story title & genre"],
    backendFeatureId: "extract-outline",
  },
  "snowflake-guidance": {
    id: "snowflake-guidance",
    label: "Snowflake Guidance",
    type: "ai",
    shortDescription: "Guidance for the current Snowflake Method step",
    fullDescription:
      "Provides contextual guidance and questions for whichever step of the Snowflake Method you're currently working on.",
    contextSources: ["Current Snowflake step", "Your earlier answers", "Story premise"],
    backendFeatureId: "snowflake-guidance",
  },
  "story-summary": {
    id: "story-summary",
    label: "Story Summary",
    type: "ai",
    shortDescription: "Generate a concise summary of everything written so far",
    fullDescription:
      "Reads all written scenes and generates a concise narrative summary, useful for catching up after a break or sharing story progress.",
    contextSources: ["All scene prose text", "Story title and narrative intent"],
    backendFeatureId: "story-summary",
  },
  "perspective-summary": {
    id: "perspective-summary",
    label: "Perspective Summary",
    type: "ai",
    shortDescription: "Summarize the story from a character or section's perspective",
    fullDescription:
      "Summarizes the story from the perspective of a specific character (what they've experienced) or a structural section (what has happened in that act/chapter).",
    contextSources: [
      "Scene prose text for the selected scope",
      "Character profile (for character perspective)",
      "Story intent",
    ],
    backendFeatureId: "structure-summary",
  },
  "identity-workshop": {
    id: "identity-workshop",
    label: "Story Identity Workshop",
    type: "ai",
    shortDescription: "Conversational guide to help you articulate your story's identity",
    fullDescription:
      "A Socratic dialogue tool that asks questions to help you discover and articulate your story's logline, premise, themes, narrative intent, and central conflict. The AI never writes content for you; it asks questions, surfaces observations, and prompts deeper thinking so the words remain entirely yours.",
    contextSources: [
      "Story title, genre, tone, and existing identity fields",
      "Character names, roles, and motivations",
      "Scene synopses and structure",
    ],
    backendFeatureId: "identity-workshop",
  },
  "dialogue-attribution": {
    id: "dialogue-attribution",
    label: "Attribute Dialogue",
    type: "ai",
    shortDescription: "Who is speaking in the blocks the rules could not settle",
    fullDescription:
      "The deterministic pass tags what it can from speech tags and turn order; this asks the model only about the blocks that stayed ambiguous.",
    contextSources: ["Unattributed dialogue blocks", "Characters in the scene"],
    backendFeatureId: "dialogue-attribution",
  },
  "image-analysis": {
    id: "image-analysis",
    label: "Image Analysis",
    type: "ai",
    shortDescription: "Note what is visible in an attached image",
    fullDescription:
      "Notes the mood, light, color and setting of an image you attached, in short phrases rather than description to paste, with questions about how the place should feel. Requires a vision-capable model.",
    contextSources: ["The image", "Its caption and attachment context"],
    backendFeatureId: "image-analysis",
  },
};
