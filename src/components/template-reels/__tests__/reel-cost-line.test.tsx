import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));

import { ReelCostLine } from "../reel-cost-line";

const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ReelCostLine", () => {
  it("says what was spent and what the next press costs", () => {
    const line = text(renderToStaticMarkup(<ReelCostLine spent={120} next={72} nextLabel="Boards for 1 reel" />));
    expect(line).toMatch(/Spent so far\s*·?\s*120\s*credits/);
    expect(line).toMatch(/Boards for 1 reel\s*·?\s*72\s*credits/);
  });
  it("says only what was spent when there is no next press", () => {
    const line = text(renderToStaticMarkup(<ReelCostLine spent={1240} next={null} nextLabel={null} />));
    expect(line).toContain("1,240");
    expect(line.match(/credits/g)).toHaveLength(1);
  });
  it("names the next press without a number while its price is not known", () => {
    const line = text(renderToStaticMarkup(<ReelCostLine spent={0} next={null} nextLabel="Boards for 2 reels" />));
    expect(line).toContain("Boards for 2 reels");
    expect(line.match(/credits/g)).toHaveLength(1);
  });
});
