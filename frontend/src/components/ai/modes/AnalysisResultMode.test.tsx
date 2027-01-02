import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAIStore, type AISession } from "../../../stores/aiStore";
import { useAuthStore } from "../../../stores/authStore";
import type { ActivityLog, User } from "../../../types";
import { FEATURE_META } from "../../chronicle/analysis/AnalysisResult";
import LogDetail from "../../chronicle/LogDetail";
import AnalysisResultMode from "./AnalysisResultMode";

const getActivityLog = vi.fn();
const getPromptPreview = vi.fn();
const latest = vi.fn();
vi.mock("../../../api/aiCalls", () => ({ aiCallsApi: { latest: (...a: unknown[]) => latest(...a) } }));
// Every other call the session's shell makes (model info, recent sessions) answers emptily.
vi.mock("../../../api/client", () => ({
  api: new Proxy(
    {},
    {
      get: (_t, name) =>
        name === "getActivityLog"
          ? (...a: unknown[]) => getActivityLog(...a)
          : name === "getPromptPreview"
            ? (...a: unknown[]) => getPromptPreview(...a)
            : () => Promise.resolve({ sessions: [], total: 0 }),
    },
  ),
}));

const SCENE_ID = "0c9d3c1e-scene";
/** A result as the server logs an Assistant analysis: the answer inside its envelope. */
const answer = (data: Record<string, unknown>) => ({
  success: true,
  data,
  raw_data: null,
  raw_text: "",
  tokens_in: 1840,
  tokens_out: 260,
  model: "test-model",
});
const section = (summary: string) => ({ summary, details: ["A detail"] });
const VOICE = {
  character_name: "Eleanor",
  attribute_summary: "A keeper's daughter",
  findings: [
    {
      dialogue_excerpt: "Affirmative.",
      issue_type: "vocabulary_mismatch",
      severity: "issue",
      explanation: "Too clipped for her",
      attribute_context: "Raised by the sea",
      suggestion: "What would she say?",
    },
  ],
  authentic_examples: ["The lamp wants oil."],
  overall_fidelity: "needs_work",
  summary: "Mostly herself",
  recommendations: ["Read her lines aloud"],
};
const DEPTH = {
  characters: [
    {
      character_id: "char-77",
      character_name: "Eleanor",
      role: "protagonist",
      dimension_score: "complex",
      strengths: ["Stubborn"],
      gaps: [],
      contradictions: "",
      relationship_depth: "",
      recommendations: [],
    },
  ],
  cast_balance: "Two leads carry it",
  ensemble_dynamics: "They circle each other",
  summary: "A strong cast",
  overall_rating: "needs_work",
};

