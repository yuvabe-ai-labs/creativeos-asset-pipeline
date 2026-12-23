import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReelRow } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));

import { ReelsList } from "../reels-list";

const row = (over: Partial<ReelRow>): ReelRow => ({
  id: "r1", batchId: "b1", clientId: "c1", clientName: "Acme Skin", clientSlug: "acme", title: "The last step before bed", productName: "Calm Night Cream",
  conceptName: "Night routine", status: "ready", error: null, credits: 72, startedBy: "Asha", mine: true, createdAt: "2026-12-22T10:00:00Z", clip: null, ...over,
});
const rows = [row({}), row({ id: "r2", status: "failed", error: "Some sketches could not be drawn.", mine: false, startedBy: "Ravi" }), row({ id: "r3", status: "drawing", credits: 1240 })];
const render = (over: Partial<Parameters<typeof ReelsList>[0]> = {}) =>
  renderToStaticMarkup(<ReelsList rows={rows} showBrand={false} whose="everyone" onWhose={() => {}} {...over} />);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");

describe("ReelsList", () => {
  it("lists each reel with its product and concept, who started it, its state and its cost", () => {
    const line = text(render());
    expect(line).toContain("The last step before bed");
    expect(line).toContain("Calm Night Cream · Night routine");
    expect(line).toContain("Ravi");
    expect(line).toContain("Check the board");
    expect(line).toContain("Drawing the board");
    expect(line).toContain("1,240");
    expect(line).toMatch(/Needs you.*The app is working/);
  });
  it("shows a failed reel's error in place of its state", () => {
    const line = text(render());
    expect(line).toContain("Some sketches could not be drawn.");
    expect(line).not.toContain("Needs a fix");
  });
  it("gives each row one link, to that reel on its page of boards", () => {
    const markup = render();
    const links = markup.match(/<a\b[^>]*>/g) ?? [];
    expect(links).toHaveLength(3);
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1#reel-r1"');
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1#reel-r3"');
    expect(text(markup).match(/Open board/g)).toHaveLength(3);
  });
  it("names the brand only across brands", () => {
    expect(text(render())).not.toContain("Acme Skin");
    expect(text(render({ showBrand: true }))).toContain("Acme Skin");
  });
  it("Mine shows only the person's own reels", () => {
    const line = text(render({ whose: "mine" }));
    expect(line).not.toContain("Ravi");
    expect(line.match(/Open board/g)).toHaveLength(2);
  });
  it("says so when there are no reels, with the action given; and when none are the person's", () => {
    const none = render({ rows: [], emptyAction: <a href="/start">From a template</a> });
    expect(text(none)).toContain("No reels yet.");
    expect(none).toContain('href="/start"');
    expect(text(render({ rows: [row({ mine: false })], whose: "mine" }))).toMatch(/You haven(?:'|&#x27;)t started a reel yet\./);
  });
  it("offers Mine and Everyone, and no filter for the state", () => {
    const markup = render();
    expect(markup.match(/role="tab"/g)).toHaveLength(2);
    expect(text(markup)).toMatch(/Mine.*Everyone/);
  });
  it("opens a reel with a clip (failed included) on its clip, names the clip's state, and offers Make it again on a Done reel", () => {
    const clips = [row({ id: "c1", clip: "ready" }), row({ id: "c2", clip: "making" }), row({ id: "c3", clip: "failed" })];
    const markup = render({ rows: clips });
    expect(text(markup)).toMatch(/Needs you.*Needs a fix.*The app is working.*Making the clip.*Done.*Clip made/);
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1/make#reel-c1"');
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1/make#reel-c2"');
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1/make#reel-c3"');
    expect(markup).not.toContain('href="/clients/acme/scripts/template/reels/b1#reel-c3"');
    expect(text(markup).match(/Open reel/g)).toHaveLength(3);
    expect(text(markup)).not.toContain("Open board");
    expect(text(markup).match(/Make it again/g)).toHaveLength(1);
    expect(markup).toContain('href="/clients/acme/scripts/template/reels/b1#reel-c1"');
  });
});
