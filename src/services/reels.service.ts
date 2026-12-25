import type { Avatar } from "@/lib/avatars/schema";
import type { IdeaPick, MakeClipBody, Reel, ReelRow, ShotTextKey } from "@/lib/reels/schema";
import type { IdeasJobInput, IdeasStatus } from "@/lib/reels/ideas/types";
import { readJson } from "./read-json";

// Reels from a template: a concept's ideas, the reels started from them and their rough boards
// (slice 3). One route per function.

const base = (clientId: string) => `/api/clients/${clientId}/reels`;
const JSON_HEADERS = { "Content-Type": "application/json" };
const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify(body) });

export type StartReelsBody = { productId: string; conceptId: string; picks: IdeaPick[]; batchId?: string };
/** `note` goes with one shot: what should change in it before it is drawn again. */
export type DrawBody = { shotId?: string; only?: "missing"; note?: string };
export type ShotTextChange = { reelId: string; shotId: string; key: ShotTextKey; value: string | number };

export const reelsService = {
  async startIdeas(clientId: string, body: IdeasJobInput): Promise<{ jobId: string }> {
    return readJson(await post(`${base(clientId)}/ideas`, body), "Could not write ideas. Try again.");
  },

  async ideasStatus(clientId: string, jobId: string): Promise<IdeasStatus> {
    return readJson(await fetch(`${base(clientId)}/ideas/${jobId}`), "Could not check on the ideas.");
  },

  async start(clientId: string, body: StartReelsBody): Promise<{ batchId: string }> {
    return readJson(await post(base(clientId), body), "Could not start the boards. Try again.");
  },

  async list(clientId: string): Promise<{ reels: ReelRow[] }> {
    return readJson(await fetch(base(clientId)), "Could not load the reels.");
  },

  async listAll(): Promise<{ reels: ReelRow[] }> {
    return readJson(await fetch("/api/reels"), "Could not load the reels.");
  },

  async batch(clientId: string, batchId: string): Promise<{ reels: Reel[] }> {
    return readJson(await fetch(`${base(clientId)}/batches/${batchId}`), "Could not load the boards.");
  },

  async saveShotText(clientId: string, change: ShotTextChange): Promise<{ ok: true }> {
    const res = await fetch(`${base(clientId)}/${change.reelId}/shots/${change.shotId}`, {
      method: "PATCH", headers: JSON_HEADERS, body: JSON.stringify({ key: change.key, value: change.value }),
    });
    return readJson(res, "Could not save that.");
  },

  /** `changed` names the words a note rewrote; empty without a note. */
  async draw(clientId: string, reelId: string, body: DrawBody): Promise<{ ok: true; changed: ShotTextKey[] }> {
    return readJson(await post(`${base(clientId)}/${reelId}/draw`, body), "Could not draw the board. Try again.");
  },

  async remove(clientId: string, reelId: string): Promise<{ ok: true }> {
    return readJson(await fetch(`${base(clientId)}/${reelId}`, { method: "DELETE" }), "Could not remove the reel.");
  },

  async makeClip(clientId: string, reelId: string, body: MakeClipBody): Promise<{ clipId: string }> {
    return readJson(await post(`${base(clientId)}/${reelId}/clip`, body), "Could not make the clip. Try again.");
  },

  /** `avatarId`: create again on an avatar this reel made. `description`: the person, in the person's own words. */
  async createAvatar(clientId: string, reelId: string, body: { avatarId?: string; description?: string } = {}): Promise<{ avatar: Avatar }> {
    return readJson(await post(`${base(clientId)}/${reelId}/avatar`, body), "Could not create the avatar. Try again.");
  },
};
