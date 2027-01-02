import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HAPPY_WAN_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import type { Avatar } from "@/lib/avatars/schema";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelClip } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
const h = vi.hoisted(() => ({ finishError: null as string | null, saveError: null as string | null, savePending: false, previewError: null as string | null, preview: null as unknown, previewArgs: [] as unknown[][],
  saveMutate: vi.fn(), wordsPending: false, settingsProps: null as null | Record<string, unknown> }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const limits = { min: 4, max: 20 };
  const shapes = ["9:16", "16:9"];
  const resolutions = ["480p", "720p", "1080p"];
  return {
    useMakeClip: mutation, useCreateReelAvatar: mutation, useFinishAction: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isPending: false, error: h.finishError ? new Error(h.finishError) : null }),
    useSaveFinishSettings: () => ({ mutate: h.saveMutate, mutateAsync: vi.fn(), isPending: h.savePending, error: h.saveError ? new Error(h.saveError) : null }),
    useSaveEndWords: () => ({ mutateAsync: vi.fn(), isPending: h.wordsPending, error: null, isError: false }), useRefreshBatch: () => vi.fn(),
    useFinishPreview: (...args: unknown[]) => { h.previewArgs.push(args); return { data: args[4] ? h.preview : undefined, error: h.previewError ? new Error(h.previewError) : null }; }, useClipCredits: () => 90, useAvatarCredits: () => 6,
    useClipModels: () => [
      { id: "seedance:seedance-2-5", label: "Seedance 2.5", limits, shapes, resolutions },
      { id: "alibaba:happy-wan", label: "HappyWan", limits, shapes, resolutions },
      { id: "alibaba:happy-wan-prime", label: "HappyWan Prime", limits, shapes, resolutions: ["720p"], ownResolution: "720p" },
    ],
  };
});
// The settings as the row hands them down, so a tile press can be made without a browser.
vi.mock("../finish-settings", async (original) => {
  const actual = await original<typeof import("../finish-settings")>();
  return { FinishSettings: (props: Parameters<typeof actual.FinishSettings>[0]) => { h.settingsProps = props; return actual.FinishSettings(props); } };
});
vi.mock("@/hooks/queries/clients", () => ({ useUploadClientLogo: () => ({ mutateAsync: vi.fn() }) }));
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { MakeItRow, triedTransitionsLine } from "../make-it-row";
import { DEFAULT_TRANSITIONS, transitionsNote } from "@/lib/reels/constants";
import { ClipFinishNote } from "../clip-finish-note";
import { clipView } from "../use-clip-view";
import type { FinishSettings, TransitionKind } from "@/lib/reels/schema";

