import { describe, it, expect } from "vitest";
import {
  asWriterNotes,
  parsePlan,
  renderPlan,
  mergeRefinedPlan,
  checkPlanLimits,
  planIsDirty,
  setBeatText,
  setBeatCamera,
  withCamerasFrom,
  beatCameras,
  planCoverage,
  storePlanRefs,
  renderPlanRefs,
  frontForSheet,
  planMissingRefs,
  planCitedRefIds,
  planLinesStale,
} from "../multishot-plan";
import type { MultishotPlan } from "../multishot-plan";
import type { MultishotCut } from "../multishot-cuts";
import type { VoLine } from "../reel-script";
import { multishotCapabilityFor } from "../multishot-models";
import { GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID, H3_MAX_MODEL_ID } from "@/lib/ai-models/model-ids";

const OMNI = multishotCapabilityFor(GEMINI_OMNI_MODEL_ID);
const KLING = multishotCapabilityFor(KLING_OMNI_MODEL_ID);
const SEEDANCE = multishotCapabilityFor(SEEDANCE_MODEL_ID);

const cuts: MultishotCut[] = [
  { id: "c1", text: "keys", seconds: 2 },
  { id: "c2", text: "cab", seconds: 2 },
  { id: "c3", text: "street", seconds: 4 },
];

const raw = (over: Record<string, unknown> = {}) => ({
  version: 1,
  look: "Late afternoon, warm low sun.",
  beats: [
    { cutId: "c1", text: "Tight on a hand lifting keys." },
    { cutId: "c2", text: "A cab door swings open." },
    { cutId: "c3", text: "Feet hit the street." },
  ],
  ...over,
});

describe("parsePlan", () => {
  it("accepts a complete plan", () => {
    const result = parsePlan(raw(), cuts);
    expect(result.ok).toBe(true);
  });

  // D443 — the reference roles ride on the plan, so a refine round-trip must not drop them.
  it("keeps well-formed reference roles and drops malformed rows", () => {
    const result = parsePlan(
      raw({
        refRoles: [
          { id: "f1", role: "product", name: "Jackfruit365 pouch" },
          { id: "f2", role: "nonsense", name: "x" },
        ],
      }),
      cuts,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plan.refRoles).toEqual([{ id: "f1", role: "product", name: "Jackfruit365 pouch" }]);
  });

  it("leaves refRoles absent when the plan has none", () => {
    const result = parsePlan(raw(), cuts);
    expect(result.ok && "refRoles" in result.plan).toBe(false);
  });

  // D615 — the writer's notes ride on the plan like the roles, so a refine or a save keeps them.
  it("keeps the writer's notes, trimmed, dropping blanks and non-strings", () => {
    const result = parsePlan(raw({ writerNotes: ["  Shot 2 is too short for both moves. ", "", 7, "   "] }), cuts);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plan.writerNotes).toEqual(["Shot 2 is too short for both moves."]);
  });

  it("leaves writerNotes absent when there are none", () => {
    const result = parsePlan(raw({ writerNotes: [] }), cuts);
    expect(result.ok && "writerNotes" in result.plan).toBe(false);
  });
});

describe("asWriterNotes", () => {
  it("returns nothing for anything that is not a list", () => {
    expect(asWriterNotes(undefined)).toEqual([]);
    expect(asWriterNotes("a note")).toEqual([]);
    expect(asWriterNotes({ 0: "a note" })).toEqual([]);
  });

  // A runaway writer must not fill the panel.
  it("keeps at most ten", () => {
    expect(asWriterNotes(Array.from({ length: 14 }, (_, i) => `note ${i}`))).toHaveLength(10);
  });
});

describe("parsePlan (continued)", () => {
  it("a one-shot refine keeps the writer's notes", () => {
    const parsed = parsePlan(raw({ writerNotes: ["Shot 3 could be either car."] }), cuts);
    if (!parsed.ok) throw new Error(parsed.reason);
    const merged = mergeRefinedPlan(parsed.plan, "cut", { text: "Feet hit the kerb." }, "c3", cuts);
    expect(merged.ok && merged.plan.writerNotes).toEqual(["Shot 3 could be either car."]);
  });

  // Rejected WHOLE, never partially applied — a half-applied plan leaves the node in a state
  // neither the model nor the operator authored.
  it("rejects a beat naming a cut that is not on this node", () => {
    const result = parsePlan(raw({ beats: [{ cutId: "nope", text: "x" }] }), cuts);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/isn't in this node/i);
  });

  it("rejects a plan missing a cut — a ladder with a hole bills full price for a gap", () => {
    const result = parsePlan(
      raw({ beats: [{ cutId: "c1", text: "a" }, { cutId: "c2", text: "b" }] }),
      cuts,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/every shot/i);
  });

  // D262 — an empty look is the CORRECT answer when the script states no look direction. The writer
  // is told to leave it blank rather than invent one, so rejecting blank would force it to invent.
  it("accepts an empty look as 'the script states none'", () => {
    for (const look of ["", "   ", undefined]) {
      const result = parsePlan(raw({ look }), cuts);
      expect(result.ok, `look ${JSON.stringify(look)}`).toBe(true);
      if (result.ok) expect(result.plan.look).toBe("");
    }
  });

  it("rejects a non-object", () => {
    expect(parsePlan(null, cuts).ok).toBe(false);
    expect(parsePlan("a prompt", cuts).ok).toBe(false);
  });

  // Not an error. Cut order is the edit; beat order in the JSON is an artifact of generation.
  it("reorders beats to cut order", () => {
    const result = parsePlan(
      raw({
        beats: [
          { cutId: "c3", text: "third" },
          { cutId: "c1", text: "first" },
          { cutId: "c2", text: "second" },
        ],
      }),
      cuts,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plan.beats.map((b) => b.text)).toEqual(["first", "second", "third"]);
  });

  // Duplicate cutId collapses in the map, so a plan with the same length as cuts can still
  // miss one. This is the case the length-based intuition would miss — coverage, not count.
  it("rejects a plan with duplicate cutId that leaves a cut uncovered", () => {
    const result = parsePlan(
      raw({
        beats: [
          { cutId: "c1", text: "first" },
          { cutId: "c1", text: "duplicate" },
          { cutId: "c2", text: "second" },
        ],
      }),
      cuts,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/every shot/i);
  });

  it("rejects a non-string look", () => {
    expect(parsePlan(raw({ look: 42 }), cuts).ok).toBe(false);
    expect(parsePlan(raw({ look: null }), cuts).ok).toBe(false);
    expect(parsePlan(raw({ look: {} }), cuts).ok).toBe(false);
  });

  it("rejects a beat that is not an object with cutId and text", () => {
    expect(parsePlan(raw({ beats: [null, { cutId: "c1", text: "a" }] }), cuts).ok).toBe(false);
    expect(parsePlan(raw({ beats: [{ cutId: "c1", text: "a" }, 42] }), cuts).ok).toBe(false);
    expect(parsePlan(raw({ beats: ["string", { cutId: "c1", text: "a" }] }), cuts).ok).toBe(false);
  });
});

