import { describe, it, expect } from "vitest";
import { buildMultishotUserTurn } from "../resolve-inputs";
import type { MultishotCut } from "../multishot-cuts";

const cuts: MultishotCut[] = [
  { id: "c1", text: "close on keys", seconds: 2 },
  { id: "c2", text: "cab door", seconds: 3 },
];

describe("buildMultishotUserTurn", () => {
  // getNodeOutput renders a Multishot node's cut ladder as text so the connected-input panels
  // stop showing "No content yet.". That text must NOT also arrive here as a generic upstream
  // block: the shots already have their own block below, carrying the cutIds and per-shot
  // steers the writer has to echo. Stated twice, in two formats, only one of which has ids,
  // the writer can answer the wrong one.
  it("does not restate the multishot upstream, whose cuts already have their own block", () => {
    const turn = buildMultishotUserTurn({
      clientContext: "",
      upstream: [
        {
          nodeId: "n1",
          versionId: null,
          label: "Multishot",
          type: "multishot",
          text: "Shot 1 (2s): close on keys\nShot 2 (3s): cab door",
        },
      ],
      cuts,
      instruction: "",
      cutInstructions: {},
    });
    expect(turn).not.toContain("Multishot:");
    expect(turn).not.toContain("Shot 1 (2s):");
    // The shots survive exactly once, in the block that carries their cutIds.
    expect(turn.match(/close on keys/g)).toHaveLength(1);
    expect(turn).toContain("cutId: c1");
  });

  it("still carries other upstream nodes' text", () => {
    const turn = buildMultishotUserTurn({
      clientContext: "",
      upstream: [
        { nodeId: "n2", versionId: null, label: "Script", type: "script", text: "the reel brief" },
      ],
      cuts,
      instruction: "",
      cutInstructions: {},
    });
    expect(turn).toContain("Script:");
    expect(turn).toContain("the reel brief");
  });

  it("lists every shot with its id, text and seconds", () => {
    const turn = buildMultishotUserTurn({
      clientContext: "",
      upstream: [],
      cuts,
      instruction: "",
      cutInstructions: {},
    });
    expect(turn).toContain("c1");
    expect(turn).toContain("close on keys");
    expect(turn).toContain("2s");
    expect(turn).toContain("c2");
    expect(turn).toContain("cab door");
  });

  // A cut's own steer must sit WITH that cut, not in a separate list the writer has to align.
  // Three cuts, each with its OWN distinct steer, so we can prove each steer lands strictly
  // inside its own shot's block — bounded by that shot's header on one side and either the
  // NEXT shot's header or the end of the shots section on the other. A weaker check (e.g. "the
  // steer appears somewhere after this cut's id") would still pass against an implementation
  // that emits all shots first and appends the steers afterward as a parallel list — exactly
  // the regression this test exists to catch, since a trailing list still sits "after" every
  // shot's id.
  it("attaches each cut's instruction to its own shot, not a parallel trailing list", () => {
    const cuts3: MultishotCut[] = [
      { id: "c1", text: "close on keys", seconds: 2 },
      { id: "c2", text: "cab door", seconds: 3 },
      { id: "c3", text: "driving off", seconds: 4 },
    ];
    const turn = buildMultishotUserTurn({
      clientContext: "",
      upstream: [],
      cuts: cuts3,
      instruction: "",
      cutInstructions: { c2: "hold on the handle", c3: "wide shot, no dialogue" },
    });

    // Each cut's block: from ITS OWN header to whichever comes first — the next shot's header,
    // or the end of the string (the last cut has no "next header" to bound it).
    const c1Start = turn.indexOf("cutId: c1");
    const c2Start = turn.indexOf("cutId: c2");
    const c3Start = turn.indexOf("cutId: c3");
    expect(c1Start).toBeGreaterThanOrEqual(0);
    expect(c2Start).toBeGreaterThan(c1Start);
    expect(c3Start).toBeGreaterThan(c2Start);

    const c1Block = turn.slice(c1Start, c2Start);
    const c2Block = turn.slice(c2Start, c3Start);
    const c3Block = turn.slice(c3Start);

    // Each steer lands inside its OWN block...
    expect(c2Block).toContain("hold on the handle");
    expect(c3Block).toContain("wide shot, no dialogue");

    // ...and nowhere else — in particular not in a later cut's block, which is where a
    // trailing parallel steers list would land instead.
    expect(c1Block).not.toContain("hold on the handle");
    expect(c1Block).not.toContain("wide shot, no dialogue");
    expect(c2Block).not.toContain("wide shot, no dialogue");
    expect(c3Block).not.toContain("hold on the handle");
  });

  it("includes the sequence-wide steer once", () => {
    const turn = buildMultishotUserTurn({
      clientContext: "",
      upstream: [],
      cuts,
      instruction: "punchy and everyday",
      cutInstructions: {},
    });
    expect(turn.match(/punchy and everyday/g)).toHaveLength(1);
  });

  it("includes brand context when present and omits the heading when not", () => {
    const withCtx = buildMultishotUserTurn({
      clientContext: "CHUPPS makes sandals",
      upstream: [],
      cuts,
      instruction: "",
      cutInstructions: {},
    });
    expect(withCtx).toContain("CHUPPS makes sandals");
    const without = buildMultishotUserTurn({
      clientContext: "",
      upstream: [],
      cuts,
      instruction: "",
      cutInstructions: {},
    });
    expect(without).not.toMatch(/Brand context/);
  });
});

