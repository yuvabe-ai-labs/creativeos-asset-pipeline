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
  it("says only that the words are changing while a note is worked in: the cost would not fit under the sketch", () => {
    const markup = render(shot(2, { sketch: { status: "ready", url: "https://x/s2.png", error: null } }), reel(), { changing: true });
    expect(text(markup)).toContain("Changing the words…");
    expect(text(markup)).not.toMatch(/12\s*credits/);
  });
  it("shows the sketch, a Redraw with its cost, and every word of the shot", () => {
    const markup = render(shot(2, { sketch: { status: "ready", url: "https://x/s2.png", error: null } }));
    expect(markup).toContain('src="https://x/s2.png"');
    expect(text(markup)).toMatch(/Redraw\s*·?\s*12\s*credits/);
    for (const word of ["Happens 2", "Idea framing 2", "Idea movement 2", "Idea product 2", "Begins 2", "Camera 2", "Light 2", "Soft room tone", "Line 2", "Her"]) {
      expect(text(markup)).toContain(word);
    }
    expect(text(markup)).toMatch(/3\s*s/);
  });
  it("says when a spoken line is too long for its seconds, and nothing when it fits or nobody speaks", () => {
    const base = shot(2);
    const long = { ...base, text: { ...base.text, line: "It leaves a natural, dewy glow in the light.", seconds: 1 } };
    expect(text(render(long))).toContain("Too long to say in 1 s: 9 words, about 2 fit.");
    expect(text(render(shot(2)))).not.toContain("Too long to say");
    expect(text(render(long, reel({ sound: "music" })))).not.toContain("Too long to say");
  });
  it("Redraw has a note box beside it; the words a note changed are marked", () => {
    const ready = shot(2, { sketch: { status: "ready", url: "https://x/s2.png", error: null } });
    const markup = render(ready);
    expect(markup).toMatch(/<textarea[^>]*aria-label="What should change in shot 2\? \(optional\)"/);
    expect(markup).toMatch(/<textarea[^>]*maxLength="400"/i);
    expect(markup).not.toContain("data-changed");
    const marked = render(ready, reel(), { changed: ["happens", "movement"] });
    expect(marked.match(/data-changed="true"/g)).toHaveLength(2);
    expect(text(marked)).toContain("Changed by your note");
  });
  it("no note box while the shot can't be redrawn: being drawn, the script not in, or not allowed", () => {
    const ready = shot(2, { sketch: { status: "ready", url: "https://x/s2.png", error: null } });
    expect(render(ready, reel({ status: "drawing" }), { busy: true })).not.toContain("<textarea");
    expect(render({ ...ready, text: { ...ready.text, seconds: 0 } })).not.toContain("<textarea");
    expect(render(ready, reel(), { mayGenerate: false })).not.toContain("<textarea");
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
  it("marks the words a rewrite changed with its own label, the words a note changed with theirs", () => {
    const marked = render(shot(2), reel(), { rewritten: ["line"], changed: ["happens"] });
    expect(marked.match(/data-changed="true"/g)).toHaveLength(2);
    expect(text(marked)).toContain("Rewritten to fit");
    expect(text(marked)).toContain("Changed by your note");
    expect(text(render(shot(2), reel(), { rewritten: ["line"] }))).not.toContain("Changed by your note");
  });
  it("while the lines are rewritten the opening, the spoken line and who says it shimmer and can't be changed", () => {
    const markup = render(shot(2), reel(), { rewriting: true });
    expect(markup.match(/animate-shimmer/g)).toHaveLength(3);
    expect(markup.match(/title="Click to edit"/g)!.length).toBeLessThan(render(shot(2)).match(/title="Click to edit"/g)!.length);
    for (const name of ["How it begins", "Spoken line", "Who says it"]) {
      expect(markup).toMatch(new RegExp(`animate-shimmer[^>]*>(?:(?!</div>).)*${name}`));
    }
    expect(render(shot(2))).not.toContain("animate-shimmer");
  });
  it("is numbered by its place in the list, and carries the tools it is given at the end of its heading", () => {
    const markup = render(shot(2), reel(), { number: 5, tools: <span data-testid="tools">tools</span> });
    expect(text(markup)).toContain("Shot 5 ·");
    expect(markup).toContain('data-testid="tools"');
  });
});