describe("renderPlan", () => {
  const plan: MultishotPlan = {
    version: 1,
    look: "Late afternoon, warm low sun.",
    beats: [
      { cutId: "c1", text: "Tight on a hand lifting keys." },
      { cutId: "c2", text: "A cab door swings open." },
      { cutId: "c3", text: "Feet hit the street." },
    ],
  };

  it("puts the look above the ladder, separated", () => {
    expect(renderPlan(plan, cuts, OMNI)).toBe(
      "Late afternoon, warm low sun.\n\n" +
        "[0-2s] Tight on a hand lifting keys.\n" +
        "[2-4s] A cab door swings open.\n" +
        "[4-8s] Feet hit the street.",
    );
  });

  // The property that keeps the request's duration honest: the ladder's last timestamp IS the
  // node's total, by construction rather than by check.
  it("ends the ladder exactly at the budget", () => {
    const last = renderPlan(plan, cuts, OMNI).trim().split("\n").at(-1)!;
    expect(last.startsWith("[4-8s]")).toBe(true);
  });

  it("takes seconds from the cuts, never from the plan", () => {
    const retimed = renderPlan(
      plan,
      [
        { id: "c1", text: "keys", seconds: 5 },
        { id: "c2", text: "cab", seconds: 2 },
        { id: "c3", text: "street", seconds: 1 },
      ],
      OMNI,
    );
    expect(retimed).toContain("[0-5s]");
    expect(retimed).toContain("[5-7s]");
    expect(retimed).toContain("[7-8s]");
  });
});

const planCuts = [
  { id: "c1", text: "", seconds: 2 },
  { id: "c2", text: "", seconds: 3 },
];
const perModelPlan = {
  version: 1 as const,
  look: "Low sun from camera-left, warm grey concrete, 35mm at knee height.",
  beats: [
    { cutId: "c1", text: "A hand sweeps keys off oak." },
    { cutId: "c2", text: "A cab door swings open onto sunlit paving." },
  ],
};

describe("renderPlan per model", () => {
  it("emits Omni's cumulative timecode ladder", () => {
    expect(renderPlan(perModelPlan, planCuts, OMNI)).toBe(
      "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
        "[0-2s] A hand sweeps keys off oak.\n" +
        "[2-5s] A cab door swings open onto sunlit paving.",
    );
  });

  // D238 — the API's triple form, NOT the console's `Shot 1 (2s):`. Lowercase `shot`, comma
  // between number/seconds/text, semicolon between shots.
  //
  // The beat's own trailing period SURVIVES, giving ".;" at the seam. That is deliberate: a
  // parser splitting on `;` reads it correctly, and stripping it would be a cosmetic rewrite of
  // prose the operator authored. Only the semicolon strip below is structural enough to earn one.
  it("emits Kling's shot triples with the look as leading prose", () => {
    expect(renderPlan(perModelPlan, planCuts, KLING)).toBe(
      "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
        "shot 1, 2, A hand sweeps keys off oak.;\n" +
        "shot 2, 3, A cab door swings open onto sunlit paving.;",
    );
  });

  it("leaves a beat's own punctuation alone apart from semicolons", () => {
    const punctuated = {
      ...perModelPlan,
      beats: [{ cutId: "c1", text: "Wait — then, sharply: he turns!" }, perModelPlan.beats[1]],
    };
    expect(renderPlan(punctuated, planCuts, KLING)).toContain(
      "shot 1, 2, Wait — then, sharply: he turns!;",
    );
  });

  it("takes durations from the CUTS, so the triples sum to the request duration", () => {
    const rendered = renderPlan(perModelPlan, planCuts, KLING);
    const seconds = [...rendered.matchAll(/^shot \d+, (\d+),/gm)].map((m) => Number(m[1]));
    expect(seconds.reduce((a, b) => a + b, 0)).toBe(5);
  });

  it("renders every cut even when the plan is missing a beat for one", () => {
    const short = { ...perModelPlan, beats: [perModelPlan.beats[0]] };
    expect(renderPlan(short, planCuts, KLING)).toContain("shot 2, 3,");
  });

  // Beat text is prose an operator edits. A stray semicolon would split one shot into two on
  // Kling's parser, silently changing the cut count.
  it("strips semicolons from Kling beat text", () => {
    const risky = {
      ...perModelPlan,
      beats: [{ cutId: "c1", text: "keys land; the hand withdraws" }, perModelPlan.beats[1]],
    };
    const rendered = renderPlan(risky, planCuts, KLING);
    expect(rendered).toContain("shot 1, 2, keys land, the hand withdraws;");
    expect(rendered.match(/;/g)).toHaveLength(2); // one terminator per shot, no more
  });

  describe("renderPlan — Seedance bare timecodes", () => {
    it("emits `0-2s:` lines with the look as leading prose", () => {
      expect(renderPlan(perModelPlan, planCuts, SEEDANCE)).toBe(
        "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
          "0-2s: A hand sweeps keys off oak.\n" +
          "2-5s: A cab door swings open onto sunlit paving.",
      );
    });

    // Cumulative, like Omni's — and from the CUTS, so the last timestamp IS the request duration.
    it("ends the ladder exactly at the budget", () => {
      const last = renderPlan(perModelPlan, planCuts, SEEDANCE).trim().split("\n").at(-1)!;
      expect(last.startsWith("2-5s:")).toBe(true);
    });

    // Seedance's own handles must survive untouched — unlike Kling, there is no semicolon rewrite
    // here, because nothing in this format is semicolon-delimited.
    it("leaves @Image handles and punctuation alone", () => {
      const withRef = {
        ...perModelPlan,
        beats: [{ cutId: "c1", text: "the @Image 1 rests on oak; light shifts" }, perModelPlan.beats[1]],
      };
      expect(renderPlan(withRef, planCuts, SEEDANCE)).toContain(
        "0-2s: the @Image 1 rests on oak; light shifts",
      );
    });
  });
});

