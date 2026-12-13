import { readJson } from "./read-json";

/** D620 — a picture's card kind and name, for a picture nobody named. */
export type PictureName = { kind: string; name: string };
/** By picture URL. */
export type PictureNames = Record<string, PictureName>;

class PictureNamesService {
  /** GET /api/canvases/:cid/picture-names — the card names of the canvas's own pictures. */
  async list(canvasId: string): Promise<PictureNames> {
    const res = await fetch(`/api/canvases/${canvasId}/picture-names`);
    const json = await readJson<{ names?: PictureNames }>(res, "Could not load the picture names.");
    return json.names ?? {};
  }
}

export const pictureNamesService = new PictureNamesService();

class PictureCardService {
  /** POST /api/nodes/:id/picture-card — names a picture just uploaded to the node. */
  async name(nodeId: string, url: string, filename?: string): Promise<PictureNames> {
    const res = await fetch(`/api/nodes/${nodeId}/picture-card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url, filename }),
    });
    const json = await readJson<{ names?: PictureNames }>(res, "Could not name the picture.");
    return json.names ?? {};
  }
}

export const pictureCardService = new PictureCardService();
