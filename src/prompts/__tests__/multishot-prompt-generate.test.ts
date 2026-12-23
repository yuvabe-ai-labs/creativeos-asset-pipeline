import { describe, it, expect } from "vitest";
import { clientTermsIn } from "@/lib/scripts/copilot/client-terms";
import {
  multishotPromptGenerate,
  multishotCore,
  MULTISHOT_PROMPT_ID,
  MULTISHOT_BEAT_SCHEMA,
  refineInstruction,
  MULTISHOT_PLAN_SCHEMA,
  planSchemaForCuts,
  beatSchemaFor,
  referenceIdentificationBlock,
} from "../multishot-prompt-generate";
import { multishotPromptFor } from "../multishot-prompt-for";
import { multishotPromptKling, MULTISHOT_KLING_PROMPT_ID } from "../multishot-prompt-kling";
import { MULTISHOT_MODELS } from "@/lib/nodes/multishot-models";
import { KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID, GEMINI_OMNI_MODEL_ID } from "@/lib/ai-models/model-ids";
import { REF_ROLES } from "@/lib/nodes/ref-roles";
import { MULTISHOT_AUTHORING_MODEL, SUBJECT_SILENT_CAMERA } from "../video-prompt-generate";

const omni = multishotPromptGenerate().system;
const kling = multishotPromptKling().system;
const seedance = multishotPromptFor(SEEDANCE_MODEL_ID).system;

/** Every writer, so a shared rule is checked on all three: a writer that lost one would quietly drift. */
const writers = [
  ["Omni", omni],
  ["Kling", kling],
  ["Seedance", seedance],
] as const;

describe("multishotPromptGenerate", () => {
  const spec = multishotPromptGenerate();

  it("carries a stable id for the version record", () => {
    expect(spec.id).toBe(MULTISHOT_PROMPT_ID);
    expect(spec.id).toMatch(/^multishot-prompt-generate@/);
  });

  // The route passes spec.model straight to openai.chat.completions.create.
  it("names the model it runs on", () => {
    expect(spec.model).toBe(MULTISHOT_AUTHORING_MODEL);
  });

  // The schema is the contract parsePlan validates against. If they disagree, every generation
  // is rejected at full price.
  // D319 — `references` is scratch work and comes FIRST, because strict structured output generates
  // in schema order and the point is to read the images before writing.
  // D615 — `notes` comes LAST: what the writer could not decide is only known once it has written.
  it("asks for a reference reading, then beats keyed by cutId, then notes", () => {
    const props = spec.schema.properties;
    expect(Object.keys(props)).toEqual(["references", "beats", "notes"]);
    expect(props.notes.type).toBe("array");

    const beat = props.beats.items;
    expect(Object.keys(beat.properties).sort()).toEqual(["cutId", "text"]); // the canonical schema; mentions are added per request (planSchemaForCuts)
    // Durations are the operator's, taken from the cuts. Offering the writer a `seconds` field
    // would let it break the budget the whole design protects.
    expect(Object.keys(beat.properties)).not.toContain("seconds");
  });

  // OpenAI structured outputs with strict: true REQUIRE additionalProperties: false and a complete
  // `required` array at EVERY level of the schema. Missing either breaks generation at full price.
  it("is a valid strict-mode schema at the root, the beat and the reading", () => {
    const root = spec.schema;
    expect(root.additionalProperties).toBe(false);
    expect([...root.required].sort()).toEqual(["beats", "notes", "references"]);

    const beat = root.properties.beats.items;
    expect(beat.additionalProperties).toBe(false);
    expect([...beat.required].sort()).toEqual(["cutId", "text"]);

    const reading = root.properties.references.items;
    expect(reading.additionalProperties).toBe(false);
    expect([...reading.required].sort()).toEqual(Object.keys(reading.properties).sort());
  });

  // D443 — the reading's role and name label each image in the video request, so the role is an
  // enum the code can switch on, never free text.
  it("reads each reference into a role from a fixed list and a short name", () => {
    const reading = spec.schema.properties.references.items;
    expect(reading.properties.role.enum).toEqual([...REF_ROLES]);
    expect(reading.required).toContain("name");
  });

  it("is the shared core with no model rules", () => {
    expect(spec.system).toContain(multishotCore("", "timecode"));
  });
});