const failed = (over: Partial<ReelClip>): ReelClip => ({
  id: "run-1", status: "failed", error: "x", modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: null,
  avatar: null, skipped: [], version: null, finish: null, sent: null, steps: [], resolution: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const brand = (id: string, name: string, modelId: string): Avatar => ({
  id, name, front: { url: `https://x/${id}.png`, source: { kind: "generated", modelId }, width: null, height: null, sizeBytes: 1 }, archivedAt: null,
} as unknown as Avatar);
const avatars = [brand("a1", "Priya", SEEDANCE_FACE_MODEL_ID), brand("a2", "Anita", "openai:gpt-image-1")];
const render = (r: Reel, list: Avatar[] = avatars, mayGenerate = true) =>
  renderToStaticMarkup(<TooltipProvider><MakeItRow reel={r} clientId="c1" batchId="b1" avatars={list} mayGenerate={mayGenerate} /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const MORE = 'aria-label="More about this clip"';
const makeButton = (markup: string) => (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b).includes("Make it")) ?? "";

describe("MakeItRow", () => {
  it("on Seedance: Create avatar with its cost, every product picture ticked to send, and the line about photos", () => {
    const markup = render(reel());
    expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
    // The box under the tile starts with the description the avatar will be made from.
    expect(markup).toMatch(/<textarea[^>]*aria-label="Describe the avatar \(optional\)"[^>]*>An Indian woman in her late twenties/);
    expect(text(markup)).toContain("Select a model and aspect ratio");
    // The pictures the clip is made from, in two tabs: the product's, and the main character.
    expect(text(markup)).toContain("Select pictures");
    expect(markup).toMatch(/role="tab"[^>]*>Product pictures</);
    expect(markup).toMatch(/role="tab"[^>]*>Main character</);
    expect(text(markup)).toContain("Seedance can't use a real person's photo. Untick any picture that shows a person.");
    expect(markup.match(/role="checkbox"[^>]*aria-checked="true"/g)).toHaveLength(2);
    expect(text(markup)).toContain("Or use one of the brand's avatars");
  });
  it("offers on Seedance only the brand's avatars made with Seedream", () => {
    const markup = render(reel());
    expect(markup).toContain('aria-label="Priya"');
    expect(markup).not.toContain('aria-label="Anita"');
  });
  it("starts from the newest clip: its model, its avatar and its unticked pictures", () => {
    const skipped = render(reel({ clips: [failed({ skipped: ["https://x/p1.jpg"] })] }));
    expect(skipped.match(/role="checkbox"[^>]*aria-checked="true"/g)).toHaveLength(1);
    const happy = render(reel({ clips: [failed({ modelId: HAPPY_WAN_MODEL_ID, avatar: { kind: "picture", url: "https://x/p2.jpg" } })] }));
    expect(text(happy)).toContain("Or use a photo: one of the product's pictures, or your own");
    expect(text(happy)).toContain("Or use one of the brand's avatars");
    expect(happy).toContain('aria-label="Anita"');
    expect(happy).toMatch(/aria-pressed="true"[^>]*aria-label="Use picture 2 for the avatar"/);
    expect(happy).toContain('alt="The avatar"');
    expect(text(happy)).toContain("Upload"); // another photo can always be uploaded
  });
  it("every model has the same groups and tabs, the tick on each product picture, and Create avatar", () => {
    const seedance = render(reel());
    const happy = render(reel({ clips: [failed({ modelId: HAPPY_WAN_MODEL_ID })] }));
    for (const markup of [seedance, happy]) {
      for (const title of ["Select a model and aspect ratio", "Select pictures", "Product pictures", "Main character"]) expect(text(markup)).toContain(title);
      expect(markup.match(/role="checkbox"/g)).toHaveLength(2);
      expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
      expect(markup).toContain("<textarea");
    }
    // Only the models that take a photo offer one: a product picture or an upload.
    expect(text(happy)).toContain("Upload");
    expect(text(seedance)).not.toContain("Upload");
    expect(text(seedance)).toContain("Seedance can't use a real person's photo.");
    expect(text(happy)).not.toContain("Seedance can't use");
  });
  it("Make it shows its cost and is off, with the reason, until there is an avatar", () => {
    const markup = render(reel());
    expect(text(makeButton(markup))).toMatch(/Make it\s*·\s*90\s*credits/);
    expect(makeButton(markup)).toContain('disabled=""');
    expect(text(markup)).toContain("Choose an avatar first.");
    const ready = render(reel({ clips: [failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } })] }));
    expect(makeButton(ready)).not.toContain('disabled=""');
  });
  it("a reel with its own avatar starts with it chosen, ready to make, and can create it again from its description", () => {
    const person = { url: "https://x/person.png", description: "A woman in her 30s, green jumper" };
    const markup = render(reel({ person }));
    expect(markup).toMatch(/<img[^>]*src="https:\/\/x\/person\.png"[^>]*alt="The avatar"/);
    expect(text(markup)).toMatch(/Create again\s*·\s*6\s*credits/);
    expect(markup).toMatch(/<textarea[^>]*>A woman in her 30s, green jumper<\/textarea>/);
    // It was made on the model Seedance takes, so Make it is on without another choice.
    expect(makeButton(markup)).not.toContain('disabled=""');
    expect(text(markup)).not.toContain("Use this reel's avatar");
  });
  it("after one of the brand's avatars was used, the reel's own can be chosen again", () => {
    const person = { url: "https://x/person.png", description: "A woman in her 30s" };
    const chosen = failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } });
    expect(text(render(reel({ person, clips: [chosen] })))).toContain("Use this reel's avatar");
  });
  it("a reel with nobody on screen has the product's pictures alone, without tabs", () => {
    const markup = render(reel({ onScreen: "none" }));
    expect(text(markup)).toContain("Select product pictures");
    expect(markup).not.toContain('role="tab"');
  });
  it("with one of the brand's avatars chosen, the button creates the reel's own and never changes that one", () => {
    const chosen = failed({ avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" } });
    const markup = render(reel({ clips: [chosen] }));
    expect(markup).toContain('alt="The avatar"');
    expect(text(markup)).toMatch(/Create avatar\s*·\s*6\s*credits/);
    expect(text(markup)).not.toContain("Create again");
    // The box holds the reel's own description, not the studio avatar's.
    expect(markup).toMatch(/<textarea[^>]*>An Indian woman in her late twenties/);
  });
  it("a failed clip says why on the board, beside Make it", () => {
    const markup = render(reel({ clips: [failed({ error: "Seedance refused a picture of a person." })] }));
    expect(markup).toMatch(/role="alert"[^>]*>Seedance refused a picture of a person\./);
    expect(render(reel())).not.toContain('role="alert"');
  });
  it("the clip has its own area on the board: empty before one is made, then the video and Make it again", () => {
    const none = render(reel());
    expect(none).toContain('aria-label="Clip"');
    expect(text(none)).toContain("No clip yet");
    expect(none).not.toContain("<video");
    const ready = (id: string, version: number) => failed({ id, status: "ready", error: null, videoUrl: `https://x/${id}.mp4`, version });
    const made = render(reel({ clips: [ready("v1", 1), ready("v2", 2)] }));
    expect(made).toContain('aria-label="Clip · version 2"');
    expect(made).toMatch(/<video[^>]*src="https:\/\/x\/v2\.mp4"/);
    // Its versions are small toggles beside the title, the one on screen pressed (D736).
    expect(made).toMatch(/aria-label="Versions of this clip"/);
    const toggle = (n: number) => (made.match(/<button\b[^>]*>/g) ?? []).find((t) => t.includes(`aria-label="Version ${n}"`)) ?? "";
    expect(toggle(1)).toContain('aria-pressed="false"');
    expect(toggle(2)).toContain('aria-pressed="true"');
    expect(made).toMatch(/>V1<\/button>[\s\S]*>V2<\/button>/);
    expect(text(made)).not.toContain("Version 2 of 2");
    // One version has nothing to switch between.
    expect(render(reel({ clips: [ready("v1", 1)] }))).not.toContain("Versions of this clip");
    expect(text(makeButton(made))).toMatch(/Make it again\s*·\s*90\s*credits/);
  });
  it("a reel with no person on screen has no avatar part", () => {
    const markup = render(reel({ onScreen: "hands" }));
    expect(text(markup)).not.toContain("Create avatar");
    expect(text(markup)).not.toContain("brand's avatars");
    expect(makeButton(markup)).not.toContain('disabled=""');
  });
});

