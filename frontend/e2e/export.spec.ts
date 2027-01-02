import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { call, signInAsSeeded } from "./story";

test("exporting the sample novel downloads its first scene's text", async ({ page }) => {
  // Given the sample novel
  const token = await signInAsSeeded(page);
  const stories = await call<{ id: string; title: string }[]>(token, "GET", "/stories");
  const novel = stories.find((s) => s.title === "Sample: Novel · The Last Lighthouse");
  expect(novel).toBeDefined();
  await page.goto(`/stories/${novel?.id}`);

  // When the writer exports it as plain text
  await page.getByRole("button", { name: "Export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export manuscript" });
  await dialog.getByRole("button", { name: "Plain text For submission systems" }).click();
  const downloading = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  const download = await downloading;

  // Then the file holds the first scene
  expect(download.suggestedFilename()).toMatch(/\.txt$/);
  const text = await readFile(await download.path(), "utf8");
  expect(text).toContain("The barometer had been falling since noon.");
});
