import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";
import { ClipPromptBody, ClipPromptButton, ClipPromptSheet } from "../clip-prompt";

const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v2", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 12, videoUrl: "https://x/c.mp4",
  avatar: null, skipped: [], version: 2, createdAt: "2026-12-31T10:00:00.000Z", finish: null,
  sent: { prompt: "@Image 1 shows the product.\n0-4s: She opens the box. Camera: Low angle. Her says: \"Look at this.\"", pictures: ["https://x/p1.jpg", "https://x/a.png"], avatarAt: 1 }, ...over,
});
const body = (c: ReelClip) => renderToStaticMarkup(<ClipPromptBody clip={c as ReelClip & { sent: ClipSent }} />);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&quot;/g, '"').replace(/\s+/g, " ");

describe("what a clip was sent (D735), laid out to read (D736)", () => {
  it("shows every word of the prompt, in large type, one block for each shot under its time", () => {
    const html = body(clip());
    expect(html).toContain("The exact prompt sent");
    expect(html).toMatch(/aria-label="The exact prompt sent"[^>]*class="[^"]*text-lg/);
    expect(html).toContain("@Image 1 shows the product.");
    expect(html).toMatch(/<h4[^>]*>0–4 s<\/h4>/);
    expect(html).toContain("She opens the box.");
    expect(html).toMatch(/<dt[^>]*>Camera<\/dt><dd>Low angle\.<\/dd>/);
    expect(text(html)).toContain('Her says "Look at this."');
    expect(html).not.toContain("<textarea");
  });
  it("a prompt with no shot lines reads as plain paragraphs", () => {
    const html = body(clip({ sent: { prompt: "First line.\nSecond line.", pictures: [], avatarAt: null } }));
    expect(html).toContain("<p>First line.</p><p>Second line.</p>");
    expect(html).not.toContain("<dl");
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