describe("MakeItRow: the original concept", () => {
  it("the concept's own clip is in the clip's three dots (D736); no three dots when there is nothing to open", () => {
    expect(render(reel({ conceptClipUrl: "https://x/concept.mp4" }))).toContain(MORE);
    expect(render(reel())).not.toContain(MORE);
  });
  describe("the finished reel in the Clip box", () => {
    type Finish = NonNullable<ReelClip["finish"]>;
    const fin = (over: Partial<Finish>): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: null, end: null, ...over });
    const made = (over: Partial<ReelClip> = {}) => failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1,
      avatar: { kind: "avatar", avatarId: "a1", url: "https://x/a1.png" }, ...over });
    const tryAgain = (markup: string) => (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b).includes("Try again")) ?? "";

    it("while the newest clip is finished: the clip as made, the step lines, and Make it again still on", () => {
      const markup = render(reel({ clips: [made({ finish: fin({ status: "working", url: null, steps: [{ key: "listen", result: "48 words heard" }, { key: "render", result: null }] }) })] }));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1\.mp4"/);
      expect(text(markup)).toContain("Listened to the clip");
      expect(text(markup)).toContain("48 words heard");
      expect(text(markup)).toContain("Making the finished reel…");
      expect(makeButton(markup)).not.toContain('disabled=""');
      expect(tryAgain(markup)).toBe("");
    });
    it("a finished reel plays the finished file; the clip as it was made is in the three dots, not under the video", () => {
      const markup = render(reel({ clips: [made({ finish: fin({}) })] }));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
      expect(markup).toContain(MORE);
      expect(text(markup)).not.toContain("Watch the clip as it was made");
    });
    it("a clip with no voice plays as made and says there are no captions", () => {
      const markup = render(reel({ clips: [made({ finish: fin({ url: null, noVoice: true }) })] }));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1\.mp4"/);
      expect(text(markup)).toContain("This clip has no voice, so there are no captions.");
      expect(text(markup)).not.toContain("Watch the clip as it was made");
    });
    it("a failed finish of the newest clip says so and offers Try again", () => {
      const markup = render(reel({ clips: [made({ finish: fin({ status: "failed", url: null, error: "This reel could not be finished. Try again." }) })] }));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1\.mp4"/);
      expect(markup).toMatch(/role="alert"[^>]*>This reel could not be finished\. Try again\./);
      expect(tryAgain(markup)).not.toBe("");
      expect(tryAgain(markup)).not.toContain('disabled=""');
    });
    describe("what the check did (D732)", () => {
      const LEFT_OUT = '"um" and "honestly" were left out of the captions, because they are not in the script.';
      const buttons = (markup: string) => (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).map(text);
      it("says which words were left out of the captions, under the finished reel, and asks nothing", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ notes: [{ key: "taken-out", text: LEFT_OUT }] }) })] }));
        expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
        expect(text(markup)).toContain(LEFT_OUT);
        // No button is about the words left out (the caption style tiles are buttons, and are not).
        expect(buttons(markup).join(" ")).not.toMatch(/Take them out|left out|the captions/);
      });
      it("every word left out: the clip plays as made and says why", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ url: null, noVoice: true, notes: [{ key: "taken-out", text: LEFT_OUT }] }) })] }));
        expect(text(markup)).toContain(LEFT_OUT);
        expect(text(markup)).not.toContain("no voice");
      });
      it("a reel finished before words were left out by themselves still says what was found, with nothing to press", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ faults: [{ key: "not-in-script", text: 'The captions say "um", which is not in the script.' }] }) })] }));
        expect(text(markup)).toContain('The captions say "um", which is not in the script.');
        expect(buttons(markup).join(" ")).not.toContain("Take them out");
      });
      it("a note is only said", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }] }) })] }));
        expect(text(markup)).toContain("One caption is on screen too briefly to read.");
      });
      it("nothing found: nothing more is said", () => {
        const markup = render(reel({ clips: [made({ finish: fin({}) })] }));
        expect(text(markup)).not.toContain("not in the script");
      });
    });
    it("a wide clip says captions are for upright clips", () => {
      const markup = render(reel({ clips: [made({ shape: "16:9" })] }));
      expect(text(markup)).toContain("Captions and an end card are for upright clips for now.");
    });
    it("a clip made before reels were finished shows nothing more", () => {
      const markup = render(reel({ clips: [made()] }));
      for (const words of ["Try again", "Watch the clip as it was made", "upright clips", "no voice", "Listening"]) expect(text(markup)).not.toContain(words);
    });
  });

  describe("caption styles on the reel's board (D734, board 3b)", () => {
    type Finish = NonNullable<ReelClip["finish"]>;
    const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, end: null, ...over });
    const made = (over: Partial<ReelClip> = {}) => failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1, ...over });
    const styled = (captionStyle: Reel["finishSettings"]["captionStyle"], finish: ReelClip["finish"] = fin(), clip: Partial<ReelClip> = {}) =>
      reel({ finishSettings: { captionStyle, transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, clips: [made({ finish, ...clip })] });
    const buttons = (markup: string) => markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
    // Of the Caption style group only: the End card tiles have a None of their own (D742).
    const captions = (markup: string) => (markup.includes('aria-label="Transition"') ? markup.slice(0, markup.indexOf('aria-label="Transition"')) : markup);
    const tiles = (markup: string) => buttons(captions(markup)).filter((b) => /aria-pressed=/.test(b) && /None|Highlight|Karaoke|Slam|Editorial/.test(text(b)) && !/aria-label=/.test(b));
    const tileNames = (markup: string) => tiles(markup).map((b) => ["None", "Highlight", "Karaoke", "Slam", "Editorial"].find((n) => text(b).trim().endsWith(n)));
    const finishAgain = (markup: string) => buttons(markup).find((b) => text(b).includes("Finish again")) ?? "";
    const CHANGED = "You changed the settings. The finished reel still has the last look.";
    const PREVIEW = { versionId: "v1", clipUrl: "https://x/v1.mp4", words: [{ text: "Hi", start: 0, end: 0.3 }], ranked: [0] };
    beforeEach(() => { h.finishError = null; h.saveError = null; h.savePending = false; h.previewError = null; h.preview = null; h.previewArgs = []; });

    it("five tiles in the board's order, under the heading, with the reel's style pressed", () => {
      const markup = render(styled("highlight"));
      expect(text(markup)).toContain("Caption style");
      expect(tileNames(markup)).toEqual(["None", "Highlight", "Karaoke", "Slam", "Editorial"]);
      expect(tiles(markup).map((b) => /aria-pressed="true"/.test(b))).toEqual([false, true, false, false, false]);
    });
    it("the same finished and chosen style: the finished reel plays, and nothing asks to finish again", () => {
      const markup = render(styled("highlight"));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
      expect(text(markup)).not.toContain(CHANGED);
      expect(finishAgain(markup)).toBe("");
      // The preview's words are not asked for until a style is tried.
      expect(h.previewArgs.every((a) => a[4] === false)).toBe(true);
    });
    it("the same look on a reel whose transitions were never chosen: a line says so, with Finish again (D740)", () => {
      const markup = render(styled("highlight", fin({ owesTransitions: true })));
      expect(text(markup)).toContain("This reel's transitions are not chosen yet.");
      expect(text(markup)).not.toContain(CHANGED);
      expect(finishAgain(markup)).not.toBe("");
      expect(finishAgain(markup)).not.toContain('disabled=""');
      // Nothing is tried, so the preview is still not read.
      expect(h.previewArgs.every((a) => a[4] === false)).toBe(true);
    });
    it("a reel that owes its transitions with every tile off asks for nothing", () => {
      const markup = render(reel({ finishSettings: { captionStyle: "highlight", transitions: [], endCard: "over", useName: false }, clips: [made({ finish: fin({ owesTransitions: true, madeWith: { captionStyle: "highlight", transitions: [], endCard: "over", useName: false } }) })] }));
      expect(finishAgain(markup)).toBe("");
    });
    it("another style chosen: the line says so and Finish again is the primary button", () => {
      const markup = render(styled("slam"));
      expect(tiles(markup).map((b) => /aria-pressed="true"/.test(b))).toEqual([false, false, false, true, false]);
      expect(text(markup)).toContain(CHANGED);
      expect(finishAgain(markup)).not.toBe("");
      expect(finishAgain(markup)).not.toContain('disabled=""');
    });
    it("a board opened on a reel whose style was changed reads nothing for the preview (rule 1): the finished reel plays until the row is used", () => {
      h.preview = PREVIEW;
      const markup = render(styled("slam"));
      expect(h.previewArgs.at(-1)).toEqual(["c1", reel().id, "v1", "https://x/v1-finished.mp4", false]);
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
      expect(markup).not.toContain("<iframe");
    });
    it("Finish again waits for the style pressed to be saved", () => {
      h.savePending = true;
      expect(finishAgain(render(styled("slam")))).toContain('disabled=""');
    });
    it("Finish again waits for the end card's words to be saved (D742)", () => {
      h.wordsPending = true;
      const markup = render(styled("slam"));
      h.wordsPending = false;
      expect(finishAgain(markup)).toContain('disabled=""');
    });
    it("a Finish again that could not be made says so above the button", () => {
      const AGAIN = "This reel could not be finished again. It still has the last look.";
      const markup = render(styled("slam", fin({ error: AGAIN })));
      expect(markup.slice(0, markup.indexOf("Finish again"))).toContain(AGAIN);
      // Nothing is said once the style is put back: there is no button it belongs to.
      expect(text(render(styled("highlight", fin({ error: AGAIN }))))).not.toContain(AGAIN);
    });
    it("a clip with no voice has no Finish again, whatever tile is pressed", () => {
      const markup = render(styled("slam", fin({ url: null, noVoice: true })));
      expect(tiles(markup)).toHaveLength(5);
      expect(finishAgain(markup)).toBe("");
      expect(text(markup)).not.toContain(CHANGED);
    });
    it("a preview that could not be read says so under the tiles", () => {
      h.previewError = "Could not load the preview. Try again.";
      expect(render(styled("slam"))).toMatch(/role="alert"[^>]*>Could not load the preview\. Try again\./);
    });
    it("until the preview's words are read, the finished reel goes on playing", () => {
      const markup = render(styled("slam"));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
      expect(markup).not.toContain("<iframe");
    });
    it("a reel finished before caption styles shows Highlight pressed and no Finish again", () => {
      const markup = render(styled("highlight", fin({ madeWith: null })));
      expect(tiles(markup).map((b) => /aria-pressed="true"/.test(b))).toEqual([false, true, false, false, false]);
      expect(finishAgain(markup)).toBe("");
      expect(text(markup)).not.toContain(CHANGED);
    });
    it("no tiles on a wide clip, a clip with no finish, or a first finish that has not listened yet", () => {
      for (const r of [styled("slam", null, { shape: "16:9" }), styled("slam", null), styled("slam", fin({ status: "working", url: null, madeWith: null, steps: [{ key: "listen", result: null }] }))]) {
        const markup = render(r);
        expect(tiles(markup)).toHaveLength(0);
        expect(text(markup)).not.toContain("Caption style");
        expect(finishAgain(markup)).toBe("");
      }
    });
    it("finished with captions off: the clip plays as made, the line says so, and there is no link to the clip as made", () => {
      const markup = render(styled("none", fin({ url: null, madeWith: { captionStyle: "none", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false } })));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1\.mp4"/);
      expect(text(markup)).toContain("Captions are off for this reel.");
      expect(text(markup)).not.toContain("no voice");
      expect(text(markup)).not.toContain("Watch the clip as it was made");
      expect(tiles(markup).map((b) => /aria-pressed="true"/.test(b))).toEqual([true, false, false, false, false]);
    });
    it("someone who may not make things sees the tiles and what is chosen, and can press neither a tile nor Finish again", () => {
      const markup = render(styled("slam"), avatars, false);
      expect(tiles(markup)).toHaveLength(5);
      expect(tiles(markup).every((b) => /disabled=""/.test(b))).toBe(true);
      expect(finishAgain(markup)).toContain('disabled=""');
    });
    it("why Finish again did not start is said above the button", () => {
      h.finishError = "This reel is still being finished.";
      const markup = render(styled("slam"));
      const said = markup.indexOf("This reel is still being finished.");
      expect(said).toBeGreaterThan(-1);
      expect(markup.slice(0, markup.indexOf("Finish again"))).toMatch(/role="alert"[^>]*>This reel is still being finished\./);
      expect(said).toBeLessThan(markup.indexOf("Finish again"));
    });
    it("a style that could not be saved says so under the tiles", () => {
      h.saveError = "Could not save the caption style. Try again.";
      expect(render(styled("slam"))).toMatch(/role="alert"[^>]*>Could not save the caption style\. Try again\./);
    });
    it("a clip with every word left out shows the tiles and its note", () => {
      const LEFT = '"um" was left out of the captions, because it is not in the script.';
      const markup = render(styled("highlight", fin({ url: null, noVoice: true, notes: [{ key: "taken-out", text: LEFT }] })));
      expect(tiles(markup)).toHaveLength(5);
      expect(text(markup)).toContain(LEFT);
    });
    it("while the reel is finished again: the lines show as for any finish, the tiles are off, and nothing asks to finish again", () => {
      const markup = render(styled("slam", fin({ status: "working", url: null, steps: [{ key: "listen", result: "48 words heard" }, { key: "check", result: "Every word is in the script" }, { key: "stress", result: null }] })));
      expect(text(markup)).toContain("Choosing words to stress…");
      expect(tiles(markup)).toHaveLength(5);
      expect(tiles(markup).every((b) => /disabled=""/.test(b))).toBe(true);
      expect(finishAgain(markup)).toBe("");
      expect(markup).not.toContain("<iframe");
    });
  });

  describe("transitions on the reel's board (D739, board 3b)", () => {
    type Finish = NonNullable<ReelClip["finish"]>;
    const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, end: null, ...over });
    const made = (over: Partial<ReelClip> = {}) => failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1, ...over });
    const NAMES = ["Flash", "Light leak", "Zoom", "Whip", "Dip to dark"];
    const buttons = (markup: string) => markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? [];
    const section = (markup: string) => markup.slice(markup.indexOf('aria-label="Transition"'));
    const tiles = (markup: string) => buttons(section(markup)).filter((b) => NAMES.some((n) => text(b).trim().endsWith(n)));
    const pressed = (markup: string) => tiles(markup).map((b) => /aria-pressed="true"/.test(b));
    const CHANGED = "You changed the settings. The finished reel still has the last look.";
    // A reel finished before this part: its settings have no transitions (Review Focus 1).
    const before = (finish: Finish = fin({ madeWith: null })) => reel({ finishSettings: { captionStyle: "highlight" } as FinishSettings, clips: [made({ finish })] });
    beforeEach(() => { h.saveMutate.mockReset(); h.settingsProps = null; h.savePending = false; h.saveError = null; h.finishError = null; });

    it("five tiles under Caption style, with the board's line; a reel from before this part has the four defaults on and no Finish again", () => {
      const markup = render(before());
      expect(markup).toContain('aria-label="Transition"');
      expect(markup.indexOf('aria-label="Transition"')).toBeGreaterThan(markup.indexOf('aria-label="Caption style"'));
      expect(text(section(markup))).toContain("The ones the app may use. It decides where each one goes, from the script.");
      expect(tiles(markup).map((b) => NAMES.find((n) => text(b).trim().endsWith(n)))).toEqual(NAMES);
      expect(pressed(markup)).toEqual([true, true, true, false, true]);
      // Every tile is a Button that says whether it is on.
      expect(tiles(markup).every((b) => /aria-pressed="(true|false)"/.test(b) && /data-slot="button"/.test(b))).toBe(true);
      expect(text(markup)).not.toContain(CHANGED);
    });
    it("a press on Whip saves the whole settings with whip added, at once", () => {
      render(before());
      (h.settingsProps?.onToggleTransition as (k: string) => void)("whip");
      expect(h.saveMutate).toHaveBeenCalledTimes(1);
      expect(h.saveMutate.mock.calls[0][0]).toEqual({ reelId: reel().id, settings: { captionStyle: "highlight", transitions: ["flash", "leak", "zoom", "whip", "dip"] } });
    });
    it("a press on Flash saves it without flash; the last tile off saves none", () => {
      render(before());
      (h.settingsProps?.onToggleTransition as (k: string) => void)("flash");
      expect(h.saveMutate.mock.calls[0][0].settings).toEqual({ captionStyle: "highlight", transitions: ["leak", "zoom", "dip"] });
      render(reel({ finishSettings: { captionStyle: "slam", transitions: ["zoom"], endCard: "over", useName: false }, clips: [made({ finish: fin() })] }));
      (h.settingsProps?.onToggleTransition as (k: string) => void)("zoom");
      expect(h.saveMutate.mock.calls[1][0].settings).toEqual({ captionStyle: "slam", transitions: [], endCard: "over", useName: false });
    });
    it("a caption style pressed keeps the reel's own tiles", () => {
      render(reel({ finishSettings: { captionStyle: "highlight", transitions: ["whip"], endCard: "over", useName: false }, clips: [made({ finish: fin() })] }));
      (h.settingsProps?.onPick as (s: string) => void)("slam");
      expect(h.saveMutate.mock.calls[0][0].settings).toEqual({ captionStyle: "slam", transitions: ["whip"], endCard: "over", useName: false });
    });
    it("a tile turned on since the reel was finished offers Finish again; the tiles it was made with do not", () => {
      const more = render(reel({ finishSettings: { captionStyle: "highlight", transitions: ["flash", "leak", "zoom", "whip", "dip"], endCard: "over", useName: false }, clips: [made({ finish: fin() })] }));
      expect(text(more)).toContain(CHANGED);
      expect(text(more)).toContain("Finish again");
      const same = render(reel({ finishSettings: { captionStyle: "highlight", transitions: ["dip", "zoom", "leak", "flash"], endCard: "over", useName: false }, clips: [made({ finish: fin() })] }));
      expect(text(same)).not.toContain(CHANGED);
    });
    it("the tiles are off while the reel is finished again, and for someone who may not make things", () => {
      expect(tiles(render(before(fin({ status: "working", url: null }))))).toHaveLength(5);
      expect(tiles(render(before(fin({ status: "working", url: null })))).every((b) => /disabled=""/.test(b))).toBe(true);
      expect(tiles(render(before(), avatars, false)).every((b) => /disabled=""/.test(b))).toBe(true);
    });
  });

  describe("the line under the clip about its transitions (D739)", () => {
    type Finish = NonNullable<ReelClip["finish"]>;
    const KEPT = "In this reel: a flash on the first cut.";
    const fin = (over: Partial<Finish> = {}): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [{ key: "transitions", text: KEPT }], madeWith: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }, end: null, ...over });
    const note = (finish: Finish, transitionsLine?: string | null, settings: FinishSettings = { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false }) => {
      const view = clipView(reel({ finishSettings: settings, clips: [failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1, finish })] }), null);
      return text(renderToStaticMarkup(<TooltipProvider><ClipFinishNote view={view} mayGenerate retrying={false} retryError={null} onRetry={() => {}} onAgain={() => {}} transitionsLine={transitionsLine} /></TooltipProvider>));
    };
    it("says the kept note under a finished reel", () => {
      expect(note(fin())).toContain(KEPT);
    });
    it("says the line for the tiles tried in its place, when one is given", () => {
      const tried = transitionsNote(["whip", null], "ok") as string;
      const said = note(fin(), tried, { captionStyle: "highlight", transitions: ["whip"], endCard: "over", useName: false });
      expect(said).toContain(tried);
      expect(said).not.toContain(KEPT);
      expect(said).toContain("Finish again");
    });
    it("a clip with no voice that has a file says its no-voice note", () => {
      const NO_VOICE = "This clip has no voice, so there are no captions.";
      const said = note(fin({ notes: [{ key: "no-voice", text: NO_VOICE }, { key: "transitions", text: KEPT }] }));
      expect(said).toContain(NO_VOICE);
      expect(said).toContain(KEPT);
    });
    it("a clip with no voice and no file, with a line about its cuts, says it has no voice once", () => {
      const NO_VOICE = "This clip has no voice, so there are no captions.";
      const PLAIN_CUTS = "In this reel: plain cuts only.";
      const said = note(fin({ url: null, noVoice: true, notes: [{ key: "transitions", text: PLAIN_CUTS }, { key: "no-voice", text: NO_VOICE }] }));
      expect(said.split(NO_VOICE)).toHaveLength(2);
      expect(said).toContain(PLAIN_CUTS);
      // A clip finished with no voice before any line was kept still says it, once.
      expect(note(fin({ url: null, noVoice: true, notes: [] })).split(NO_VOICE)).toHaveLength(2);
    });
    it("every tile off hides the kept line; a line left out keeps it", () => {
      expect(note(fin(), null)).not.toContain(KEPT);
      expect(note(fin(), undefined)).toContain(KEPT);
    });
    describe("the line for the tiles tried", () => {
      const WORDS = [{ text: "Meet", start: 0, end: 0.3 }, { text: "DermDoc.", start: 0.4, end: 0.6 }, { text: "Try", start: 1.2, end: 1.4 }, { text: "it.", start: 1.5, end: 1.7 }];
      const RANKED = { cuts: [0.9], shots: 2, ranked: [["flash"]] as TransitionKind[][], order: [0] };
      it("a clip not yet ranked says nothing in place of the kept line: the next finish may add transitions", () => {
        expect(triedTransitionsLine(null, DEFAULT_TRANSITIONS, WORDS)).toBeUndefined();
        expect(triedTransitionsLine({ ...RANKED, ranked: null, order: [] }, DEFAULT_TRANSITIONS, WORDS)).toBeUndefined();
      });
      it("a ranked clip says its line; with every tile off there is none", () => {
        expect(triedTransitionsLine(RANKED, DEFAULT_TRANSITIONS, WORDS)).toBe(transitionsNote(["flash"], "ok"));
        expect(triedTransitionsLine(RANKED, [], WORDS)).toBeNull();
      });
    });
  });
});

