import { describe, it, expect } from "vitest";
import {
  MULTISHOT_MODELS,
  DEFAULT_MULTISHOT_MODEL,
  multishotCapabilityFor,
  checkLadder,
  multishotRestrictionReason,
  restrictionSentenceFor,
  describeCapability,
  bestFitMultishotModel,
  MultishotCapability,
  multishotPromptModels,
  multishotModelsSharingPlan,
} from "../multishot-models";
import { videoModelsFrom } from "@/lib/ai-models/model-lists";
import { seededModelCatalog } from "@/lib/ai-models/test-catalog";
import { GEMINI_OMNI_11_MODEL_ID, GEMINI_OMNI_12_MODEL_ID, GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID } from "@/lib/ai-models/model-ids";

// The 10s-window cases below are written against Omni 1.1, which is still selectable (D484).
const OMNI_11 = GEMINI_OMNI_11_MODEL_ID;

const cuts = (...secs: number[]) => secs.map((seconds, i) => ({ id: `c${i}`, text: "", seconds }));

describe("multishotCapabilityFor", () => {
  it("resolves each declared model", () => {
    expect(multishotCapabilityFor(GEMINI_OMNI_12_MODEL_ID).maxTotalSeconds).toBe(15);
    expect(multishotCapabilityFor(OMNI_11).maxTotalSeconds).toBe(10);
    expect(multishotCapabilityFor(KLING_OMNI_MODEL_ID).maxTotalSeconds).toBe(15);
  });

  // Absent = every Multishot node that existed before targetModel did. There is no migration, so
  // this fallback IS the migration.
  it("falls back to Omni for absent, null and unknown ids", () => {
    expect(multishotCapabilityFor(undefined).id).toBe(DEFAULT_MULTISHOT_MODEL);
    expect(multishotCapabilityFor(null).id).toBe(DEFAULT_MULTISHOT_MODEL);
    expect(multishotCapabilityFor("kling:deleted-model").id).toBe(DEFAULT_MULTISHOT_MODEL);
  });

  // A capability naming a model that cannot be generated is a dead end the operator only meets
  // at Generate. Nothing else in the codebase would catch it.
  it("every capability names a real video-gen model", () => {
    for (const cap of MULTISHOT_MODELS) {
      expect(videoModelsFrom(seededModelCatalog()).get(cap.id), `${cap.id} is not a video-gen model`).toBeDefined();
    }
  });

  it("declares Kling's hard limits", () => {
    const kling = multishotCapabilityFor(KLING_OMNI_MODEL_ID);
    expect(kling.maxCuts).toBe(6);
    expect(kling.maxCutChars).toBe(512);
    expect(kling.maxPromptChars).toBe(3072);
    expect(kling.shotFormat).toBe("triple");
    expect(kling.refTokenBase).toBe(1);
  });

  it("declares Omni's absent limits as null, not as a large number", () => {
    const omni = multishotCapabilityFor(GEMINI_OMNI_MODEL_ID);
    expect(omni.maxCuts).toBeNull();
    expect(omni.maxCutChars).toBeNull();
    expect(omni.maxPromptChars).toBeNull();
    expect(omni.shotFormat).toBe("timecode");
    expect(omni.refTokenBase).toBe(0);
  });

  it("declares Seedance's 4-30s window — the first floor that is not 3", () => {
    const sd = multishotCapabilityFor(SEEDANCE_MODEL_ID);
    expect(sd.minTotalSeconds).toBe(4);
    expect(sd.maxTotalSeconds).toBe(30);
    expect(sd.shotFormat).toBe("bare-timecode");
    expect(sd.refTokenDialect).toBe("seedance-image");
  });

  // Versions of one model family share a dialect (Omni 1.1 and 1.2); different families never do.
  it("gives every model family a distinct reference dialect", () => {
    const familyOf = (id: string) => id.split(":")[0];
    const byDialect = new Map<string, Set<string>>();
    for (const m of MULTISHOT_MODELS) {
      byDialect.set(m.refTokenDialect, (byDialect.get(m.refTokenDialect) ?? new Set()).add(familyOf(m.id)));
    }
    for (const families of byDialect.values()) expect(families.size).toBe(1);
    expect(byDialect.size).toBe(new Set(MULTISHOT_MODELS.map((m) => familyOf(m.id))).size);
  });
});

