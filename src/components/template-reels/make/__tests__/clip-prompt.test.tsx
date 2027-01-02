import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SHEET_MISS, SHEET_NOT_SENT } from "@/lib/reels/constants";
import type { ClipSent, ReelClip } from "@/lib/reels/schema";
import { ClipPromptBody, ClipPromptButton, ClipPromptSheet } from "../clip-prompt";
import { pictureLines } from "../clip-prompt-pictures";
import { ClipPromptText } from "../clip-prompt-text";

const clip = (over: Partial<ReelClip> = {}): ReelClip => ({
  id: "v2", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 12, videoUrl: "https://x/c.mp4",
  avatar: null, skipped: [], version: 2, createdAt: "2026-12-31T10:00:00.000Z", finish: null, steps: [], resolution: "1080p",
  sent: { prompt: "@Image 1 shows the product.\n0-4s: She opens the box. Camera: Low angle. Her says: \"Look at this.\"", pictures: ["https://x/p1.jpg", "https://x/a.png"], avatarAt: 1, writer: null, sheetAt: null, sheetMiss: null }, ...over,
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
  it("by shot, a clip made with marked sound and speech: the marks are shown as sent, and a silent shot says so", () => {
    const html = renderToStaticMarkup(<ClipPromptText prompt={"0-4s: She opens the box. Sound: <Lid lifting> Her says: {Look at this.}\n4-6s: She smiles. Sound: <Room tone> Nobody speaks."} />);
    expect(html).toMatch(/<dt[^>]*>Sound<\/dt><dd>&lt;Lid lifting&gt;<\/dd>/);
    expect(html).toMatch(/<dt[^>]*>Her says<\/dt><dd>\{Look at this\.\}<\/dd>/);
    expect(html).toMatch(/<dt[^>]*>Sound<\/dt><dd>&lt;Room tone&gt;<\/dd>.*<dt[^>]*><\/dt><dd>Nobody speaks\.<\/dd>/);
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
    // A prompt that opens on its story and the music line: the pictures still go after the last line that names one.
    expect(pictureLines("She is late, so she hurries.\nNo background music or soundtrack at any point.\n@Image 1 and @Image 2 are pictures of one and the same product, Gel.\n@Image 3 shows the person on screen.\nSetting: A kitchen.\n0-2s: She holds Image 1.")).toBe(4);
    expect(pictureLines("Setting: A kitchen.\n0-2s: She holds Image 1.")).toBe(0);
    const html = body(clip({ sent: { prompt: "Setting: A kitchen.", pictures: ["https://x/p1.jpg"], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null } }));
    expect(html.indexOf("Pictures sent, in this order")).toBeLessThan(html.indexOf("Setting: A kitchen."));
  });
  it("shows no pictures for a clip sent with words alone", () => {
    expect(body(clip({ sent: { prompt: "p", pictures: [], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null } }))).not.toContain("Pictures sent");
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

// D744 — a Seedance clip's prompt is rewritten before it is sent: the drawer says who wrote it.
describe("who wrote the prompt a clip was sent (D744)", () => {
  const REWRITE = "Rewritten by GPT-6.3 Astra from the app's own prompt.";
  const OWN = "The rewrite could not be used, so the app's own prompt was sent.";
  const plain = (html: string) => html.replace(/&#x27;/g, "'");
  const withWriter = (writer: ClipSent["writer"]) => plain(body(clip({ sent: { ...clip().sent!, writer } })));
  it("says the prompt was rewritten, straight under the heading", () => {
    const html = withWriter("rewrite");
    expect(html).toContain(REWRITE);
    expect(html).not.toContain(OWN);
    expect(html.indexOf("The exact prompt sent</h3>")).toBeLessThan(html.indexOf(REWRITE));
    expect(html.indexOf(REWRITE)).toBeLessThan(html.indexOf("@Image 1 shows the product."));
  });
  it("says when the rewrite was not used", () => {
    const html = withWriter("own");
    expect(html).toContain(OWN);
    expect(html).not.toContain(REWRITE);
  });
  it("says nothing for a clip whose prompt was never rewritten", () => {
    const html = withWriter(null);
    expect(html).not.toContain(REWRITE);
    expect(html).not.toContain(OWN);
  });
  it("the prompt shown is still the prompt sent, word for word", () => {
    const lines = [...withWriter("rewrite").matchAll(/<p class="[^"]*whitespace-pre-wrap[^"]*">([^<]*)<\/p>/g)].map((m) => m[1].replace(/&quot;/g, '"'));
    expect(lines.join("\n")).toBe(clip().sent!.prompt);
  });
});

describe("by shot, for a rewritten prompt (D744)", () => {
  it("draws a 【】 line as a heading, and a shot's sound and spoken line on rows", () => {
    const html = renderToStaticMarkup(<ClipPromptText prompt={"【Event Script】\n0–2s: She holds the bottle.\nSound: <Robe rustling.>\nThe woman says: {Hello,}\n【Sound and Dialogue】\nNo music."} />);
    expect(html).toMatch(/<h4 class="[^"]*font-display[^"]*">【Event Script】<\/h4>/);
    expect(html).toMatch(/<h4[^>]*>0–2 s<\/h4><p>She holds the bottle\.<\/p>/);
    expect(html).toMatch(/<dt[^>]*>Sound<\/dt><dd>&lt;Robe rustling\.&gt;<\/dd>/);
    expect(html).toMatch(/<dt[^>]*><\/dt><dd>The woman says: \{Hello,\}<\/dd>/);
    expect(html).toContain("<p>No music.</p>");
  });
});

// A clip may be sent the board's sketches as one sheet: the drawer names it, or says why it was not sent.
describe("the storyboard sheet a clip was sent", () => {
  const plain = (html: string) => html.replace(/&#x27;/g, "'");
  const with_ = (over: Partial<ClipSent>) => plain(body(clip({ sent: { ...clip().sent!, ...over } })));
  it("labels the sheet as the storyboard, the avatar still marked", () => {
    const html = with_({ pictures: ["https://x/sheet.jpg", "https://x/p1.jpg", "https://x/a.png"], sheetAt: 0, avatarAt: 2 });
    expect(html).toContain("Image 1 · storyboard");
    expect(html).toContain('alt="Image 1, the storyboard"');
    expect(html).toContain("Image 3 · avatar");
    expect(html).not.toContain(SHEET_NOT_SENT);
  });
  it("a clip made before this change reads as before: no storyboard label and no line", () => {
    const html = with_({});
    expect(html).not.toContain("storyboard");
    expect(html).toContain('alt="Image 1"');
  });
  it("says the storyboard was not sent and why, above the prompt", () => {
    const html = with_({ sheetMiss: "missing" });
    const line = `${SHEET_NOT_SENT} ${SHEET_MISS.missing}`;
    expect(html).toContain(line);
    expect(html.indexOf("The exact prompt sent</h3>")).toBeLessThan(html.indexOf(line));
    expect(html.indexOf(line)).toBeLessThan(html.indexOf("@Image 1 shows the product."));
    expect(html).not.toContain("Image 1 · storyboard");
  });
});