describe("narrow refine schemas", () => {
  it("the beat schema asks for the text alone", () => {
    expect(MULTISHOT_BEAT_SCHEMA.required).toEqual(["references", "text"]);
    expect(MULTISHOT_BEAT_SCHEMA.additionalProperties).toBe(false);
    expect(Object.keys(MULTISHOT_BEAT_SCHEMA.properties)).toEqual(["references", "text"]);
  });
});

describe("refineInstruction", () => {
  const plan = { version: 1 as const, look: "Warm low sun.", beats: [{ cutId: "c1", text: "Keys." }] };

  // D442 — the beats travel as context; the rules are the operator's and never sent to copy back.
  it("names the beat being rewritten and carries the beats as context", () => {
    const out = refineInstruction({ scope: "cut", cutId: "c1", note: "", plan });
    expect(out).toContain("c1");
    expect(out).toContain("Keys.");
    expect(out).not.toContain("Warm low sun.");
    expect(out).toMatch(/only the text for that shot/i);
  });

  // D652 — a camera reaches the writer in the shot list, never as a plan field to copy back.
  it("sends the beats' text without their cameras", () => {
    const out = refineInstruction({
      scope: "cut",
      cutId: "c1",
      note: "",
      plan: { beats: [{ cutId: "c1", text: "Keys.", camera: "static" } as { cutId: string; text: string }] },
    });
    expect(out).toContain("Keys.");
    expect(out).not.toContain("static");
  });

  // A one-off steer and a permanent brief are different things. Folding the note into the standing
  // instruction would make "try it darker" part of the shot's definition on every later generate.
  it("puts the note in its own block, only when there is one", () => {
    const withNote = refineInstruction({ scope: "cut", cutId: "c1", note: "colder", plan });
    expect(withNote).toContain("Apply this change, and only this change: colder");

    const without = refineInstruction({ scope: "cut", cutId: "c1", note: "   ", plan });
    expect(without).not.toContain("Apply this change");
  });

  // Scope "all" used to return "" unconditionally, so a whole-sequence note was recorded on the
  // version row but never reached the model.
  it("carries the note on a whole-sequence refine, without the narrow scopes' framing", () => {
    const out = refineInstruction({ scope: "all", cutId: null, note: "punchier", plan });
    expect(out).toContain("punchier");
    expect(out).not.toMatch(/everything else stays as it is/i);
  });

  // "Change shots 5 and 6" is only answerable if the writer can SEE the beats it is meant to
  // leave alone.
  it("sends the current plan and asks for untouched beats back verbatim", () => {
    const out = refineInstruction({ scope: "all", cutId: null, note: "change shot 2", plan });
    expect(out).toContain(JSON.stringify({ beats: plan.beats }, null, 2));
    expect(out).toMatch(/rewrite ONLY those/);
    expect(out).toMatch(/character for character/i);
    expect(out).toMatch(/If the change names no shot in particular, rewrite the whole sequence/i);
  });

  // A plain Generate must still write fresh. Handing it the previous output would anchor it to
  // the very thing it is replacing.
  it("does not send the plan when there is no note", () => {
    expect(refineInstruction({ scope: "all", cutId: null, note: "  ", plan })).toBe("");
  });

  it("omits the preservation block on a first generate, which has no plan", () => {
    const out = refineInstruction({ scope: "all", cutId: null, note: "punchier", plan: { beats: [] } });
    expect(out).toContain("punchier");
    expect(out).not.toMatch(/character for character/i);
  });

  // Left unguarded, a cut refine with no cutId falls through to "Rewrite ONLY the beat whose cutId
  // is null", sent straight to the model. Throwing turns a silent bad prompt into a loud error.
  it("throws rather than emit a broken instruction for a cut refine with no cutId", () => {
    expect(() => refineInstruction({ scope: "cut", cutId: null, note: "", plan })).toThrow(/cutId/);
  });
});

