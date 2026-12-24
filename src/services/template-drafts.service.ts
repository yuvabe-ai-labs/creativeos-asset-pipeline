import { uploadViaSignedUrl } from "@/lib/uploads/client";
import { contentTypeForExt } from "@/lib/storage/paths";
import type { DraftStatus } from "@/lib/templates/draft/types";
import type { ConceptSource } from "@/lib/templates/schema";
import { readJson } from "./read-json";

// Admin › Templates: a concept's video and the reading of it (D658). One route per function.

const BASE = "/api/admin/templates";

export const templateDraftsService = {
  /** Sends the video straight to storage (its bytes never pass through a route). */
  uploadClip(file: File, onProgress?: (percent: number) => void): Promise<{ clipUrl: string }> {
    // Some systems give a .mov no type; the sign route only takes video types.
    const contentType = file.type || contentTypeForExt(file.name.split(".").pop() ?? "") || undefined;
    return uploadViaSignedUrl<{ clipUrl: string }>(file, {
      signEndpoint: `${BASE}/clips/sign`,
      finalizeEndpoint: `${BASE}/clips`,
      contentType,
      onProgress,
    });
  },

  async start(input: { categoryId: string; clipUrl: string; source?: ConceptSource | null }): Promise<{ jobId: string }> {
    const res = await fetch(`${BASE}/drafts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    return readJson(res, "Couldn't start reading the video. Try again.");
  },

  async status(jobId: string): Promise<DraftStatus> {
    return readJson(await fetch(`${BASE}/drafts/${jobId}`), "Could not check on the reading.");
  },
};
