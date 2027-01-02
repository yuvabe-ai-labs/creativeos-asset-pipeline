import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelClip } from "@/lib/reels/schema";

const can = vi.hoisted(() => ({ generate: true, delete: true }));
const pending = vi.hoisted(() => ({ add: false, flow: false }));
vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const models = [{ id: "seedance:seedance-2-5", label: "Seedance 2.5", limits: { min: 4, max: 20 }, shapes: ["9:16", "16:9"] }];
  return {
    useAddShot: () => ({ mutate: vi.fn(), isPending: pending.add }), useOrderShots: mutation, useRemoveShot: mutation,
    useFlowReel: () => ({ mutate: vi.fn(), isPending: pending.flow }),
    useSaveShotText: mutation, useDrawReel: mutation, useRemoveReel: mutation, useMakeClip: mutation, useCreateReelAvatar: mutation, useFinishAction: () => ({ mutate: vi.fn(), isPending: false, error: null }),
    useSaveFinishSettings: () => ({ mutate: vi.fn(), isPending: false, error: null }), useSaveEndWords: () => ({ mutateAsync: vi.fn(), isPending: false, isError: false, error: null }), useRefreshBatch: () => vi.fn(), useFinishPreview: () => ({ data: undefined }),
    useClipModels: () => models, useClipCredits: () => 90, useAvatarCredits: () => 6,
  };
});
vi.mock("@/hooks/queries/clients", () => ({ useUploadClientLogo: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/components/permissions/use-can", () => ({ useCan: (action: "generate" | "delete") => can[action] }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ReelBoard } from "../reel-board";

const ready = (n: number) => shot(n, { sketch: { status: "ready", url: `https://x/s${n}.png`, error: null } });
const six = [1, 2, 3, 4, 5, 6].map(ready);
const board = (over: Partial<Reel> = {}) => reel({ shots: six, credits: 72, ...over });
const render = (r: Reel, perSketch: number | null = 12) =>
  renderToStaticMarkup(<TooltipProvider><ReelBoard reel={r} number={2} clientId="c1" batchId="b1" perSketch={perSketch} avatars={[]} /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
const header = (markup: string) => markup.match(/<header[\s\S]*?<\/header>/)?.[0] ?? "";
const buttons = (markup: string) => markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
const buttonWith = (markup: string, label: string) => buttons(markup).find((b) => b.includes(label)) ?? "";

beforeEach(() => { can.generate = true; can.delete = true; pending.add = false; pending.flow = false; });

describe("ReelBoard", () => {
  it("is the reel's own card, named so a link can land on it", () => {
    const markup = render(board());
    expect(markup).toMatch(/<section[^>]*id="reel-55555555-5555-4555-8555-555555555555"/);
    expect(text(header(markup))).toMatch(/Reel 2 · Night routine · 18 s · 6 shots · Bathroom mirror/);
    expect(text(header(markup))).toContain("Idea i1");
  });
  it("has exactly four controls in its header: shot details, Rewrite the lines, Redraw board and the trash", () => {
    const head = header(render(board()));
    expect(buttons(head)).toHaveLength(4);
    expect(text(head)).toContain("Hide shot details");
    expect(text(head)).toContain("Rewrite the lines to fit");
    expect(head.indexOf("Rewrite the lines to fit")).toBeLessThan(head.indexOf("Redraw board"));
    expect(text(head)).toMatch(/Redraw board\s*·?\s*72\s*credits/); // 6 shots at 12
    expect(head).toContain('aria-label="Remove this reel"');
  });
  it("shows what the reel has cost so far", () => {
    expect(text(header(render(board({ credits: 1240 }))))).toContain("1,240");
  });
  it("can't redraw while the cost is not known", () => {
    const markup = render(board(), null);
    expect(buttonWith(markup, "Redraw board")).toContain('disabled=""');
    expect(buttons(markup).filter((b) => b.includes("Redraw") && !b.includes('disabled=""'))).toEqual([]);
  });
  it("while it is written or drawn: says so, and neither redraw nor the trash can be pressed", () => {
    for (const status of ["writing", "drawing"] as const) {
      const markup = render(board({ status }));
      expect(buttonWith(markup, "Redraw board")).toContain('disabled=""');
      expect(buttons(markup).find((b) => b.includes('aria-label="Remove this reel"'))).toContain('disabled=""');
    }
    expect(text(render(board({ status: "writing" })))).toContain("Writing this reel…");
  });
  it("locks the words while the script is being written, and while a reel with no script yet waits to be drawn; never otherwise", () => {
    const unwritten = six.map((s) => ({ ...s, text: { ...s.text, seconds: 0 } }));
    expect(render(board({ status: "writing", shots: unwritten }))).not.toContain('title="Click to edit"');
    expect(render(board({ status: "drawing", shots: unwritten }))).not.toContain('title="Click to edit"');
    expect(render(board({ status: "drawing" }))).toContain('title="Click to edit"');
    expect(render(board({ status: "failed", shots: unwritten }))).toContain('title="Click to edit"');
  });
  it("a ready reel's trash can be pressed", () => {
    expect(buttons(render(board())).find((b) => b.includes('aria-label="Remove this reel"'))).not.toContain('disabled=""');
  });
  it("a reel that needs a fix says why and offers Try again for the missing sketches only, with their cost", () => {
    const shots = [...six.slice(0, 4), shot(5, { sketch: { status: "failed", url: null, error: "x" } }), shot(6)];
    const markup = render(board({ status: "failed", error: "Some sketches could not be drawn.", shots }));
    expect(text(markup)).toContain("Some sketches could not be drawn.");
    expect(text(markup)).toMatch(/Try again\s*·?\s*24\s*credits/);
  });
  it("without Generate nothing draws; without Delete the trash is off", () => {
    can.generate = false;
    can.delete = false;
    const markup = render(board());
    expect(buttonWith(markup, "Redraw board")).toContain('disabled=""');
    expect(buttons(markup).find((b) => b.includes('aria-label="Remove this reel"'))).toContain('disabled=""');
  });
  it("a ready board ends with the Make it row; a board still drawn or that needs a fix has none", () => {
    expect(render(board())).toContain('aria-label="Make this reel"');
    expect(text(render(board()))).toMatch(/Make it\s*·?\s*90\s*credits/);
    for (const status of ["writing", "drawing", "failed"] as const) expect(render(board({ status }))).not.toContain('aria-label="Make this reel"');
  });
  it("the header links nowhere: the clip is on the board itself", () => {
    const made: ReelClip = { id: "run-1", status: "ready", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 18,
      videoUrl: "https://x/v.mp4", avatar: null, skipped: [], version: 1, finish: null, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z" };
    const markup = render(board({ clips: [made] }));
    expect(header(markup)).not.toContain("<a ");
    expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v\.mp4"/);
  });
  it("while its clip is made: the header keeps its controls, all off; the Make it section stays locked and says so; the words can't be changed", () => {
    const making: ReelClip = { id: "run-1", status: "making", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 18,
      videoUrl: null, avatar: null, skipped: [], version: null, finish: null, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z" };
    const markup = render(board({ clips: [making] }));
    const head = header(markup);
    // Nothing disappears from the header either: Redraw board and Remove are there, off.
    expect(buttons(head).filter((b) => (b.includes("Redraw board") || b.includes("Remove this reel")) && b.includes('disabled=""'))).toHaveLength(2);
    // Nothing a person pressed disappears: the section stays, every choice off, the button saying what is happening.
    const section = markup.slice(markup.indexOf('aria-label="Make this reel"'));
    expect(section).toContain("Making the clip…");
    expect(text(section)).not.toMatch(/Make it\s*·/);
    // The two tabs only show what was sent: they stay usable, everything that changes a choice is off.
    expect(buttons(section).filter((b) => !b.includes('role="tab"') && !b.includes('disabled=""'))).toEqual([]);
    expect(markup).not.toContain('title="Click to edit"');
    expect(buttons(markup).filter((b) => b.includes("Redraw") && !b.includes('disabled=""'))).toEqual([]);
  });
  it("a ready reel has an add chip before, between and after its shots, and tools on each shot", () => {
    const markup = render(board());
    expect(text(markup).match(/Add a shot/g)).toHaveLength(7);
    for (let n = 1; n <= 6; n++) for (const l of [`Move shot ${n} earlier`, `Move shot ${n} later`, `Remove shot ${n}`]) expect(markup).toContain(`aria-label="${l}"`);
    expect(buttonWith(markup, 'aria-label="Move shot 1 earlier"')).toContain('disabled=""');
    expect(buttonWith(markup, 'aria-label="Remove shot 2"')).not.toContain('disabled=""');
  });
  it("while its clip is made the rewrite, the chips and the tools are off", () => {
    const making: ReelClip = { id: "run-1", status: "making", error: null, modelId: "seedance:seedance-2-5", shape: "9:16", seconds: 18,
      videoUrl: null, avatar: null, skipped: [], version: null, finish: null, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z" };
    const markup = render(board({ clips: [making] }));
    expect(buttonWith(markup, "Rewrite the lines to fit")).toContain('disabled=""');
    expect(buttons(markup).filter((b) => (b.includes("Add a shot") || /aria-label="(Move|Remove) shot/.test(b)) && !b.includes('disabled=""'))).toEqual([]);
  });
  it("while a shot is being added or the lines rewritten: Redraw board, every Redraw and Make it are off, and Make it does not claim a clip is made", () => {
    for (const key of ["add", "flow"] as const) {
      pending.add = false; pending.flow = false; pending[key] = true;
      const markup = render(board());
      expect(buttonWith(markup, "Redraw board")).toContain('disabled=""');
      expect(buttons(markup).filter((b) => b.includes("Redraw") && !b.includes('disabled=""'))).toEqual([]);
      const section = markup.slice(markup.indexOf('aria-label="Make this reel"'));
      expect(buttonWith(section, "Make it")).toContain('disabled=""');
      expect(section).not.toContain("Making the clip…");
      expect(buttons(section).filter((b) => !b.includes('role="tab"') && !b.includes('disabled=""'))).toEqual([]);
    }
  });
  it("a reel still drawn has no rewrite button", () => {
    expect(text(render(board({ status: "drawing" })))).not.toContain("Rewrite the lines to fit");
  });
  it("uses only the design system's controls", () => {
    for (const tag of render(board()).match(/<(?:button|textarea|input|select)\b[^>]*>/g) ?? []) expect(tag).toMatch(/data-slot="|title="Click to edit"|^<input(?=[^>]*type="checkbox")(?=[^>]*aria-hidden="true")/); // EditableField is the shared click-to-edit; a Checkbox carries its own hidden input
  });
});