// D262 — the look may only come from what the script states. Its production notes are where a
// script states lighting, grade and time of day, so they must reach the writer.
describe("buildMultishotUserTurn script notes", () => {
  const base = { clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {} };

  it("carries the script's production notes when present", () => {
    const turn = buildMultishotUserTurn({ ...base, scriptNotes: "Golden hour. Desaturated grade." });
    expect(turn).toContain("Golden hour. Desaturated grade.");
    expect(turn).toMatch(/production notes/i);
  });

  it("omits the heading when the script has none", () => {
    expect(buildMultishotUserTurn({ ...base, scriptNotes: "  " })).not.toMatch(/production notes/i);
    expect(buildMultishotUserTurn(base)).not.toMatch(/production notes/i);
  });
});

// D442 — the operator's rules for every shot reach the writer as input, never as text to write.
describe("buildMultishotUserTurn rules for every shot", () => {
  const base = { clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {} };

  it("carries the rules when present, marked as not to be restated", () => {
    const turn = buildMultishotUserTurn({ ...base, rules: "The phone stays in his left hand." });
    expect(turn).toContain("The phone stays in his left hand.");
    expect(turn).toMatch(/Rules for every shot.*never restate them/);
  });

  it("omits the block when there are none", () => {
    expect(buildMultishotUserTurn({ ...base, rules: "  " })).not.toMatch(/Rules for every shot/);
    expect(buildMultishotUserTurn(base)).not.toMatch(/Rules for every shot/);
  });
});

// D652 — a camera the operator chose is added by code, so the writer is told it and told to add none.
describe("buildMultishotUserTurn chosen cameras", () => {
  const base = { clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {} };

  it("names the chosen move under its own shot only, with the no-camera order", () => {
    const turn = buildMultishotUserTurn({ ...base, cameras: { c2: "static" } });
    const [shot1, shot2] = turn.split("Shot 2 — cutId: c2");
    expect(shot1).not.toContain("Camera chosen by the operator");
    expect(shot2).toContain(
      "Camera chosen by the operator (added to this beat for you): a locked-off static frame with no camera movement. Write no camera move, framing change or zoom in this beat.",
    );
  });

  it("says nothing for no camera, Auto or an unknown value", () => {
    const cases: (Record<string, string> | undefined)[] = [undefined, {}, { c1: "auto" }, { c1: "dolly-zoom" }];
    for (const cameras of cases) {
      expect(buildMultishotUserTurn({ ...base, cameras })).not.toContain("Camera chosen");
    }
  });
});

// D267 (Task 5) — inverts BUG-009's fix. Handing the writer the WHOLE reel's voiceover under
// "every line must appear exactly once" was unsatisfiable on a short sequence: asked to place six
// lines into one beat, the writer kept one and dropped the rest — once writing CLIP 6's CTA into
// CLIP 1's kitchen beat, trading the shot's own action away to fit it. The writer is no longer
// asked to write the words at all: `renderPlan` (multishot-plan.ts) appends each cut's own
// voiceover to its beat in code. What the writer still gets is CONTEXT — which shot has a line,
// spoken by whom, on-screen or off — so it can frame a talking face or leave the scene silent for
// narration (MULTISHOT_VOICEOVER, multishot-prompt-generate.ts), and (for a model with a per-cut
// ceiling) how much room the line leaves in that shot's beat.
// D307 — cuts carry no voiceover of their own; every line reaches the writer through the
// sequence block (resolveMultishotPromptInputs folds an older node's cut lines into it).
describe("buildMultishotUserTurn — no per-shot voiceover (D307)", () => {
  const base = { clientContext: "", upstream: [], instruction: "", cutInstructions: {} };
  const cutsWithVo: MultishotCut[] = [
    { id: "c1", text: "keys", seconds: 2, voiceover: [{ text: "To work.", speaker: "narrator", delivery: "warm" }] },
    { id: "c2", text: "cab", seconds: 2 },
  ];

  it("never states a line against a shot, nor a per-shot budget for it", () => {
    const turn = buildMultishotUserTurn({ ...base, cuts: cutsWithVo, maxCutChars: 512 });
    expect(turn).not.toContain("Voiceover on this shot");
    expect(turn).not.toContain("Room for your beat");
  });
});

