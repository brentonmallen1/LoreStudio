import { describe, expect, it } from "vitest";
import { sampleFormat, sampleParts, samplesToOffer } from "./samples";

const sample = (title: string, loaded = false) => ({ title, loaded, needs: [] });

describe("samples by the format they are written in", () => {
  it("reads a sample's kind and name from its title", () => {
    expect(sampleParts("Sample: Novel · The Last Lighthouse")).toEqual(["Novel", "The Last Lighthouse"]);
  });

  it("knows a screenplay and a play from prose", () => {
    expect(sampleFormat("Sample: Screenplay · The Last Lighthouse")).toBe("screenplay");
    expect(sampleFormat("Sample: Stage play · The Last Lighthouse")).toBe("stage_play");
    expect(sampleFormat("Sample: Flash fiction · The Weight of Keys")).toBe("prose");
  });

  it("offers only the missing samples of a format, the novel first", () => {
    const all = [
      sample("Sample: Short story · The Audition"),
      sample("Sample: Novel · The Last Signal", true),
      sample("Sample: Novel · The Last Lighthouse"),
      sample("Sample: Screenplay · The Last Lighthouse"),
    ];

    expect(samplesToOffer(all, "prose").map((s) => s.title)).toEqual([
      "Sample: Novel · The Last Lighthouse",
      "Sample: Short story · The Audition",
    ]);
    expect(samplesToOffer(all, "screenplay").map((s) => s.title)).toEqual([
      "Sample: Screenplay · The Last Lighthouse",
    ]);
    expect(samplesToOffer(all, "stage_play")).toEqual([]);
  });
});
