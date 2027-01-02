import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AnalysisResult from "./AnalysisResult";

const draw = (feature: string, result: unknown) =>
  render(<AnalysisResult feature={feature} result={result} />).container.textContent;
const answer = (data: Record<string, unknown>) => ({ success: true, data });
const many = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    severity: "warning",
    explanation: `Finding ${i + 1}.`,
    sentence: `Finding ${i + 1}.`,
  }));

describe("what a report leaves out", () => {
  it("shows how each theme develops, and what Theme Tracker recommends", () => {
    const shown = draw(
      "theme-tracker",
      answer({
        themes: [{ name: "Duty", development: "It turns into a choice" }],
        recommendations: ["Let the log lie"],
      }),
    );
    expect(shown).toContain("Development: It turns into a choice");
    expect(shown).toContain("RecommendationsLet the log lie");
  });

  it("opens Story Compass on its summary", () => {
    expect(draw("essential-questions", answer({ summary: "Her want is clear" }))).toBe("Her want is clear");
  });

  it("shows what the genre expects in Cliche Check", () => {
    const shown = draw("cliche-analysis", answer({ genre_context: "Gothic allows the storm" }));
    expect(shown).toContain("Genre: Gothic allows the storm");
  });

  it("gives an empty field no label", () => {
    const themes = draw(
      "theme-tracker",
      answer({ themes: [{ name: "Duty", development: "" }], recommendations: [] }),
    );
    expect(themes).toContain("Duty");
    expect(themes).not.toMatch(/Development|Recommendations/);
    const cliches = draw("cliche-analysis", answer({ genre_context: "" }));
    expect(cliches).toContain("No clichés found");
    expect(cliches).not.toContain("Genre");
  });

  it.each([
    ["prose-analysis", "passive_voice", { passive_count: 5, percentage: 9 }],
    ["prose-analysis", "adverb_overuse", { adverb_count: 5 }],
    ["prose-analysis", "said_bookisms", { bookism_count: 5 }],
    ["prose-analysis", "repeated_words", {}],
    ["editorial-consistency", "tense_consistency", { dominant_tense: "past" }],
    ["editorial-consistency", "pov_drift", {}],
  ])("%s says how many %s findings it does not list", (feature, check, counts) => {
    const scene = (n: number) => ({
      scenes: [{ scene_id: "a", scene_title: "The Light", [check]: { ...counts, findings: many(n) } }],
    });
    const five = draw(feature, scene(5));
    expect(five).toContain("Finding 3.and 2 more");
    expect(five).not.toContain("Finding 4.");
    const three = draw(feature, scene(3));
    expect(three).toContain("Finding 3.");
    expect(three).not.toMatch(/and \d+ more/);
  });
});

describe("a row that opens", () => {
  it.each([
    ["character-dimensionality", { characters: [{ character_name: "Eleanor", strengths: ["Stubborn"] }] }],
    [
      "cliche-analysis",
      {
        categories: [
          { name: "Stock", count: 1, instances: [{ passage: "a keeper", explanation: "Stubborn" }] },
        ],
      },
    ],
  ])("says whether it is open in %s", (feature, data) => {
    draw(feature, answer(data));
    const row = screen.getByRole("button", { expanded: false });
    expect(row.getAttribute("type")).toBe("button");
    expect(screen.queryByText("Stubborn")).toBeNull();
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Stubborn")).toBeTruthy();
  });
});
