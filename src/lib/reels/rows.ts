import { BEAT_LABELS, type BeatLabel, type OnScreen, type Sound } from "@/lib/templates/schema";
import { REEL_STOPPED, SKETCH_TIMED_OUT } from "./constants";
import { sketchPictures } from "./cost";
import { readEndWords, readFinishSettings } from "./finish/rows";
import { reelStatusNow, sketchStatusNow } from "./rules";
import type { AngleAnswer, ReelClip, Reel, ReelPerson, ReelRow, ReelShot, ReelStatus, ShotText, SketchStatus } from "./schema";

// template_reels / template_reel_shots rows (migration 0127) to the app's types. jsonb is read
// loosely: a value that is not the expected shape becomes empty, never a crash on the board.

/** A reel as a line of a list: no pictures, no shots. */
export const REEL_ROW_COLUMNS = "id, client_id, batch_id, product_id, product_name, concept_name, on_screen, sound, idea, status, error, created_by, created_at, updated_at, finish_settings";
export const REEL_COLUMNS = `${REEL_ROW_COLUMNS}, org_id, pictures, concept_id, end_card`;
export const SHOT_COLUMNS = "id, reel_id, position, details, sketch_status, sketch_url, sketch_error, sketch_started_at";

type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const orNull = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

const TEXT_KEYS = ["job", "begins", "camera", "light", "happens", "framing", "movement", "product", "sound", "line", "speaker"] as const;

export function toShotText(v: unknown): ShotText {
  const d = isObj(v) ? v : {};
  const words = Object.fromEntries(TEXT_KEYS.map((k) => [k, str(d[k])])) as Record<(typeof TEXT_KEYS)[number], string>;
  return {
    ...words,
    label: (BEAT_LABELS as readonly string[]).includes(str(d.label)) ? (d.label as BeatLabel) : "BODY",
    seconds: typeof d.seconds === "number" && Number.isFinite(d.seconds) ? d.seconds : 0,
  };
}

export function toReelShot(row: Row, now: number): ReelShot {
  const stored = str(row.sketch_status) as SketchStatus;
  const status = sketchStatusNow(stored, orNull(row.sketch_started_at), now);
  return {
    id: str(row.id), position: Number(row.position ?? 0), text: toShotText(row.details),
    sketch: { status, url: orNull(row.sketch_url), error: status !== stored ? SKETCH_TIMED_OUT : orNull(row.sketch_error) },
  };
}

function toAngle(v: unknown): AngleAnswer[] {
  if (!Array.isArray(v)) return [];
  return v.filter((a): a is Row => isObj(a) && typeof a.key === "string" && typeof a.value === "string")
    .map((a) => ({ key: a.key as string, name: str(a.name), value: a.value as string }));
}

/** A reel's state as it is now, and why when it has stopped without saying so. */
function stateNow(row: Row, now: number): { status: ReelStatus; error: string | null } {
  const stored = str(row.status) as ReelStatus;
  const status = reelStatusNow(stored, str(row.updated_at), now);
  return { status, error: status !== stored ? REEL_STOPPED : orNull(row.error) };
}

/** The addresses of the product's pictures, as kept at Next. */
function pictureUrls(v: unknown): string[] {
  return (Array.isArray(v) ? v : []).flatMap((p) => (isObj(p) && typeof p.url === "string" ? [p.url] : []));
}

/** A brand that cannot be found: "has a logo", so its reels never show a wait nobody can end (D740). */
const UNKNOWN_BRAND: Reel["brand"] = { name: "", hasLogo: true };

export function toReel(row: Row, shots: Row[], credits: number, now: number, clips: ReelClip[] = [], person: ReelPerson | null = null, conceptClipUrl: string | null = null,
  brand: Reel["brand"] = UNKNOWN_BRAND): Reel {
  const idea = isObj(row.idea) ? row.idea : {};
  return {
    id: str(row.id), clientId: str(row.client_id), batchId: str(row.batch_id), productId: str(row.product_id),
    productName: str(row.product_name), conceptName: str(row.concept_name), conceptClipUrl, onScreen: row.on_screen as OnScreen, sound: row.sound as Sound,
    title: str(idea.title), angle: toAngle(idea.angle), place: str(idea.place), story: orNull(idea.story), premise: str(idea.premise),
    ...stateNow(row, now), credits, pictureCount: sketchPictures(Array.isArray(row.pictures) ? row.pictures.length : 0, person !== null),
    clips, pictures: pictureUrls(row.pictures), person, finishSettings: readFinishSettings(row.finish_settings),
    endWords: readEndWords(row.end_card),
    brand,
    shots: shots.map((s) => toReelShot(s, now)).sort((a, b) => a.position - b.position),
  };
}

export function toReelRow(row: Row, extra: Pick<ReelRow, "clientName" | "clientSlug" | "startedBy" | "mine" | "credits" | "clip"> & { finish?: ReelRow["finish"]; waits?: boolean }, now: number): ReelRow {
  const idea = isObj(row.idea) ? row.idea : {};
  return {
    id: str(row.id), batchId: str(row.batch_id), clientId: str(row.client_id), clientName: extra.clientName, clientSlug: extra.clientSlug,
    title: str(idea.title), productName: str(row.product_name), conceptName: str(row.concept_name),
    ...stateNow(row, now), credits: extra.credits, startedBy: extra.startedBy, mine: extra.mine, createdAt: str(row.created_at), clip: extra.clip, finish: extra.finish ?? null, waits: extra.waits ?? false,
  };
}