// D267 (Task 3) — the cut's own VO lines, rendered and appended to its beat, in all three formats.
// D307 — a Multishot speaks over the whole sequence; cuts carry no lines of their own. A cut's
// lines (an older node's, before they are folded into the sequence) are never rendered on its beat.
describe("renderPlan — no voiceover on a cut (D307)", () => {
  const vo: VoLine[] = [{ text: "Try it today.", speaker: "narrator" }];
  const cutsWithVo: MultishotCut[] = [
    { id: "c1", text: "", seconds: 2, voiceover: vo },
    { id: "c2", text: "", seconds: 3 },
  ];
  const expected = {
    omni:
      "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
      "[0-2s] A hand sweeps keys off oak.\n" +
      "[2-5s] A cab door swings open onto sunlit paving.",
    kling:
      "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
      "shot 1, 2, A hand sweeps keys off oak.;\n" +
      "shot 2, 3, A cab door swings open onto sunlit paving.;",
    seedance:
      "Low sun from camera-left, warm grey concrete, 35mm at knee height.\n\n" +
      "0-2s: A hand sweeps keys off oak.\n" +
      "2-5s: A cab door swings open onto sunlit paving.",
  };

  it("renders each beat alone, in all three formats, whatever a cut carries", () => {
    expect(renderPlan(perModelPlan, cutsWithVo, OMNI)).toBe(expected.omni);
    expect(renderPlan(perModelPlan, cutsWithVo, KLING)).toBe(expected.kling);
    expect(renderPlan(perModelPlan, cutsWithVo, SEEDANCE)).toBe(expected.seedance);
    expect(renderPlan(perModelPlan, planCuts, SEEDANCE)).toBe(expected.seedance);
  });

  it("puts the sequence's lines once, above the ladder", () => {
    expect(renderPlan(perModelPlan, planCuts, SEEDANCE, [], vo)).toContain(
      'Voiceover, off-screen: "Try it today."\n\n0-2s: A hand sweeps keys off oak.',
    );
  });
});

describe("checkPlanLimits", () => {
  it("passes a plan inside the model's budgets", () => {
    expect(checkPlanLimits(perModelPlan, planCuts, KLING)).toEqual({ ok: true });
  });

  it("passes anything on a model that states no limits", () => {
    const huge = { ...perModelPlan, beats: [{ cutId: "c1", text: "x".repeat(9000) }, perModelPlan.beats[1]] };
    expect(checkPlanLimits(huge, planCuts, OMNI)).toEqual({ ok: true });
  });

  it("refuses a beat over 512 characters, naming the shot", () => {
    const long = { ...perModelPlan, beats: [{ cutId: "c1", text: "x".repeat(513) }, perModelPlan.beats[1]] };
    const res = checkPlanLimits(long, planCuts, KLING);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain("Shot 1");
      expect(res.reason).toContain("512");
    }
  });

  it("refuses a whole prompt over 3072 characters", () => {
    const long = {
      ...perModelPlan,
      look: "y".repeat(3000),
      beats: [{ cutId: "c1", text: "x".repeat(400) }, { cutId: "c2", text: "x".repeat(400) }],
    };
    // Per-shot cap off, so the whole-prompt cap is what this measures: with it on, the 3000-char
    // look already fails shot 1 (D484 — the look rides every shot on fal).
    const res = checkPlanLimits(long, planCuts, { ...KLING, maxCutChars: null });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain("3072");
      expect(res.reason).toContain("Shorten the rules or the longest shots.");
    }
  });

  // D484 — on fal each shot is sent with the look repeated, so the per-shot cap measures both.
  it("counts the shared look against every shot's own cap", () => {
    const res = checkPlanLimits(
      { ...perModelPlan, look: "y".repeat(250), beats: [{ cutId: "c1", text: "a" }, { cutId: "c2", text: "x".repeat(200) }] },
      planCuts,
      KLING,
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.reason).toContain("Shot 2");
      expect(res.reason).toContain("with the shared rules and look");
    }
  });

  it("counts the sequence voiceover against the first shot only", () => {
    const vo: VoLine[] = [{ text: "x".repeat(450), speaker: "narrator" }];
    const plan = { ...perModelPlan, look: "", beats: [{ cutId: "c1", text: "a" }, { cutId: "c2", text: "b" }] };
    const res = checkPlanLimits(plan, planCuts, KLING, [], vo);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toContain("Shot 1");
  });

  // Measured on what is actually SENT, not on the raw beats: the rendered string carries the
  // look, the triples and their punctuation, and that is the string the 3072 cap applies to.
  it("measures the rendered prompt, not the sum of the beats", () => {
    const res = checkPlanLimits(
      { ...perModelPlan, look: "z".repeat(3060) },
      planCuts,
      KLING,
    );
    expect(res.ok).toBe(false);
  });

  // D307 — no voiceover rides a cut, so a beat's own cap measures the beat alone.
  it("does not count a cut's lines against that beat's cap", () => {
    const cutsWithVo: MultishotCut[] = [
      { id: "c1", text: "", seconds: 2, voiceover: [{ text: "x".repeat(200), speaker: "narrator" }] },
      { id: "c2", text: "", seconds: 3 },
    ];
    // 250, not 400: D484 reserves the short rules line in every Kling shot.
    const plan = { ...perModelPlan, beats: [{ cutId: "c1", text: "y".repeat(250) }, perModelPlan.beats[1]] };
    expect(checkPlanLimits(plan, cutsWithVo, KLING)).toEqual({ ok: true });
  });
});

// Replaces the positional `refsCitedIn`: citations are image ids now (BUG-010), and legacy
// positions still count, read in each model's own dialect.
describe("planCitedRefIds per model", () => {
  const one = (text: string): MultishotPlan => ({ version: 1, look: "", beats: [{ cutId: "c1", text }] });
  const ids = ["a", "b"];

  it("reads Omni's zero-based tokens and not Kling's", () => {
    expect([...planCitedRefIds(one("the <IMAGE_REF_1> and <IMAGE_REF_0>"), OMNI, ids)]).toEqual(["b", "a"]);
    expect([...planCitedRefIds(one("the @image_1"), OMNI, ids)]).toEqual([]);
  });

  it("reads Kling's one-based tokens", () => {
    expect([...planCitedRefIds(one("the @image_1 and @image_2"), KLING, ids)]).toEqual(["a", "b"]);
    expect([...planCitedRefIds(one("the <IMAGE_REF_0>"), KLING, ids)]).toEqual([]);
  });

  it("reads Seedance's handles", () => {
    expect([...planCitedRefIds(one("the @Image 1 and @Image 2"), SEEDANCE, ids)]).toEqual(["a", "b"]);
    expect([...planCitedRefIds(one("the @Image 1"), KLING, ids)]).toEqual([]);
  });

  it("reads stored ids in any model", () => {
    expect([...planCitedRefIds(one("the @[File: B.png](b)"), KLING, ids)]).toEqual(["b"]);
  });
});

