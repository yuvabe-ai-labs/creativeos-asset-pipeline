import { END_WORDS_FAILED, FINISH_FAILED, FINISH_PREVIEW_FAILED, FINISH_SETTINGS_FAILED, type FinishAction } from "@/lib/reels/constants";
import type { FinishPreviewData } from "@/lib/reels/finish/preview";
import type { EndWords, FinishSettings, IdeaPick, MakeClipBody, Reel, ReelPerson, ReelRow, ShotTextKey } from "@/lib/reels/schema";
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

  /** A new shot at position `at`, written from a note. */
  async addShot(clientId: string, reelId: string, body: { at: number; note: string }): Promise<{ ok: true; shotId: string }> {
    return readJson(await post(`${base(clientId)}/${reelId}/shots`, body), "Could not add this shot. Try again.");
  },

  /** The reel's shots in this order. The list must name every shot of the reel once; otherwise the route answers 409 "The shots have changed. Look again." and writes nothing. */
  async orderShots(clientId: string, reelId: string, order: string[]): Promise<{ ok: true }> {
    const res = await fetch(`${base(clientId)}/${reelId}/shots`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify({ order }) });
    return readJson(res, "Could not move this shot. Try again.");
  },

  async removeShot(clientId: string, reelId: string, shotId: string): Promise<{ ok: true }> {
    return readJson(await fetch(`${base(clientId)}/${reelId}/shots/${shotId}`, { method: "DELETE" }), "Could not remove this shot. Try again.");
  },

  /** Rewrites the lines to fit the shots' order. `changed` names, per shot, the words that changed. */
  async flow(clientId: string, reelId: string): Promise<{ ok: true; changed: Record<string, ShotTextKey[]> }> {
    return readJson(await post(`${base(clientId)}/${reelId}/flow`, {}), "Could not rewrite the lines. Try again.");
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

  /** What the board's preview of a reel draws: its newest clip, the caption words and the ranking. */
  async finishPreview(clientId: string, reelId: string): Promise<FinishPreviewData> {
    return readJson(await fetch(`${base(clientId)}/${reelId}/finish/preview`), FINISH_PREVIEW_FAILED);
  },

  /** Keeps how a reel is finished: its caption style, its transition tiles and its end card, all of them. Nothing is made: the file waits for Finish again. */
  async saveFinishSettings(clientId: string, reelId: string, settings: FinishSettings): Promise<{ settings: FinishSettings }> {
    return readJson(await fetch(`${base(clientId)}/${reelId}/finish/settings`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(settings) }), FINISH_SETTINGS_FAILED);
  },

  /** Keeps the end card's words, all three at once. Nothing is made: the file waits for Finish again. */
  async saveEndWords(clientId: string, reelId: string, words: EndWords): Promise<{ words: EndWords }> {
    return readJson(await fetch(`${base(clientId)}/${reelId}/finish/end-card`, { method: "PUT", headers: JSON_HEADERS, body: JSON.stringify(words) }), END_WORDS_FAILED);
  },

  /** A press under a reel's newest clip: Try again after a finish that failed, or Finish again after its settings changed. */
  async finishAction(clientId: string, reelId: string, action: FinishAction): Promise<{ started: true }> {
    return readJson(await post(`${base(clientId)}/${reelId}/finish`, { action }), FINISH_FAILED);
  },

  /** The reel's own picture of its person, made new each time. `description`: the person, in the person's own words. */
  async createAvatar(clientId: string, reelId: string, body: { description?: string } = {}): Promise<{ person: ReelPerson }> {
    return readJson(await post(`${base(clientId)}/${reelId}/avatar`, body), "Could not create the avatar. Try again.");
  },
};
