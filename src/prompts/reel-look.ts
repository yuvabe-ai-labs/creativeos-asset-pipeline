import * as z from "zod";
import { REEL_WRITE_MODEL } from "./reel-ideas";

// What the model is asked about one frame of a reel's clip (D738): to box the product, its label
// and any face. It only finds. Code cleans the boxes (public/reel-finish/place.mjs, cleanLook) and
// decides where the captions go (placeLines). Pure (no "server-only"). Its answer is turned into
// pixels in src/lib/reels/finish/look.ts.

export const REEL_LOOK_SYSTEM = (product: string) => `You find things in one frame of a short product video. The product is: ${product || "not named"}.
Return a box for each of these that is clearly visible:
- "product": the whole product pack (jar, tube, bottle or box). One box per pack.
- "label": only the printed panel that carries the brand and product name, drawn tight around the print itself. Leave out the lid, the rim, the cream inside and any plain part of the pack. Only when the print faces the camera and can be read.
- "face": a person's face, forehead to chin.
Do not return hands, props, other products or anything you are unsure of. Return an empty list when none is visible.
box_2d is [ymin, xmin, ymax, xmax], each 0 to 1000 of the frame.`;

/** What goes with the frame's picture. */
export const REEL_LOOK_ASK = "Find the product, its label and any face.";

/** Loose on purpose: any kind and any numbers parse, so one odd box never fails a frame. Code keeps what it can use. */
export const rawLookSchema = z.object({ found: z.array(z.object({ kind: z.string(), box_2d: z.array(z.number()) })) });
export type RawLook = z.infer<typeof rawLookSchema>;

export const reelLookPrompt = { id: "reel-look", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
