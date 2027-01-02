import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkRewrite, cleanRewrite, rewriteBrief, REWRITE_MAX_CHARS } from "../rewrite-check";
import { KEEP_OUT_CLOSING } from "../prompt";

// D744 — a model suggests, code decides. The pair is the real one from 2 January 2027 (the brand's
// names replaced): the builder's prompt, and GPT-6.3 Astra's rewrite with its stray first line.
const fixture = (name: string) => readFileSync(resolve(process.cwd(), "src/lib/reels/clip/__tests__/fixtures", name), "utf8").replace(/\r\n/g, "\n");
const builder = fixture("rewrite-builder.txt");
const astra = fixture("rewrite-astra.txt");
const check = (rewrite: string, builderPrompt = builder) => checkRewrite({ builderPrompt, rewrite, pictureCount: 9 });
// A second real answer of the same day: each shot headed `Shot 1 | 0–2s`, its words on the next line.
// It was given one more picture, the reel's storyboard, named on a line of the builder's prompt.
const storyboard = fixture("rewrite-astra-storyboard.txt");
const STORYBOARD_LINE = "@Image 10 is the storyboard of this reel: a grid of nine drawn panels, read left to right and top to bottom, one panel for each shot in order. Use it for the order of the shots and the rough composition of each. Do not copy its drawing style.";
const builderWithStoryboard = builder.replace("\nSetting:", `\n${STORYBOARD_LINE}\nSetting:`);
const silent = (s: string) => s.replace(/\{[^{}]*\}/g, "");