/** One stored result per analysis, and words its report must show. */
const RUNS: Record<string, { result: unknown; shows: string[] }> = {
  "prose-analysis": {
    result: {
      checks_run: ["passive_voice"],
      scenes: [
        {
          scene_id: SCENE_ID,
          scene_title: "The Light",
          passive_voice: {
            passive_count: 1,
            percentage: 12,
            findings: [{ severity: "warning", explanation: "The lamp was lit" }],
          },
        },
      ],
    },
    shows: ["The Light", "Passive voice (12%)", "The lamp was lit"],
  },
  "editorial-consistency": {
    result: {
      checks_run: ["tense_consistency"],
      total_tense_shifts: 1,
      total_pov_flags: 0,
      scenes: [
        {
          scene_id: SCENE_ID,
          scene_title: "The Light",
          tense_consistency: {
            dominant_tense: "past",
            shift_count: 1,
            findings: [{ sentence: "She climbs the stair.", severity: "warning" }],
          },
        },
      ],
    },
    shows: ["1 tense shift", "The Light", "She climbs the stair."],
  },
  "economy-analysis": {
    result: answer({ thread_balance: section("The logs dominate"), recommendations: ["Cut a scene"] }),
    shows: ["Thread balance", "The logs dominate", "A detail", "Cut a scene"],
  },
  "essential-questions": {
    result: answer({
      protagonist: { question: "", status: "partial", evidence: "Eleanor leads", recommendation: "Say why" },
      overall_clarity: "needs_work",
    }),
    shows: ["Who is the protagonist?", "Eleanor leads", "Say why"],
  },
  "entity-suggestions": {
    result: {
      character_suggestions: [{ text: "Thomas", occurrences: 5, scene_count: 1 }],
      location_suggestions: [],
    },
    shows: ["Characters", "Thomas", "5 occurrences · 1 scene"],
  },
  "pacing-analysis": {
    result: answer({ act_balance: section("Act two sags"), slow_spots: ["The ferry"] }),
    shows: ["Act balance", "Act two sags", "Slow spots", "The ferry"],
  },
  "continuity-check": {
    result: answer({
      issues: [
        {
          description: "The lamp is lit twice",
          severity: "critical",
          scene_references: ["The Light"],
          scene_ids: [SCENE_ID],
          explanation: "It never went out",
          suggestion: "When did it fail?",
        },
      ],
      timeline_notes: ["One night"],
      character_notes: [],
      summary: "Nearly sound",
      overall_rating: "needs_work",
    }),
    shows: ["Nearly sound", "The lamp is lit twice", "The Light", "It never went out", "One night"],
  },
  "theme-tracker": {
    result: answer({
      themes: [
        {
          name: "Duty",
          description: "Who keeps the light",
          scenes: ["The Light"],
          strength: "well_developed",
        },
      ],
      motifs: ["Oil"],
      thematic_arc: "From duty to choice",
      gaps: ["Forgiveness"],
    }),
    shows: ["From duty to choice", "Duty", "well developed", "Oil", "Thematic gaps", "Forgiveness"],
  },
  "plot-holes": {
    result: answer({
      holes: [
        {
          description: "No one hears the bell",
          severity: "minor",
          scene_references: ["The Light"],
          explanation: "It is loud",
          suggestion: "Who was near?",
        },
      ],
      logic_gaps: ["The tide"],
      unanswered_questions: ["Who wrote the log?"],
      summary: "One gap",
    }),
    shows: ["One gap", "No one hears the bell", "Logic gaps", "The tide", "Who wrote the log?"],
  },
  "first-pass": {
    result: answer({
      goal_alignment: section("On course"),
      gaps: [
        {
          area: "arc_progress",
          finding: "Her arc stalls",
          severity: "moderate",
          scene_references: ["The Light"],
          suggestion: "What changes her?",
        },
      ],
    }),
    shows: ["Goal alignment", "On course", "Intent gaps (1)", "[arc progress] Her arc stalls"],
  },
  "cliche-analysis": {
    result: answer({
      categories: [
        {
          name: "Stock figures",
          count: 1,
          instances: [
            {
              passage: "a grizzled keeper",
              cliche_type: "character_type",
              scene_title: "The Light",
              scene_id: SCENE_ID,
              explanation: "Seen before",
              severity: "strong",
              intentional_use_case: "",
            },
          ],
        },
      ],
      total_count: 1,
      density_note: "Light",
      summary: "Mostly fresh",
      overall_rating: "needs_work",
      strengths: ["Plain nouns"],
    }),
    shows: ["needs work", "1 cliché found", "a grizzled keeper", "[character type]", "Plain nouns"],
  },
  "character-dimensionality": {
    result: answer(DEPTH),
    shows: ["needs work", "1 character", "Eleanor", "Two leads carry it", "They circle each other"],
  },
  "voice-fidelity": {
    result: answer(VOICE),
    shows: ["needs work", "Eleanor", "Too clipped for her", "The lamp wants oil.", "Read her lines aloud"],
  },
};
const FEATURES = Object.keys(FEATURE_META);

function run(feature: string, result: unknown): ActivityLog {
  return {
    id: "log1",
    user_id: "u1",
    story_id: "s1",
    event_type: "analysis_run",
    category: "health",
    description: "A check ran",
    starred: false,
    metadata_: { feature, result },
    created_at: "2027-01-01T10:00:00Z",
  };
}