describe("checkLadder", () => {
  const omni = multishotCapabilityFor(OMNI_11);
  const kling = multishotCapabilityFor(KLING_OMNI_MODEL_ID);

  it("accepts a ladder inside the window", () => {
    expect(checkLadder(cuts(3, 3, 3), omni)).toEqual({ ok: true });
  });

  // The switch case from D237: the same ladder is legal on one model and not the other, and
  // switching must not silently rewrite it.
  it("accepts 14s on Kling and Omni 1.2 and refuses it on Omni 1.1", () => {
    expect(checkLadder(cuts(7, 7), multishotCapabilityFor(GEMINI_OMNI_12_MODEL_ID))).toEqual({ ok: true });
    expect(checkLadder(cuts(7, 7), kling)).toEqual({ ok: true });
    const refused = checkLadder(cuts(7, 7), omni);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.reason).toContain("10s");
  });

  it("refuses a ladder under the floor", () => {
    expect(checkLadder(cuts(1, 1), omni).ok).toBe(false);
  });

  it("refuses more cuts than the model allows, naming both numbers and the way out", () => {
    const refused = checkLadder(cuts(1, 1, 1, 1, 1, 1, 1), kling);
    expect(refused.ok).toBe(false);
    // Asserted as the WHOLE sentence, not toContain("7")/toContain("6") as before: this string
    // renders verbatim on the Multishot card, the Multishot focus view AND Video Gen's disabled
    // Generate, so its wording is a contract across three surfaces. It used to end "Regroup the
    // shots on the Script." — the only route before D279, and wrong once shots can be removed on
    // the node itself.
    if (!refused.ok) {
      expect(refused.reason).toBe(
        "7 shots · Kling 3.0 Omni allows 6. Remove a shot, or switch the model.",
      );
    }
  });

  it("does not cap cuts on a model that states no limit", () => {
    expect(checkLadder(cuts(1, 1, 1, 1, 1, 1, 1, 1, 1, 1), omni)).toEqual({ ok: true });
  });

  it("refuses a cut under the model's floor", () => {
    expect(checkLadder([{ seconds: 0 }, { seconds: 5 }], omni).ok).toBe(false);
  });

  it("refuses an empty ladder rather than calling it 0s", () => {
    expect(checkLadder([], omni).ok).toBe(false);
  });

  it("refuses a 3s ladder on Seedance that Omni accepts", () => {
    const cuts = [{ seconds: 3 }];
    expect(checkLadder(cuts, multishotCapabilityFor(GEMINI_OMNI_MODEL_ID))).toEqual({ ok: true });
    expect(checkLadder(cuts, multishotCapabilityFor(SEEDANCE_MODEL_ID)).ok).toBe(false);
  });

  it("accepts a 30s ladder only on Seedance", () => {
    const cuts = Array.from({ length: 6 }, () => ({ seconds: 5 }));
    expect(checkLadder(cuts, multishotCapabilityFor(SEEDANCE_MODEL_ID))).toEqual({ ok: true });
    expect(checkLadder(cuts, multishotCapabilityFor(KLING_OMNI_MODEL_ID)).ok).toBe(false);
  });
});

describe("multishotRestrictionReason", () => {
  // With three models, the sentence uses the multi-alternative branch and points at the node
  // rather than naming a specific alternative.
  it("points at the Multishot node when there are more than two models", () => {
    const forKling = multishotRestrictionReason(KLING_OMNI_MODEL_ID);
    expect(forKling).toContain("Kling 3.0 Omni");
    expect(forKling).toContain("Multishot node");
    expect(forKling).toContain("regenerate");
  });

  // Reads correctly with Seedance as the third model.
  it("names the plan's model with three models in the system", () => {
    const forOmni = multishotRestrictionReason(GEMINI_OMNI_MODEL_ID);
    expect(forOmni).toContain("written for Gemini Omni 1.2");
    expect(forOmni).toContain("Multishot node");
    expect(forOmni).not.toContain("written for Kling");
  });

  // With a synthetic third model passed explicitly, this tests the multi-alternative branch
  // behavior in isolation.
  it("points at the Multishot node in the multi-alternative case", () => {
    const syntheticThird: MultishotCapability = {
      ...multishotCapabilityFor(GEMINI_OMNI_MODEL_ID),
      id: "test:third-model",
      label: "Test Third Model",
    };
    const cap = multishotCapabilityFor(KLING_OMNI_MODEL_ID);
    const others = [multishotCapabilityFor(GEMINI_OMNI_MODEL_ID), syntheticThird];

    const sentence = restrictionSentenceFor(cap, others);

    expect(sentence).toContain("Multishot node");
    expect(sentence).not.toContain("Gemini Omni 1.2");
    expect(sentence).not.toContain("Test Third Model");
  });
});

describe("describeCapability", () => {
  const cap = (id: string) => MULTISHOT_MODELS.find((m) => m.id === id)!;

  it("states the total window", () => {
    expect(describeCapability(cap(GEMINI_OMNI_12_MODEL_ID))).toBe("3–15s");
    expect(describeCapability(cap(OMNI_11))).toBe("3–10s");
  });

  it("adds a cut cap where the vendor publishes one", () => {
    expect(describeCapability(cap(KLING_OMNI_MODEL_ID))).toBe("3–15s · max 6 shots");
  });

  // `null` means the vendor states no limit. It must render as ABSENCE — a number here would be
  // one we invented, and D235 exists so those two cannot look alike.
  it("says nothing about cuts where the vendor states no limit", () => {
    expect(describeCapability(cap(SEEDANCE_MODEL_ID))).toBe("4–30s");
  });
});

