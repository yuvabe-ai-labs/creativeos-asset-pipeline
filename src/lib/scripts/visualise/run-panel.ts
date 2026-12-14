import "server-only";
import { runBilledImageGeneration } from "@/lib/image-gen/billed-run";
import { uploadScriptPanel } from "@/lib/storage";
import { extForContentType } from "@/lib/storage/paths";
import { PANEL_MODEL_ID } from "./constants";
import { HOUSE_STYLE_REF } from "./house-style";
import type { StoryboardStyle } from "@/lib/scripts/schema";

// D338, D346 — one storyboard panel, owned by its script and billed like any image.
export async function runPanelGeneration(args: {
  clientId: string;
  scriptId: string;
  shotId: string;
  orgId: string;
  userId: string;
  userEmail: string | null;
  aspect: string;
  prompt: string;
  referenceUrls: string[];
  /** Chosen under Advanced; GPT Image 2 when absent. */
  modelId?: string;
  /** D630 — a real storyboard sends no style image. Sketch when absent. */
  style?: StoryboardStyle;
}) {
  const sketch = args.style !== "real";
  return runBilledImageGeneration({
    owner: { scriptId: args.scriptId },
    orgId: args.orgId,
    clientId: args.clientId,
    userId: args.userId,
    userEmail: args.userEmail,
    modelId: args.modelId ?? PANEL_MODEL_ID,
    aspect: args.aspect,
    prompt: args.prompt,
    // The house style image last, matching the prompt's "Reference image N shows the drawing style".
    referenceUrls: sketch ? [...args.referenceUrls, HOUSE_STYLE_REF.dataUrl] : args.referenceUrls,
    inputsSnapshot: {
      slot: "panel", shotId: args.shotId, prompt: args.prompt,
      referenceUrls: sketch ? [...args.referenceUrls, HOUSE_STYLE_REF.id] : args.referenceUrls,
    },
    store: (body, mimeType) =>
      uploadScriptPanel({
        clientId: args.clientId, scriptId: args.scriptId, shotId: args.shotId,
        ext: extForContentType(mimeType), body, contentType: mimeType,
      }),
  });
}
