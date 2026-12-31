import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";
import { ClipPromptBody, ClipPromptButton } from "../clip-prompt";

const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v2", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 12, videoUrl: "https://x/c.mp4",
  avatar: null, skipped: [], version: 2, createdAt: "2026-12-31T10:00:00.000Z", finish: null,
  sent: { prompt: "@Image 1 shows the product.\n0-4s: She opens the box.", pictures: ["https://x/p1.jpg", "https://x/a.png"], avatarAt: 1 }, ...over,
});
const body = (c: ReelClip) => renderToStaticMarkup(<ClipPromptBody clip={c as ReelClip & { sent: ClipSent }} modelLabel="Seedance 2.5" />);

describe("what a clip was sent", () => {
  it("shows the prompt word for word, read-only", () => {
    const html = body(clip());
    expect(html).toContain("The exact prompt sent to make this clip");
    expect(html).toContain("0-4s: She opens the box.");
    expect(html).toMatch(/<textarea[^>]*readonly/i);
  });
  it("shows the model, shape and length", () => {
    expect(body(clip())).toContain("Seedance 2.5 · 9:16 · 12 s");
  });
  it("shows the pictures in the order sent, the avatar marked, each a link to the full picture", () => {
    const html = body(clip());
    expect(html.indexOf("https://x/p1.jpg")).toBeLessThan(html.indexOf("https://x/a.png"));
    expect(html).toContain("Image 2 · avatar");
    expect(html).not.toContain("Image 1 · avatar");
    expect(html).toContain('href="https://x/a.png"');
  });
  it("shows no pictures row for a clip sent with words alone", () => {
    expect(body(clip({ sent: { prompt: "p", pictures: [], avatarAt: null } }))).not.toContain("Pictures sent");
  });
  it("the button is absent with nothing kept, and while the clip is made", () => {
    const button = (c: ReelClip) => renderToStaticMarkup(<ClipPromptButton clip={c} modelLabel="Seedance 2.5">Prompt</ClipPromptButton>);
    expect(button(clip({ sent: null }))).toBe("");
    expect(button(clip({ status: "making", version: null }))).toBe("");
    expect(button(clip())).toContain("Prompt");
  });
});