const openInChronicle = async (log: ActivityLog) => {
  getActivityLog.mockResolvedValue(log);
  const view = render(<LogDetail logId={log.id} onOpenJob={() => {}} />);
  await screen.findByText("A check ran");
  return view.container;
};

/** The report above the conversation, unfolded, for whatever session was opened last. */
function openInPanel(): HTMLElement {
  const session = useAIStore.getState().sessions.at(-1)!;
  render(<AnalysisResultMode session={session} />);
  fireEvent.click(screen.getByRole("button", { name: "Show report" }));
  return screen.getByRole("region", { name: "Result" });
}

const openKept = (feature: string, data: unknown) => {
  useAIStore.getState().openResultSession({ feature, heading: "Kept", data, context: { storyId: "s1" } });
  return openInPanel();
};

/** React numbers its ids as it goes, so the same report drawn twice differs in those alone. */
const sameIds = (html: string) => html.replace(/(id|aria-[a-z]+)="[^"]*_r_[^"]*"/g, "");

describe("an analysis opened in the Assistant", () => {
  beforeEach(() => {
    useAIStore.setState({ sessions: [], activeSessionId: null });
    useAuthStore.setState({ user: { settings: { ui: { mode: "studio" } } } as unknown as User });
  });
  afterEach(() => useAuthStore.setState({ user: null }));

  it("has a stored result to try for every analysis the Chronicle draws", () => {
    expect(FEATURES.length).toBeGreaterThan(0);
    expect(Object.keys(RUNS).sort()).toEqual([...FEATURES].sort());
  });

  it.each([
    ...FEATURES.map((f) => [f, RUNS[f].result, RUNS[f].shows[0]] as const),
    [
      "continuity-check",
      { success: false, raw_text: "{", model: "test-model" },
      "could not be read",
    ] as const,
    ["what-exists", { rooms: ["The lamp room"] }, "The lamp room"] as const,
  ])("%s starts folded, and its report opens and folds again", (feature, data, words) => {
    // Given a session just opened, with room for the conversation
    useAIStore.getState().openResultSession({ feature, heading: "Kept", data, context: { storyId: "s1" } });
    const { container } = render(<AnalysisResultMode session={useAIStore.getState().sessions[0]} />);
    expect(container.textContent).not.toContain(words);
    expect(screen.queryByRole("region", { name: "Result" })).toBeNull();
    const toggle = screen.getByRole("button", { name: "Show report", expanded: false });

    // When the author opens it, then the report is there
    fireEvent.click(toggle);
    expect(screen.getByRole("region", { name: "Result" }).textContent).toContain(words);

    // And the same button, now "Hide report", puts it away
    expect(screen.getByRole("button", { name: "Hide report", expanded: true })).toBe(toggle);
    fireEvent.click(toggle);
    expect(container.textContent).not.toContain(words);
    expect(screen.getByRole("button", { name: "Show report", expanded: false })).toBe(toggle);
  });

  it("starts folded again for a different session", () => {
    const open = (words: string) =>
      useAIStore.getState().openResultSession({
        feature: "what-exists",
        heading: words,
        data: { rooms: [words] },
        context: { storyId: "s1" },
      });
    const { rerender } = render(<AnalysisResultMode session={open("The lamp room")} />);
    fireEvent.click(screen.getByRole("button", { name: "Show report" }));
    rerender(<AnalysisResultMode session={open("The cellar")} />);
    expect(screen.getByRole("button", { name: "Show report" })).toBeTruthy();
    expect(screen.queryByText("The cellar")).toBeNull();
  });

  it.each(FEATURES)("%s reads as it does in the Chronicle, with no stored names", async (feature) => {
    // Given a run read in the Chronicle
    const { result, shows } = RUNS[feature];
    const chronicle = sameIds((await openInChronicle(run(feature, result))).innerHTML);

    // When the author asks about it
    fireEvent.click(screen.getByRole("button", { name: "Ask about this" }));
    cleanup();
    const report = openInPanel();

    // Then the same report is above the conversation
    for (const words of shows) expect(report.textContent).toContain(words);
    expect(chronicle).toContain(sameIds(report.innerHTML));
    // And nothing of how it is stored
    expect(report.textContent).not.toMatch(/success|tokens|test-model|[a-z]_[a-z]/i);
    expect(report.textContent).not.toContain(SCENE_ID);
  });

  it.each([
    ["nothing", undefined],
    ["null", null],
    ["an empty object", {}],
    ["a failure with no text", { success: false }],
    ["an answer with no data", { success: true }],
    ["an answer with empty data", { success: true, data: {} }],
    [
      "entries with no fields",
      {
        success: true,
        scenes: [{}],
        character_suggestions: [{}],
        data: {
          protagonist: {},
          issues: [{}],
          themes: [{}],
          holes: [{}],
          categories: [{}, { instances: [{}] }],
          characters: [{}],
          findings: [{}],
        },
      },
    ],
  ])("draws %s without breaking, whatever the analysis", (_name, result) => {
    for (const feature of FEATURES) {
      expect(openKept(feature, result).textContent).not.toMatch(/undefined|null|NaN/);
      // A row that opens on a click reads more of the entry.
      for (const row of screen.getByRole("region", { name: "Result" }).querySelectorAll("button"))
        fireEvent.click(row);
      cleanup();
    }
  });

  it("draws a First-Pass gap with no fields without breaking", () => {
    // Apart from the table: a theme's gaps are plain text under the same name.
    const shown = openKept("first-pass", { success: true, data: { gaps: [{}] } });
    expect(shown.textContent).toContain("Intent gaps (1)");
  });

  // The local checks store their findings with no envelope, so only the Assistant's can fail.
  const ANSWERED = FEATURES.filter((f) => "data" in (RUNS[f].result as object));
  /** A reply the gateway could not use: it names the model that sent it. */
  const failed = (raw_text: string, raw_data: unknown = null) => ({
    ...answer({}),
    success: false,
    data: null,
    raw_data,
    raw_text,
  });
  /** A failure the app words itself (the gateway, a route): no model replied, so none is named. */
  const appError = (raw_text: string) => ({
    ...failed(raw_text),
    tokens_in: null,
    tokens_out: null,
    model: "",
  });
  /** Drawn section by section, so one bad section need not cost the others. */
  const PARTIAL = ["economy-analysis", "pacing-analysis", "first-pass"];
  /** The result's words in the Chronicle and in the panel, which must agree. */
  async function bothPlaces(feature: string, result: unknown): Promise<string> {
    const chronicle = sameIds((await openInChronicle(run(feature, result))).innerHTML);
    cleanup();
    const report = openKept(feature, result);
    expect(chronicle).toContain(sameIds(report.innerHTML));
    return report.textContent ?? "";
  }

  it.each(ANSWERED)("%s says an answer that could not be read was not, with no raw text", async (feature) => {
    const data = (RUNS[feature].result as { data: Record<string, unknown> }).data;
    const json = JSON.stringify(data, null, 2);
    const cut = json.slice(0, json.length / 2);
    const fence = "```";
    const unread = [
      // Parsed, and missing the shape. Some analyses can still draw the sections that fit it.
      ...(PARTIAL.includes(feature) ? [] : [failed(json, data), failed("", data)]),
      failed(json, { [Object.keys(data)[0]]: { scene_ids: [SCENE_ID] }, overall_rating: "needs_work" }),
      failed(json, {}),
      failed(json),
      failed(cut),
      failed(`${fence}json\n${json}\n${fence}`),
      failed(`${fence}json\n${cut}`),
      failed(`Here is the analysis: ${cut}`),
      failed(`<think>Look at the scenes.</think>\n${cut}`),
      failed("{"),
      // Reasoning and nothing else, as the gateway stores it with thinking on.
      failed(
        "<|channel>thought\nThe answer needs issues, each with scene_ids and an overall_rating.<channel|>",
      ),
      failed("**overall_rating**: needs_work"),
      failed("I can't read this story."),
      failed(""),
      failed('["The ferry", "The'),
    ];
    for (const result of unread) {
      expect(await bothPlaces(feature, result)).toBe(
        "The Assistant's answer could not be read, but you can run this analysis again.",
      );
      cleanup();
    }
  });

  /** An id as the server makes them. */
  const ROW_ID = "0c9d3c1e-1111-4222-8333-444455556666";
  const GAP = {
    area: "arc_progress",
    finding: "Her arc stalls",
    severity: "moderate",
    scene_references: "The Light",
    suggestion: { scene_id: ROW_ID },
  };
  it.each([
    [
      "economy-analysis",
      { thread_balance: section("The logs dominate"), scene_economy: 7, recommendations: "Cut a scene" },
      ["Thread balance", "The logs dominate", "A detail", "Recommendations", "Cut a scene"],
      ["Scene economy"],
    ],
    [
      "pacing-analysis",
      {
        act_balance: section("Act two sags"),
        tension_curve: { overall_rating: "needs_work", scene_ids: [ROW_ID] },
        slow_spots: [{ scene_id: ROW_ID, success: false }],
        pacing_strengths: ["The storm", { scene_id: ROW_ID }, null, ROW_ID, "needs_work"],
        recommendations: ['{"scene_id": "x"}'],
      },
      ["Act balance", "Act two sags", "A detail", "Strengths", "The storm"],
      ["Tension curve", "Slow spots", "Recommendations"],
    ],
    [
      "first-pass",
      {
        goal_alignment: ["On course"],
        arc_progress: { summary: { success: true }, details: ["She wavers", 3] },
        gaps: [GAP, { scene_id: ROW_ID }, "overall_rating"],
      },
      ["On course", "Arc progress", "She wavers", "Intent gaps (1)", "[arc progress] Her arc stalls"],
      ["Tone consistency"],
    ],
    ["first-pass", { gaps: ["Her arc stalls"] }, ["Intent gaps (1)", "Her arc stalls"], ["Goal alignment"]],
    ["first-pass", { goal_alignment: false, gaps: [GAP] }, ["Her arc stalls"], ["Goal alignment"]],
  ])("%s keeps the sections that fit when one does not", async (feature, raw, shows, hides) => {
    // Given a reply that parsed, with sections of the wrong type among the good ones
    const shown = await bothPlaces(feature, failed(JSON.stringify(raw), raw));
    // Then what can be read is there, and is said to be partial
    expect(shown).toContain("Some sections couldn't be validated. Showing partial results.");
    for (const words of shows) expect(shown).toContain(words);
    // And a section that cannot be read is left out, not printed as it is stored
    for (const words of hides) expect(shown).not.toContain(words);
    expect(shown).not.toMatch(/success|[a-z]_[a-z]|object Object|[{}]|undefined|null|false/i);
    expect(shown).not.toContain(ROW_ID);
  });

  it("says a run with no report and no result stored nothing", async () => {
    expect(await bothPlaces("scene-summary", undefined)).toBe("No result data stored.");
  });

  it.each(ANSWERED)("%s keeps the app's own sentence about what went wrong", async (feature) => {
    for (const sentence of [
      "No dialogue found for this character.",
      "Error reaching LLM: timed out",
      // The provider's own words can hold JSON, and say what to fix.
      'Error reaching LLM: 404 {"error": "model not found"}',
    ]) {
      expect(await bothPlaces(feature, appError(sentence))).toContain(sentence);
      cleanup();
    }
  });

  it("keeps a Lorebook answer with no report field by field", () => {
    const shown = openKept("what-exists", { naming_directions: ["Names from the tide tables"] });
    expect(shown.textContent).toContain("naming directions");
    expect(shown.textContent).toContain("Names from the tide tables");
  });

  it("draws the report of a Lorebook answer that has one, though it is kept without its envelope", () => {
    expect(openKept("voice-fidelity", VOICE).textContent).toContain("Lines that ring true");
    cleanup();
    expect(openKept("character-dimensionality", DEPTH).textContent).toContain("Ensemble dynamics");
  });

  it("names no Assistant for an unreadable answer in Writer mode", async () => {
    useAuthStore.setState({ user: { settings: { ui: { mode: "writer" } } } as unknown as User });
    const { textContent } = await openInChronicle(run("continuity-check", failed("{")));
    expect(textContent).toContain("This result could not be read.");
    expect(textContent).not.toMatch(/Assistant|run this analysis again/);
  });

  it("is not offered in Writer mode", async () => {
    useAuthStore.setState({ user: { settings: { ui: { mode: "writer" } } } as unknown as User });
    await openInChronicle(run("continuity-check", RUNS["continuity-check"].result));
    expect(screen.getByText("The lamp is lit twice")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask about this" })).toBeNull();
  });
});

describe("what was sent for a question about an analysis", () => {
  const RESULT = { feature: "plot-holes", heading: "Plot Holes", data: RUNS["plot-holes"].result };
  const PREVIEW = {
    context_type: "scene-chat",
    system_prompt: "",
    composed_prompt: "RULES, STORY AND THE REPORT",
    user_message: "Why?",
    model: "m",
    sources: [],
  };
  /** The header's button, there before anything is asked, and the one on each reply. */
  const OPENERS = ["View what was sent to the AI", "Show what was sent for this reply"];

  beforeEach(() => {
    useAIStore.setState({ sessions: [], activeSessionId: null });
    useAuthStore.setState({ user: { settings: { ui: { mode: "studio" } } } as unknown as User });
    getPromptPreview.mockReset().mockResolvedValue(PREVIEW);
    latest.mockReset().mockResolvedValue(null);
  });
  afterEach(() => useAuthStore.setState({ user: null }));

  const ask = (more: Partial<AISession> = {}): AISession => ({
    ...useAIStore
      .getState()
      .openResultSession({ ...RESULT, context: { storyId: "s1", characterId: "char-77" } }),
    messages: [
      { role: "user", content: "Why?" },
      { role: "assistant", content: "Because of the bell." },
    ],
    ...more,
  });

  it.each(OPENERS)("%s previews the request the chat makes, report and all", async (name) => {
    render(<AnalysisResultMode session={ask()} />);
    fireEvent.click(screen.getByRole("button", { name }));
    expect(await screen.findByText("RULES, STORY AND THE REPORT")).toBeTruthy();
    expect(getPromptPreview).toHaveBeenCalledExactlyOnceWith({
      context_type: "scene-chat",
      story_id: "s1",
      node_id: "__story__",
      user_message: "Why?",
      mentioned_refs: [],
      report: RESULT,
    });
    // With no conversation on the server yet, a call found by feature would be another chat's
    expect(latest).not.toHaveBeenCalled();
  });

  it.each(OPENERS)("%s looks for this conversation's own call once there is one", async (name) => {
    render(<AnalysisResultMode session={ask({ chronicleSessionId: "c1" })} />);
    fireEvent.click(screen.getByRole("button", { name }));
    await screen.findByText("RULES, STORY AND THE REPORT");
    expect(latest).toHaveBeenCalledExactlyOnceWith({
      feature: "scene-chat",
      story_id: "s1",
      session_id: "c1",
    });
  });

  it("can be read before the first question", async () => {
    render(<AnalysisResultMode session={ask({ messages: [] })} />);
    fireEvent.click(screen.getByRole("button", { name: OPENERS[0] }));
    expect(await screen.findByText("RULES, STORY AND THE REPORT")).toBeTruthy();
    expect(getPromptPreview.mock.calls[0][0].report).toEqual(RESULT);
  });
});
