import type { Sample } from "../api/system";
import type { StoryFormat } from "../types";

/** "Sample: Novel · The Last Lighthouse" → ["Novel", "The Last Lighthouse"]. */
export function sampleParts(title: string): [kind: string, name: string] {
  const [kind, ...rest] = title.replace(/^Sample: /, "").split(" · ");
  return [kind, rest.join(" · ")];
}

/** The sample kinds written as a script, by the format they are written in. */
const SCRIPT_KINDS: Record<string, StoryFormat> = { screenplay: "screenplay", "stage play": "stage_play" };

/** The format a sample is written in: a screenplay or a play by its kind, any other prose. */
export function sampleFormat(title: string): StoryFormat {
  return SCRIPT_KINDS[sampleParts(title)[0].toLowerCase()] ?? "prose";
}

/** The samples written in a format, not yet in the library, a novel before the rest. */
export function samplesToOffer(samples: Sample[], format: StoryFormat): Sample[] {
  return samples
    .filter((s) => !s.loaded && sampleFormat(s.title) === format)
    .sort(
      (a, b) => Number(sampleParts(b.title)[0] === "Novel") - Number(sampleParts(a.title)[0] === "Novel"),
    );
}