describe("buildMultishotUserTurn — sequence voiceover (D286)", () => {
  const base = { clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {} };

  it("states lines that play over every shot, once, above the shots", () => {
    const turn = buildMultishotUserTurn({
      ...base,
      sequenceVoiceover: [{ text: "Made slowly, by hand.", speaker: "narrator" }],
    });
    expect(turn).toContain("Voiceover across the whole sequence");
    expect(turn).toContain('narrator (off-screen): "Made slowly, by hand."');
    expect(turn.indexOf("whole sequence")).toBeLessThan(turn.indexOf("cutId: c1"));
    expect(turn.match(/Made slowly/g)).toHaveLength(1);
  });

  it("adds nothing when there are no sequence lines", () => {
    expect(buildMultishotUserTurn({ ...base, sequenceVoiceover: [] })).not.toContain("whole sequence");
  });
});

// D455 — the Direction is an order the beats must carry; the video model never reads it.
describe("buildMultishotUserTurn, the operator's direction (D455)", () => {
  const turn = buildMultishotUserTurn({
    clientContext: "",
    upstream: [],
    cuts,
    instruction: "She should be barefoot",
    cutInstructions: { c2: "close the door slowly" },
    sequenceVoiceover: [{ speaker: "Narrator", text: "Every step counts." } as never],
  });

  it("labels the direction as orders that outrank the rest, to write into the beats", () => {
    expect(turn).toContain(
      "The operator's direction. It outranks everything above and the shot text. These are orders: write each one into every beat it touches (FOLLOWING THE DIRECTION).\nShe should be barefoot",
    );
  });

  // D616 — the last thing the writer reads before the shots: after the voiceover, right above them.
  it("sits directly above the shots, after the voiceover", () => {
    expect(turn.indexOf("Every step counts.")).toBeLessThan(turn.indexOf("She should be barefoot"));
    expect(turn.indexOf("She should be barefoot")).toBeLessThan(turn.indexOf("Shots (return exactly"));
  });

  it("labels a shot's own instruction as an order for that beat", () => {
    expect(turn).toContain("Operator's order for THIS shot (write it into this beat): close the door slowly");
  });
});

// D458, D617 — a camera note or a setting in the production notes is for the shots it fits, not every beat.
describe("buildMultishotUserTurn, the script's production notes (D458, D617)", () => {
  it("says the notes are the reel as a whole, each note only for the shots it fits", () => {
    const turn = buildMultishotUserTurn({
      clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {},
      scriptNotes: "Handheld, top-down on the bowl. Natural light.",
    });
    expect(turn).toContain("The script's production notes (the reel as a whole; a setting, look or camera note in them is only for the shots it fits):\nHandheld, top-down on the bowl.");
  });
});

// D621 — whose story it is: the context sits right before the shots, and each shot says who is on
// screen when the script does.
describe("buildMultishotUserTurn story", () => {
  const base = { clientContext: "", upstream: [], cuts, instruction: "", cutInstructions: {} };
  const story = { purpose: "A retired man learns to pay by phone.", before: [{ label: "S1", text: "His daughter shows him a phone." }], onScreen: { c1: ["Papa (the lead)", "Vendor"] } };

  it("puts the story context right before the shots, and who is on screen under the shot", () => {
    const turn = buildMultishotUserTurn({ ...base, story });
    const at = turn.indexOf("Story context (to read, never to write");
    expect(at).toBeGreaterThan(-1);
    expect(at).toBeLessThan(turn.indexOf("Shots (return exactly"));
    expect(turn).toContain("Shot text: close on keys\n  On screen (from the script): Papa (the lead), Vendor");
    expect(turn).toContain("Shot text: cab door");
    expect(turn).not.toContain("cab door\n  On screen");
  });

  it("adds nothing when there is no story", () => {
    const turn = buildMultishotUserTurn({ ...base, story: { purpose: "", before: [], onScreen: {} } });
    expect(turn).not.toContain("Story context");
    expect(turn).not.toContain("On screen (from the script)");
    expect(buildMultishotUserTurn(base)).not.toContain("Story context");
  });
});
