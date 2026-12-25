import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({
  getReelForRun: vi.fn(), createDraftAvatar: vi.fn(), getAvatar: vi.fn(), updateAvatar: vi.fn(), archiveAvatar: vi.fn(), runAvatarGeneration: vi.fn(),
}));
vi.mock("@/lib/db/reels", () => ({ getReelForRun: m.getReelForRun }));
vi.mock("@/lib/db/avatars", () => ({ createDraftAvatar: m.createDraftAvatar, getAvatar: m.getAvatar, updateAvatar: m.updateAvatar, archiveAvatar: m.archiveAvatar }));
vi.mock("@/lib/avatars/generate", () => ({ runAvatarGeneration: m.runAvatarGeneration }));

import { AVATAR_FRAMING_CLAUSE, AVATAR_FRONT_ASPECT, SEEDANCE_FACE_MODEL_ID } from "@/lib/avatars/constants";
import { makeAvatar } from "@/lib/avatars/__tests__/fixtures";
import { reel } from "../../__tests__/fixtures";
import { CreditLimitError } from "@/lib/db/credit-transactions";
import { AVATAR_FAILED, AVATAR_NOT_SET, createReelAvatar, reelAvatarName } from "../avatar";
import { descriptionOfReelAvatarPrompt, reelAvatarPrompt, reelAvatarPromptFor, reelPersonDescription } from "../avatar-description";
import { ClipRefused } from "../refused";

const REEL = "55555555-5555-4555-8555-555555555555";
const who = (value: string) => [{ key: "who", name: "Who", value }];
const args = { orgId: "org-1", clientId: "client-1", reelId: REEL, userId: "u1", userEmail: "a@b.c" };
const IMAGE_URL = "https://storage.googleapis.com/b/clients/client-1/avatars/a9/front/x.png";
const generation = {
  id: "g1", status: "succeeded", output_snapshot: IMAGE_URL, model_used: SEEDANCE_FACE_MODEL_ID, created_at: "2026-12-22T00:00:00Z",
  inputs_snapshot: { slot: "front", prompt: "p", referenceUrls: [] }, meta: { width: 10, height: 20, sizeBytes: 5 },
};

beforeEach(() => {
  vi.clearAllMocks();
  m.getReelForRun.mockResolvedValue({ reel: reel({ id: REEL, clientId: "client-1", angle: who("A busy mother of two") }), orgId: "org-1", pictures: [], createdBy: "u0" });
  m.createDraftAvatar.mockResolvedValue(makeAvatar({ id: "a9", clientId: "client-1", front: null, status: "draft", personType: null }));
  m.runAvatarGeneration.mockResolvedValue({ generation, creditsCharged: 3 });
  m.updateAvatar.mockImplementation(async (_c: string, _id: string, patch: object) => makeAvatar({ id: "a9", ...patch }));
  m.archiveAvatar.mockResolvedValue(true);
});

describe("reelAvatarName", () => {
  it("is the who answer, cut to 60 characters", () => {
    expect(reelAvatarName({ title: "T", angle: who("A busy mother") })).toBe("A busy mother");
    expect(reelAvatarName({ title: "T", angle: who("x".repeat(80)) })).toHaveLength(60);
  });
  it("falls back to the title", () => {
    expect(reelAvatarName({ title: "Night shift", angle: [] })).toBe("Night shift");
    expect(reelAvatarName({ title: "Night shift", angle: who("  ") })).toBe("Night shift");
  });
});

