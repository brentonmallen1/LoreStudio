import { expect, test } from "@playwright/test";
import { newStory, signInAsNewWriter } from "./story";

test("text typed in a scene is still there after a reload", async ({ page }) => {
  // Given an empty scene, open in the editor
  const token = await signInAsNewWriter(page);
  const story = await newStory(token, [{ title: "The Gate", text: "" }]);
  await page.goto(`/stories/${story.id}/write/${story.sceneIds[0]}`);
  const text = page.getByRole("textbox", { name: "Scene text" });

  // When the writer types, and the page says those nine words are saved
  await text.click();
  await text.pressSequentially("The salt road ran north, and nobody followed it.");
  await expect(page.getByRole("button", { name: "Saved. 9 words in this scene" })).toBeVisible();
  await page.reload();

  // Then the scene still has them
  await expect(text).toHaveText("The salt road ran north, and nobody followed it.");
});