describe("mergeRefinedPlan", () => {
  const plan: MultishotPlan = {
    version: 1,
    look: "Late afternoon, warm low sun.",
    beats: [
      { cutId: "c1", text: "Tight on a hand lifting keys." },
      { cutId: "c2", text: "A cab door swings open." },
      { cutId: "c3", text: "Feet hit the street." },
    ],
  };

  // The whole point of the narrow schema: a beat the operator hand-edited cannot be touched by a
  // rewrite of a different beat, because the model was never asked for it.
  it("replaces only the named beat and leaves the others identical", () => {
    const out = mergeRefinedPlan(plan, "cut", { text: "A palm sweeps keys off oak." }, "c2", cuts);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.plan.beats[1].text).toBe("A palm sweeps keys off oak.");
    expect(out.plan.beats[0].text).toBe(plan.beats[0].text);
    expect(out.plan.beats[2].text).toBe(plan.beats[2].text);
    expect(out.plan.look).toBe(plan.look);
  });

  it("rejects a cut merge with no cutId", () => {
    const out = mergeRefinedPlan(plan, "cut", { text: "x" }, undefined, cuts);
    expect(out).toEqual({ ok: false, reason: "No shot was named for this rewrite." });
  });

  // Caught by mergeRefinedPlan's own pre-check (the `plan.beats.some(...)` guard), not by
  // parsePlan's cuts-membership check — the merged whole never reaches parsePlan for this case.
  it("rejects a cutId that is not in the plan", () => {
    const out = mergeRefinedPlan(plan, "cut", { text: "x" }, "nope", cuts);
    expect(out).toEqual({ ok: false, reason: "That shot is not in this plan." });
  });

  it("rejects an empty beat", () => {
    expect(mergeRefinedPlan(plan, "cut", { text: "  " }, "c1", cuts).ok).toBe(false);
  });

  // D442/D443 — the operator's rules and the reference roles are not the beat's to change.
  it("keeps the rules and the reference roles through a cut rewrite", () => {
    const withRoles: MultishotPlan = { ...plan, refRoles: [{ id: "f1", role: "product", name: "pouch" }] };
    const out = mergeRefinedPlan(withRoles, "cut", { text: "A palm sweeps keys off oak." }, "c2", cuts);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.plan.look).toBe(plan.look);
    expect(out.plan.refRoles).toEqual([{ id: "f1", role: "product", name: "pouch" }]);
  });

  // The merged whole goes through parsePlan, so a plan whose cut list changed underneath the
  // operator fails here rather than being written with a beat missing.
  it("rejects when the cuts no longer match the plan", () => {
    const fewer: MultishotCut[] = [{ id: "c1", text: "keys", seconds: 2 }];
    expect(mergeRefinedPlan(plan, "cut", { text: "New beat." }, "c1", fewer).ok).toBe(false);
  });
});

describe("planIsDirty", () => {
  const plan = (over: Partial<MultishotPlan> = {}): MultishotPlan => ({
    version: 1,
    look: "Late afternoon, warm low sun.",
    beats: [
      { cutId: "c1", text: "Tight on a hand lifting keys." },
      { cutId: "c2", text: "A cab door swings open." },
    ],
    ...over,
  });

  it("is not dirty when the draft matches what was saved", () => {
    expect(planIsDirty(plan(), plan())).toBe(false);
  });

  it("is dirty when the look was edited", () => {
    expect(planIsDirty(plan(), plan({ look: "Overcast, flat light." }))).toBe(true);
  });

  it("is dirty when a beat's text was edited", () => {
    const edited = plan({
      beats: [
        { cutId: "c1", text: "Tight on a hand lifting keys." },
        { cutId: "c2", text: "The cab door slams." },
      ],
    });
    expect(planIsDirty(plan(), edited)).toBe(true);
  });

  it("is dirty when the beat count differs", () => {
    const edited = plan({ beats: [{ cutId: "c1", text: "Tight on a hand lifting keys." }] });
    expect(planIsDirty(plan(), edited)).toBe(true);
  });

  it("is dirty when a cutId at the same index differs", () => {
    const edited = plan({
      beats: [
        { cutId: "c1", text: "Tight on a hand lifting keys." },
        { cutId: "c9", text: "A cab door swings open." },
      ],
    });
    expect(planIsDirty(plan(), edited)).toBe(true);
  });

  it("is never dirty with no draft — there is nothing to save", () => {
    expect(planIsDirty(plan(), null)).toBe(false);
    expect(planIsDirty(null, null)).toBe(false);
  });

  it("is dirty when there is a draft but nothing saved", () => {
    expect(planIsDirty(null, plan())).toBe(true);
  });

  // `version` is a schema literal, not an operator-editable field. Comparing it would report a
  // plan dirty on a future schema bump, which is not an unsaved edit.
  it("ignores the schema version", () => {
    const bumped = { ...plan(), version: 2 } as unknown as MultishotPlan;
    expect(planIsDirty(plan(), bumped)).toBe(false);
  });
});

// D236 — the stamp that makes a plan self-describing. Every hop downstream (renderPlan's format,
// refsCitedIn's dialect, video-generate's model guard) reads THIS rather than the Multishot node's
// current `targetModel`, so a stamp silently dropped anywhere in the round trip re-opens the
// silent-reinterpretation bug those hops exist to close.
describe("the plan's targetModel stamp (D236)", () => {
  const stamped = (targetModel: string) => raw({ targetModel });

  it("parsePlan preserves the stamp", () => {
    const result = parsePlan(stamped(KLING_OMNI_MODEL_ID), cuts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.targetModel).toBe(KLING_OMNI_MODEL_ID);
  });

  // ABSENT stays absent — it is not defaulted to Gemini Omni on the way through. Both resolve to
  // Omni at every read site, so "unstamped" and "stamped for the default" behave identically;
  // keeping them distinguishable in stored data is what makes a pre-stamp plan recognisable.
  it("parsePlan omits the stamp when the plan carries none", () => {
    const result = parsePlan(raw(), cuts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.targetModel).toBeUndefined();
    expect("targetModel" in result.plan).toBe(false);
  });

  it("parsePlan ignores a non-string stamp rather than storing one", () => {
    const result = parsePlan(raw({ targetModel: 42 }), cuts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.targetModel).toBeUndefined();
  });

  it("mergeRefinedPlan carries the stamp through a cut refine", () => {
    const kling: MultishotPlan = {
      version: 1,
      look: "Late afternoon, warm low sun.",
      beats: cuts.map((c) => ({ cutId: c.id, text: `beat for ${c.id}` })),
      targetModel: KLING_OMNI_MODEL_ID,
    };
    const out = mergeRefinedPlan(kling, "cut", { text: "A palm sweeps keys off oak." }, "c2", cuts);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.plan.beats[1].text).toBe("A palm sweeps keys off oak.");
    expect(out.plan.targetModel).toBe(KLING_OMNI_MODEL_ID);
  });

  // The stamp is data the plan carries, not an instruction to renderPlan: format still comes from
  // the capability the CALLER resolved. This pins that the two are wired together only by the
  // caller, so a stamped plan can still be rendered either way for a preview without lying about
  // which one shipped.
  it("does not change what renderPlan does on its own — the caller resolves the capability", () => {
    const stampedPlan = parsePlan(stamped(KLING_OMNI_MODEL_ID), cuts);
    expect(stampedPlan.ok).toBe(true);
    if (!stampedPlan.ok) return;
    expect(renderPlan(stampedPlan.plan, cuts, KLING)).toContain("shot 1, ");
    expect(renderPlan(stampedPlan.plan, cuts, OMNI)).toContain("[0-");
  });
});

