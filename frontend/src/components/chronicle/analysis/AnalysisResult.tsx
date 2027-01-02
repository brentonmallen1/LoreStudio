import {
  AlignLeft,
  HelpCircle,
  Search,
  FileCheck,
  BarChart3,
  Activity,
  GitMerge,
  Palette,
  Skull,
  ClipboardCheck,
  Repeat2,
  Users,
  UserCheck,
} from "lucide-react";
import type {
  ProseNLPResponse,
  EntitySuggestionsResponse,
  StructuredResult,
  EditorialConsistencyResponse,
} from "../../../types";
import StructuredResponseRenderer from "../../ai/StructuredResponseRenderer";
import { CharacterDimensionalityDisplay, ClicheResultDisplay, VoiceFidelityDisplay } from "./CastResults";
import { EditorialResultDisplay, EntityResultDisplay, ProseResultDisplay } from "./ProseResults";
import { ECONOMY_SCHEMA, PACING_SCHEMA } from "./schemas";
import {
  ContinuityResultDisplay,
  EssentialQuestionsDisplay,
  FirstPassResultDisplay,
  PlotHolesResultDisplay,
  ThemeResultDisplay,
} from "./StoryResults";
import styles from "./Analysis.module.css";

/**
 * One analysis run, read back (doc 12 P4). Story Health used to show these as report
 * cards; the findings feed now carries what they found, and the Chronicle keeps the whole
 * result, drawn here, for any run the author wants to read in full. "Ask about this" draws
 * the same report above its conversation (`ai/modes/AnalysisResultMode`).
 */

/**
 * The answer in the envelope its report reads. A run is logged in one; an answer kept on a
 * sheet is stored bare, known by a field every such answer has. Anything else stays as it
 * is, so a result with no answer in it says so instead of reading as a clean report.
 */
function enveloped(result: unknown, field: string): StructuredResult {
  const bare = typeof result === "object" && result !== null && field in result;
  return bare ? { success: true, data: result as Record<string, unknown> } : (result as StructuredResult);
}

/** JSON starting anywhere in a reply: whole, cut off, fenced or after a few words. */
const HOLDS_JSON = /\{\s*(["'}]|\w+\s*:|$)|\[\s*([{"]|$)|```json/;

/**
 * True for a run whose answer came back but did not parse or fit its shape. Its text is the
 * model's raw JSON, stored names and all, so no report may print it. A sentence saying what
 * went wrong is not one of these, nor is the gateway's own error, which can quote JSON.
 */
function unreadable(result: unknown): boolean {
  const { success, data, raw_data, raw_text } = result as StructuredResult;
  if (success && data) return false;
  if (raw_data) return true;
  return !!raw_text && !raw_text.startsWith("Error reaching LLM") && HOLDS_JSON.test(raw_text);
}

// ── The analyses that have a report ───────────────────────────────────────────

interface AnalysisReport {
  label: string;
  Icon: React.ElementType;
  color: string;
  /** Draws a stored result. On the row, so an analysis cannot be listed without its report. */
  draw: (result: unknown) => React.ReactNode;
}

export const FEATURE_META: Record<string, AnalysisReport> = {
  "prose-analysis": {
    label: "Prose Analysis",
    Icon: AlignLeft,
    color: "var(--color-nlp)",
    draw: (result) => <ProseResultDisplay result={result as ProseNLPResponse} />,
  },
  "editorial-consistency": {
    label: "Editorial Check",
    Icon: FileCheck,
    color: "var(--color-nlp)",
    draw: (result) => <EditorialResultDisplay result={result as EditorialConsistencyResponse} />,
  },
  "economy-analysis": {
    label: "Economy Analysis",
    Icon: BarChart3,
    color: "var(--color-ai)",
    draw: (result) => (
      <StructuredResponseRenderer result={result as StructuredResult} schema={ECONOMY_SCHEMA} />
    ),
  },
  "essential-questions": {
    label: "Story Compass",
    Icon: HelpCircle,
    color: "var(--color-ai)",
    draw: (result) => <EssentialQuestionsDisplay result={result as StructuredResult} />,
  },
  "entity-suggestions": {
    label: "Lorebook Scan",
    Icon: Search,
    color: "var(--color-nlp)",
    draw: (result) => <EntityResultDisplay result={result as EntitySuggestionsResponse} />,
  },
  "pacing-analysis": {
    label: "Pacing Analysis",
    Icon: Activity,
    color: "var(--color-ai)",
    draw: (result) => (
      <StructuredResponseRenderer result={result as StructuredResult} schema={PACING_SCHEMA} />
    ),
  },
  "continuity-check": {
    label: "Continuity Check",
    Icon: GitMerge,
    color: "var(--color-ai)",
    draw: (result) => <ContinuityResultDisplay result={result as StructuredResult} />,
  },
  "theme-tracker": {
    label: "Theme Tracker",
    Icon: Palette,
    color: "var(--color-ai)",
    draw: (result) => <ThemeResultDisplay result={result as StructuredResult} />,
  },
  "plot-holes": {
    label: "Plot Holes",
    Icon: Skull,
    color: "var(--color-ai)",
    draw: (result) => <PlotHolesResultDisplay result={result as StructuredResult} />,
  },
  "first-pass": {
    label: "First-Pass Editor",
    Icon: ClipboardCheck,
    color: "var(--color-ai)",
    draw: (result) => <FirstPassResultDisplay result={result as StructuredResult} />,
  },
  "cliche-analysis": {
    label: "Cliche Check",
    Icon: Repeat2,
    color: "var(--color-ai)",
    draw: (result) => <ClicheResultDisplay result={result as StructuredResult} />,
  },
  "character-dimensionality": {
    label: "Character Depth",
    Icon: Users,
    color: "var(--color-ai)",
    draw: (result) => <CharacterDimensionalityDisplay result={enveloped(result, "characters")} />,
  },
  "voice-fidelity": {
    label: "Voice Fidelity",
    Icon: UserCheck,
    color: "var(--color-ai)",
    draw: (result) => <VoiceFidelityDisplay result={enveloped(result, "overall_fidelity")} />,
  },
};

export default function AnalysisResult({
  feature,
  result,
  fallback = <p className={styles.empty}>Unknown analysis type.</p>,
}: {
  feature: string;
  result: unknown;
  /** Shown for a feature with no report of its own. */
  fallback?: React.ReactNode;
}) {
  const report = FEATURE_META[feature];
  if (!report) return fallback;
  if (!result) return <p className={styles.empty}>No result data stored.</p>;
  if (unreadable(result))
    return (
      <p className={styles.empty}>
        The Assistant's answer could not be read, but you can run this analysis again.
      </p>
    );
  return report.draw(result);
}
