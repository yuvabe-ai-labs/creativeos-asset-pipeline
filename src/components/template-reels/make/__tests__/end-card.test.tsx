import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { DEFAULT_TRANSITIONS, endWaiting } from "@/lib/reels/constants";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { EndMade, FinishSettings as Settings, Reel, ReelClip } from "@/lib/reels/schema";

// What each press asked for, in the order it was asked.
const h = vi.hoisted(() => ({ calls: [] as unknown[][], fail: null as string | null, saveMutate: vi.fn(), props: null as null | Record<string, unknown>, note: null as null | { onRetry: () => unknown } }));
vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));
const ask = vi.hoisted(() => (name: string) => async (arg?: unknown) => {
  h.calls.push([name, arg]);
  if (h.fail === name) throw new Error(`${name} failed`);
});
vi.mock("@/hooks/queries/clients", () => ({ useUploadClientLogo: () => ({ mutateAsync: ask("upload") }) }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  return {
    useMakeClip: mutation, useCreateReelAvatar: mutation, useClipCredits: () => 90, useAvatarCredits: () => 6, useClipModels: () => [],
    useFinishPreview: () => ({ data: undefined, error: null }),
    useFinishAction: () => ({ mutate: (arg: unknown) => void h.calls.push(["press", arg]), mutateAsync: ask("finish"), isPending: false, error: null }),
    useSaveFinishSettings: () => ({ mutate: h.saveMutate, mutateAsync: ask("settings"), isPending: false, error: null }),
    useSaveEndWords: () => ({ mutateAsync: ask("words"), isPending: false, isError: false, error: null }),
    useRefreshBatch: () => ask("refresh"),
  };
});
// The settings as the row hands them down, so a press can be made without a browser.
vi.mock("../finish-settings", async (original) => {
  const actual = await original<typeof import("../finish-settings")>();
  return { FinishSettings: (props: Parameters<typeof actual.FinishSettings>[0]) => { h.props = props; return actual.FinishSettings(props); } };
});
vi.mock("../clip-finish-note", async (original) => {
  const actual = await original<typeof import("../clip-finish-note")>();
  return { ClipFinishNote: (props: Parameters<typeof actual.ClipFinishNote>[0]) => { h.note = props; return actual.ClipFinishNote(props); } };
});

import { TooltipProvider } from "@/components/ui/tooltip";
import { EndCardLogo } from "../end-card-logo";
import { MakeItRow } from "../make-it-row";
import { WORDS_SAVE_MS, type EndCardState } from "../use-end-card";

const WORDS = { line: "Kojic does the work.", button: "Shop now", where: "dermdoc.in" };
const settings = (over: Partial<Settings> = {}): Settings => ({ captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false, ...over });
const made = (end: EndMade | null, over: Partial<NonNullable<ReelClip["finish"]>> = {}): ReelClip => ({
  id: "v1", status: "ready", error: null, modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: "https://x/v1.mp4", avatar: null, skipped: [], version: 1, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z",
  finish: { status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: settings(), end, ...over },
});
const LOGO_END: EndMade = { state: "made", words: WORDS, mark: "logo" };
const finished = (over: Partial<Reel> = {}) => reel({ endWords: WORDS, clips: [made(LOGO_END)], ...over });
const waiting = (over: Partial<Reel> = {}) =>
  reel({ endWords: WORDS, brand: { name: "DermDoc", hasLogo: false }, clips: [made({ state: "waiting" }, { notes: [{ key: "end-card", text: endWaiting("DermDoc") }] })], ...over });
const skipped = () => waiting({ finishSettings: settings({ useName: true }), clips: [made({ state: "made", words: WORDS, mark: "name" }, { madeWith: settings({ useName: true }) })] });