// The bug this exists to make unrepresentable: clearing every shot and pasting into the first made
// the text appear in all of them. The proximate cause was a stale closure in the editor's paste
// handler, but what let a stale caller corrupt UNRELATED beats was update logic that read the plan
// from a closure. These pin the properties that make that impossible.
describe("setBeatText", () => {
  const base: MultishotPlan = {
    version: 1,
    look: "Low sun, warm concrete.",
    beats: [
      { cutId: "c1", text: "" },
      { cutId: "c2", text: "" },
      { cutId: "c3", text: "" },
    ],
  };

  it("writes only the named beat, leaving the others EMPTY", () => {
    const next = setBeatText(base, "c1", "pasted text");
    expect(next.beats.map((b) => b.text)).toEqual(["pasted text", "", ""]);
  });

  // Identity, not just equality: an untouched beat must be the SAME object, which is what makes
  // "did this write reach a neighbour?" checkable rather than a matter of reading strings.
  it("keeps untouched beats by reference", () => {
    const next = setBeatText(base, "c2", "only me");
    expect(next.beats[0]).toBe(base.beats[0]);
    expect(next.beats[2]).toBe(base.beats[2]);
    expect(next.beats[1]).not.toBe(base.beats[1]);
  });

  it("never mutates the plan it was given", () => {
    const snapshot = JSON.stringify(base);
    setBeatText(base, "c1", "mutate me");
    expect(JSON.stringify(base)).toBe(snapshot);
  });

  it("preserves the look and the targetModel stamp", () => {
    const stamped: MultishotPlan = { ...base, targetModel: "seedance:seedance-2-5" };
    const next = setBeatText(stamped, "c1", "x");
    expect(next.look).toBe(stamped.look);
    expect(next.targetModel).toBe("seedance:seedance-2-5");
  });

  it("is a no-op for a cutId that is not in the plan, returning the same object", () => {
    expect(setBeatText(base, "not-a-cut", "x")).toBe(base);
  });

  // Writing each beat in turn must accumulate, not overwrite — the sequence an operator performs
  // when filling in a cleared ladder shot by shot.
  it("accumulates across successive writes", () => {
    let p = base;
    p = setBeatText(p, "c1", "one");
    p = setBeatText(p, "c2", "two");
    p = setBeatText(p, "c3", "three");
    expect(p.beats.map((b) => b.text)).toEqual(["one", "two", "three"]);
  });
});

// D262 — a blank look is sent as NOTHING, not as a blank paragraph. A prompt opening on two empty
// lines reads to the model as a missing section, and wastes Kling's character budget.
describe("renderPlan with no look", () => {
  const noLook: MultishotPlan = { version: 1, look: "", beats: raw().beats };

  it("starts Omni's ladder on the first shot", () => {
    expect(renderPlan(noLook, cuts, OMNI)).toMatch(/^\[0-2s\] Tight on a hand/);
  });

  it("starts Kling's triples on the first shot", () => {
    expect(renderPlan(noLook, cuts, KLING)).toMatch(/^shot 1, 2, Tight on a hand/);
  });

  it("starts Seedance's ladder on the first shot", () => {
    expect(renderPlan(noLook, cuts, SEEDANCE)).toMatch(/^0-2s: Tight on a hand/);
  });
});

describe("plan reference binding (BUG-010)", () => {
  const plan: MultishotPlan = {
    version: 1,
    look: "",
    beats: [
      { cutId: "c1", text: "the jar <IMAGE_REF_1>" },
      { cutId: "c2", text: "the strap <IMAGE_REF_2>" },
    ],
  };
  const twoCuts = [
    { id: "c1", text: "", seconds: 3 },
    { id: "c2", text: "", seconds: 3 },
  ];
  const refs = [
    { id: "a", label: "File: A.png" },
    { id: "b", label: "File: B.png" },
    { id: "c", label: "File: C.png" },
  ];

  it("stores ids, then renders against the images connected now", () => {
    const stored = storePlanRefs(plan, OMNI, refs);
    expect(stored.beats[0].text).toBe("the jar @[File: B.png](b)");
    expect(renderPlan(stored, twoCuts, OMNI, ["b", "c"])).toBe(
      "[0-3s] the jar <IMAGE_REF_0>\n[3-6s] the strap <IMAGE_REF_1>",
    );
  });

  it("reports and names a cited image that is gone", () => {
    const stored = storePlanRefs(plan, OMNI, refs);
    expect(planMissingRefs(stored, OMNI, ["a", "c"])).toEqual([{ id: "b", label: "File: B.png" }]);
  });

  it("renders a plan's beats for the writer, keeping the plan shape", () => {
    const stored = storePlanRefs(plan, OMNI, refs);
    expect(renderPlanRefs(stored, OMNI, ["a", "b", "c"]).beats[0].text).toBe("the jar <IMAGE_REF_1>");
  });

  it("lists cited ids across beats", () => {
    expect([...planCitedRefIds(storePlanRefs(plan, OMNI, refs), OMNI, ["a", "b", "c"])]).toEqual(["b", "c"]);
  });

  it("measures Kling's per-shot limit on the RENDERED beat, not the longer stored id form", () => {
    // Fits once rendered (`@image_1`), not in the stored form; sized under D484's rules-line reserve.
    const beat = `${"x".repeat(350)} @[File: A-very-long-reference-name.png](a)`;
    const p: MultishotPlan = { version: 1, look: "", beats: [{ cutId: "c1", text: beat }] };
    expect(checkPlanLimits(p, [{ id: "c1", text: "", seconds: 3 }], KLING, ["a"])).toEqual({ ok: true });
  });
});

