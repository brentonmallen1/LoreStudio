import { expect, test } from "@playwright/test";
import { newStory, signInAsNewWriter } from "./story";

test("text edited in place in the Manuscript is in that scene's own editor", async ({ page }) => {
  // Given two scenes, read on the Manuscript page
  const token = await signInAsNewWriter(page);
  const story = await newStory(token, [
    { title: "The Gate", text: "The gate was shut." },
    { title: "The Well", text: "The well was dry." },
  ]);
  await page.goto(`/stories/${story.id}/manuscript`);

  // When the writer clicks in the second scene, adds to it, and the page says it is saved
  await page.getByText("The well was dry.").click();
  const inPlace = page.getByRole("textbox", { name: "Text of The Well" });
  await expect(inPlace).toBeFocused();
  await inPlace.press("End");
  await inPlace.pressSequentially(" Nobody had told them.");
  await expect(page.getByRole("button", { name: "Saved. 8 words in this scene" })).toBeVisible();

  // Then the scene opens in its own editor with the new text, and the other scene is as it was.
  // The reload drops the page's own copy, so the editor can only show what the server kept.
  await page.getByRole("heading", { name: "The Well" }).click();
  const text = page.getByRole("textbox", { name: "Scene text" });
  await expect(page).toHaveURL(`/stories/${story.id}/write/${story.sceneIds[1]}`);
  await page.reload();
  await expect(text).toHaveText("The well was dry. Nobody had told them.");
  await page.goto(`/stories/${story.id}/write/${story.sceneIds[0]}`);
  await expect(text).toHaveText("The gate was shut.");
});
