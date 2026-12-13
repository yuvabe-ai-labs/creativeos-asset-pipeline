/**
 * D635 — HappyWan and H3 Max name their references by modality and position, with no `@`:
 * fal's schemas say "Address items in list order, for example 'the subject in Image 1 walks past
 * Video 1'" (HappyWan) and "Refer to reference assets by their modality and order in the reference
 * lists: Image 1, Image 2, Video 1, Audio 1" (H3 Max). Their prompts are written in the `@Image N`
 * dialect (the Seedance writer's, see promptProviderOf), so the handle loses its `@` on the way out.
 */
export function toPlainImageTags(prompt: string): string {
  return prompt.replace(/@Image ?(\d+)/g, "Image $1");
}
