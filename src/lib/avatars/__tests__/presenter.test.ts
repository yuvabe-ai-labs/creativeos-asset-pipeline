import { describe, it, expect } from "vitest";
import {
  matchingVoiceReference, namedVoiceSampleKey, presenterInShot, presenterUpstreamRow,
  avatarAutoVoiceMissing, presenterDefaultVoiceId, presenterVideoNotes, seedanceVoiceText, seedingScriptId,
  presenterUpstreamRows, unavailableModelsFor, withAvatarAsSpeaker, seededShots,
} from "../presenter";
import { GEMINI_OMNI_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";
import { makeAvatar, makeImage, GENERATED } from "./fixtures";
import { seededModelCatalog } from "@/lib/ai-models/test-catalog";
import { videoModelsFrom } from "@/lib/ai-models/model-lists";
import type { AvatarVoice, AvatarVoiceSample } from "../schema";

const NAMED: AvatarVoice = {
  mode: "named", voiceId: "v1", name: "Surabhi",
  labels: { gender: "female", language: "Hindi", accent: "Indian", description: "warm" }, previewUrl: null,
};
const narrator = { text: "Stay hydrated.", speaker: "narrator", delivery: "", language: "en" };
const riya = { text: "Hi, I'm Riya.", speaker: "Riya", delivery: "", language: "en" };
const shot = (lines: object[]) => ({
  nodeId: "shot-1", type: "shot",
  data: { seededFrom: { scriptNodeId: "script-1" }, script: { visual_script: { shots: [{ voiceover: lines }] } } },
});

describe("seedingScriptId", () => {
  it("is the script that created the upstream Shot or Multishot", () => {
    expect(seedingScriptId([{ nodeId: "f", type: "file", data: {} }, shot([])])).toBe("script-1");
    expect(seedingScriptId([{ nodeId: "m", type: "multishot", data: { seededFrom: { scriptNodeId: "s2" } } }])).toBe("s2");
  });
  it("is null with no seeded upstream", () => {
    expect(seedingScriptId([{ nodeId: "f", type: "file", data: {} }])).toBeNull();
    expect(seedingScriptId([{ nodeId: "s", type: "shot", data: {} }])).toBeNull();
  });
});

// D438 — a connected avatar is in its shots by default, narration or not; off only when switched.
describe("presenterInShot", () => {
  it("is on by default", () => {
    expect(presenterInShot(undefined)).toBe(true);
  });
  it("the operator's choice wins either way", () => {
    expect(presenterInShot({ inShot: false })).toBe(false);
    expect(presenterInShot({ inShot: true })).toBe(true);
  });
});

describe("presenterUpstreamRow", () => {
  it("is a virtual image input under the Avatar node's own id, titled as the presenter", () => {
    const avatar = makeAvatar({ name: "Riya" });
    expect(presenterUpstreamRow("avatar-node-1", avatar)).toEqual({
      nodeId: "avatar-node-1",
      type: "file",
      data: {
        presenter: true,
        title: "Riya",
        fileKind: "image",
        fileUrl: avatar.front!.url,
        processedOutput: "Riya, the person on camera when a shot shows someone. Take only their face, hair, build and clothing from this image, never its plain background, lighting or framing.",
      },
      activeOutput: null,
      versionId: null,
    });
  });
  it("is nothing without a front image", () => {
    expect(presenterUpstreamRow("n", makeAvatar({ front: null }))).toBeNull();
  });
});

describe("matchingVoiceReference", () => {
  const sample = (sourceKey: string): AvatarVoiceSample => ({ url: "https://x/s.mp3", durationSeconds: 5, sourceKey });
  it("a named voice uses the sample made for that voice only", () => {
    expect(matchingVoiceReference(makeAvatar({ voice: NAMED, voiceSample: sample(namedVoiceSampleKey("v1")) }))?.sourceKey).toBe("elevenlabs:v1");
    expect(matchingVoiceReference(makeAvatar({ voice: NAMED, voiceSample: sample(namedVoiceSampleKey("v2")) }))).toBeNull();
    expect(matchingVoiceReference(makeAvatar({ voice: NAMED, voiceSample: sample("gen-1") }))).toBeNull();
  });
  it("the engine's own voice uses the sample from its preview", () => {
    const avatar = makeAvatar({ personType: "generic", front: makeImage(GENERATED), voice: { mode: "native" }, voiceSample: sample("gen-1") });
    expect(matchingVoiceReference(avatar)?.sourceKey).toBe("gen-1");
    expect(matchingVoiceReference({ ...avatar, voiceSample: sample("elevenlabs:v1") })).toBeNull();
  });
  it("no voice, no reference", () => {
    expect(matchingVoiceReference(makeAvatar({ voice: null, voiceSample: sample("gen-1") }))).toBeNull();
  });
});

describe("seedanceVoiceText", () => {
  it("binds the audio by position, limits it to timbre, and says the voice in words", () => {
    const text = seedanceVoiceText(NAMED);
    expect(text).toContain("@Audio 1");
    expect(text).toMatch(/voice timbre/i);
    expect(text).toMatch(/not its music or sound effects/i);
    expect(text).toMatch(/female/);
    expect(text).toMatch(/Hindi/);
  });
  it("turns ElevenLabs' raw labels into words", () => {
    const raw: AvatarVoice = {
      ...NAMED, labels: { gender: "female", age: "middle_aged", language: "en", accent: "indian" },
    };
    expect(seedanceVoiceText(raw)).toMatch(/The voice: female, middle-aged, English, Indian accent\.$/);
  });
  it("describes the engine's own voice plainly", () => {
    expect(seedanceVoiceText({ mode: "native" })).toMatch(/the presenter's own voice/);
  });
});

describe("unavailableModelsFor", () => {
  const videos = videoModelsFrom(seededModelCatalog());
  it("a real person's photo rules out Seedance and Veo, each with its reason", () => {
    const out = unavailableModelsFor(videos, makeAvatar());
    expect(out[SEEDANCE_MODEL_ID]).toMatch(/refuses a real person's face/);
    expect(out["veo:veo-3.1-fast"]).toMatch(/may refuse a real person's face/);
    expect(out[GEMINI_OMNI_MODEL_ID]).toBeUndefined();
    expect(out["kling:kling-3-0"]).toBeUndefined();
  });
  it("a Seedream face rules out nothing", () => {
    expect(unavailableModelsFor(videos, makeAvatar({ personType: "generic", front: makeImage(GENERATED) }))).toEqual({});
  });
  it("another generated face rules out Seedance only, saying which model it needs", () => {
    const other = GENERATED.kind === "generated" ? { ...GENERATED, modelId: "gemini:gemini-3-pro-image" } : GENERATED;
    const out = unavailableModelsFor(videos, makeAvatar({ personType: "generic", front: makeImage(other) }));
    expect(Object.keys(out)).toEqual([SEEDANCE_MODEL_ID]);
    expect(out[SEEDANCE_MODEL_ID]).toMatch(/Seedream 5\.0 Lite/);
  });
  it("rules out models from the catalog's list, including one only the catalog has", () => {
    const c = seededModelCatalog();
    const seedance = c.models.find((m) => m.id === "seedance:seedance-2-5")!;
    const extra = { ...seedance, id: "seedance:seedance-9", label: "Seedance 9", sortOrder: 999 };
    const list = videoModelsFrom({ ...c, models: [...c.models, extra] });
    expect(Object.keys(unavailableModelsFor(list, makeAvatar()))).toContain("seedance:seedance-9");
  });
});

describe("presenterVideoNotes", () => {
  const native = { mode: "native" as const };
  const sample = { url: "u", durationSeconds: 5, sourceKey: "gen-1" };
  it("on Seedance with a still as first frame, says the face is left out", () => {
    const notes = presenterVideoNotes({ avatar: makeAvatar(), provider: "seedance", hasStartFrame: true });
    expect(notes).toEqual([expect.stringMatching(/first frame/)]);
  });
  it("on Seedance, says when the engine's own voice has no reference", () => {
    expect(presenterVideoNotes({ avatar: makeAvatar({ voice: native }), provider: "seedance", hasStartFrame: false }))
      .toEqual([expect.stringMatching(/voice isn't kept yet/)]);
    expect(presenterVideoNotes({ avatar: makeAvatar({ voice: native, voiceSample: sample }), provider: "seedance", hasStartFrame: false }))
      .toEqual([]);
  });
  it("elsewhere, says only Seedance keeps the engine's own voice", () => {
    expect(presenterVideoNotes({ avatar: makeAvatar({ voice: native }), provider: "kling", hasStartFrame: true }))
      .toEqual(["Only Seedance keeps this avatar's voice the same across clips."]);
    expect(presenterVideoNotes({ avatar: makeAvatar(), provider: "kling", hasStartFrame: false })).toEqual([]);
  });
});

describe("presenterDefaultVoiceId", () => {
  const auto = { mode: "native" as const, autoVoice: { voiceId: "auto1", sourceKey: "g1" } };
  it("is the named voice, or the auto voice kept for a voice chosen for the avatar", () => {
    expect(presenterDefaultVoiceId(makeAvatar({ voice: { mode: "named", voiceId: "v1", name: "S", labels: {}, previewUrl: null } }))).toBe("v1");
    expect(presenterDefaultVoiceId(makeAvatar({ voice: auto }))).toBe("auto1");
    expect(presenterDefaultVoiceId(makeAvatar({ voice: { mode: "native" } }))).toBeNull();
    expect(presenterDefaultVoiceId(makeAvatar({ voice: null }))).toBeNull();
  });
  it("drops the 'only Seedance keeps it' note once there is an auto voice", () => {
    expect(presenterVideoNotes({ avatar: makeAvatar({ voice: auto }), provider: "kling", hasStartFrame: false })).toEqual([]);
  });
});

describe("avatarAutoVoiceMissing", () => {
  const sample = { url: "u", durationSeconds: 5, sourceKey: "g2" };
  it("is true when the kept sample is newer than the auto voice", () => {
    expect(avatarAutoVoiceMissing({ voice: { mode: "native", autoVoice: { voiceId: "a", sourceKey: "g1" } }, voiceSample: sample })).toBe(true);
    expect(avatarAutoVoiceMissing({ voice: { mode: "native" }, voiceSample: sample })).toBe(true);
  });
  it("is false when they match, with no sample, or for a named voice", () => {
    expect(avatarAutoVoiceMissing({ voice: { mode: "native", autoVoice: { voiceId: "a", sourceKey: "g2" } }, voiceSample: sample })).toBe(false);
    expect(avatarAutoVoiceMissing({ voice: { mode: "native" }, voiceSample: null })).toBe(false);
    expect(avatarAutoVoiceMissing({ voice: { mode: "named", voiceId: "v", name: "S", labels: {}, previewUrl: null }, voiceSample: sample })).toBe(false);
  });
});

describe("withAvatarAsSpeaker", () => {
  const creator = (text: string) => ({ text, speaker: "creator", delivery: "", language: "English" });
  const multishot = (cuts: object[], sequenceVoiceover: object[] = []) => ({
    nodeId: "ms-1", type: "multishot", activeOutput: null, versionId: null,
    data: { seededFrom: { scriptNodeId: "script-1" }, cuts, sequenceVoiceover },
  });

  it("gives the script's one on-camera speaker the avatar's name, so the words and the face agree", () => {
    const [row] = withAvatarAsSpeaker([multishot([
      { id: "c1", voiceover: [creator("Jackfruit365 is easy.")] },
      { id: "c2", voiceover: [creator("I add it to batter."), narrator] },
    ])], "Razel");
    const cuts = row.data.cuts as { voiceover: { speaker: string }[] }[];
    expect(cuts.flatMap((c) => c.voiceover.map((l) => l.speaker))).toEqual(["Razel", "Razel", "narrator"]);
  });

  // D477 — a speaker picked in the Multishot's list is the operator's word: "hi" stayed "hi".
  it("never renames a speaker picked by hand, and does not count it", () => {
    const [row] = withAvatarAsSpeaker([multishot([], [{ ...creator("Welcome to this grand hall"), speaker: "hi", picked: true }])], "Razel");
    expect((row.data.sequenceVoiceover as { speaker: string }[])[0].speaker).toBe("hi");
    const [mixed] = withAvatarAsSpeaker([multishot([], [{ ...creator("One."), speaker: "friend", picked: true }, creator("Two.")])], "Razel");
    expect((mixed.data.sequenceVoiceover as { speaker: string }[]).map((l) => l.speaker)).toEqual(["friend", "Razel"]);
  });

  it("renames a Shot's lines too", () => {
    const [row] = withAvatarAsSpeaker([shot([{ ...riya, speaker: "host" }])], "Razel");
    const script = row.data.script as { visual_script: { shots: { voiceover: { speaker: string }[] }[] } };
    expect(script.visual_script.shots[0].voiceover[0].speaker).toBe("Razel");
  });

  it("leaves a script with two on-camera speakers alone — which one is the avatar is not known", () => {
    const rows = [multishot([{ id: "c1", voiceover: [creator("One."), { ...creator("Two."), speaker: "friend" }] }])];
    expect(withAvatarAsSpeaker(rows, "Razel")).toBe(rows);
  });

  it("leaves narration-only rows, other rows and an unnamed avatar alone", () => {
    const rows = [multishot([{ id: "c1", voiceover: [narrator] }]), { nodeId: "f", type: "file", data: {}, activeOutput: null, versionId: null }];
    expect(withAvatarAsSpeaker(rows, "Razel")).toBe(rows);
    const named = [multishot([{ id: "c1", voiceover: [creator("One.")] }])];
    expect(withAvatarAsSpeaker(named, "  ")).toBe(named);
  });
});

describe("presenterUpstreamRows (D308)", () => {
  it("is the front, then the profile sheet under its own virtual id", () => {
    const avatar = makeAvatar({ name: "Riya" });
    const rows = presenterUpstreamRows("avatar-node-1", avatar);
    expect(rows.map((r) => r.nodeId)).toEqual(["avatar-node-1", "avatar-node-1:sheet"]);
    expect(rows[1].data).toMatchObject({ presenter: "sheet", title: "Riya", fileKind: "image", fileUrl: avatar.sheet!.url });
    expect(rows[1].data.processedOutput).toMatch(/Riya's profile sheet/);
    expect(rows[1].data.processedOutput).toMatch(/never its plain background/);
  });

  it("leaves the sheet out when there is none, or it is out of date", () => {
    expect(presenterUpstreamRows("n", makeAvatar({ sheet: null }))).toHaveLength(1);
    expect(presenterUpstreamRows("n", makeAvatar({ sheetStale: true }))).toHaveLength(1);
  });

  it("is nothing without a front image", () => {
    expect(presenterUpstreamRows("n", makeAvatar({ front: null }))).toEqual([]);
  });
});

describe("seededShots (D686)", () => {
  it("reads a Multishot's script, shot indexes and cut count", () => {
    expect(seededShots([{ nodeId: "m", type: "multishot", data: { seededFrom: { scriptNodeId: "s", shotIndexes: [4, 5] }, cuts: [{}, {}, {}] } }]))
      .toEqual({ scriptNodeId: "s", shotIndexes: [4, 5], positions: 3 });
  });
  it("reads a Shot's shot indexes as its positions", () => {
    expect(seededShots([{ nodeId: "x", type: "shot", data: { seededFrom: { scriptNodeId: "s", shotIndexes: [2, 3] } } }]))
      .toEqual({ scriptNodeId: "s", shotIndexes: [2, 3], positions: 2 });
  });
  it("is null when nothing was seeded from a script", () => {
    expect(seededShots([{ nodeId: "f", type: "file", data: {} }])).toBeNull();
  });
});