// The fix for the intermittent "The writer referenced a shot that isn't in this node." 422: with
// `enum`, strict structured outputs constrain decoding, so a foreign id is unrepresentable.
describe("planSchemaForCuts", () => {
  const CUT_IDS = ["9f1c3a7e-2b44-4d51-8a0e-1c7d6f0b2e93", "0b8e5d21-7c3f-42aa-9de4-5f6a1b8c0d77"];
  const HANDLES = ["maya", "red-sliders"];
  const cutIdSchema = (schema: Record<string, unknown>) =>
    (schema.properties as Record<string, { items: { properties: { cutId: Record<string, unknown> } } }>)
      .beats.items.properties.cutId;

  it("constrains cutId to exactly the ids it was given", () => {
    expect(cutIdSchema(planSchemaForCuts(CUT_IDS, HANDLES)).enum).toEqual(CUT_IDS);
  });

  it("does not admit an id the node does not have", () => {
    const allowed = cutIdSchema(planSchemaForCuts(CUT_IDS, HANDLES)).enum as string[];
    expect(allowed).not.toContain("9f1c3a7e-2b44-4d51-8a0e-1c7d6f0b2e83");
  });

  it("stays a valid strict-mode schema, with the reading first and the notes kept", () => {
    const schema = planSchemaForCuts(CUT_IDS, HANDLES) as {
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, { items?: { additionalProperties: boolean; required: string[] } }>;
    };
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(["beats", "notes", "references"]);
    expect(Object.keys(schema.properties)).toEqual(["references", "beats", "notes"]);

    const beat = schema.properties.beats.items!;
    expect(beat.additionalProperties).toBe(false);
    expect([...beat.required].sort()).toEqual(["cutId", "mentions", "text"]);
  });

  // Built per request from a module-level constant: a mutating implementation would leak one node's
  // cut ids into the next request's schema.
  it("leaves the canonical schema untouched", () => {
    planSchemaForCuts(CUT_IDS, HANDLES);
    expect(MULTISHOT_PLAN_SCHEMA.properties.beats.items.properties.cutId).not.toHaveProperty("enum");
  });

  // `enum: []` is unsatisfiable and OpenAI rejects the request outright.
  it("leaves cutId unconstrained when there are no cuts", () => {
    expect(cutIdSchema(planSchemaForCuts([], HANDLES))).toBe(MULTISHOT_PLAN_SCHEMA.properties.beats.items.properties.cutId);
  });

  // Sound only while every writer answers against the one schema (D238).
  it("is derived from the schema every writer actually answers against", () => {
    for (const m of MULTISHOT_MODELS) {
      expect(multishotPromptFor(m.id).schema, m.label).toBe(MULTISHOT_PLAN_SCHEMA);
    }
  });
});