describe("planCoverage", () => {
  const cut = (id: string): MultishotCut => ({ id, text: `shot ${id}`, seconds: 2 });
  const plan = (...beats: [string, string][]): MultishotPlan => ({
    version: 1,
    look: "Warm low sun.",
    beats: beats.map(([cutId, text]) => ({ cutId, text })),
  });

  it("reports nothing when every cut has a written beat", () => {
    expect(planCoverage(plan(["c1", "keys"], ["c2", "cab"]), [cut("c1"), cut("c2")])).toEqual({
      unwritten: [],
      orphaned: [],
    });
  });

  it("reports a cut with no beat at all", () => {
    expect(planCoverage(plan(["c1", "keys"]), [cut("c1"), cut("c2")])).toEqual({
      unwritten: ["c2"],
      orphaned: [],
    });
  });

  // THE CASE THIS FUNCTION EXISTS FOR. renderPlan resolves a missing beat to "", so a blank beat
  // and an absent one produce the identical shipped artifact — an empty shot, billed.
  it("counts a blank beat as unwritten", () => {
    expect(planCoverage(plan(["c1", "keys"], ["c2", "   "]), [cut("c1"), cut("c2")])).toEqual({
      unwritten: ["c2"],
      orphaned: [],
    });
  });

  it("reports a beat whose cut is gone as orphaned, not unwritten", () => {
    expect(planCoverage(plan(["c1", "keys"], ["c9", "gone"]), [cut("c1")])).toEqual({
      unwritten: [],
      orphaned: ["c9"],
    });
  });

  it("reports both at once", () => {
    expect(planCoverage(plan(["c9", "gone"]), [cut("c1"), cut("c2")])).toEqual({
      unwritten: ["c1", "c2"],
      orphaned: ["c9"],
    });
  });

  // Discriminating on purpose: c3's beat is PRESENT but blank, and sits FIRST in plan.beats while
  // c3 is last on the ladder. Cut order gives ["c2","c3"]; anything deriving the order from
  // plan.beats gives ["c3","c2"]. The previous version of this test used two entirely-absent cuts,
  // which have no beat-order position at all — so it passed under either implementation.
  it("returns unwritten in CUT order, not beat order", () => {
    const result = planCoverage(plan(["c3", "   "], ["c1", "keys"]), [
      cut("c1"),
      cut("c2"),
      cut("c3"),
    ]);
    expect(result.unwritten).toEqual(["c2", "c3"]);
  });

  it("treats an empty ladder as covered — checkLadder is what rejects that", () => {
    expect(planCoverage(plan(["c1", "keys"]), [])).toEqual({
      unwritten: [],
      orphaned: ["c1"],
    });
  });
});

// D286 — a line that spans the sequence renders ONCE, between the look and the ladder, and never
// inside any shot.
describe("renderPlan — sequence voiceover", () => {
  const seq: VoLine[] = [{ text: "Made slowly; by hand.", speaker: "narrator" }];
  const look = "Low sun from camera-left, warm grey concrete, 35mm at knee height.";

  it("sits between the look and Omni's ladder", () => {
    expect(renderPlan(perModelPlan, planCuts, OMNI, [], seq)).toBe(
      `${look}\n\n` +
        'Spoken over the whole sequence (0-5s), starting at once and finished before 5s, in order: Voiceover, off-screen: "Made slowly; by hand."\n\n' +
        "[0-2s] A hand sweeps keys off oak.\n" +
        "[2-5s] A cab door swings open onto sunlit paving.",
    );
  });

  it("replaces semicolons on Kling so the line cannot end a shot", () => {
    const rendered = renderPlan(perModelPlan, planCuts, KLING, [], seq);
    expect(rendered).toContain('Spoken over the whole sequence (0-5s), starting at once and finished before 5s, in order: Voiceover, off-screen: "Made slowly, by hand."\n\nshot 1, 2,');
    expect(rendered.match(/;/g)).toHaveLength(2);
  });

  it("sits before Seedance's ladder", () => {
    expect(renderPlan(perModelPlan, planCuts, SEEDANCE, [], seq)).toContain(
      'Spoken over the whole sequence (0-5s), starting at once and finished before 5s, in order: Voiceover, off-screen: "Made slowly; by hand."\n\n0-2s:',
    );
  });

  it("leads the prompt when there is no look", () => {
    expect(
      renderPlan({ ...perModelPlan, look: "" }, planCuts, OMNI, [], seq).startsWith("Spoken over the whole sequence (0-5s), starting at once and finished before 5s, in order: "),
    ).toBe(true);
  });

  it("renders nothing for no lines or an empty list", () => {
    const plain = renderPlan(perModelPlan, planCuts, OMNI);
    expect(renderPlan(perModelPlan, planCuts, OMNI, [], [])).toBe(plain);
    expect(renderPlan(perModelPlan, planCuts, OMNI, [], undefined)).toBe(plain);
  });

  it("counts against the whole-prompt budget, not any cut's", () => {
    const long: VoLine[] = [{ text: "x".repeat(KLING.maxPromptChars!), speaker: "narrator" }];
    // Per-shot cap off: on Kling the voiceover now also rides shot 1 (D484), which fails first.
    const result = checkPlanLimits(perModelPlan, planCuts, { ...KLING, maxCutChars: null }, [], long);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/whole prompt/);
    expect(checkPlanLimits(perModelPlan, planCuts, KLING).ok).toBe(true);
  });
});

