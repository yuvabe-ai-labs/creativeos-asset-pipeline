import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";
import { ClipPromptBody, ClipPromptButton, ClipPromptSheet } from "../clip-prompt";
import { pictureLines } from "../clip-prompt-pictures";
import { ClipPromptText } from "../clip-prompt-text";

const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v2", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 12, videoUrl: "https://x/c.mp4",
  avatar: null, skipped: [], version: 2, createdAt: "2026-12-31T10:00:00.000Z", finish: null, resolution: "1080p",
  sent: { prompt: "@Image 1 shows the product.\n0-4s: She opens the box. Camera: Low angle. Her says: \"Look at this.\"", pictures: ["https://x/p1.jpg", "https://x/a.png"], avatarAt: 1 }, ...over,
});
const body = (c: ReelClip) => renderToStaticMarkup(<ClipPromptBody clip={c as ReelClip & { sent: ClipSent }} />);

describe("what a clip was sent (D735), laid out to read (D736)", () => {
  it("shows the prompt word for word as sent, in large type, with its own line breaks and nothing relabelled", () => {
    const html = body(clip());
    expect(html).toContain("The exact prompt sent");
    expect(html).toMatch(/aria-label="The exact prompt sent"[^>]*class="[^"]*text-lg/);
    // One paragraph for each line of the prompt, each exactly as sent.
    const lines = [...html.matchAll(/<p class="[^"]*whitespace-pre-wrap[^"]*">([^<]*)<\/p>/g)].map((m) => m[1].replace(/&quot;/g, '"'));
    expect(lines).toEqual(["@Image 1 shows the product.", '0-4s: She opens the box. Camera: Low angle. Her says: "Look at this."']);
    expect(html).not.toContain("<dl");
    expect(html).not.toContain("<textarea");
  });
  it("opens plain, with a toggle to read it by shot", () => {
    const toggles = body(clip()).match(/<button\b[^>]*>(?:Plain|By shot)<\/button>/g) ?? [];
    expect(toggles.map((b) => /aria-pressed="true"/.test(b))).toEqual([true, false]);
  });
  it("by shot: the same words, one block for each shot under its time, each labelled part on its own row", () => {
    const html = renderToStaticMarkup(<ClipPromptText prompt={clip().sent!.prompt} />);
    expect(html).toContain("<p>@Image 1 shows the product.</p>");
    expect(html).toMatch(/<h4[^>]*>0–4 s<\/h4>/);
    expect(html).toContain("She opens the box.");
    expect(html).toMatch(/<dt[^>]*>Camera<\/dt><dd>Low angle\.<\/dd>/);
    expect(html).toMatch(/<dt[^>]*>Her says<\/dt><dd>&quot;Look at this\.&quot;<\/dd>/);
  });
  it("plays the clip as it was made beside the prompt; a clip that failed has none", () => {
    expect(body(clip())).toMatch(/<video[^>]*src="https:\/\/x\/c\.mp4"[^>]*aria-label="The clip as it was made"/);
    expect(body(clip({ status: "failed", videoUrl: null, version: null }))).not.toContain("<video");
  });
  it("shows the pictures in the order sent, the avatar marked, each a link to the full picture", () => {
    const html = body(clip());
    expect(html.indexOf("https://x/p1.jpg")).toBeLessThan(html.indexOf("https://x/a.png"));
    expect(html).toContain("Image 2 · avatar");
    expect(html).not.toContain("Image 1 · avatar");
    expect(html).toContain('href="https://x/a.png"');
  });
  it("the pictures sit in the prompt, straight after the lines that name them and before the first shot, in a block that folds", () => {
    const html = body(clip());
    const at = (s: string) => html.indexOf(s);
    expect(at("@Image 1 shows the product.")).toBeLessThan(at("Pictures sent, in this order"));
    expect(at("https://x/p1.jpg")).toBeLessThan(at("0-4s: She opens the box."));
    // The block's heading is a button that folds it; it is open to begin with.
    expect(html).toMatch(/<button[^>]*aria-expanded="true"[^>]*>[\s\S]*?Pictures sent, in this order/);
    // The same place when read by shot.
    const byShot = renderToStaticMarkup(<ClipPromptText prompt={clip().sent!.prompt} inset={<i>PICTURES</i>} insetAfter={1} />);
    expect(byShot).toMatch(/<p>@Image 1 shows the product\.<\/p><i>PICTURES<\/i><section/);
  });
  it("counts the opening lines that name a picture; none named puts the pictures first", () => {
    expect(pictureLines("@Image 1 and @Image 2 show the product.\n@Image 3 is the person on screen.\nSetting: A kitchen.\n0-2s: She holds Image 1.")).toBe(2);
    expect(pictureLines("Image 1 shows the product.\nShot 1 [0–3 s] She walks in.")).toBe(1);
    expect(pictureLines("Setting: A kitchen.\n0-2s: She walks in.")).toBe(0);
    const html = body(clip({ sent: { prompt: "Setting: A kitchen.", pictures: ["https://x/p1.jpg"], avatarAt: null } }));
    expect(html.indexOf("Pictures sent, in this order")).toBeLessThan(html.indexOf("Setting: A kitchen."));
  });
  it("shows no pictures for a clip sent with words alone", () => {
    expect(body(clip({ sent: { prompt: "p", pictures: [], avatarAt: null } }))).not.toContain("Pictures sent");
  });
  it("the link is absent with nothing kept, and while the clip is made", () => {
    const button = (c: ReelClip) => renderToStaticMarkup(<ClipPromptButton clip={c} modelLabel="Seedance 2.5">See what was sent</ClipPromptButton>);
    expect(button(clip({ sent: null }))).toBe("");
    expect(button(clip({ status: "making", version: null }))).toBe("");
    expect(button(clip())).toContain("See what was sent");
  });
  it("the drawer is nothing with nothing kept", () => {
    expect(renderToStaticMarkup(<ClipPromptSheet clip={clip({ sent: null })} modelLabel="Seedance 2.5" open onOpenChange={() => {}} />)).toBe("");
  });
});