describe("bestFitMultishotModel", () => {
  it("keeps a ladder that fits Omni on Omni", () => {
    expect(bestFitMultishotModel(cuts(3, 5))).toBe(GEMINI_OMNI_MODEL_ID);
  });

  // Omni's floor is 3; Seedance's is 4. The tightest window that ACCEPTS the ladder wins, so a
  // floor only matters when it rules a model out.
  it("keeps a 3s ladder on Omni", () => {
    expect(bestFitMultishotModel(cuts(1, 2))).toBe(GEMINI_OMNI_MODEL_ID);
  });

  // Omni 1.2 and Kling 3.0 Omni share the 15s window; Omni 1.2 is listed first and wins the tie.
  it("keeps an 11-15s ladder on Omni 1.2, not Kling or Seedance", () => {
    expect(bestFitMultishotModel(cuts(6, 6))).toBe(GEMINI_OMNI_12_MODEL_ID);
  });

  // D484 — a retiring version stays selectable but never starts a new node.
  it("never picks the retiring Omni 1.1, even for a ladder it fits", () => {
    expect(checkLadder(cuts(3, 5), multishotCapabilityFor(OMNI_11))).toEqual({ ok: true });
    expect(bestFitMultishotModel(cuts(3, 5))).not.toBe(OMNI_11);
  });

  it("moves a ladder past 15s to Seedance", () => {
    expect(bestFitMultishotModel(cuts(3, 5, 6, 4, 6))).toBe(SEEDANCE_MODEL_ID);
  });

  // Omni 1.2 states no cut cap, so a 7-cut ladder inside 15s stays on it.
  it("keeps a many-cut ladder inside 15s on Omni 1.2", () => {
    expect(bestFitMultishotModel(cuts(2, 2, 2, 2, 2, 1, 1))).toBe(GEMINI_OMNI_12_MODEL_ID);
  });

  // Nothing fits: stay on the default and let checkLadder say why, rather than pick a model that
  // fails anyway.
  it("falls back to the default when no model fits", () => {
    expect(bestFitMultishotModel(cuts(34))).toBe(DEFAULT_MULTISHOT_MODEL);
    expect(bestFitMultishotModel([])).toBe(DEFAULT_MULTISHOT_MODEL);
  });
});

// BUG-006 — with its Multishot node disconnected, the prompt node has no "node model". Reading
// the absent targetModel as the default made a Seedance plan claim the node was "now set to
// Gemini Omni", about a node that was not there.
describe("multishotPromptModels", () => {
  it("compares the plan's model with the connected node's", () => {
    const r = multishotPromptModels({
      connected: true,
      nodeModel: GEMINI_OMNI_MODEL_ID,
      planModel: SEEDANCE_MODEL_ID,
    });
    expect(r.plan.id).toBe(SEEDANCE_MODEL_ID);
    expect(r.node?.id).toBe(GEMINI_OMNI_MODEL_ID);
    expect(r.mismatch).toBe(true);
  });

  it("reports no node and no mismatch when the Multishot node is disconnected", () => {
    const r = multishotPromptModels({
      connected: false,
      nodeModel: undefined,
      planModel: SEEDANCE_MODEL_ID,
    });
    expect(r.plan.id).toBe(SEEDANCE_MODEL_ID);
    expect(r.node).toBeNull();
    expect(r.mismatch).toBe(false);
  });

  it("uses the node's model for a node with no plan yet", () => {
    const r = multishotPromptModels({
      connected: true,
      nodeModel: KLING_OMNI_MODEL_ID,
      planModel: null,
    });
    expect(r.plan.id).toBe(KLING_OMNI_MODEL_ID);
    expect(r.mismatch).toBe(false);
  });

  it("reads an unstamped plan as the default model, as the money path does", () => {
    const r = multishotPromptModels({ connected: false, nodeModel: undefined, planModel: undefined });
    expect(r.plan.id).toBe(DEFAULT_MULTISHOT_MODEL);
  });
});

// D486 — models that read one plan unchanged: same shot format and reference dialect.
describe("multishotModelsSharingPlan", () => {
  it("pairs Omni 1.1 and 1.2, the plan's own model first", () => {
    expect(multishotModelsSharingPlan(GEMINI_OMNI_12_MODEL_ID)).toEqual([GEMINI_OMNI_12_MODEL_ID, OMNI_11]);
    expect(multishotModelsSharingPlan(OMNI_11)).toEqual([OMNI_11, GEMINI_OMNI_12_MODEL_ID]);
  });

  // D639 — Kling 4.0 reads Kling 3.0 Omni's triples and handles unchanged, so they share a plan.
  it("shares Kling 3.0 Omni's plan only with Kling 4.0, and leaves Seedance on its own", () => {
    expect(multishotModelsSharingPlan(KLING_OMNI_MODEL_ID)).toEqual([KLING_OMNI_MODEL_ID, "kling:kling-4-0"]);
    expect(multishotModelsSharingPlan(SEEDANCE_MODEL_ID)).toEqual([SEEDANCE_MODEL_ID]);
  });

  it("reports no mismatch when the node moves between Omni versions, and one for Kling", () => {
    const at = (nodeModel: string) =>
      multishotPromptModels({ connected: true, nodeModel, planModel: GEMINI_OMNI_12_MODEL_ID }).mismatch;
    expect(at(OMNI_11)).toBe(false);
    expect(at(KLING_OMNI_MODEL_ID)).toBe(true);
  });
});
