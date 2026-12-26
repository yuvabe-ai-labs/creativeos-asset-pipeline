import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ getReelForRun: vi.fn(), run: vi.fn() }));
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun }));
vi.mock("@/lib/image-gen/billed-run", () => ({ runBilledImageGeneration: m.run }));
vi.mock("@/lib/storage", () => ({ uploadReelPerson: vi.fn() }));

import { AVATAR_FRAMING_CLAUSE, AVATAR_FRONT_ASPECT, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { reel } from "../../__tests__/fixtures";
import { REEL_PERSON_SLOT } from "../../constants";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { AVATAR_FAILED, createReelAvatar } from "../avatar";
import { reelAvatarPrompt, reelAvatarPromptFor, reelPersonDescription } from "../avatar-description";
import { ClipRefused } from "../refused";

const REEL = "55555555-5555-4555-8555-555555555555";
const who = (value: string) => [{ key: "who", name: "Who", value }];
const args = { orgId: "org-1", clientId: "client-1", reelId: REEL, userId: "u1", userEmail: "a@b.c" };
const IMAGE_URL = "https://storage.googleapis.com/b/clients/client-1/reels/r/person/x.png";
const theReel = () => reel({ id: REEL, clientId: "client-1", angle: who("A busy mother of two") });

beforeEach(() => {
  vi.clearAllMocks();
  m.getReelForRun.mockResolvedValue({ reel: theReel(), orgId: "org-1", pictures: [], createdBy: "u0" });
  m.run.mockResolvedValue({ generation: { id: "g1", output_snapshot: IMAGE_URL }, creditsCharged: 3 });
});

describe("reelPersonDescription", () => {
  const shot = (happens: string, movement = "", speaker = "") => ({ text: { happens, movement, speaker } }) as never;

  it("describes a person the way the Avatars studio does, and nothing of what the reel is about", () => {
    const d = reelPersonDescription({
      angle: who("People with dry to normal, sensitive skin"),
      shots: [shot("Woman inspects dry, flaky patches on her cheek", "She rubs a thumb over a dry zone"), shot("The cleanser flows into her palm")],
    });
    expect(d).toBe("An Indian woman in her late twenties, with a friendly, natural look. Dark hair worn simply, minimal make-up. Healthy, clear skin. Wearing a plain everyday top with sleeves, in a soft neutral colour.");
    for (const word of ["dry", "sensitive", "cleanser", "reel", "flaky"]) expect(d).not.toContain(word);
  });

  it("is a man when the reel's words say so, and a person when they say neither", () => {
    expect(reelPersonDescription({ angle: who("Runners"), shots: [shot("He laces his shoes", "He stretches")] })).toContain("An Indian man in his late twenties");
    expect(reelPersonDescription({ angle: who("Runners"), shots: [shot("Hands lace the shoes")] })).toContain("An Indian person in their late twenties");
  });

  it("is Indian unless who the reel is for names another ethnicity", () => {
    expect(reelPersonDescription({ angle: who("Korean women in their 30s"), shots: [] })).toContain("A Korean woman in her 30s");
    expect(reelPersonDescription({ angle: [], shots: [] })).toContain("An Indian person");
  });

  it("takes the age from who the reel is for, when it names one", () => {
    expect(reelPersonDescription({ angle: who("Teen girls with oily skin"), shots: [] })).toContain("in her late teens");
    expect(reelPersonDescription({ angle: who("Men in their 40s"), shots: [] })).toContain("in his 40s");
  });
});

describe("reelAvatarPrompt", () => {
  it("is the description, then the dressed line, the style and the framing", () => {
    const reelOf = { angle: who("A busy mother"), shots: [] };
    const p = reelAvatarPrompt(reelOf);
    expect(p.startsWith(reelPersonDescription(reelOf))).toBe(true);
    expect(p).toContain("Fully dressed, shoulders, chest and stomach covered.");
    expect(p.endsWith(AVATAR_FRAMING_CLAUSE)).toBe(true);
  });

  it("says the dressed line after a person's own words too", () => {
    expect(reelAvatarPromptFor("A man in his 50s")).toContain("A man in his 50s Fully dressed, shoulders, chest and stomach covered.");
  });
});

describe("createReelAvatar", () => {
  it("makes one billed picture owned by the reel alone, marked as its person, and gives back the picture and its description", async () => {
    const person = await createReelAvatar(args);
    expect(m.run).toHaveBeenCalledTimes(1);
    const sent = m.run.mock.calls[0][0];
    // Owned by the reel only: it is not one of the brand's avatars, and nothing is added to Avatars.
    expect(sent.owner).toEqual({ reelId: REEL });
    expect(sent).toMatchObject({ orgId: "org-1", clientId: "client-1", userId: "u1", modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT, referenceUrls: [] });
    const description = reelPersonDescription(theReel());
    expect(sent.prompt).toBe(reelAvatarPromptFor(description));
    expect(sent.inputsSnapshot).toMatchObject({ slot: REEL_PERSON_SLOT, description });
    expect(person).toEqual({ url: IMAGE_URL, description });
  });

  it("sends the person's own description when one is given, and keeps it as the description", async () => {
    const person = await createReelAvatar({ ...args, description: "  A man in his 50s with grey hair  " });
    expect(m.run.mock.calls[0][0].prompt).toBe(reelAvatarPromptFor("A man in his 50s with grey hair"));
    expect(person.description).toBe("A man in his 50s with grey hair");
  });

  it("says AVATAR_FAILED when the picture fails: the billed run has already refunded", async () => {
    m.run.mockRejectedValue(new Error("provider down"));
    await expect(createReelAvatar(args)).rejects.toThrow(AVATAR_FAILED);
  });

  it("rethrows the credit limit as it is", async () => {
    const limit = new CreditLimitError("Not enough credits.");
    m.run.mockRejectedValue(limit);
    await expect(createReelAvatar(args)).rejects.toBe(limit);
  });

  it("is a 404 for a reel that is not found or not this brand's, and makes nothing", async () => {
    m.getReelForRun.mockResolvedValue(null);
    await expect(createReelAvatar(args)).rejects.toBeInstanceOf(ClipRefused);
    m.getReelForRun.mockResolvedValue({ reel: reel({ id: REEL, clientId: "client-2" }), orgId: "org-1", pictures: [], createdBy: "u0" });
    await expect(createReelAvatar(args)).rejects.toMatchObject({ status: 404 });
    expect(m.run).not.toHaveBeenCalled();
  });
});
