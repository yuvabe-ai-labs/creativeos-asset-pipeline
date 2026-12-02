import { describe, it, expect } from "vitest";
import { diffVersions } from "@/lib/eval/diff-versions";
import type { TraceVersion } from "@/lib/eval/node-traces";

const base = {
  versionId: "x", createdAt: "", input: {}, output: { kind: "text" as const, text: "" },
  request: null, decision: null, note: null,
  instruction: "", controls: { lens: "auto" }, kbSlices: ["Tone"],
  upstream: [{ nodeId: "s", versionId: "sv1" }], promptVersion: "2",
} satisfies TraceVersion;

describe("diffVersions", () => {
  it("names a control change and an instruction change", () => {
    const prev = base;
    const curr = { ...base, controls: { lens: "wide-24" }, instruction: "wide" };
    const d = diffVersions(prev, curr);
    expect(d.reroll).toBe(false);
    expect(d.changes.map((c) => c.field).sort()).toEqual(["controls", "instruction"]);
    const lens = d.changes.find((c) => c.field === "controls")!;
    expect(lens.from).toContain("auto"); expect(lens.to).toContain("wide-24");
  });

  it("detects a reference (upstream versionId) change", () => {
    const curr = { ...base, upstream: [{ nodeId: "s", versionId: "sv2" }] };
    expect(diffVersions(base, curr).changes.map((c) => c.field)).toEqual(["reference"]);
  });

  it("flags a re-roll when nothing structured changed", () => {
    const d = diffVersions(base, { ...base, versionId: "y" });
    expect(d.reroll).toBe(true);
    expect(d.changes).toEqual([]);
  });
});

// A video / image version: what the provider was sent, frozen at generate time.
const media = {
  versionId: "m1", createdAt: "", input: {}, output: { kind: "video" as const, urls: [] },
  request: null, decision: null, note: null, captured: true,
  sent: {
    prompt: "The truck drives away down a narrow forest trail, rear view, natural water splash",
    promptVersionId: "pv1",
    startFrame: "https://cdn/start.png",
    references: ["https://cdn/a.png", "https://cdn/b.png"],
    settings: { model: "omni", duration: 5, resolution: "720p" },
  },
} satisfies TraceVersion;

describe("diffVersions — video and image versions", () => {
  it("is a re-roll only when everything sent was the same", () => {
    const d = diffVersions(media, { ...media, versionId: "m2" });
    expect(d).toEqual({ reroll: true, unknown: false, changes: [] });
  });

  it("names a prompt change and shows only the part that moved", () => {
    const curr = { ...media, sent: { ...media.sent, promptVersionId: "pv2",
      prompt: "The truck drives away down a narrow forest trail, front view, natural water splash" } };
    const d = diffVersions(media, curr);
    expect(d.reroll).toBe(false);
    expect(d.changes.map((c) => c.field)).toEqual(["prompt"]); // the version id is not repeated
    expect(d.changes[0].from).toContain("rear");
    expect(d.changes[0].to).toContain("front");
    expect(d.changes[0].from).not.toContain("The truck");
  });

  it("names a changed setting by its key", () => {
    const curr = { ...media, sent: { ...media.sent, settings: { ...media.sent.settings, duration: 8 } } };
    expect(diffVersions(media, curr).changes).toEqual([{ field: "duration", from: "5", to: "8" }]);
  });

  it("lists reference images removed and added, and a swapped start frame", () => {
    const curr = { ...media, sent: { ...media.sent, startFrame: "https://cdn/start2.png",
      references: ["https://cdn/a.png", "https://cdn/c.png"] } };
    const d = diffVersions(media, curr);
    const refs = d.changes.find((c) => c.field === "references")!;
    expect(refs.fromImages).toEqual(["https://cdn/b.png"]);
    expect(refs.toImages).toEqual(["https://cdn/c.png"]);
    const start = d.changes.find((c) => c.field === "start frame")!;
    expect(start.fromImages).toEqual(["https://cdn/start.png"]);
    expect(start.toImages).toEqual(["https://cdn/start2.png"]);
  });

  it("names a prompt version change when the prompt text itself was not saved", () => {
    const noText = { ...media, sent: { ...media.sent, prompt: undefined } };
    const curr = { ...noText, sent: { ...noText.sent, promptVersionId: "pv2" } };
    expect(diffVersions(noText, curr).changes.map((c) => c.field)).toEqual(["prompt version"]);
  });

  it("says it cannot tell when a version saved nothing to compare, never 're-roll'", () => {
    const blank = { ...media, versionId: "old", captured: false, sent: undefined };
    const d = diffVersions(blank, media);
    expect(d.unknown).toBe(true);
    expect(d.reroll).toBe(false);
  });
});
