import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HAPPY_WAN_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import type { Avatar } from "@/lib/avatars/schema";
import { reel } from "@/lib/reels/__tests__/fixtures";
import type { Reel, ReelClip } from "@/lib/reels/schema";

vi.mock("@/hooks/queries/ai-models", () => ({ useAiCatalog: () => ({ isPending: false, data: undefined }) }));
vi.mock("@/hooks/queries/reels", () => {
  const mutation = () => ({ mutate: vi.fn(), isPending: false });
  const limits = { min: 4, max: 20 };
  const shapes = ["9:16", "16:9"];
  return {
    useMakeClip: mutation, useCreateReelAvatar: mutation, useFinishAction: () => ({ mutate: vi.fn(), isPending: false, error: null }), useClipCredits: () => 90, useAvatarCredits: () => 6,
    useClipModels: () => [
      { id: "seedance:seedance-2-5", label: "Seedance 2.5", limits, shapes },
      { id: "alibaba:happy-wan", label: "HappyWan", limits, shapes },
      { id: "alibaba:happy-wan-prime", label: "HappyWan Prime", limits, shapes },
    ],
  };
});
vi.mock("@/hooks/queries/products", () => ({ useUploadProductPicture: () => ({ mutate: vi.fn(), isPending: false }) }));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ClipFinishNote } from "../clip-finish-note";
import { MakeItRow } from "../make-it-row";
import { clipView } from "../use-clip-view";

const failed = (over: Partial<ReelClip>): ReelClip => ({
  id: "run-1", status: "failed", error: "x", modelId: SEEDANCE_MODEL_ID, shape: "9:16", seconds: 18, videoUrl: null,
  avatar: null, skipped: [], version: null, finish: null, createdAt: "2026-12-22T10:00:00.000Z", ...over,
});
const brand = (id: string, name: string, modelId: string): Avatar => ({
  id, name, front: { url: `https://x/${id}.png`, source: { kind: "generated", modelId }, width: null, height: null, sizeBytes: 1 }, archivedAt: null,
} as unknown as Avatar);
const avatars = [brand("a1", "Priya", SEEDANCE_FACE_MODEL_ID), brand("a2", "Anita", "openai:gpt-image-1")];
const render = (r: Reel, list: Avatar[] = avatars) =>
  renderToStaticMarkup(<TooltipProvider><MakeItRow reel={r} clientId="c1" batchId="b1" avatars={list} mayGenerate /></TooltipProvider>);
const text = (markup: string) => markup.replace(/<[^>]*>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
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
    expect(text(made)).toContain("Version 2 of 2");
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
  it("links the concept's own clip under the reel's, to compare them; no link when the concept has none", () => {
    const markup = render(reel({ conceptClipUrl: "https://x/concept.mp4" }));
    expect(markup).toMatch(/<a[^>]*href="https:\/\/x\/concept\.mp4"[^>]*target="_blank"[^>]*>Watch the original concept/);
    expect(text(render(reel()))).not.toContain("Watch the original concept");
  });
  describe("the finished reel in the Clip box", () => {
    type Finish = NonNullable<ReelClip["finish"]>;
    const fin = (over: Partial<Finish>): Finish => ({ status: "done", url: "https://x/v1-finished.mp4", steps: [], error: null, noVoice: false, faults: [], notes: [], ...over });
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
    it("a finished reel plays the finished file, with a link to the clip as it was made", () => {
      const markup = render(reel({ clips: [made({ finish: fin({}) })] }));
      expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/);
      expect(text(markup)).toContain("Watch the clip as it was made");
      expect(text(markup)).not.toContain("Watch the finished reel");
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
    describe("what the check found (D732)", () => {
      const UM = { key: "not-in-script" as const, text: 'The captions say "um" and "honestly", which are not in the script.' };
      const takeOut = (markup: string) => (markup.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []).find((b) => text(b).includes("Take them out of the captions")) ?? "";

      it("says which caption words are not in the script, and offers to take them out, under the finished reel", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ faults: [UM] }) })] }));
        expect(markup).toMatch(/<video[^>]*src="https:\/\/x\/v1-finished\.mp4"/); // the reel is finished all the same
        expect(text(markup)).toContain('The captions say "um" and "honestly", which are not in the script.');
        expect(takeOut(markup)).not.toBe("");
        expect(takeOut(markup)).not.toContain('disabled=""');
        expect(text(markup)).toContain("Watch the clip as it was made");
      });
      const note = (r: Reel, viewedId: string | null, over: { mayGenerate?: boolean; error?: string | null } = {}) => renderToStaticMarkup(
        <TooltipProvider>
          <ClipFinishNote view={clipView(r, viewedId)} asMade={false} onAsMade={() => {}} mayGenerate={over.mayGenerate ?? true}
            retrying={false} retryError={over.error ?? null} onRetry={() => {}} onTakeOut={() => {}} />
        </TooltipProvider>);
      it("someone who may not make things sees the words, and cannot press", () => {
        const markup = note(reel({ clips: [made({ finish: fin({ faults: [UM] }) })] }), null, { mayGenerate: false });
        expect(text(markup)).toContain("which are not in the script.");
        expect(takeOut(markup)).toMatch(/disabled=""|aria-disabled="true"/);
      });
      it("an older version offers nothing: only the newest clip is finished again", () => {
        const older = made({ id: "v1", version: 1, finish: fin({ faults: [UM] }) });
        const newer = made({ id: "v2", version: 2, videoUrl: "https://x/v2.mp4", finish: fin({ url: "https://x/v2-finished.mp4" }) });
        const markup = note(reel({ clips: [older, newer] }), "v1");
        expect(text(markup)).toContain("which are not in the script.");
        expect(takeOut(markup)).toBe("");
      });
      it("says why the press did not start, where the button is", () => {
        const markup = note(reel({ clips: [made({ finish: fin({ faults: [UM] }) })] }), null, { error: "This reel is still being finished." });
        expect(markup).toMatch(/role="alert"[^>]*>This reel is still being finished\./);
      });
      it("once they are taken out, says so, with no button", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ notes: [{ key: "taken-out", text: '"um" and "honestly" were taken out of the captions.' }] }) })] }));
        expect(text(markup)).toContain('"um" and "honestly" were taken out of the captions.');
        expect(takeOut(markup)).toBe("");
      });
      it("a note is only said", () => {
        const markup = render(reel({ clips: [made({ finish: fin({ notes: [{ key: "too-brief", text: "One caption is on screen too briefly to read." }] }) })] }));
        expect(text(markup)).toContain("One caption is on screen too briefly to read.");
        expect(takeOut(markup)).toBe("");
      });
      it("nothing found: nothing more is said", () => {
        const markup = render(reel({ clips: [made({ finish: fin({}) })] }));
        expect(text(markup)).not.toContain("not in the script");
        expect(takeOut(markup)).toBe("");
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
});