describe("what a clip was sent, on the board (D735)", () => {
  const sent = { prompt: "0-4s: She opens the box.", pictures: ["https://x/p1.jpg"], avatarAt: null, writer: null, sheetAt: null, sheetMiss: null };
  const ready = (over: Partial<ReelClip> = {}) => failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/c.mp4", version: 1, sent, ...over });

  it("a ready clip has its prompt in the three dots, not as a button under the video", () => {
    const html = render(reel({ clips: [ready()] }));
    expect(html).toContain(MORE);
    expect(html).not.toContain(">Prompt<");
  });
  it("a clip with nothing kept, and nothing else to open, has no three dots", () => {
    expect(render(reel({ clips: [ready({ sent: null, resolution: null })] }))).not.toContain(MORE);
  });
  it("a failed clip offers what it was sent beside why it failed, and the version on screen keeps its own", () => {
    const html = render(reel({ clips: [ready(), failed({ sent })] }));
    expect(html).toContain("See what was sent");
    expect(html).toContain(MORE);
    expect(html).toMatch(/role="alert"[^>]*>x</);
  });
  it("a failed clip with nothing kept offers nothing", () => {
    expect(render(reel({ clips: [failed({})] }))).not.toContain("See what was sent");
  });
  it("a clip being made has neither", () => {
    const html = render(reel({ clips: [ready(), failed({ status: "making", error: null, sent })] }));
    expect(html).not.toContain(MORE);
    expect(html).not.toContain("See what was sent");
  });
});