// D652 — a shot's camera is a field on its beat, and renderPlan adds the same sentence for every
// model, placed where that model reads camera.
describe("chosen cameras", () => {
  const STATIC = "Camera: a locked-off static frame with no camera movement.";
  const withStatic = (): MultishotPlan => {
    const parsed = parsePlan(raw(), cuts);
    if (!parsed.ok) throw new Error(parsed.reason);
    return setBeatCamera(parsed.plan, "c2", "static");
  };

  it("parsePlan keeps a known camera and drops Auto or an unknown one", () => {
    const result = parsePlan(
      raw({
        beats: [
          { cutId: "c1", text: "a", camera: "auto" },
          { cutId: "c2", text: "b", camera: "orbit" },
          { cutId: "c3", text: "c", camera: "dolly-zoom" },
        ],
      }),
      cuts,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.plan.beats.map((b) => b.camera)).toEqual([undefined, "orbit", undefined]);
  });

  it("survives a one-shot refine of another shot and of its own shot", () => {
    for (const target of ["c1", "c2"]) {
      const merged = mergeRefinedPlan(withStatic(), "cut", { text: "New." }, target, cuts);
      expect(merged.ok).toBe(true);
      if (merged.ok) expect(merged.plan.beats[1].camera).toBe("static");
    }
  });

  it("leads the beat on Omni, Kling, HappyWan and H3, and follows it on Seedance", () => {
    const plan = withStatic();
    expect(renderPlan(plan, cuts, OMNI)).toContain(`[2-4s] ${STATIC} A cab door swings open.`);
    expect(renderPlan(plan, cuts, KLING)).toContain(`shot 2, 2, ${STATIC} A cab door swings open.;`);
    expect(renderPlan(plan, cuts, multishotCapabilityFor(HAPPY_WAN_MODEL_ID))).toContain(
      `Shot 2 [2–4 s] ${STATIC} A cab door swings open.`,
    );
    expect(renderPlan(plan, cuts, multishotCapabilityFor(H3_MAX_MODEL_ID))).toContain(
      `[Shot 2] At 00:02.000, ${STATIC} A cab door swings open.`,
    );
    expect(renderPlan(plan, cuts, SEEDANCE)).toContain(`2-4s: A cab door swings open. ${STATIC}`);
  });

  it("adds nothing to a shot with no camera", () => {
    const plan = withStatic();
    expect(renderPlan(plan, cuts, OMNI)).toContain("[0-2s] Tight on a hand lifting keys.\n");
    expect(renderPlan(plan, cuts, OMNI).match(/Camera:/g)).toHaveLength(1);
  });

  it("counts the camera sentence against a shot's character budget", () => {
    const plan = withStatic();
    // The longest shot 2 that fits on its own…
    let n = 1;
    while (checkPlanLimits(setBeatCamera(setBeatText(plan, "c2", "x".repeat(n + 1)), "c2", null), cuts, KLING).ok) n++;
    const fits = setBeatText(plan, "c2", "x".repeat(n));
    expect(checkPlanLimits(setBeatCamera(fits, "c2", null), cuts, KLING).ok).toBe(true);
    // …does not fit once its camera is sent with it.
    const result = checkPlanLimits(fits, cuts, KLING);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toMatch(/^Shot 2 /);
  });

  it("is an unsaved edit, and clearing it returns the saved plan", () => {
    const saved = parsePlan(raw(), cuts);
    if (!saved.ok) throw new Error(saved.reason);
    expect(planIsDirty(saved.plan, withStatic())).toBe(true);
    expect(planIsDirty(saved.plan, setBeatCamera(withStatic(), "c2", null))).toBe(false);
  });

  it("setBeatCamera keeps the other beats by reference and ignores an unknown shot", () => {
    const plan = withStatic();
    const next = setBeatCamera(plan, "c1", "pan");
    expect(next.beats[0].camera).toBe("pan");
    expect(next.beats[1]).toBe(plan.beats[1]);
    expect(next.beats[2]).toBe(plan.beats[2]);
    expect(setBeatCamera(plan, "c9", "pan")).toBe(plan);
    expect(setBeatCamera(plan, "c2", "auto").beats[1].camera).toBeUndefined();
  });

  it("withCamerasFrom puts the operator's cameras back on a whole rewrite", () => {
    const fresh = parsePlan(raw({ beats: [
      { cutId: "c1", text: "One." },
      { cutId: "c2", text: "Two." },
      { cutId: "c3", text: "Three." },
    ] }), cuts);
    if (!fresh.ok) throw new Error(fresh.reason);
    const back = withCamerasFrom(fresh.plan, withStatic());
    expect(back.beats.map((b) => b.camera)).toEqual([undefined, "static", undefined]);
    expect(back.beats[1].text).toBe("Two.");
    expect(withCamerasFrom(fresh.plan, null)).toBe(fresh.plan);
    expect(beatCameras(withStatic())).toEqual({ c2: "static" });
  });
});

// D656 — the camera is picked in the text's `@` menu; `cameraAt` only says where its chip sits.
describe("the camera chip's place (cameraAt)", () => {
  const withChip = (at: number | null): MultishotPlan => {
    const parsed = parsePlan(raw(), cuts);
    if (!parsed.ok) throw new Error(parsed.reason);
    return setBeatCamera(parsed.plan, "c2", "push-in", at);
  };

  it("is kept with a camera and dropped without one", () => {
    expect(withChip(7).beats[1]).toMatchObject({ camera: "push-in", cameraAt: 7 });
    expect(withChip(null).beats[1].cameraAt).toBeUndefined();
    expect(withChip(-1).beats[1].cameraAt).toBeUndefined();
    expect(setBeatCamera(withChip(7), "c2", null, 7).beats[1].cameraAt).toBeUndefined();
  });

  it("survives parsePlan, so a refine of the rules or of another shot keeps the chip in place", () => {
    const reparsed = parsePlan(withChip(7), cuts);
    expect(reparsed.ok).toBe(true);
    if (reparsed.ok) expect(reparsed.plan.beats[1]).toMatchObject({ camera: "push-in", cameraAt: 7 });
    const merged = mergeRefinedPlan(withChip(7), "cut", { text: "New." }, "c1", cuts);
    expect(merged.ok).toBe(true);
    if (merged.ok) expect(merged.plan.beats[1].cameraAt).toBe(7);
  });

  it("changes nothing that is sent: the prompt is the same wherever the chip sits", () => {
    for (const cap of [OMNI, KLING, SEEDANCE]) {
      expect(renderPlan(withChip(7), cuts, cap)).toBe(renderPlan(withChip(null), cuts, cap));
    }
  });

  it("moving the chip is an edit to save", () => {
    expect(planIsDirty(withChip(0), withChip(7))).toBe(true);
    expect(planIsDirty(withChip(null), withChip(0))).toBe(false);
  });
});

