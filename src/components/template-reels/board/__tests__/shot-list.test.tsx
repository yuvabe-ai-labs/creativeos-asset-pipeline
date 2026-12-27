import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { reel, shot } from "@/lib/reels/__tests__/fixtures";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ShotList } from "../shot-list";

const shots = [1, 2, 3].map((n) => shot(n, { sketch: { status: "ready", url: `https://x/s${n}.png`, error: null } }));
const edits = { can: true, canRemove: true, adding: false, rewriting: false, add: () => {}, move: () => {}, remove: () => {}, rewrite: () => {}, rewritten: {} };
const render = (open: boolean, over: Partial<Parameters<typeof ShotList>[0]> = {}) => renderToStaticMarkup(
  <TooltipProvider>
    <ShotList reel={reel({ shots })} open={open} edits={edits} busy={false} locked={false} perSketch={12} mayGenerate
      changed={{}} changing={undefined} redraws={{}} onSave={() => {}} onRedraw={() => {}} {...over} />
  </TooltipProvider>);
const chips = (m: string) => m.match(/Add a shot/g)?.length ?? 0;

describe("ShotList", () => {
  it("with the details shown: a chip before, between and after the shots, and tools on each", () => {
    const markup = render(true);
    expect(chips(markup)).toBe(4);
    expect(markup).toContain('aria-label="Move shot 3 later"');
    expect(markup).toContain("lucide-arrow-up");
  });
  it("with the details hidden: one chip after the last sketch, and arrows across under each", () => {
    const markup = render(false);
    expect(chips(markup)).toBe(1);
    expect(markup).toContain("lucide-arrow-left");
    expect(markup).not.toContain("lucide-arrow-up");
    expect(markup.indexOf("Add a shot")).toBeGreaterThan(markup.indexOf('aria-label="Remove shot 3"'));
  });
  it("numbers a shot by its place in the list", () => {
    const moved = [shots[2], shots[0], shots[1]];
    expect(render(true, { reel: reel({ shots: moved }) }).replace(/<[^>]*>/g, " ")).toMatch(/Shot 1 ·.*Shot 2 ·.*Shot 3 ·/s);
  });
});
