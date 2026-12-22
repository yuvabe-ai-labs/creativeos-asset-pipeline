import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelShot } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));

import { ShotRow } from "../shot-row";

const noop = () => {};
const render = (s: ReelShot, r: Reel = reel(), over: Partial<Parameters<typeof ShotRow>[0]> = {}) =>
  renderToStaticMarkup(<ShotRow shot={s} reel={r} busy={false} perSketch={12} mayGenerate onSave={noop} onRedraw={noop} {...over} />);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const buttonWith = (markup: string, label: string) => markup.match(new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`))?.[0] ?? "";

describe("ShotRow", () => {
  it("shows the sketch, a Redraw with its cost, and every word of the shot", () => {
    const markup = render(shot(2, { sketch: { status: "ready", url: "https://x/s2.png", error: null } }));
    expect(markup).toContain('src="https://x/s2.png"');
    expect(text(markup)).toMatch(/Redraw\s*·?\s*12\s*credits/);
    for (const word of ["Happens 2", "Idea framing 2", "Idea movement 2", "Idea product 2", "Begins 2", "Camera 2", "Light 2", "Soft room tone", "Line 2", "Her"]) {
      expect(text(markup)).toContain(word);
    }
    expect(text(markup)).toMatch(/3\s*s/);
  });
  it("a shot being drawn shows a skeleton, no picture, and a Redraw that can't be pressed", () => {
    const markup = render(shot(1, { sketch: { status: "drawing", url: null, error: null } }), reel({ status: "drawing" }), { busy: true });
    expect(markup).toContain('data-slot="skeleton"');
    expect(markup).not.toContain("<img");
    expect(buttonWith(markup, "Redraw")).toContain('disabled=""');
  });
  it("a shot that failed says why and offers Try again with its cost", () => {
    const markup = render(shot(1, { sketch: { status: "failed", url: null, error: "This sketch took too long. Try again." } }));
    expect(text(markup)).toContain("This sketch took too long. Try again.");
    expect(text(markup)).toMatch(/Try again\s*·?\s*12\s*credits/);
    expect(text(markup)).not.toMatch(/Redraw/);
  });
  it("Redraw can't be pressed while its cost is not known", () => {
    const markup = render(shot(1, { sketch: { status: "ready", url: "https://x/s1.png", error: null } }), reel(), { perSketch: null });
    expect(buttonWith(markup, "Redraw")).toContain('disabled=""');
  });
  it("a music-only reel, and one with nobody on screen, show no spoken line and no speaker", () => {
    expect(text(render(shot(1)))).toContain("Spoken line");
    expect(text(render(shot(1), reel({ sound: "music" })))).not.toMatch(/Spoken line|Who says it/);
    expect(text(render(shot(1), reel({ onScreen: "none" })))).not.toMatch(/Spoken line|Who says it/);
  });
  it("shows what came from the concept (how it begins, camera, light) in the quieter colour", () => {
    const markup = render(shot(1));
    for (const word of ["Begins 1", "Camera 1", "Light 1"]) {
      expect(markup).toMatch(new RegExp(`class="[^"]*text-muted-foreground[^"]*"[^>]*>(?:<[^>]*>)*${word}`));
    }
    expect(markup).not.toMatch(/class="[^"]*text-muted-foreground[^"]*"[^>]*>(?:<[^>]*>)*Happens 1/);
  });
  it("while the script is being written the words can be read but not changed", () => {
    const open = render(shot(1));
    expect(open).toContain('title="Click to edit"');
    const locked = render(shot(1, {}, { seconds: 0, sound: "", line: "", speaker: "" }), reel({ status: "writing" }), { busy: true, locked: true });
    expect(locked).not.toContain('title="Click to edit"');
    expect(text(locked)).toContain("Happens 1");
  });
  it("before the script is written, shows no seconds, sound or line", () => {
    const markup = text(render(shot(1, {}, { seconds: 0, sound: "", line: "", speaker: "" }), reel({ status: "writing" }), { busy: true }));
    expect(markup).toContain("Happens 1");
    expect(markup).not.toMatch(/Spoken line|Sound/);
  });
});