// D615 — the shared core. A review of production plans found the writer keeping 41% of a shot's
// words, splitting chained moves, letting a storyboard override the shot text, adding sound nobody
// asked for, dropping the operator's reference placeholders and guessing which product a shot meant.
describe("one order of authority (D615)", () => {
  it.each(writers)("%s: ranks direction, shot text, references, production notes, brand", (_, system) => {
    const order = ["WHAT DECIDES WHAT", "1. The operator's direction", "2. The shot text", "3. The reference images", "4. The script's production notes", "5. The brand context"];
    const at = order.map((s) => system.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(system).toMatch(/Anything a higher input leaves open, a lower one may fill/);
  });

  // D455 — "Ram should be barefoot" was obeyed by dropping his sneakers, never by saying barefoot.
  // D616 — production directions that were missed: "follow this storyboard" (named, never described),
  // "make it cinematic" (nothing changed), an infographic the graphics rule left out.
  it.each(writers)("%s: the direction outranks the prompt's own rules, bar three", (_, system) => {
    expect(system).toMatch(/FOLLOWING THE DIRECTION\nThe direction outranks every other rule in this prompt too/);
    expect(system).toMatch(/Only three rules stand above it: one beat per shot with its cutId, no reference\s+tokens, and never writing the voiceover's words/);
    expect(system).toMatch(/an\s+order is followed only by writing it into every beat it touches/);
  });

  it.each(writers)("%s: keeps a must-not order as a sentence, and writes a changed picture", (_, system) => {
    expect(system).toMatch(/An order about what must not\s+happen stays a plain sentence in each beat \("No one speaks\."\)/);
    expect(system).toMatch(/barefoot on\s+the rug/);
    expect(system).not.toMatch(/plain positive words/);
  });

  it.each(writers)("%s: following a reference means writing out what it shows", (_, system) => {
    expect(system).toMatch(/An order to follow a reference/);
    expect(system).toMatch(/Naming the picture is not following it/);
    expect(system).toMatch(/unless the direction says to follow it \(see FOLLOWING THE DIRECTION\)/);
  });

  it.each(writers)("%s: a style order becomes concrete choices; graphics when the direction asks", (_, system) => {
    expect(system).toMatch(/never only by repeating\s+its word/);
    expect(system).toMatch(/the direction asking for them is enough/);
    expect(system).toMatch(/unless the direction asks for them in the video/);
    expect(system).toMatch(/note it only if the operator must change something/);
  });

  // D262 — the brand context is never a source of setting.
  it.each(writers)("%s: the brand context never sets the scene", (_, system) => {
    expect(system).toMatch(/never a source\s+of setting, weather or time of day/);
    expect(system).not.toMatch(/wet asphalt/i);
  });

  // D442 — the operator's rules are sent as written; no writer composes a look.
  it.each(writers)("%s: obeys the rules for every shot and writes no look", (_, system) => {
    expect(system).toMatch(/RULES FOR EVERY SHOT/);
    expect(system).toMatch(/never restate, quote or paraphrase them/);
    expect(system).toMatch(/Do not write a look or\s+atmosphere paragraph/);
    expect("look" in MULTISHOT_PLAN_SCHEMA.properties).toBe(false);
  });
});

describe("the shot text is the brief (D615)", () => {
  it.each(writers)("%s: one beat per shot, its cutId echoed", (_, system) => {
    expect(system).toMatch(/exactly one beat per shot, echoing that shot's `cutId` exactly/);
  });

  it.each(writers)("%s: carries every kind of specific the shot text states", (_, system) => {
    expect(system).toMatch(/KEEP THE SHOT'S OWN WORDS/);
    for (const kind of [
      /exact numbers: frame rates, speeds, angles/,
      /what must stay the same or must not happen/,
      /the quality and realism wording the person chose/,
      /light, colour and time of day/,
      /camera body, lens, aperture and depth of field/,
      /a transition or cut/,
      /the motion and physics it describes/,
      /the sound it calls for/,
      /a reference placeholder the operator left/,
    ]) expect(system).toMatch(kind);
    expect(system).toMatch(/where a length limit forces a cut, these are the last words to go/);
  });

  // 43 production shots chained moves; the old "one dominant action" rule kept 22 of them.
  it.each(writers)("%s: keeps chained moves and listed setups as one take", (_, system) => {
    expect(system).toMatch(/A SHOT WITH SEVERAL MOMENTS/);
    expect(system).toMatch(/keep every one, in its order, as one continuous take/);
    expect(system).toMatch(/say so in your notes/);
    expect(system).not.toMatch(/one dominant action/i);
  });

  it.each(writers)("%s: covers a shot with no text and the language of the beats", (_, system) => {
    expect(system).toMatch(/A SHOT WITH NO TEXT/);
    expect(system).toMatch(/Write every beat in English/);
  });

  it("names no brand, product or format in the shot-text rules", () => {
    const rules = omni.split("THE SHOT TEXT IS THE BRIEF")[1].split("WHAT YOU ADD")[0];
    // The placeholder example quotes the operator's own convention, not a brand.
    const withoutPlaceholder = rules.replace(/"Exact car reference-"/, "");
    expect(withoutPlaceholder).not.toMatch(/\b(toyota|hilux|vehicle|saree|shoe|sneaker)\b/i);
    expect(clientTermsIn(omni)).toEqual([]);
  });
});

describe("what the writer adds (D615, refines D263 and D457)", () => {
  it.each(writers)("%s: adds only a missing camera, grounding and reference names", (_, system) => {
    expect(system).toMatch(/Add only what a shot leaves open/);
    expect(system).toMatch(/Add nothing else: no actions, secondary motions, physics, sound or style words/);
    expect(system).toMatch(/Write handheld only when an input\s+asks for it/);
  });

  // The levitation bug: a crane clause made the product rise off its plinth. Do not tidy away.
  it.each(writers)("%s: carries the subject-silent camera guard", (_, system) => {
    expect(system).toContain(SUBJECT_SILENT_CAMERA);
  });

  // D458 — apple became jackfruit; an unlabelled tub got a brand.
  it.each(writers)("%s: props keep their names, worn products replace the person's own", (_, system) => {
    expect(system).toMatch(/PROPS KEEP THEIR NAMES/);
    expect(system).toMatch(/"plain, no label"/);
    expect(system).toMatch(/in place of their own item of that kind/);
  });

  // D457 — review and claim cards were rendered as real cards with garbled text.
  it.each(writers)("%s: graphics are left to the edit", (_, system) => {
    expect(system).toMatch(/On-screen graphics/);
    expect(system).toMatch(/added in the edit/);
    expect(system).toMatch(/hold no space for them/);
  });

  // The benchmark of 3 Dec 2026: a writer dropped "the text TOYOTA on the front of the car" under the
  // no-lettering rule meant for added graphics.
  it.each(writers)("%s: keeps lettering that is part of the product and that the shot names", (_, system) => {
    expect(system).toMatch(/Never add lettering, titles or signage\s+copy of your own/);
    expect(system).toMatch(/Lettering that is part of the product or the set and that the shot text names/);
    expect(system).not.toMatch(/Never write lettering, titles or signage copy\./);
  });

  it.each(writers)("%s: drops a rule for every shot that a shot text repeats", (_, system) => {
    expect(system).toMatch(/When a shot text repeats one\s+of these rules, leave that part out of the beat/);
  });

  it.each(writers)("%s: the avoid list bans only words the writer adds", (_, system) => {
    expect(system).toMatch(/AVOID ADDING\nNever add these on your own: "cinematic masterpiece"/);
    expect(system).toMatch(/When the shot text uses one, keep it/);
  });

  it("no longer asks any writer to narrate physics or choreography", () => {
    for (const [label, system] of writers) {
      for (const pattern of [/force verbs/i, /takes the weight/i, /heel-first/i, /30 degrees/i, /screen direction/i, /micro-detail/i]) {
        expect(system, `${label} ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});

// D267/D286 — the writer never writes the spoken words; renderPlan adds them. The rules now match
// what the writer is actually sent: one voiceover across the whole sequence.
describe("voiceover (D615)", () => {
  it.each(writers)("%s: never writes the words, frames an on-screen speaker, silences a narrator", (_, system) => {
    expect(system).toMatch(/plays over the whole sequence/);
    expect(system).toMatch(/Never write, quote or paraphrase them/);
    expect(system).toMatch(/spoken on screen by a named person/);
    expect(system).toMatch(/A narrator line: nobody on screen speaks/);
    // D687 — and placed lines: never their words, a narrator line never on camera.
    expect(system).toMatch(/Never\s+write, quote or paraphrase a line's words/);
    expect(system).toMatch(/A narrator line is always false/);
  });

  // D617 — Madras Sarees: the script gave Alisha a line, the shot had the aunties talk to her and the
  // operator wanted no one looking at the camera; the speaker rule turned her to the lens anyway.
  it.each(writers)("%s: a speaker looks where the direction or shot text says", (_, system) => {
    expect(system).toMatch(/they face the camera unless the direction or the shot text says where they look/);
    expect(system).toMatch(/the\s+camera only when it is said to "camera", unless the direction or the shot text says where they\s+look/);
    expect(system).not.toMatch(/keep their face visible\s+and toward the camera/);
  });

  // D693 — a speaker with their back to the camera, and a listener turning on every line.
  it.each(writers)("%s: lets people move naturally, never a speaker's back to the camera, one reaction a listener", (_, system) => {
    expect(system).toMatch(/Never a speaker with their back to the camera/);
    expect(system).toMatch(/let them move as people do in that moment/);
    expect(system).not.toMatch(/Nobody leaves their place/);
    expect(system).toMatch(/A person reacts at most once in a\s+shot/);
    expect(system).not.toMatch(/mouth closed/);
  });
});

// D617 — "Cinematic … transitioning into a dark tech studio" was written into every interior beat.
describe("production notes fill only the shots they fit (D617)", () => {
  it.each(writers)("%s: a setting or look in the notes is never repeated into every beat", (_, system) => {
    expect(system).toMatch(/4\. The script's production notes, and the rules of the reel's type\. They describe the reel as a\s+whole: a setting, look or camera note in them fills only the shots it fits, and is never repeated\s+into every beat\./);
  });
});

describe("references (D281, D319, D441, D491, D615)", () => {
  it.each(writers)("%s: gives every image a role, a stated role winning", (_, system) => {
    expect(system).toMatch(/A role the direction states always wins/);
    for (const role of ["BACKGROUND", "STORYBOARD", "CHARACTER", "PRODUCT", "BRAND MARK", "STYLE"]) {
      expect(system).toMatch(new RegExp(`- ${role}:`));
    }
  });

  it.each(writers)("%s: names a product or person and never describes them", (_, system) => {
    expect(system).toMatch(/exactly as in its reference/);
    expect(system).toMatch(/Never describe a product's colour, material, shape, label or logo/);
    expect(system).toMatch(/Never carry their backdrop, studio light or framing/);
  });

  it.each(writers)("%s: a brand mark is a graphic, never a product", (_, system) => {
    expect(system).toMatch(/BRAND MARK: a logo or wordmark\. It is a graphic, never an object/);
  });

  // The user's ask: no storyboard-restricted flow. A panel guides what a shot leaves open.
  it.each(writers)("%s: a storyboard guides, the shot text and direction win", (_, system) => {
    expect(system).toMatch(/STORYBOARD: guidance for what a shot leaves open/);
    expect(system).toMatch(/The shot text and the\s+direction always win over a panel/);
    expect(system).toMatch(/a panel never adds a moment the shot text does not have/);
    expect(system).not.toMatch(/the storyboard wins/i);
    expect(system).not.toMatch(/APPROVED PICTURE/);
  });

  // 26 production shots said "the car" with several cars attached; the writer guessed.
  it.each(writers)("%s: keeps the shot's own words when it cannot tell which product is meant", (_, system) => {
    expect(system).toMatch(/WHICH PRODUCT OR PERSON A SHOT MEANS/);
    expect(system).toMatch(/keep\s+the shot's own words \("the car"\) rather than guess, and say so in your notes/);
  });

  // D233 refined by D619 — the writer still writes no token, but lists which words mean which picture.
  it.each(writers)("%s: writes no reference tokens, lists mentions, keeps the operator's placeholders", (_, system) => {
    expect(system).not.toMatch(/DO NOT WRITE REFERENCE TOKENS/);
    expect(system).toMatch(/Never write a token or pointer into a beat's text: no <IMAGE_REF_0>, "reference image 2"/);
    expect(system).toMatch(/a reference placeholder the operator left/);
  });
});

describe("the writer's notes (D615)", () => {
  it.each(writers)("%s: returns notes only for what the operator must check", (_, system) => {
    expect(system).toMatch(/YOUR NOTES/);
    expect(system).toMatch(/Most plans need no notes; then return none/);
  });
});

describe("each model's own rules (D615)", () => {
  it("Kling keeps beats under its 512-character limit, cutting the shot's words last", () => {
    expect(kling).toMatch(/Keep each beat under 512 characters/);
    expect(kling).toMatch(/say in your notes which shot was cut/);
    expect(kling).toMatch(/TELLING THINGS APART/);
  });

  it("Seedance orders a beat's parts and writes sound only when asked", () => {
    expect(seedance).toMatch(/subject, action, scene, visual style, camera, sound/);
    expect(seedance).toMatch(/never split, repeat or list a part twice to fit this order/);
    expect(seedance).toMatch(/Write sound only when the shot text asks for it/);
    expect(seedance).toMatch(/Never add sound the shot does not\s+ask for/);
    expect(seedance).toMatch(/\(\) for music and <> for sound effects/);
    // D267 — the renderer owns dialogue; D445 — no subtitles on any model.
    expect(seedance).not.toContain("{} for dialogue");
    expect(seedance).not.toContain("【】");
  });

  it("Omni has neither model's rules", () => {
    expect(omni).not.toMatch(/512 characters|ORDER WITHIN A BEAT|TELLING THINGS APART/);
  });

  // The writer sees only its own prompt: a line that compares it to other models, cites a vendor
  // guide it never read, or leans on a request it never sees gives it nothing to act on.
  it.each(writers)("%s: every line stands on its own", (name, system) => {
    const others = { Omni: /\b(Kling|Seedance|Veo)\b/, Kling: /\b(Seedance|Veo|Gemini)\b|\bOmni's\b/, Seedance: /\b(Kling|Veo|Omni)\b/ }[name];
    expect(system).not.toMatch(others);
    expect(system).not.toMatch(/other (two )?models|vendor's own|own guide|guide states|the API|request carries|paid for/i);
  });

  // D695 — a note is something to fix, never a report of a rule the writer followed.
  it.each(writers)("%s: notes only what the operator must fix", (_, system) => {
    expect(system).toContain("A note is for something the operator must fix before generating");
    expect(system).toMatch(/Never note what you did by the rules: something kept out of view/);
    expect(system).not.toContain("an\ninput you could not follow and why");
  });

  it("bumps every prompt id", () => {
    expect(MULTISHOT_PROMPT_ID).toBe("multishot-prompt-generate@34");
    expect(MULTISHOT_KLING_PROMPT_ID).toBe("multishot-prompt-kling@32");
    expect(multishotPromptFor(SEEDANCE_MODEL_ID).id).toBe("multishot-prompt-seedance@30");
  });
});

describe("D619 mentions", () => {
  it("replaces the no-tokens block with MENTIONS and the best-fit rule, in every writer", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).not.toContain("DO NOT WRITE REFERENCE TOKENS");
      expect(s).toContain("MENTIONS");
      expect(s).toContain("SEVERAL PICTURES OF ONE THING");
      expect(s).toContain("never linked to the name of a person in the shot");
    }
    expect(referenceIdentificationBlock("timecode")).toContain("never a pronoun");
    expect(MULTISHOT_PROMPT_ID).toBe("multishot-prompt-generate@34");
  });

  it("holds each mention to the attached handles, after the text", () => {
    const s = planSchemaForCuts(["c1", "c2"], ["ananya", "red-sliders"]) as any;
    const item = s.properties.beats.items;
    expect(item.required).toEqual(["cutId", "text", "mentions"]);
    expect(Object.keys(item.properties)).toEqual(["cutId", "text", "mentions"]);
    expect(item.properties.mentions.items.properties.ref.enum).toEqual(["ananya", "red-sliders"]);
    expect(item.properties.cutId.enum).toEqual(["c1", "c2"]);
    const b = beatSchemaFor(["ananya"]) as any;
    expect(b.required).toEqual(["references", "text", "mentions"]);
    expect(b.properties.mentions.items.properties.ref.enum).toEqual(["ananya"]);
  });

  it("asks for no mentions when no picture is attached", () => {
    const s = planSchemaForCuts(["c1"], []) as any;
    expect(s.properties.beats.items.properties.mentions.maxItems).toBe(0);
  });
});

describe("D620 mention roles", () => {
  it("tells every writer about things, moments and the whole shot, and the Composite rules", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).toContain('- "moment": a picture that shows one moment of this shot');
      expect(s).toContain('- "shot": a picture that shows this whole shot');
      expect(s).toContain('What a picture was "made from" and what it was "asked for" are the operator\'s own words: facts.');
      expect(s).toContain("still list the plain product or person picture as the \"thing\"");
      expect(s).toContain('"the reference", "the exact scene"');
    }
  });

  it("asks each mention for its role, between the handle and the words", () => {
    const item = (planSchemaForCuts(["c1"], ["ananya"]) as any).properties.beats.items.properties.mentions.items;
    expect(item.required).toEqual(["ref", "role", "phrase"]);
    expect(Object.keys(item.properties)).toEqual(["ref", "role", "phrase"]);
    expect(item.properties.role.enum).toEqual(["thing", "moment", "shot"]);
    expect((beatSchemaFor(["ananya"]) as any).properties.mentions.items.properties.role.enum).toEqual(["thing", "moment", "shot"]);
    expect((planSchemaForCuts(["c1"], []) as any).properties.beats.items.properties.mentions.items.required).toEqual(["ref", "role", "phrase"]);
  });
});

describe("D621 who a shot follows", () => {
  it("tells every writer to use the on-screen people and to read an unnamed he/she as the person the story follows", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).toContain("When a shot says who is on screen, those are the people in it");
      expect(s).toMatch(/It never\s+means a person this shot names only by a role \("one vendor", "the waiter"\)/);
      expect(s).toMatch(/link no one for it, and say so in your notes/);
    }
  });
});

describe("D622 connected pictures", () => {
  it("tells every writer to use each connected picture where it fits, a frame sheet as its shot's look", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).toContain("Every picture here was connected on purpose: list each one in every beat it fits.");
      expect(s).toContain('"Script shot: S2"');
      expect(s).toMatch(/A frame sheet \(a generated picture of several frames\) is listed as "shot" in the beat whose shot it\s+was made for/);
      expect(s).not.toContain("only in a beat\n  whose text asks to follow a storyboard or sequence");
    }
  });
});

describe("D687 speech in the plan schema", () => {
  type SchemaNode = { required?: string[]; enum?: string[]; maxItems?: number; properties: Record<string, SchemaNode>; items: SchemaNode };
  const root = (s: unknown) => s as SchemaNode;
  const item = (s: unknown) => root(s).properties.beats.items;

  it("holds lines, people and listeners to this write's ids and handles, after the mentions", () => {
    const s = planSchemaForCuts(["c1"], ["ramya", "box"], { lineIds: ["L1", "L2"], people: ["ramya", "ram"] });
    const speech = item(s).properties.speech;
    expect(item(s).required).toEqual(["cutId", "text", "mentions", "speech"]);
    expect(Object.keys(item(s).properties)).toEqual(["cutId", "text", "mentions", "speech"]);
    expect(speech.items.properties.lineId.enum).toEqual(["L1", "L2"]);
    expect(speech.items.properties.to.enum).toEqual(["ramya", "ram", "camera", "nobody"]);
    expect(speech.items.properties.listeners.items.properties.who.enum).toEqual(["ramya", "ram"]);
    expect(speech.items.required).toEqual(["lineId", "to", "onScreen", "delivery", "gesture", "listeners"]);
  });

  it("keeps today's schema with no lines, and allows no listeners with nobody in the clip", () => {
    expect(item(planSchemaForCuts(["c1"], [], undefined)).required).toEqual(["cutId", "text", "mentions"]);
    expect(item(planSchemaForCuts(["c1"], [], { lineIds: [], people: ["a"] })).properties.speech).toBeUndefined();
    const narration = planSchemaForCuts(["c1"], [], { lineIds: ["L1"], people: [] });
    expect(item(narration).properties.speech.items.properties.to.enum).toEqual(["camera", "nobody"]);
    expect(item(narration).properties.speech.items.properties.listeners.maxItems).toBe(0);
  });

  it("keeps notes last", () => {
    expect(root(planSchemaForCuts(["c1"], [], { lineIds: ["L1"], people: [] })).required).toEqual(["references", "beats", "notes"]);
  });

  it("tells every writer how to place lines", () => {
    for (const m of [GEMINI_OMNI_MODEL_ID, KLING_OMNI_MODEL_ID, SEEDANCE_MODEL_ID]) {
      const s = multishotPromptFor(m).system;
      expect(s).toContain("LINES\nWhen lines are given");
      expect(s).not.toContain("VOICEOVER\nWhen a voiceover is given");
    }
  });
});