describe("reelAvatarPrompt", () => {
  const shot = (happens: string, movement: string) => ({ text: { happens, movement } }) as never;

  it("holds the who answer and the framing clause", () => {
    const p = reelAvatarPrompt({ angle: who("A busy mother"), place: "a kitchen", shots: [] });
    expect(p).toContain("A busy mother");
    expect(p).toContain(AVATAR_FRAMING_CLAUSE);
  });

  it("always asks for a dressed person, whatever the who answer says", () => {
    const p = reelAvatarPrompt({ angle: who("People with dry skin"), place: "a bathroom", shots: [] });
    expect(p).toContain("Fully dressed");
    expect(p).toContain("shoulders, chest and stomach covered");
    // Indian unless the reel says otherwise; stated in the words, so the person can change it in the box.
    expect(p).toContain("The person is Indian, unless what follows names another ethnicity.");
  });

  it("gives the shots as the source for who the person is, and says to draw none of them", () => {
    const p = reelAvatarPrompt({
      angle: who("People with dry skin"), place: "a bathroom",
      shots: [shot("She washes her face at the sink", "She smiles"), shot("She pats her face dry", "")],
    });
    expect(p).toContain("She washes her face at the sink. She smiles");
    expect(p).toContain("She pats her face dry");
    expect(p).toContain("draw none of it");
  });

  it("with no who answer, still describes a dressed person in the reel's place", () => {
    const p = reelAvatarPrompt({ angle: [], place: "a kitchen", shots: [] });
    expect(p).toContain("a kitchen");
    expect(p).toContain("Fully dressed");
  });
});

describe("descriptionOfReelAvatarPrompt", () => {
  it("gives back the description a reel avatar's prompt was built from", () => {
    const d = reelPersonDescription({ angle: who("People with dry skin"), place: "a bathroom", shots: [] });
    expect(descriptionOfReelAvatarPrompt(reelAvatarPromptFor(d))).toBe(d);
    expect(descriptionOfReelAvatarPrompt(reelAvatarPromptFor("People with dry skin"))).toBe("People with dry skin");
  });
  it("gives a prompt built another way whole", () => {
    expect(descriptionOfReelAvatarPrompt("A studio prompt.")).toBe("A studio prompt.");
  });
});