describe("speech on the plan (D686)", () => {
  const two: MultishotCut[] = [{ id: "c1", text: "", seconds: 4 }, { id: "c2", text: "", seconds: 4 }];
  const speech = [{ lineId: "L1", to: "ram", onScreen: true, delivery: "warm", gesture: "", listeners: [{ who: "ram", does: "smiles, mouth closed" }], runsInto: null }];
  const lines = [{ id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "Hi!", delivery: "", language: "" }];
  const people = [{ castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "pink kurta", voice: "woman, 30s" }];
  const raw = {
    version: 1, look: "", lines, people,
    beats: [{ cutId: "c1", text: "Ramya waves.", speech, people: ["ramya", "ram"] }, { cutId: "c2", text: "Close-up.", people: null }],
  };
  const parsed = () => {
    const r = parsePlan(raw, two);
    if (!r.ok) throw new Error(r.reason);
    return r.plan;
  };

  it("keeps speech, on-screen people, lines and people through parsePlan", () => {
    const p = parsed();
    expect(p.beats[0].speech).toEqual(speech);
    expect(p.beats[0].people).toEqual(["ramya", "ram"]);
    expect(p.beats[1].people).toBeNull();
    expect(p.beats[1].speech).toBeUndefined();
    expect(p.lines).toEqual(lines);
    expect(p.people).toEqual(people);
  });

  it("drops malformed speech entries and listeners", () => {
    const r = parsePlan({ ...raw, beats: [{ cutId: "c1", text: "x", speech: [{ to: "ram" }, { lineId: "L1", listeners: [{ does: "x" }, { who: "ram" }] }] }, { cutId: "c2", text: "y" }] }, two);
    expect(r.ok && r.plan.beats[0].speech).toEqual([{ lineId: "L1", to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [{ who: "ram", does: "" }], runsInto: null }]);
  });

  it("keeps every shot's speech when one shot's text is rewritten", () => {
    const merged = mergeRefinedPlan(parsed(), "cut", { text: "Ramya waves twice." }, "c1", two);
    expect(merged.ok && merged.plan.beats[0]).toMatchObject({ text: "Ramya waves twice.", speech, people: ["ramya", "ram"] });
    expect(merged.ok && merged.plan.lines).toEqual(lines);
  });

  it("keeps a shot's speech when its camera is set or cleared", () => {
    const withCam = setBeatCamera(parsed(), "c1", "static");
    expect(withCam.beats[0]).toMatchObject({ camera: "static", speech, people: ["ramya", "ram"] });
    const cleared = setBeatCamera(withCam, "c1", null);
    expect(cleared.beats[0].camera).toBeUndefined();
    expect(cleared.beats[0].speech).toEqual(speech);
  });

  it("says a plan is stale when the script's lines changed", () => {
    const p = parsed();
    expect(planLinesStale(p, [{ text: "Hi!", speaker: "Ramya" }])).toBe(false);
    expect(planLinesStale(p, [{ text: " Hi! ", speaker: "Ramya" }, { text: " ", speaker: "x" }])).toBe(false);
    expect(planLinesStale(p, [{ text: "Hello!", speaker: "Ramya" }])).toBe(true);
    expect(planLinesStale(p, [])).toBe(true);
    expect(planLinesStale({ ...p, lines: undefined }, [{ text: "x", speaker: "narrator" }])).toBe(false);
  });

  it("says a plan is stale when a line's speaker changed, on plans that recorded who said it", () => {
    const p = parsed();
    const said = { ...p, lines: p.lines!.map((l) => ({ ...l, saidBy: "Ramya" })) };
    expect(planLinesStale(said, [{ text: "Hi!", speaker: "Ramya" }])).toBe(false);
    expect(planLinesStale(said, [{ text: "Hi!", speaker: "Ram" }])).toBe(true);
    expect(planLinesStale(p, [{ text: "Hi!", speaker: "Ram" }])).toBe(false);
  });
});

describe("rendering a plan with lines (D686)", () => {
  const two: MultishotCut[] = [{ id: "c1", text: "", seconds: 4 }, { id: "c2", text: "", seconds: 4 }];
  const plan: MultishotPlan = {
    version: 1, look: "",
    lines: [
      { id: "L1", castId: null, speaker: "narrator", narrator: true, text: "Sale today.", delivery: "", language: "" },
      { id: "L2", castId: "ramya", speaker: "Ramya", narrator: false, text: "Come in!", delivery: "", language: "" },
    ],
    people: [{ castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "pink kurta", voice: "woman, 30s" }],
    beats: [
      { cutId: "c1", text: "A shop front.", people: [], speech: [{ lineId: "L1", to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [], runsInto: null }] },
      { cutId: "c2", text: "Ramya waves.", people: ["ramya"], speech: [{ lineId: "L2", to: "camera", onScreen: true, delivery: "", gesture: "", listeners: [], runsInto: null }] },
    ],
  };

  it("says each line in its shot, with no block above the shots", () => {
    const out = renderPlan(plan, two, OMNI, ["n1"], [{ text: "Sale today.", speaker: "narrator" }]);
    expect(out).not.toContain("Spoken over the whole sequence");
    expect(out.split("\n")[0]).toBe('[0-4s] A shop front. Voiceover, off-screen: "Sale today." Nobody on screen speaks.');
    expect(out.split("\n")[1]).toMatch(/^\[4-8s\] Ramya waves\. Ramya \(.+, pink kurta; voice: woman, 30s\) says on camera straight to the camera: "Come in!" Only Ramya's lips move\.$/);
    expect(out).not.toContain("@[");
  });

  it("names the voice reference instead of the voice when one is sent", () => {
    const out = renderPlan(plan, two, SEEDANCE, ["n1"], undefined, { voiceRefs: { ramya: 1 } });
    expect(out).toContain("in the voice of @Audio 1");
    expect(out).not.toContain("voice: woman");
  });

  it("cites the person in the speech, and counts the speech against the shot's budget", () => {
    expect([...planCitedRefIds(plan, OMNI, ["n1"])]).toEqual(["n1"]);
    expect(planMissingRefs(plan, OMNI, []).map((r) => r.id)).toEqual(["n1"]);
    const long = { ...plan, lines: [{ ...plan.lines![0], text: "x ".repeat(300) }] };
    expect(checkPlanLimits(long, two, KLING, ["n1"]).ok).toBe(false);
  });

  it("puts semicolons in Kling's speech out of the way", () => {
    const semi = { ...plan, lines: [{ ...plan.lines![0], text: "Sale; today." }, plan.lines![1]] };
    expect(renderPlan(semi, two, KLING, ["n1"])).toContain('"Sale, today."');
  });
});

describe("frontForSheet (D691)", () => {
  it("names a person by their front picture where the writer cited the sheet", () => {
    expect(frontForSheet("Kuber's @[Kuber profile sheet](n1:sheet) forehead shines", ["n1", "n1:sheet"]))
      .toBe("Kuber's @[Kuber](n1) forehead shines");
  });
  it("leaves a sheet whose front is not sent, and other chips, alone", () => {
    expect(frontForSheet("@[Kuber profile sheet](n1:sheet)", ["n1:sheet"])).toBe("@[Kuber profile sheet](n1:sheet)");
    expect(frontForSheet("@[Pantry](p1)", ["p1"])).toBe("@[Pantry](p1)");
  });
});