describe("checkRewrite", () => {
  it("passes the real pair, and drops the stray note", () => {
    const r = check(astra);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.prompt.startsWith("【Generation Goal】")).toBe(true);
      expect(r.prompt).not.toContain("could not automatically update");
    }
  });

  it("refuses a changed spoken line", () => {
    expect(check(astra.replace("{my skin feels so tight.}", "{my skin feels tight.}"))).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("refuses a spoken line moved to another shot", () => {
    const swapped = astra
      .replace("{my skin feels so tight.}", "{SWAP}")
      .replace("{I need intense moisture,}", "{my skin feels so tight.}")
      .replace("{SWAP}", "{I need intense moisture,}");
    expect(check(swapped)).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("refuses a spoken line of its own", () => {
    expect(check(astra.replace("【Sound and Dialogue】", "【Sound and Dialogue】\n{Buy it now.}"))).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("refuses a spoken line added inside a shot", () => {
    expect(check(astra.replace("No speech.", "{Buy it now.}"))).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("refuses a dropped spoken line", () => {
    expect(check(astra.replace("{Visibly soft and smooth.}", "a satisfied line"))).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("takes curly quotes as the same words", () => {
    const b = builder.replace("{Visibly soft and smooth.}", `{It's "quick".}`);
    const a = astra.replace("{Visibly soft and smooth.}", "{It’s  “quick”.}");
    expect(check(a, b).ok).toBe(true);
  });

  it("passes a reel where nobody speaks", () => {
    expect(check(silent(astra), silent(builder)).ok).toBe(true);
  });

  it("refuses a speaking rewrite of a silent reel", () => {
    expect(check(astra, silent(builder))).toEqual({ ok: false, reason: "spoken-lines" });
  });

  it("refuses a changed time", () => {
    expect(check(astra.replace("2–4s:", "2–5s:"))).toEqual({ ok: false, reason: "shot-times" });
  });

  it("refuses a dropped shot and an added shot", () => {
    expect(check(astra.replace("15–16s: ", ""))).toEqual({ ok: false, reason: "shot-times" });
    expect(check(astra.replace("【Sound and Dialogue】", "16–18s: One more shot.\n\n【Sound and Dialogue】"))).toEqual({ ok: false, reason: "shot-times" });
  });

  it("reads a hyphen or a dash, with or without spaces", () => {
    const a = astra.replace("0–2s:", "0-2s:").replace("2–4s:", "2 – 4 s:").replace("4–5s:", "[4–5s]").replace("5–7s:", "**5—7s:**");
    expect(check(a).ok).toBe(true);
  });

  it("reads a time after a shot number", () => {
    expect(builderWithStoryboard).toContain(STORYBOARD_LINE);
    expect(checkRewrite({ builderPrompt: builderWithStoryboard, rewrite: storyboard, pictureCount: 10 }).ok).toBe(true);
    // The same rules hold in that form.
    expect(checkRewrite({ builderPrompt: builderWithStoryboard, rewrite: storyboard.replace("Shot 2 | 2–4s", "Shot 2 | 2–5s"), pictureCount: 10 })).toEqual({ ok: false, reason: "shot-times" });
    expect(checkRewrite({ builderPrompt: builderWithStoryboard, rewrite: storyboard.replace("{my skin feels so tight.}", "{my skin is tight.}"), pictureCount: 10 })).toEqual({ ok: false, reason: "spoken-lines" });
    expect(checkRewrite({ builderPrompt: builderWithStoryboard, rewrite: storyboard, pictureCount: 9 })).toEqual({ ok: false, reason: "pictures" });
  });

  it("refuses a shot added anywhere, not only at the start of a line", () => {
    expect(check(astra.replace("【Sound and Dialogue】", "Final beat, 16–18s: the logo appears.\n\n【Sound and Dialogue】"))).toEqual({ ok: false, reason: "shot-times" });
    expect(check(astra.replace("No speech.", "No speech. Then, from 16-18s, the logo appears."))).toEqual({ ok: false, reason: "shot-times" });
  });

  it("a shot's own time said again in the words is not an added shot", () => {
    expect(check(astra.replace("【Sound and Dialogue】", "Hold the 15–16s framing to the end.\n\n【Sound and Dialogue】")).ok).toBe(true);
  });

  it("refuses a video or a sound clip that was never sent, and a run of pictures past the last", () => {
    expect(check(astra.replace("@Image 2 defines", "@Video 1 defines"))).toEqual({ ok: false, reason: "pictures" });
    expect(check(astra.replace("@Image 2 defines", "@Audio 1 defines"))).toEqual({ ok: false, reason: "pictures" });
    expect(check(astra.replace("@Image 2 defines", "@Image 2–10 define"))).toEqual({ ok: false, reason: "pictures" });
    expect(check(astra.replace("@Image 2 defines", "@Image 2–4 define")).ok).toBe(true);
  });

  it("refuses a picture that was not sent", () => {
    expect(check(astra.replace("@Image 2 defines", "@Image 10 defines"))).toEqual({ ok: false, reason: "pictures" });
    expect(check(astra.replace("@Image 2 defines", "@Image 0 defines"))).toEqual({ ok: false, reason: "pictures" });
    expect(checkRewrite({ builderPrompt: builder, rewrite: astra, pictureCount: 8 })).toEqual({ ok: false, reason: "pictures" });
  });

  it("refuses nothing but a note", () => {
    expect(check("This run could not automatically update sd25-pe and will continue with the current local version.\n")).toEqual({ ok: false, reason: "empty" });
    expect(check("   ")).toEqual({ ok: false, reason: "empty" });
  });

  it("refuses more than 12,000 characters", () => {
    expect(REWRITE_MAX_CHARS).toBe(12_000);
    expect(check(`${astra}\n${"Keep it steady. ".repeat(400)}`)).toEqual({ ok: false, reason: "too-long" });
  });

  it("drops the stray note even when the prompt under it is fenced", () => {
    const r = check("This run could not automatically update sd25-pe and will continue with the current local version.\n\n```\n" + cleanRewrite(astra) + "\n```");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.prompt).toBe(cleanRewrite(astra));
  });

  it("a rewrite of a prompt with a storyboard must still keep sketch and line art out", () => {
    const withSheet = `${builderWithStoryboard.trimEnd()}\n${KEEP_OUT_CLOSING}`;
    const checkSheet = (rewrite: string) => checkRewrite({ builderPrompt: withSheet, rewrite, pictureCount: 10 });
    const refused = { ok: false, reason: "storyboard-look" };
    expect(astra).not.toMatch(/sketch|line art/i);
    expect(checkSheet(astra)).toEqual(refused);
    expect(checkSheet(`${astra}\nNo sketch look.`)).toEqual(refused);
    expect(checkSheet(`${astra}\nNo line art.`)).toEqual(refused);
    expect(checkSheet(`${astra}\nNo Sketch and no Line Art in the footage.`).ok).toBe(true);
  });

  it("a prompt with no storyboard is checked as before", () => {
    expect(builder).not.toContain(KEEP_OUT_CLOSING);
    expect(check(astra).ok).toBe(true);
  });

  it("unwraps a code fence", () => {
    const r = check("```text\n" + astra + "\n```");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.prompt).toBe(cleanRewrite(astra));
  });
});

describe("rewriteBrief", () => {
  it("carries the prompt and the picture count", () => {
    const b = rewriteBrief("PROMPT", 9);
    expect(b).toContain("@Image 1 to @Image 9");
    expect(b.endsWith("PROMPT")).toBe(true);
    expect(b).not.toContain("Self-update");
  });

  const KEEP_BOTH = "The prompt names a storyboard: keep its statement of the real, photographed look at the start, and keep its list of looks to keep out (sketch, line art, illustration, storyboard panels) at the end. Keep its sentence that the product is never blank in the footage and keeps its printed label.";

  it("with a storyboard, asks for the real look and the keep-out list to be kept", () => {
    const b = rewriteBrief(`PROMPT\n${KEEP_OUT_CLOSING}`, 9);
    expect(b).toContain(KEEP_BOTH);
    expect(b.endsWith(`The user's input:\n\nPROMPT\n${KEEP_OUT_CLOSING}`)).toBe(true);
  });

  it("with no storyboard, is written as before", () => {
    expect(rewriteBrief("PROMPT", 2)).toBe([
      "Apply the skill in your instructions to one task.",
      "The user's input is the prompt below. It is a video generation task with no reference video. It was submitted with 2 reference images, in this upload order: @Image 1 to @Image 2. Each image follows its name below. Look at them, as the skill's \"Assets Are Readable\" state requires.",
      "Follow the skill exactly as written: its principles, asset-role rules, templates, output contract and final checklist. Add no improvement of your own that the skill does not call for, and leave out nothing it requires.",
      "Return the optimized prompt only, as plain text. Put nothing before it and nothing after it: no note, no heading of your own, no code fence.",
      "",
      "The user's input:",
      "",
      "PROMPT",
    ].join("\n"));
  });

  it("says so when no picture is sent", () => {
    const b = rewriteBrief("PROMPT", 0);
    expect(b).toContain("It was submitted with no reference images.");
    expect(b).not.toContain("@Image");
  });
});
