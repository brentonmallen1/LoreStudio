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
import { useAIAvailable } from "../../../lib/mode";
import type {
  ProseNLPResponse,
  EntitySuggestionsResponse,
  StructuredResult,
  EditorialConsistencyResponse,
} from "../../../types";
import StructuredResponseRenderer from "../../ai/StructuredResponseRenderer";
import { CharacterDimensionalityDisplay, ClicheResultDisplay, VoiceFidelityDisplay } from "./CastResults";
import { EditorialResultDisplay, EntityResultDisplay, ProseResultDisplay } from "./ProseResults";
import { usableFirstPass, usableSections } from "./partial";
import { ECONOMY_SCHEMA, FIRST_PASS_SCHEMA, PACING_SCHEMA } from "./schemas";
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
 * result, drawn here, for any run the author wants to read in full. "Ask about this" keeps
 * the same report folded above its conversation (`ai/modes/AnalysisResultMode`).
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

/**
 * True for a run whose model replied with something that did not parse or fit its shape. Its
 * text is the raw reply, stored names and all, so no report may print it as it came. The gateway names
 * the model only when one replied: a failure the app words itself has none, and still shows.
 */
function unreadable(result: unknown): boolean {
  const { success, data, raw_data, model } = result as StructuredResult;
  return !(success && data) && !!(raw_data || model);
}

// ── The analyses that have a report ───────────────────────────────────────────

interface AnalysisReport {
  label: string;
  Icon: React.ElementType;
  color: string;
  /** Draws a stored result. On the row, so an analysis cannot be listed without its report. */
  draw: (result: unknown) => React.ReactNode;
  /**
   * What can still be drawn of a reply that missed its shape, null when nothing can. Only for
   * a report made of separate sections, where one that is missing does not mislead.
   */
  usable?: (raw: unknown) => Record<string, unknown> | null;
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
    usable: (raw) => usableSections(raw, ECONOMY_SCHEMA),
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
    usable: (raw) => usableSections(raw, PACING_SCHEMA),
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
    usable: (raw) => usableFirstPass(raw, FIRST_PASS_SCHEMA),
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
  const aiAvailable = useAIAvailable();
  if (!result) return <p className={styles.empty}>No result data stored.</p>;
  const report = FEATURE_META[feature];
  if (!report) return fallback;
  if (unreadable(result)) {
    const usable = report.usable?.((result as StructuredResult).raw_data);
    if (usable) return report.draw({ success: false, raw_data: usable });
    return (
      <p className={styles.empty}>
        {aiAvailable
          ? "The Assistant's answer could not be read, but you can run this analysis again."
          : "This result could not be read."}
      </p>
    );
  }
  return report.draw(result);
}