describe("createReelAvatar", () => {
  it("makes one draft, one billed picture owned by avatar and reel, and sets it as the front", async () => {
    const avatar = await createReelAvatar(args);
    expect(m.createDraftAvatar).toHaveBeenCalledTimes(1);
    expect(m.createDraftAvatar).toHaveBeenCalledWith({ clientId: "client-1", userId: "u1", name: "A busy mother of two" });
    expect(m.runAvatarGeneration).toHaveBeenCalledTimes(1);
    expect(m.runAvatarGeneration).toHaveBeenCalledWith(expect.objectContaining({
      avatarId: "a9", reelId: REEL, slot: "front", modelId: SEEDANCE_FACE_MODEL_ID, aspect: AVATAR_FRONT_ASPECT,
      referenceUrls: [], batchId: null, orgId: "org-1", clientId: "client-1",
    }));
    expect(avatar.front?.url).toBe(IMAGE_URL);
    expect(m.updateAvatar).toHaveBeenCalledWith("client-1", "a9", expect.objectContaining({
      front: expect.objectContaining({ url: IMAGE_URL }), personType: "generic", sheetStale: true,
    }));
    expect(m.archiveAvatar).not.toHaveBeenCalled();
  });
  it("archives the empty draft and says AVATAR_FAILED when the picture fails", async () => {
    m.runAvatarGeneration.mockRejectedValue(new Error("provider down"));
    await expect(createReelAvatar(args)).rejects.toThrow(AVATAR_FAILED);
    expect(m.archiveAvatar).toHaveBeenCalledWith("client-1", "a9");
  });
  it("rethrows the credit limit as it is, after archiving the draft", async () => {
    const limit = new CreditLimitError("You are out of credits.");
    m.runAvatarGeneration.mockRejectedValue(limit);
    await expect(createReelAvatar(args)).rejects.toBe(limit);
    expect(m.archiveAvatar).toHaveBeenCalledWith("client-1", "a9");
  });
  it("keeps the avatar and says it was charged when setting the front throws", async () => {
    m.updateAvatar.mockRejectedValue(new Error("db down"));
    await expect(createReelAvatar(args)).rejects.toThrow(AVATAR_NOT_SET);
    expect(m.archiveAvatar).not.toHaveBeenCalled();
  });
  it("keeps the avatar and says it was charged when setting the front finds no avatar", async () => {
    m.updateAvatar.mockResolvedValue(null);
    await expect(createReelAvatar(args)).rejects.toThrow(AVATAR_NOT_SET);
    expect(m.archiveAvatar).not.toHaveBeenCalled();
  });
  it("is a 404 for a reel that is not this brand's, and makes nothing", async () => {
    m.getReelForRun.mockResolvedValue({ reel: reel({ id: REEL, clientId: "other" }), orgId: "org-1", pictures: [], createdBy: null });
    const e = await createReelAvatar(args).then(() => null, (err: unknown) => err);
    expect(e).toBeInstanceOf(ClipRefused);
    expect((e as ClipRefused).status).toBe(404);
    expect(m.createDraftAvatar).not.toHaveBeenCalled();
  });
  it("sends the person's own description when one is given, else the reel's", async () => {
    await createReelAvatar({ ...args, description: "  A woman in her 30s, green jumper  " });
    expect(m.runAvatarGeneration.mock.calls[0][0].prompt).toBe(reelAvatarPromptFor("A woman in her 30s, green jumper"));
    await createReelAvatar({ ...args, description: "   " });
    const own = reel({ id: REEL, clientId: "client-1", angle: who("A busy mother of two") });
    expect(m.runAvatarGeneration.mock.calls[1][0].prompt).toBe(reelAvatarPrompt(own));
  });

  describe("create again", () => {
    const made = makeAvatar({ id: "a7", clientId: "client-1" });
    beforeEach(() => {
      m.getReelForRun.mockResolvedValue({ reel: reel({ id: REEL, clientId: "client-1", madeAvatarIds: ["a7"] }), orgId: "org-1", pictures: [], createdBy: "u0" });
      m.getAvatar.mockResolvedValue(made);
    });
    it("makes a new picture on the avatar this reel made, and no new avatar", async () => {
      await createReelAvatar({ ...args, avatarId: "a7" });
      expect(m.createDraftAvatar).not.toHaveBeenCalled();
      expect(m.runAvatarGeneration).toHaveBeenCalledWith(expect.objectContaining({ avatarId: "a7", reelId: REEL }));
      expect(m.updateAvatar).toHaveBeenCalledWith("client-1", "a7", expect.objectContaining({ front: expect.objectContaining({ url: IMAGE_URL }) }));
    });
    it("keeps the avatar, with the picture it had, when the new picture fails", async () => {
      m.runAvatarGeneration.mockRejectedValue(new Error("provider down"));
      await expect(createReelAvatar({ ...args, avatarId: "a7" })).rejects.toThrow(AVATAR_FAILED);
      expect(m.archiveAvatar).not.toHaveBeenCalled();
      expect(m.updateAvatar).not.toHaveBeenCalled();
    });
    it("refuses an avatar this reel did not make, without reading it or charging", async () => {
      const e = await createReelAvatar({ ...args, avatarId: "a-studio" }).then(() => null, (err: unknown) => err);
      expect(e).toBeInstanceOf(ClipRefused);
      expect((e as ClipRefused).status).toBe(404);
      expect(m.getAvatar).not.toHaveBeenCalled();
      expect(m.runAvatarGeneration).not.toHaveBeenCalled();
    });
    it("refuses an archived avatar", async () => {
      m.getAvatar.mockResolvedValue({ ...made, archivedAt: "2026-12-24T00:00:00Z" });
      await expect(createReelAvatar({ ...args, avatarId: "a7" })).rejects.toBeInstanceOf(ClipRefused);
      expect(m.runAvatarGeneration).not.toHaveBeenCalled();
    });
  });

  it("is a 404 for a reel that is not found", async () => {
    m.getReelForRun.mockResolvedValue(null);
    await expect(createReelAvatar(args)).rejects.toBeInstanceOf(ClipRefused);
    expect(m.createDraftAvatar).not.toHaveBeenCalled();
  });
});
