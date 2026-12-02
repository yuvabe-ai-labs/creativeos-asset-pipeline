import type { TraceVersion } from "@/lib/eval/node-traces";

export type VersionChange = {
  field: string;
  from: string;
  to: string;
  // Set for an image field: what was dropped and what came in, shown as thumbnails.
  fromImages?: string[];
  toImages?: string[];
};

export type VersionDelta = {
  // Everything that was compared matched: same request, output moved.
  reroll: boolean;
  // One side saved nothing to compare, so "same" cannot be claimed.
  unknown: boolean;
  changes: VersionChange[];
};

const j = (v: unknown) => JSON.stringify(v ?? null);
const refKey = (v: TraceVersion) => (v.upstream ?? []).map((u) => u.versionId).join(",");
const show = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "string" ? v : JSON.stringify(v));
const CONTEXT_WORDS = 3;

// The part of two texts that differs, with a few words either side — a one-word
// change in a long prompt should not print the whole prompt twice.
export function changedSpan(a: string, b: string): { from: string; to: string } {
  const wa = a.split(/(\s+)/), wb = b.split(/(\s+)/);
  let start = 0;
  while (start < wa.length && start < wb.length && wa[start] === wb[start]) start++;
  let end = 0;
  while (end < wa.length - start && end < wb.length - start && wa[wa.length - 1 - end] === wb[wb.length - 1 - end]) end++;
  const lead = Math.max(0, start - CONTEXT_WORDS * 2);
  const tail = Math.max(0, end - CONTEXT_WORDS * 2);
  const cut = (w: string[]) =>
    (lead > 0 ? "… " : "") + w.slice(lead, w.length - tail).join("").trim() + (tail > 0 ? " …" : "");
  return { from: cut(wa), to: cut(wb) };
}

// What changed between two attempts — by STRUCTURED field comparison, no LLM (spec §4.5).
// Prompt nodes compare their instruction / controls / KB / references; video and image
// nodes compare what the provider was sent (prompt, images, settings).
export function diffVersions(prev: TraceVersion, curr: TraceVersion): VersionDelta {
  const changes: VersionChange[] = [];
  const push = (field: string, from: string, to: string) => changes.push({ field, from, to });

  if ((prev.instruction ?? "") !== (curr.instruction ?? "")) push("instruction", prev.instruction ?? "", curr.instruction ?? "");
  if (j(prev.controls) !== j(curr.controls)) push("controls", j(prev.controls), j(curr.controls));
  if (j(prev.kbSlices) !== j(curr.kbSlices)) push("kbSlices", j(prev.kbSlices), j(curr.kbSlices));
  if (refKey(prev) !== refKey(curr)) push("reference", refKey(prev), refKey(curr));
  if ((prev.promptVersion ?? "") !== (curr.promptVersion ?? "")) push("promptVersion", prev.promptVersion ?? "", curr.promptVersion ?? "");

  const a = prev.sent, b = curr.sent;
  if (a && b) {
    if ((a.prompt ?? "") !== (b.prompt ?? "")) {
      const span = changedSpan(a.prompt ?? "", b.prompt ?? "");
      push("prompt", span.from, span.to);
    } else if ((a.promptVersionId ?? "") !== (b.promptVersionId ?? "")) {
      // Same text (or none saved, as with a fresh image run): the version id is all there is.
      push("prompt version", (a.promptVersionId ?? "").slice(0, 8), (b.promptVersionId ?? "").slice(0, 8));
    }

    const image = (field: string, from: string[], to: string[]) => {
      const dropped = from.filter((u) => !to.includes(u));
      const added = to.filter((u) => !from.includes(u));
      if (dropped.length === 0 && added.length === 0) return;
      changes.push({ field, from: `${dropped.length} removed`, to: `${added.length} added`, fromImages: dropped, toImages: added });
    };
    const one = (u?: string) => (u ? [u] : []);
    image("base image", one(a.baseImage), one(b.baseImage));
    image("start frame", one(a.startFrame), one(b.startFrame));
    image("end frame", one(a.endFrame), one(b.endFrame));
    image("references", a.references, b.references);

    for (const key of new Set([...Object.keys(a.settings), ...Object.keys(b.settings)])) {
      if (j(a.settings[key]) !== j(b.settings[key])) push(key, show(a.settings[key]), show(b.settings[key]));
    }
  }

  const unknown = prev.captured === false || curr.captured === false;
  return { reroll: !unknown && changes.length === 0, unknown, changes };
}