describe("the clip's resolution (D737)", () => {
  const trigger = (markup: string) => (markup.match(/<button\b[^>]*>/g) ?? []).find((b) => b.includes('aria-label="Resolution:')) ?? "";
  it("a new reel is set to 1080p, under Shape, with the model's other resolutions behind the arrow", () => {
    const markup = render(reel());
    expect(text(markup)).toMatch(/Shape .*Resolution 1080p/);
    expect(trigger(markup)).toContain('aria-label="Resolution: 1080p. Choose another"');
  });
  it("starts from the resolution the newest clip was made at", () => {
    const markup = render(reel({ clips: [failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1, resolution: "720p" })] }));
    expect(trigger(markup)).toContain('aria-label="Resolution: 720p. Choose another"');
  });
  it("a model that does not make 1080p shows its own, and one resolution has no arrow", () => {
    const markup = render(reel({ clips: [failed({ id: "v1", status: "ready", error: null, videoUrl: "https://x/v1.mp4", version: 1, modelId: "alibaba:happy-wan-prime" })] }));
    expect(text(markup)).toMatch(/Resolution 720p/);
    expect(trigger(markup)).toBe("");
  });
});

// D744 — while a clip is made the board says what is happening, under the frame.
describe("the lines under a clip being made (D744)", () => {
  const making = (steps: ReelClip["steps"]) => failed({ status: "making", error: null, steps });
  it("a Seedance clip says its prompt is being written, then that the clip is being made", () => {
    expect(text(render(reel({ clips: [making([{ key: "prompt", result: null }])] })))).toContain("Writing the prompt…");
    const later = text(render(reel({ clips: [making([{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }])] })));
    expect(later).toContain("Prompt written · In Seedance's own form");
    expect(later).toContain("Making the clip…");
  });
  it("a clip that keeps no steps says only that it is being made", () => {
    const markup = text(render(reel({ clips: [making([])] })));
    expect(markup).toContain("Making the clip…");
    expect(markup).not.toContain("Writing the prompt…");
  });
  it("a ready clip and a failed one show no such line", () => {
    expect(text(render(reel({ clips: [failed({})] })))).not.toContain("Making the clip…");
  });
});
