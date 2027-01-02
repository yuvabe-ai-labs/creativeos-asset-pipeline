import type { PullJobInput, PullStatus } from "@/lib/templates/pull/types";
import { readJson } from "./read-json";

// Admin › Templates: getting a concept's video from a pin, an Instagram reel or an upload (spec §4). One route per function.

const BASE = "/api/admin/templates/pulls";

export const templatePullsService = {
  async start(input: PullJobInput): Promise<{ jobId: string }> {
    const res = await fetch(BASE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    return readJson(res, "Couldn't start getting the video. Try again.");
  },

  async status(jobId: string): Promise<PullStatus> {
    return readJson(await fetch(`${BASE}/${jobId}`), "Could not check on the video.");
  },
};