const render = (r: Reel, mayGenerate = true) =>
  renderToStaticMarkup(<TooltipProvider><MakeItRow reel={r} clientId="c1" batchId="b1" avatars={[]} mayGenerate={mayGenerate} /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const group = (markup: string) => { const from = markup.indexOf('aria-label="End card"'); return from === -1 ? "" : markup.slice(from, markup.indexOf("</section>", from)); };
const buttons = (markup: string) => group(markup).match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
const button = (markup: string, name: string) => buttons(markup).find((b) => text(b).trim() === name) ?? "";
const fields = (markup: string) => (group(markup).match(/<input\b[^>]*>/g) ?? []).filter((i) => !i.includes('type="file"'));
const NAMES = ["None", "On the last shot", "Card, after the clip", "Full page, after the clip"];
const end = () => h.props?.end as EndCardState;
const names = () => h.calls.map((c) => c[0]);
const png = new File(["x"], "logo.png");

beforeEach(() => { h.calls = []; h.fail = null; h.props = null; h.saveMutate.mockReset(); });
afterEach(() => vi.useRealTimers());

describe("the end card on the reel's board (D742)", () => {
  it("four tiles under Transition, in the board's order, with the reel's look pressed and no line about what the app picked", () => {
    const markup = render(finished());
    expect(markup.indexOf('aria-label="End card"')).toBeGreaterThan(markup.indexOf('aria-label="Transition"'));
    const tiles = buttons(markup).filter((b) => b.includes("aria-pressed"));
    expect(tiles.map((b) => NAMES.find((n) => text(b).trim().endsWith(n)))).toEqual(NAMES);
    expect(tiles.map((b) => b.includes('aria-pressed="true"'))).toEqual([false, true, false, false]);
    expect(text(markup)).not.toContain("app picked");
  });
  it("a press saves the whole settings with the look; the look already on saves nothing", () => {
    render(finished());
    const pick = h.props?.onEndCard as (k: string) => void;
    pick("card");
    expect(h.saveMutate.mock.calls.map((c) => c[0])).toEqual([{ reelId: reel().id, settings: settings({ endCard: "card" }) }]);
    pick("over");
    expect(h.saveMutate).toHaveBeenCalledTimes(1);
  });
  it("is not there where the other finish settings are not", () => {
    expect(group(render(reel()))).toBe("");
    expect(group(render(finished({ clips: [{ ...made(LOGO_END), shape: "16:9" }] })))).toBe("");
  });

  describe("the words", () => {
    it("three fields with the reel's words, each refusing more than its limit", () => {
      const markup = render(finished());
      expect(text(group(markup))).toContain("The app wrote these words from the script. Fix anything that is wrong.");
      expect(text(group(markup))).toMatch(/Line .*Button .*Where to buy/);
      expect(fields(markup).map((f) => /value="([^"]*)"/.exec(f)?.[1])).toEqual([WORDS.line, WORDS.button, WORDS.where]);
      expect(fields(markup).map((f) => /maxlength="(\d+)"/i.exec(f)?.[1])).toEqual(["40", "24", "32"]);
      // Each label names its field.
      const ids = fields(markup).map((f) => /\bid="([^"]*)"/.exec(f)?.[1]);
      expect((group(markup).match(/<label\b[^>]*>/g) ?? []).map((l) => /for="([^"]*)"/.exec(l)?.[1])).toEqual(ids);
    });
    it("are empty when they could not be written, and gone with None", () => {
      expect(fields(render(finished({ endWords: null, clips: [made({ state: "no-words" })] }))).map((f) => /value="([^"]*)"/.exec(f)?.[1])).toEqual(["", "", ""]);
      const none = render(waiting({ finishSettings: settings({ endCard: "none" }) }));
      expect(fields(none)).toHaveLength(0);
      expect(text(group(none))).not.toContain("has no logo yet");
      expect(text(none)).toContain("Finish again");
    });
    it("are not said to be the app's when the reel has none", () => {
      const said = "The app wrote these words from the script.";
      for (const endWords of [null, { line: "", button: "", where: "Nykaa" }]) expect(text(render(finished({ endWords, clips: [made({ state: "no-words" })] })))).not.toContain(said);
      expect(text(render(finished()))).toContain(said);
    });
    it("Try again saves words still waiting first, and starts nothing when they cannot be saved", async () => {
      vi.useFakeTimers();
      render(finished({ clips: [made(null, { status: "failed", url: null, error: "Could not be finished." })] }));
      end().type("line", "New line");
      h.fail = "words";
      await h.note?.onRetry();
      expect(names()).toEqual(["words"]);
      h.fail = null;
      await h.note?.onRetry();
      expect(names()).toEqual(["words", "words", "press"]);
      expect(h.calls.at(-1)).toEqual(["press", { reelId: reel().id, action: "retry" }]);
    });
    it("are saved once, 600 ms after the last key", async () => {
      vi.useFakeTimers();
      render(finished());
      end().type("button", "Buy");
      await vi.advanceTimersByTimeAsync(WORDS_SAVE_MS - 1);
      end().type("button", "Buy  now ");
      await vi.advanceTimersByTimeAsync(WORDS_SAVE_MS - 1);
      expect(h.calls).toEqual([]);
      await vi.advanceTimersByTimeAsync(1);
      expect(h.calls).toEqual([["words", { reelId: reel().id, words: { ...WORDS, button: "Buy now" } }]]);
    });
    it("typed back to what is saved: nothing is written (rule 4)", async () => {
      vi.useFakeTimers();
      render(finished());
      end().type("button", "Buy");
      end().type("button", "Shop now");
      await vi.advanceTimersByTimeAsync(WORDS_SAVE_MS * 2);
      expect(h.calls).toEqual([]);
    });
    it("a press saves words still waiting first, and stops when they cannot be saved", async () => {
      vi.useFakeTimers();
      render(waiting());
      end().type("line", "New line");
      h.fail = "words";
      await end().skip();
      expect(names()).toEqual(["words"]);
      // They are still to be saved: the next press tries again.
      h.fail = null;
      await end().skip();
      expect(names()).toEqual(["words", "words", "settings", "finish"]);
      await vi.advanceTimersByTimeAsync(WORDS_SAVE_MS * 2);
      expect(names().filter((n) => n === "words")).toHaveLength(2);
    });
  });

  describe("words that could not be saved, typed back to what is kept", () => {
    const failThenTypeBack = async () => {
      vi.useFakeTimers();
      h.fail = "words";
      end().type("line", "New line");
      await vi.advanceTimersByTimeAsync(WORDS_SAVE_MS);
      expect(names()).toEqual(["words"]);
      h.fail = null;
      end().type("line", WORDS.line);
      h.calls = [];
    };
    it("leave nothing to save: Skip, and a logo chosen, go ahead", async () => {
      render(waiting());
      await failThenTypeBack();
      await end().skip();
      expect(names()).toEqual(["settings", "finish"]);
      h.calls = [];
      await end().addLogo(png);
      expect(names()).toEqual(["upload", "refresh"]);
    });
    it("do not stop Finish again", async () => {
      render(finished());
      await failThenTypeBack();
      expect(await end().settle()).toBe(true);
    });
  });

  describe("a brand with no logo", () => {
    it("says so, with the two ways on, and the line under the clip", () => {
      const markup = render(waiting());
      const said = text(group(markup));
      for (const words of ["DermDoc has no logo yet", "This reel is finished with its captions and transitions. Its end card is waiting for the logo.",
        "The logo is saved to DermDoc, so its later reels don't wait. Either way this reel is finished again by itself."]) expect(said).toContain(words);
      expect(button(markup, "Add logo")).not.toBe("");
      expect(button(markup, "Skip, use the brand's name")).not.toBe("");
      expect(text(markup)).toContain("No end card yet: it is waiting for DermDoc's logo.");
      expect(text(markup)).not.toContain("Finish again");
      expect(group(markup)).toMatch(/<input[^>]*type="file"[^>]*accept="\.png,\.svg,\.jpg,\.jpeg,\.webp"/);
    });
    it("nothing is said for a brand with a logo, or a reel finished before end cards", () => {
      expect(text(group(render(finished())))).not.toContain("no logo");
      expect(text(group(render(waiting({ clips: [made(null)] }))))).not.toContain("no logo");
    });
    it("Skip saves the brand's name, then finishes again, once each", async () => {
      render(waiting());
      await end().skip();
      expect(h.calls).toEqual([["settings", { reelId: reel().id, settings: settings({ useName: true }) }], ["finish", { reelId: reel().id, action: "again" }]]);
    });
    it("a skip that could not be saved starts nothing", async () => {
      h.fail = "settings";
      render(waiting());
      await end().skip();
      expect(names()).toEqual(["settings"]);
    });
    it("Add logo uploads it and reads the reels again: the server finishes them", async () => {
      render(waiting());
      await end().addLogo(png);
      expect(h.calls).toEqual([["upload", png], ["refresh", undefined]]);
    });
    it("a file that is no logo is not uploaded", async () => {
      render(waiting());
      await end().addLogo(new File(["x"], "logo.gif"));
      expect(h.calls).toEqual([]);
    });
    it("after a skip: the line and the dashed chip, and no card", () => {
      const markup = render(skipped());
      expect(text(group(markup))).toContain("DermDoc has no logo, so this end card shows the brand's name.");
      expect(button(markup, "Add logo and finish again")).toContain("border-dashed");
      expect(text(group(markup))).not.toContain("has no logo yet");
    });
    it("the brand got a logo after a skip: no line, no chip, and Finish again is offered", () => {
      const markup = render({ ...skipped(), brand: { name: "DermDoc", hasLogo: true } });
      expect(text(group(markup))).not.toContain("has no logo");
      expect(button(markup, "Add logo and finish again")).toBe("");
      expect(text(markup)).toContain("Finish again");
    });
    it("the line over Finish again names the logo the brand has by now, not a changed setting", () => {
      const markup = text(render(waiting({ brand: { name: "DermDoc", hasLogo: true } })));
      expect(markup).toContain("DermDoc has a logo now. Finish again to put it on the end card.");
      expect(markup).not.toContain("You changed the settings.");
    });
    it("Add logo and finish again: the logo, then the setting, then the finish", async () => {
      render(skipped());
      await end().replaceName(png);
      expect(h.calls.slice(0, 3)).toEqual([["upload", png], ["settings", { reelId: reel().id, settings: settings({ useName: false }) }], ["finish", { reelId: reel().id, action: "again" }]]);
    });
    it("a logo that could not be uploaded stops there", async () => {
      h.fail = "upload";
      render(skipped());
      await end().replaceName(png);
      await end().addLogo(png);
      expect(names()).toEqual(["upload", "upload"]);
    });
    it("everything is off while the reel is finished, and for someone who may not make things", () => {
      const off = (markup: string) => [...buttons(markup), ...fields(markup)].every((c) => c.includes('disabled=""'));
      const working = render(finished({ clips: [made(null, { status: "working", url: null })] }));
      for (const markup of [working, render(waiting(), false), render(skipped(), false)]) {
        expect(fields(markup)).toHaveLength(3);
        expect(off(markup)).toBe(true);
      }
    });
  });

  describe("what the logo part says while and after a press", () => {
    const state = (over: Partial<EndCardState>): EndCardState =>
      ({ words: WORDS, clean: WORDS, kept: true, type: vi.fn(), held: false, wordsError: null, running: null, error: null, added: false, settle: async () => true, skip: vi.fn(), addLogo: vi.fn(), replaceName: vi.fn(), ...over });
    const logo = (at: "has" | "waiting" | "name", over: Partial<EndCardState>, mark: "logo" | "name" | null = "logo") => renderToStaticMarkup(<EndCardLogo logo={at} mark={mark} brand="DermDoc" end={state(over)} disabled={false} />);
    const spins = (markup: string, name: string) => ((markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b).trim() === name) ?? "").includes("animate-spin");

    it("the button pressed spins until the press is over, also once its setting is saved", () => {
      const skip = logo("name", { running: "skip" });
      expect(spins(skip, "Skip, use the brand's name")).toBe(true);
      expect(spins(skip, "Add logo")).toBe(false);
      expect(spins(logo("waiting", { running: "add" }), "Add logo")).toBe(true);
      expect(spins(logo("has", { running: "replace" }), "Add logo and finish again")).toBe(true);
    });
    it("a press that failed says why, also when nothing else is left to say", () => {
      for (const at of ["waiting", "name", "has"] as const) expect(logo(at, { error: "Could not upload." })).toMatch(/role="alert"[^>]*>Could not upload\./);
    });
    it("after a logo was added here it says so, and not in place of a failure", () => {
      const said = "Logo saved to DermDoc. This reel was finished again with it.";
      expect(text(logo("has", { added: true }))).toContain(said);
      expect(logo("has", {})).toBe("");
      // Not while the finish with it is being made, or when it drew the name.
      for (const mark of [null, "name"] as const) expect(logo("has", { added: true }, mark)).toBe("");
      expect(text(logo("has", { added: true, error: "x" }))).not.toContain(said);
    });
  });
});
