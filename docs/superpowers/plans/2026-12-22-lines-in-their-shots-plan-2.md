# Lines in their shots (plan 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Multishot writer places each script line in the shot where it is said, says who it is said to and who listens, and code builds every line into the prompt in fixed words, with each speaker's own voice where the model takes one and a described voice where it does not.

**Architecture:** The writer's schema gains `speech` per beat (a line id, who it is to, on or off camera, delivery, gesture and listeners), all ids and handles held to enums. It never writes a line's words or picks its speaker. Code checks the placement (one retry, then fixes it with a note), works out lines that run into the next shot, stores the lines and the people beside the plan, and renders the speech per model. Off-screen lines over a shot with people in it use the tested silent-shot form, and its avoid words go to the model's negative field or an "Avoid:" line. Seedance 2.5 gets one voice reference per speaker. Every other model gets each speaker's voice described in words.

**Tech Stack:** Next.js route handlers, OpenAI strict structured outputs (the writer and the picture-card model `gpt-6-luna`), Supabase JSON columns (no migration), Vitest.

**Before starting:** PR #190 (`platform-fixes`) must be merged into staging, then staging merged into this branch. That PR adds `camera` and `cameraAt` to `MultishotBeat` and changes `multishot-plan.ts`, the writers and the multishot-prompt route, which this plan builds on. Every code block below assumes its `MultishotBeat` (with `camera`, `cameraAt`, `withCamera`, `withCamerasFrom`).

## Global Constraints

- The writer never writes, quotes or paraphrases a line's words, and never picks its speaker. Code fills both in from the line id.
- `lineId`, `to`, and a listener's `who` are schema enums. The writer cannot name a person or a line that is not given.
- Notes stay last in the schema (D615).
- On-camera wording (tested, 6 of 6 takes right): `<Speaker> (<picture>, <look>) says on camera to <Listener> (<picture>, <look>): "<line>" Only <Speaker>'s lips move. <Listener> listens with their mouth closed.`
- Silent-shot wording (tested, 4 of 5 clean): call the shot silent; nobody talks, mouths, whispers or lip-syncs; lips and jaw closed and still from the first frame to the last; the voice is a separate studio recording laid over the finished picture that nobody hears or reacts to; no cast name on that voice; the first second has no voice. Avoid words: `talking, speaking, lip sync, mouthing words, moving lips, open mouth, visible teeth, jaw movement`.
- A narrator line involves no character: nobody on screen speaks.
- Seedance 2.5 takes at most 10 audio references, 30 s in all (BytePlus ModelArk prompt guide). Off-screen lines in a silent shot never carry a voice reference, so no visible person is tied to that voice.
- No migration. New fields are optional JSON in rows already stored (script `doc`, node version `output`).
- Plain user copy, no em dashes, no vendor names in the UI. Shadcn primitives only.
- No Claude/AI attribution in commits.
- Paid model calls in tests are mocked. The one live check (Task 11) needs the user's OK on cost first.

---

### Task 1: Record the decisions

**Files:**
- Modify: `docs/superpowers/specs/2026-12-21-multi-character-dialogue-design.md` (§5, §12, §15)
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (a new decision after the last one)

- [ ] **Step 1: Answer §15's open questions in the spec**

Replace §15's list with:

```markdown
## 15. Decided (22 December 2026)

- **An off-screen line whose speaker is in the shot** is handled when the prompt is written: the shot
  is sent in the silent-shot form (§13). No separate voice is made in the app. If a take still shows
  moving lips, the shot is made again or its voice is changed afterwards with Change voice.
- **Who a line is said to** is the writer's call on each write (`to`). The script does not record it.
- **Several speakers' voices.** On Seedance 2.5, each speaker's own voice goes in as an audio
  reference (at most 10, 30 s in all), and each line names the reference it is said in. On every other
  model, each line describes its speaker's voice in words: gender, age, accent and background, from
  the cast and the avatar's voice. Change voice fixes the voice afterwards where needed.
- **A voice per person on Kling** is not used: the request for it is not confirmed in Kling's
  documentation. Kling gets described voices, as Omni does, until it is.
- **Two people speaking at once** does not happen: lines are said one at a time, in script order. An
  interruption is the next line starting as the last one ends.
- **A narrator line** involves no character: nobody on screen speaks while it plays.
```

- [ ] **Step 2: Bring §5 and §12 in line with §13's findings**

In §5's schema block, move `listeners` inside each `speech` entry and drop `runsInto` from the
writer's schema (§13: "Listeners belong to a line, not a shot" and "Code works out `runsInto`"):

```
beat {
  cutId, text, mentions        // as today; text is action only, never a quoted line
  speech: [{
    lineId                     // enum of the lines' ids for this write: "L1", "L2", …
    to                         // enum: a person's handle, "camera" or "nobody"
    onScreen                   // false: the line is heard, not seen
    delivery                   // "cuts in, friendly"
    gesture                    // tied to a word: "open palm on 'apt'", or ""
    listeners: [{ who, does }] // who: enum of handles; "turns to Ram, mouth closed"
  }]
}
```

Under it, add: "`runsInto` is worked out by code from the speaking time and the shot's length and
stored on the line (§6). A person's `look` and `voice` are fields of the cast member: written once by
code from the avatar's front picture, the cast description and the avatar's voice, and editable on the
script's cast card." Replace §12's body with a pointer: "See §15: one voice reference per speaker on
Seedance 2.5, described voices elsewhere."

- [ ] **Step 3: Add the decision to the ADR log**

Find the highest decision number in `2026-05-30-creativeos-staging-roadmap.md` §7
(`grep -n "^### D[0-9]" docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md | tail -3`)
and append the next one after it:

```markdown
### D<next> — Every speaker's voice in a multi-person clip, and off-screen lines handled when the prompt is written *(recorded 2026-12-22; refines D296, D299, D687)*

**Decision.**
- **Off-screen lines from a visible speaker** are sent in the silent-shot form when the prompt is built; the writer only marks the line off-screen. The avoid words go to the model's negative field, or an "Avoid:" line where it has none.
- **Voices.** Seedance 2.5 gets one voice reference per speaker (at most 10, 30 s in all), and each line names the one it is said in. Every other model gets each speaker's voice in words: gender, age, accent and background. Change voice fixes a voice afterwards. A line in a silent shot never carries a voice reference.
- **Look and voice per cast member**, written once by the picture-card model from the avatar's front picture, the cast description and the avatar's voice labels, stored on the script's cast and editable on the cast card.
- **Who a line is said to** is the writer's call on each write. Lines never overlap. A narrator line involves no character.

**Why.** The open questions of D687 (§15 of its spec). Tests on 21–22 Dec 2026: the silent-shot form gave 4 clean takes of 5 across Omni, HappyWan and H3 Max; on-camera lines in the fixed form were right in 6 of 6.

**Rejected.** Making the off-screen voice in the app and adding it in the edit: an extra step on every such shot, when the prompt form already works in most takes. Kling's per-person voice list: not confirmed in its documentation. Leaving voices to the model with no description: the voice changes from shot to shot.

**Originated →** [2026-12-21-multi-character-dialogue-design.md](2026-12-21-multi-character-dialogue-design.md) §15.
```

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/specs/2026-12-21-multi-character-dialogue-design.md docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md
git commit -m "docs(spec): plan 2 decisions: voices per speaker, off-screen lines in the prompt"
```

---

### Task 2: A look and a voice for each cast member

**Files:**
- Modify: `src/lib/scripts/schema.ts:34-45` (`castMemberSchema`)
- Modify: `src/lib/scripts/copilot/fields.ts:11` (`CAST_TEXT`)
- Modify: `src/components/scripts/script-cast-list.tsx` (two fields beside `manner`)
- Modify: `src/lib/db/scripts.ts:84-125` (`ScriptPeople`, `getScriptPeople`)
- Test: `src/lib/scripts/copilot/__tests__/fields.test.ts`, `src/lib/db/__tests__/scripts.test.ts` (or the file that tests `getScriptPeople`; `grep -rln getScriptPeople src --include=*.test.ts`)

**Interfaces:**
- Produces: `CastMember.look?: string`, `CastMember.voice?: string`; field paths `cast.<id>.look`, `cast.<id>.voice`;
  `ScriptPeople["cast"][number]` gains `description: string; avatarId: string | null; look: string; voice: string`.

- [ ] **Step 1: Write the failing tests**

In the fields test file:

```ts
it("edits a cast member's look and voice (D687 plan 2)", () => {
  expect(parseFieldPath("cast.ramya.look")).toEqual({ kind: "cast", castId: "ramya", field: "look" });
  expect(parseFieldPath("cast.ramya.voice")).toEqual({ kind: "cast", castId: "ramya", field: "voice" });
});
```

In the `getScriptPeople` test, extend the mocked cast row with
`description: "Woman, 40s, Chennai", avatarId: "a1", look: "pink kurta", voice: ""` and expect:

```ts
expect(people?.cast[0]).toMatchObject({ description: "Woman, 40s, Chennai", avatarId: "a1", look: "pink kurta", voice: "" });
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/scripts/copilot src/lib/db`
Expected: FAIL (unknown field `look`; cast entry without `description`).

- [ ] **Step 3: Implement**

`schema.ts`, inside `castMemberSchema` after `manner`:

```ts
  /** D687 plan 2 — what tells this person apart in a shot ("long black hair, pink kurta"), for the
   *  video prompt. Written once by code from the avatar's front picture; editable. */
  look: z.string().trim().max(200).optional(),
  /** D687 plan 2 — how they sound, in words (gender, age, accent and background), for models that
   *  take no voice reference. Written once by code; editable. */
  voice: z.string().trim().max(300).optional(),
```

`fields.ts`: `const CAST_TEXT = ["name", "description", "manner", "look", "voice"] as const;`
(check the file's cast label map, if any, and add `look: "look"`, `voice: "voice"`).

`script-cast-list.tsx`, after the `manner` block, the same pattern twice:

```tsx
{(c.look || edit) && (
  <ScriptText path={`cast.${c.id}.look`} value={c.look ?? ""} placeholder="What tells them apart in a shot…" />
)}
{(c.voice || edit) && (
  <ScriptText path={`cast.${c.id}.voice`} value={c.voice ?? ""} placeholder="How they sound: age, accent, background…" />
)}
```

Read the `manner` block first and copy its wrapper and label markup exactly, so the three fields
look the same.

`db/scripts.ts`: in `ScriptPeople.cast` add the four fields, and in `getScriptPeople`'s cast map:

```ts
[{ id: c.id, name: c.name, isLead: c.isLead === true, manner: text(c.manner),
   description: text(c.description), avatarId: typeof c.avatarId === "string" && c.avatarId ? c.avatarId : null,
   look: text(c.look), voice: text(c.voice) }]
```

(move the `text` helper above the cast map).

- [ ] **Step 4: Run the tests and type-check**

Run: `npx vitest run src/lib/scripts src/lib/db && npx tsc --noEmit`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/lib/scripts/schema.ts src/lib/scripts/copilot/fields.ts src/components/scripts/script-cast-list.tsx src/lib/db/scripts.ts src/lib/scripts/copilot/__tests__ src/lib/db/__tests__
git commit -m "feat(scripts): a look and a voice for each cast member (D687)"
```

---

### Task 3: Write the look and voice once, from the avatar

**Files:**
- Create: `src/prompts/cast-portrait.ts`
- Create: `src/lib/dialogue/portraits.ts`
- Modify: `src/lib/db/script-visualise.ts` (add `fillCastPortraits`)
- Test: `src/lib/dialogue/__tests__/portraits.test.ts`

**Interfaces:**
- Consumes: `CARD_MODEL` (`src/lib/pictures/card.ts`), `openAiCost`, `recordAfterResponse`, `RecordFor` (`src/lib/generations/record-for.ts`), `ScriptPeople` (Task 2).
- Produces:
  - `type Portrait = { look: string; voice: string }`
  - `parsePortrait(raw: unknown): Portrait | null`
  - `writePortrait(args: { frontUrl: string; description: string; voiceLabels: string }, recordFor?: RecordFor): Promise<Portrait | null>`
  - `castPortraits(args: { clientId: string; scriptId: string; members: Array<{ castId: string; description: string; look: string; voice: string; avatar: Avatar }>; recordFor?: RecordFor }, deps?: { write?: typeof writePortrait; save?: typeof fillCastPortraits }): Promise<Map<string, Portrait>>`
  - `fillCastPortraits(clientId: string, scriptId: string, fill: Record<string, Portrait>): Promise<void>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dialogue/__tests__/portraits.test.ts
import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parsePortrait, castPortraits } from "../portraits";
import { makeAvatar } from "@/lib/avatars/__tests__/fixtures";

describe("parsePortrait", () => {
  it("keeps a look and a voice, trimmed and capped", () => {
    expect(parsePortrait({ look: " long black hair, pink kurta ", voice: "woman, 40s, Tamil accent" }))
      .toEqual({ look: "long black hair, pink kurta", voice: "woman, 40s, Tamil accent" });
  });
  it("refuses anything else", () => {
    expect(parsePortrait(null)).toBeNull();
    expect(parsePortrait({ look: "", voice: "x" })).toBeNull();
    expect(parsePortrait({ look: "x" })).toBeNull();
  });
});

describe("castPortraits", () => {
  const ramya = makeAvatar({ id: "a-ramya", name: "Ramya" });
  it("uses what the script has and writes only what is missing, saving it once", async () => {
    const write = vi.fn(async () => ({ look: "pink kurta", voice: "woman, 30s, Tamil accent" }));
    const save = vi.fn(async () => {});
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [
        { castId: "ramya", description: "Woman, 30s", look: "", voice: "", avatar: ramya },
        { castId: "ram", description: "Man", look: "navy t-shirt", voice: "man, 30s", avatar: makeAvatar({ id: "a-ram" }) },
      ],
    }, { write, save });
    expect(out.get("ramya")).toEqual({ look: "pink kurta", voice: "woman, 30s, Tamil accent" });
    expect(out.get("ram")).toEqual({ look: "navy t-shirt", voice: "man, 30s" });
    expect(write).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("c1", "s1", { ramya: { look: "pink kurta", voice: "woman, 30s, Tamil accent" } });
  });
  it("keeps an operator's half and fills the other; a failed write leaves the member as it was", async () => {
    const write = vi.fn(async () => null);
    const out = await castPortraits({
      clientId: "c1", scriptId: "s1",
      members: [{ castId: "ramya", description: "", look: "pink kurta", voice: "", avatar: ramya }],
    }, { write, save: vi.fn() });
    expect(out.get("ramya")).toEqual({ look: "pink kurta", voice: "" });
  });
  it("never calls the model for an avatar with no front picture", async () => {
    const write = vi.fn();
    await castPortraits({ clientId: "c1", scriptId: "s1",
      members: [{ castId: "ramya", description: "", look: "", voice: "", avatar: makeAvatar({ front: null }) }] }, { write, save: vi.fn() });
    expect(write).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dialogue/__tests__/portraits.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Write the prompt**

```ts
// src/prompts/cast-portrait.ts
// D687 plan 2 — a person's look and voice in words, once per cast member, for the video prompt: the
// look tells two people apart in one shot; the voice is said on models that take no voice reference.
export const CAST_PORTRAIT_PROMPT_ID = "cast-portrait@1";

export const CAST_PORTRAIT_SYSTEM = `You describe one person for a video prompt, from their picture, the script's words about them and their voice settings.
look: at most 12 words that tell this person apart from others in the same shot: hair, clothing and its colour, glasses, beard. Only what the picture shows. No skin tone, no build, no adjectives about beauty.
voice: at most 20 words on how they sound: gender, age range, accent and background (for example "Indian English with a Tamil accent"), and pace or tone when the script or the voice settings give it. Take the accent and background from the script's words and the voice settings first; from the picture only when neither says. Never a person's name.`;

export const CAST_PORTRAIT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["look", "voice"],
  properties: {
    look: { type: "string", description: "At most 12 words: what tells them apart in a shot." },
    voice: { type: "string", description: "At most 20 words: gender, age range, accent and background, pace or tone." },
  },
} as const;
```

- [ ] **Step 4: Write the module and the save**

```ts
// src/lib/dialogue/portraits.ts
import "server-only";
import { createOpenAI } from "@/lib/openai/server";
import { CARD_MODEL } from "@/lib/pictures/card";
import { openAiCost, recordAfterResponse, type RecordFor } from "@/lib/generations/record-for";
import { CAST_PORTRAIT_SCHEMA, CAST_PORTRAIT_SYSTEM } from "@/prompts/cast-portrait";
import { fillCastPortraits } from "@/lib/db/script-visualise";
import type { Avatar } from "@/lib/avatars/schema";

// D687 plan 2 — each speaking person's look and voice, from the script when it has them, else written
// once by the picture-card model and saved on the script's cast, so every clip of the reel says the same.

export type Portrait = { look: string; voice: string };
const TIMEOUT_MS = 15000;

export function parsePortrait(raw: unknown): Portrait | null {
  if (!raw || typeof raw !== "object") return null;
  const { look, voice } = raw as Record<string, unknown>;
  if (typeof look !== "string" || typeof voice !== "string" || !look.trim() || !voice.trim()) return null;
  return { look: look.trim().slice(0, 200), voice: voice.trim().slice(0, 300) };
}

/** The avatar's voice settings in words, for the portrait call. "" when it has none. */
export function voiceLabelsOf(avatar: Pick<Avatar, "voice">): string {
  const v = avatar.voice;
  if (!v || v.mode !== "named") return "";
  return Object.entries(v.labels).filter(([, x]) => x?.trim()).map(([k, x]) => `${k}: ${x}`).join(", ");
}

/** One portrait call. Null on any failure: a missing portrait never fails the write that wanted it. */
export async function writePortrait(
  args: { frontUrl: string; description: string; voiceLabels: string },
  recordFor?: RecordFor,
): Promise<Portrait | null> {
  try {
    const openai = createOpenAI({ maxRetries: 1 });
    const text = [
      args.description.trim() ? `The script says: ${args.description.trim().slice(0, 600)}` : "The script says nothing about them.",
      args.voiceLabels ? `Voice settings: ${args.voiceLabels}` : "No voice settings.",
    ].join("\n");
    const r = await openai.chat.completions.create({
      model: CARD_MODEL,
      response_format: { type: "json_schema", json_schema: { name: "cast_portrait", schema: CAST_PORTRAIT_SCHEMA as unknown as Record<string, unknown>, strict: true } },
      messages: [
        { role: "system", content: CAST_PORTRAIT_SYSTEM },
        { role: "user", content: [{ type: "text", text }, { type: "image_url", image_url: { url: args.frontUrl, detail: "low" } }] },
      ],
    }, { timeout: TIMEOUT_MS });
    recordAfterResponse(openAiCost(recordFor, "image_analysis", CARD_MODEL, r.usage, "chat"));
    return parsePortrait(JSON.parse(r.choices[0]?.message?.content ?? "null"));
  } catch (e) {
    console.error("[cast-portrait]", e instanceof Error ? e.message : e);
    return null;
  }
}

export async function castPortraits(
  args: {
    clientId: string;
    scriptId: string;
    members: Array<{ castId: string; description: string; look: string; voice: string; avatar: Avatar }>;
    recordFor?: RecordFor;
  },
  deps: { write?: typeof writePortrait; save?: typeof fillCastPortraits } = {},
): Promise<Map<string, Portrait>> {
  const write = deps.write ?? writePortrait;
  const save = deps.save ?? fillCastPortraits;
  const written = await Promise.all(args.members.map(async (m) => {
    if ((m.look && m.voice) || !m.avatar.front) return null;
    return write({ frontUrl: m.avatar.front.url, description: m.description, voiceLabels: voiceLabelsOf(m.avatar) }, args.recordFor);
  }));
  const out = new Map<string, Portrait>();
  const fill: Record<string, Portrait> = {};
  args.members.forEach((m, i) => {
    const w = written[i];
    const p = { look: m.look || w?.look || "", voice: m.voice || w?.voice || "" };
    out.set(m.castId, p);
    if (w) fill[m.castId] = p;
  });
  if (Object.keys(fill).length > 0) {
    // Saving is a bonus: a failed save only means the next write asks again.
    await save(args.clientId, args.scriptId, fill).catch((e) => console.error("[cast-portrait] save", e instanceof Error ? e.message : e));
  }
  return out;
}
```

In `src/lib/db/script-visualise.ts`, beside `setCastAvatar`:

```ts
/** D687 plan 2 — fill each named cast member's empty look and voice. Never overwrites a value, at any
 *  stage, and leaves `updated_at` as it was: it is not an edit anyone made, and a script someone is
 *  editing at the same moment keeps their change (the write is conditioned on `updated_at`). */
export async function fillCastPortraits(
  clientId: string,
  scriptId: string,
  fill: Record<string, { look: string; voice: string }>,
): Promise<void> {
  if (!isUuid(scriptId)) return;
  const supabase = createServerSupabase();
  const { data: stored, error } = await supabase
    .from("client_scripts").select("doc, updated_at").eq("id", scriptId).eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  if (!stored) return;
  const row = stored as { doc: { cast?: Array<Record<string, unknown>> } | null; updated_at: string };
  const cast = Array.isArray(row.doc?.cast) ? row.doc!.cast : [];
  let changed = false;
  const next = cast.map((c) => {
    const f = typeof c.id === "string" ? fill[c.id] : undefined;
    if (!f) return c;
    const look = typeof c.look === "string" && c.look.trim() ? c.look : f.look;
    const voice = typeof c.voice === "string" && c.voice.trim() ? c.voice : f.voice;
    if (look === c.look && voice === c.voice) return c;
    changed = true;
    return { ...c, look, voice };
  });
  if (!changed) return;
  const { error: upErr } = await supabase
    .from("client_scripts")
    .update({ doc: { ...row.doc, cast: next } })
    .eq("id", scriptId).eq("client_id", clientId).eq("updated_at", row.updated_at);
  if (upErr) throw upErr;
}
```

(`isUuid` and `createServerSupabase` are already imported in that file; check and add if not.)

- [ ] **Step 5: Run the tests and type-check**

Run: `npx vitest run src/lib/dialogue && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/prompts/cast-portrait.ts src/lib/dialogue src/lib/db/script-visualise.ts
git commit -m "feat(dialogue): each speaker's look and voice, written once from the avatar (D687)"
```

---

### Task 4: The lines and the people, as the writer sees them

**Files:**
- Modify: `src/lib/nodes/reel-script.ts` (`VoLine.castId`)
- Create: `src/lib/dialogue/lines.ts`
- Test: `src/lib/dialogue/__tests__/lines.test.ts`

**Interfaces:**
- Consumes: `neededSeconds` (`src/lib/scripts/copilot/speaking-length.ts`), `VoLine`.
- Produces:
  - `VoLine.castId?: string` (set by hand in plan 3; read here)
  - `type DialoguePerson = { castId: string; name: string; handle: string; refId: string; look: string; voice: string; isLead: boolean }`
  - `type DialogueLine = { id: string; text: string; castId: string | null; speaker: string; narrator: boolean; delivery: string; language: string; seconds: number }`
  - `dialogueLines(lines: VoLine[] | undefined, cast: Array<{ id: string; name: string }>): { lines: DialogueLine[]; unlinked: string[] }`
  - `castBlock(people: DialoguePerson[]): string`
  - `linesBlock(lines: DialogueLine[], people: DialoguePerson[]): string`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dialogue/__tests__/lines.test.ts
import { describe, it, expect } from "vitest";
import { dialogueLines, castBlock, linesBlock, type DialoguePerson } from "../lines";

const cast = [{ id: "ramya", name: "Ramya" }, { id: "ram", name: "Ram Kumar" }];

describe("dialogueLines", () => {
  it("numbers the lines in order and joins each speaker to the cast by id, then by exact name", () => {
    const { lines, unlinked } = dialogueLines([
      { text: "Hi!", speaker: "Ramya", delivery: "warm", language: "en" },
      { text: "Hello.", speaker: "someone", castId: "ram" },
      { text: "Madras Sarees.", speaker: "narrator" },
      { text: "Oh?", speaker: "ram kumar" },
    ], cast);
    expect(lines.map((l) => [l.id, l.castId, l.narrator])).toEqual([
      ["L1", "ramya", false], ["L2", "ram", false], ["L3", null, true], ["L4", "ram", false],
    ]);
    expect(lines[0]).toMatchObject({ speaker: "Ramya", delivery: "warm", text: "Hi!" });
    expect(lines[1].speaker).toBe("Ram Kumar");
    expect(lines[0].seconds).toBeGreaterThan(0);
    expect(unlinked).toEqual([]);
  });
  it("leaves a name the cast does not have unlinked, and says so", () => {
    const { lines, unlinked } = dialogueLines([{ text: "Hey", speaker: "Shopkeeper" }], cast);
    expect(lines[0]).toMatchObject({ castId: null, narrator: false, speaker: "Shopkeeper" });
    expect(unlinked).toEqual(["Shopkeeper"]);
  });
  it("skips empty lines", () => {
    expect(dialogueLines([{ text: "  ", speaker: "Ramya" }], cast).lines).toEqual([]);
  });
});

const people: DialoguePerson[] = [
  { castId: "ramya", name: "Ramya", handle: "ramya", refId: "n-ramya", look: "pink kurta", voice: "woman, 30s", isLead: true },
  { castId: "ram", name: "Ram Kumar", handle: "ram-kumar", refId: "n-ram", look: "", voice: "", isLead: false },
];

describe("the writer's blocks", () => {
  it("lists the people with their handles and looks", () => {
    expect(castBlock(people)).toBe(
      "People in this clip. Only these may speak, be spoken to or listen:\n" +
      "  @ramya: Ramya, pink kurta\n  @ram-kumar: Ram Kumar",
    );
  });
  it("lists the lines by id with the speaker's handle when they are in the clip", () => {
    const { lines } = dialogueLines([
      { text: "Hi!", speaker: "Ramya" }, { text: "Sale today.", speaker: "narrator" }, { text: "Yes", speaker: "Shopkeeper" },
    ], cast);
    expect(linesBlock(lines, people)).toContain('L1 · @ramya · "Hi!"');
    expect(linesBlock(lines, people)).toContain('L2 · narrator, never on screen · "Sale today."');
    expect(linesBlock(lines, people)).toContain('L3 · Shopkeeper, not in this clip\'s pictures · "Yes"');
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dialogue/__tests__/lines.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

`reel-script.ts`, in `VoLine` after `placed`:

```ts
  /** D687 — the cast member who says it, by id, once linked (plan 3 sets it by hand). Without it the
   *  speaker is joined to the cast by exact name when the prompt is written. */
  castId?: string;
```

```ts
// src/lib/dialogue/lines.ts
// D687 plan 2 — a sequence's lines and people as the Multishot writer is given them. Pure: the route
// and the tests build the same blocks. Lines are numbered L1, L2… in the sequence's order for one write;
// the plan stores what each id meant, so a saved plan renders the same later.
import type { VoLine } from "@/lib/nodes/reel-script";
import { neededSeconds } from "@/lib/scripts/copilot/speaking-length";

export type DialoguePerson = { castId: string; name: string; handle: string; refId: string; look: string; voice: string; isLead: boolean };
export type DialogueLine = {
  id: string; text: string; castId: string | null; speaker: string; narrator: boolean;
  delivery: string; language: string; seconds: number;
};

const norm = (s: string) => s.replace(/\s*\([^)]*\)\s*/g, " ").trim().replace(/\s+/g, " ").toLowerCase();

export function dialogueLines(
  lines: VoLine[] | undefined,
  cast: Array<{ id: string; name: string }>,
): { lines: DialogueLine[]; unlinked: string[] } {
  const unlinked: string[] = [];
  const out = (lines ?? []).filter((l) => l.text.trim()).map((l, i): DialogueLine => {
    const raw = (l.speaker ?? "").trim();
    const narrator = !raw || raw === "narrator";
    const byId = l.castId ? cast.find((c) => c.id === l.castId) : undefined;
    const byName = narrator || byId ? [] : cast.filter((c) => norm(c.name) === norm(raw));
    const member = byId ?? (byName.length === 1 ? byName[0] : undefined);
    if (!narrator && !member && !unlinked.includes(raw)) unlinked.push(raw);
    return {
      id: `L${i + 1}`,
      text: l.text.trim(),
      castId: member?.id ?? null,
      speaker: narrator ? "narrator" : member?.name ?? raw,
      narrator,
      delivery: l.delivery?.trim() ?? "",
      language: l.language?.trim() ?? "",
      seconds: neededSeconds(l.text),
    };
  });
  return { lines: out, unlinked };
}

export function castBlock(people: DialoguePerson[]): string {
  if (people.length === 0) return "";
  return "People in this clip. Only these may speak, be spoken to or listen:\n" +
    people.map((p) => `  @${p.handle}: ${[p.name, p.look].filter(Boolean).join(", ")}`).join("\n");
}

export function linesBlock(lines: DialogueLine[], people: DialoguePerson[]): string {
  if (lines.length === 0) return "";
  const who = (l: DialogueLine) => {
    if (l.narrator) return "narrator, never on screen";
    const p = people.find((x) => x.castId === l.castId);
    return p ? `@${p.handle}` : `${l.speaker}, not in this clip's pictures`;
  };
  return "The lines, in order. Place every one in a shot (LINES). Never write their words in a beat:\n" +
    lines.map((l) => `  ${l.id} · ${who(l)} · "${l.text}"${l.delivery ? ` (${l.delivery})` : ""} · about ${l.seconds} s`).join("\n");
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/dialogue`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nodes/reel-script.ts src/lib/dialogue/lines.ts src/lib/dialogue/__tests__/lines.test.ts
git commit -m "feat(dialogue): the lines and people a Multishot writer is given, by id (D687)"
```

---

### Task 5: The writer's schema and rules

**Files:**
- Modify: `src/prompts/multishot-prompt-generate.ts` (`MULTISHOT_VOICEOVER` → `MULTISHOT_LINES`, `planSchemaForCuts`, prompt id)
- Modify: `src/prompts/multishot-prompt-kling.ts`, `multishot-prompt-seedance.ts`, `multishot-prompt-fal.ts` (their ids, if they carry their own)
- Test: `src/prompts/__tests__/multishot-prompt-generate.test.ts`

**Interfaces:**
- Produces:
  - `planSchemaForCuts(cutIds: string[], handles: string[], speech?: { lineIds: string[]; people: string[] }): Record<string, unknown>`
  - `MULTISHOT_LINES` (system block)
  - `MULTISHOT_PROMPT_ID = "multishot-prompt-generate@29"`

- [ ] **Step 1: Write the failing tests**

```ts
describe("speech in the plan schema (D687)", () => {
  const item = (s: any) => s.properties.beats.items;
  it("holds lines, people and listeners to this write's ids and handles", () => {
    const s = planSchemaForCuts(["c1"], ["ramya", "box"], { lineIds: ["L1", "L2"], people: ["ramya", "ram"] });
    const speech = item(s).properties.speech;
    expect(item(s).required).toEqual(["cutId", "text", "mentions", "speech"]);
    expect(speech.items.properties.lineId.enum).toEqual(["L1", "L2"]);
    expect(speech.items.properties.to.enum).toEqual(["ramya", "ram", "camera", "nobody"]);
    expect(speech.items.properties.listeners.items.properties.who.enum).toEqual(["ramya", "ram"]);
    expect(speech.items.required).toEqual(["lineId", "to", "onScreen", "delivery", "gesture", "listeners"]);
  });
  it("allows no speech when there are no lines, and no listeners with nobody in the clip", () => {
    const none = planSchemaForCuts(["c1"], [], undefined);
    expect(item(none).properties.speech.maxItems).toBe(0);
    const narration = planSchemaForCuts(["c1"], [], { lineIds: ["L1"], people: [] });
    expect(item(narration).properties.speech.items.properties.to.enum).toEqual(["camera", "nobody"]);
    expect(item(narration).properties.speech.items.properties.listeners.maxItems).toBe(0);
  });
  it("keeps notes last", () => {
    expect(planSchemaForCuts(["c1"], [], undefined).required).toEqual(["references", "beats", "notes"]);
  });
  it("tells every writer how to place lines", () => {
    expect(multishotPromptGenerate().system).toContain("LINES");
    expect(multishotPromptGenerate().system).not.toContain("VOICEOVER\nWhen a voiceover is given");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/prompts/__tests__/multishot-prompt-generate.test.ts`
Expected: FAIL.

- [ ] **Step 3: Replace the voiceover block with the lines block**

Replace `MULTISHOT_VOICEOVER` with (and use `MULTISHOT_LINES` in `multishotCore`'s list where
`MULTISHOT_VOICEOVER` was):

```ts
export const MULTISHOT_LINES = `LINES
When lines are given, place each one in the shot where it is said, in its beat's speech. Never write,
quote or paraphrase a line's words in a beat's text, and never describe a voice: code adds the words
and the voice.
- lineId: every line exactly once, in the order given. A line too long for its shot goes in the shot
  where it starts.
- to: who it is said to: a person's handle, "camera" when said to the viewer, "nobody" for a narrator
  line or a thought.
- onScreen: true only when the speaker is seen saying it in that shot, so the speaker must be on
  screen there. A narrator line is always false. A line from someone not on screen in that shot is false.
- delivery: a few words on how it is said ("cuts in, friendly"), from the line's own delivery and the moment.
- gesture: one gesture tied to a word of the line ("open palm on 'apt'"), or "".
- listeners: each other person on screen in that shot while the line is said, with what they do
  ("turns to Ram, mouth closed"). Never the speaker.
Two people never speak at once: one line ends before the next starts.
A beat's text is action only. In a shot where a line is said on camera, keep the speaker's face
visible, nothing covering the mouth, no fast head turns. In a shot where every line is heard
off-screen, nobody on screen talks or mouths words.
With no lines, nobody speaks unless the shot text says so.`;
```

Bump `MULTISHOT_PROMPT_ID` to `@29` with a history line:
`// @29 (D687): lines are placed by id in each beat's speech; the writer never writes them or picks a speaker.`
In `multishot-prompt-kling.ts`, `-seedance.ts` and `-fal.ts`, bump any id constant that embeds
`multishotCore` the same way (`grep -n "_ID = \"" src/prompts/multishot-prompt-*.ts`).

- [ ] **Step 4: Add speech to the per-write schema**

```ts
/** D687 — one beat's speech, held to this write's line ids and the clip's people. */
function speechSchema(speech?: { lineIds: string[]; people: string[] }): Record<string, unknown> {
  const listener = {
    type: "object", additionalProperties: false, required: ["who", "does"],
    properties: {
      who: speech?.people.length ? { type: "string", enum: speech.people } : { type: "string" },
      does: { type: "string", description: "What they do while the line is said: \"turns to Ram, mouth closed\"." },
    },
  };
  const entry = {
    type: "object", additionalProperties: false,
    required: ["lineId", "to", "onScreen", "delivery", "gesture", "listeners"],
    properties: {
      lineId: speech?.lineIds.length ? { type: "string", enum: speech.lineIds } : { type: "string" },
      to: { type: "string", enum: [...(speech?.people ?? []), "camera", "nobody"] },
      onScreen: { type: "boolean", description: "True only when the speaker is seen saying it in this shot." },
      delivery: { type: "string", description: "A few words on how it is said." },
      gesture: { type: "string", description: "One gesture tied to a word of the line, or \"\"." },
      listeners: speech?.people.length
        ? { type: "array", items: listener }
        : { type: "array", maxItems: 0, items: listener },
    },
  };
  if (!speech?.lineIds.length) return { type: "array", maxItems: 0, description: "No lines are given: always empty.", items: entry };
  return { type: "array", description: "Fill AFTER the mentions. The lines said in this shot, in order (see LINES).", items: entry };
}
```

In `planSchemaForCuts`, add the third parameter and the field:

```ts
export function planSchemaForCuts(
  cutIds: string[],
  handles: string[],
  speech?: { lineIds: string[]; people: string[] },
): Record<string, unknown> {
  // …as before, with:
          required: ["cutId", "text", "mentions", "speech"],
          properties: { cutId, text: item.properties.text, mentions: mentionsSchema(handles), speech: speechSchema(speech) },
```

The one-shot refine schema (`beatSchemaFor`) is unchanged: a refine rewrites a shot's text and keeps
its speech (Task 6).

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/prompts`
Expected: PASS. Update any test that pinned the old `MULTISHOT_VOICEOVER` text or `@28`.

- [ ] **Step 6: Commit**

```bash
git add src/prompts
git commit -m "feat(writer): the Multishot writer places lines by id in each beat (D687)"
```

---

### Task 6: Lines, people and speech on the plan

**Files:**
- Modify: `src/lib/nodes/multishot-plan.ts` (types, `parsePlan`, `mergeRefinedPlan`, a stale check)
- Test: `src/lib/nodes/__tests__/multishot-plan.test.ts`

**Interfaces:**
- Produces (exported from `multishot-plan.ts`):
  - `type PlacedLine = { lineId: string; to: string; onScreen: boolean; delivery: string; gesture: string; listeners: Array<{ who: string; does: string }>; runsInto?: string | null }`
  - `type StoredLine = { id: string; castId: string | null; speaker: string; narrator: boolean; text: string; delivery: string; language: string }`
  - `type StoredPerson = { castId: string; handle: string; name: string; refId: string; look: string; voice: string }`
  - `MultishotBeat.speech?: PlacedLine[]`, `MultishotBeat.people?: string[] | null` (cast ids on screen in that shot; null = the script does not say)
  - `MultishotPlan.lines?: StoredLine[]`, `MultishotPlan.people?: StoredPerson[]`
  - `planLinesStale(plan: MultishotPlan, current: VoLine[] | undefined): boolean`
  - `PLAN_LINES_STALE_MESSAGE = "The lines changed in the script. Write the prompt again."`

- [ ] **Step 1: Write the failing tests**

```ts
describe("speech on the plan (D687)", () => {
  const cuts = [{ id: "c1", text: "", seconds: 4 }, { id: "c2", text: "", seconds: 4 }] as never;
  const speech = [{ lineId: "L1", to: "ram", onScreen: true, delivery: "warm", gesture: "", listeners: [{ who: "ram", does: "smiles, mouth closed" }], runsInto: null }];
  const lines = [{ id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "Hi!", delivery: "", language: "" }];
  const people = [{ castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "pink kurta", voice: "woman, 30s" }];
  const plan = {
    version: 1, look: "", lines, people,
    beats: [{ cutId: "c1", text: "Ramya waves.", speech, people: ["ramya", "ram"] }, { cutId: "c2", text: "Close-up.", people: null }],
  };

  it("keeps speech, on-screen people, lines and people through parsePlan", () => {
    const r = parsePlan(plan, cuts);
    expect(r.ok && r.plan.beats[0].speech).toEqual(speech);
    expect(r.ok && r.plan.beats[0].people).toEqual(["ramya", "ram"]);
    expect(r.ok && r.plan.beats[1].people).toBeNull();
    expect(r.ok && r.plan.lines).toEqual(lines);
    expect(r.ok && r.plan.people).toEqual(people);
  });
  it("keeps every shot's speech when one shot's text is rewritten", () => {
    const r = parsePlan(plan, cuts);
    const merged = mergeRefinedPlan(r.ok ? r.plan : (null as never), "cut", { text: "Ramya waves twice." }, "c1", cuts);
    expect(merged.ok && merged.plan.beats[0]).toMatchObject({ text: "Ramya waves twice.", speech });
  });
  it("says a plan is stale when the script's lines changed", () => {
    const r = parsePlan(plan, cuts);
    const p = r.ok ? r.plan : (null as never);
    expect(planLinesStale(p, [{ text: "Hi!", speaker: "Ramya" }])).toBe(false);
    expect(planLinesStale(p, [{ text: "Hello!", speaker: "Ramya" }])).toBe(true);
    expect(planLinesStale({ ...p, lines: undefined }, [{ text: "x", speaker: "narrator" }])).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/nodes/__tests__/multishot-plan.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

Add the three types above the `MultishotBeat` type and the new optional fields:

```ts
export type MultishotBeat = {
  cutId: string;
  text: string;
  camera?: string;
  cameraAt?: number;
  /** D687 — the lines said in this shot, as the writer placed them and code checked them. */
  speech?: PlacedLine[];
  /** D687 — who the script puts on screen in this shot, by cast id, when it says (null when not). */
  people?: string[] | null;
};
```

and on `MultishotPlan`:

```ts
  /** D687 — what each line id meant when the plan was written: speaker and words, as code filled them in. */
  lines?: StoredLine[];
  /** D687 — the people of this clip when the plan was written: handle, picture, look and voice. */
  people?: StoredPerson[];
```

Add narrowing helpers and use them in `parsePlan`:

```ts
const str = (v: unknown) => (typeof v === "string" ? v : "");
function asPlacedLines(raw: unknown): PlacedLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((s): PlacedLine[] => {
    if (!s || typeof s !== "object" || typeof (s as PlacedLine).lineId !== "string") return [];
    const x = s as Record<string, unknown>;
    return [{
      lineId: str(x.lineId), to: str(x.to) || "nobody", onScreen: x.onScreen === true,
      delivery: str(x.delivery), gesture: str(x.gesture),
      listeners: Array.isArray(x.listeners)
        ? (x.listeners as unknown[]).flatMap((l) => (l && typeof l === "object" && typeof (l as { who?: unknown }).who === "string"
          ? [{ who: (l as { who: string }).who, does: str((l as { does?: unknown }).does) }] : []))
        : [],
      runsInto: typeof x.runsInto === "string" ? x.runsInto : null,
    }];
  });
  return out.length > 0 ? out : undefined;
}
function asOnScreen(raw: unknown): string[] | null | undefined {
  if (raw === null) return null;
  return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : undefined;
}
function asStoredLines(raw: unknown): StoredLine[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((l): StoredLine[] => (l && typeof l === "object" && typeof (l as StoredLine).id === "string" && typeof (l as StoredLine).text === "string"
    ? [{ id: (l as StoredLine).id, castId: typeof (l as StoredLine).castId === "string" ? (l as StoredLine).castId : null,
         speaker: str((l as StoredLine).speaker), narrator: (l as StoredLine).narrator === true, text: (l as StoredLine).text,
         delivery: str((l as StoredLine).delivery), language: str((l as StoredLine).language) }]
    : []));
  return out.length > 0 ? out : undefined;
}
function asStoredPeople(raw: unknown): StoredPerson[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.flatMap((p): StoredPerson[] => (p && typeof p === "object" && typeof (p as StoredPerson).castId === "string" && typeof (p as StoredPerson).handle === "string"
    ? [{ castId: (p as StoredPerson).castId, handle: (p as StoredPerson).handle, name: str((p as StoredPerson).name),
         refId: str((p as StoredPerson).refId), look: str((p as StoredPerson).look), voice: str((p as StoredPerson).voice) }]
    : []));
  return out.length > 0 ? out : undefined;
}
```

In `parsePlan`'s beat loop, also collect `speechById` and `peopleById` (from `asPlacedLines(beat.speech)`
and `asOnScreen(beat.people)`), and in the returned beats add
`...(speech ? { speech } : {}), ...(people !== undefined ? { people } : {})`. In the returned plan add
`...(lines ? { lines } : {}), ...(people ? { people } : {})` read with `asStoredLines(candidate.lines)` and
`asStoredPeople(candidate.people)`. The comment already in `parsePlan` explains why every field must be
copied ("a field it does not copy is a field it silently deletes"). `mergeRefinedPlan` needs no change:
it spreads the beat and re-validates through `parsePlan`.

Add:

```ts
export const PLAN_LINES_STALE_MESSAGE = "The lines changed in the script. Write the prompt again.";

/** D687 — the plan was written for other words than the sequence has now. A plan without lines
 *  (written before D687) is never stale: it renders with the sequence block as before. */
export function planLinesStale(plan: MultishotPlan, current: VoLine[] | undefined): boolean {
  if (!plan.lines?.length) return false;
  const now = (current ?? []).map((l) => l.text.trim()).filter(Boolean);
  return now.length !== plan.lines.length || plan.lines.some((l, i) => l.text !== now[i]);
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/nodes`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/nodes/multishot-plan.ts src/lib/nodes/__tests__/multishot-plan.test.ts
git commit -m "feat(multishot): a plan keeps its lines, its people and each shot's speech (D687)"
```

---

### Task 7: Check the placement, and fix what one retry leaves

**Files:**
- Create: `src/lib/dialogue/check.ts`
- Test: `src/lib/dialogue/__tests__/check.test.ts`

**Interfaces:**
- Consumes: `PlacedLine` (Task 6), `DialogueLine`, `DialoguePerson` (Task 4).
- Produces:
  - `type SpeechProblem = { cutId: string | null; lineId: string; message: string }`
  - `checkSpeech(args: SpeechArgs): SpeechProblem[]`
  - `speechRetryFeedback(problems: SpeechProblem[], cutOrder: string[]): string`
  - `fixSpeech(args: SpeechArgs): { beats: Array<{ cutId: string; speech: PlacedLine[] }>; notes: string[] }`
  - `type SpeechArgs = { beats: Array<{ cutId: string; speech: PlacedLine[] }>; lines: DialogueLine[]; people: DialoguePerson[]; cuts: Array<{ id: string; seconds: number }>; onScreen: Record<string, string[] | null> }` (`onScreen`: cast ids per cut)

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dialogue/__tests__/check.test.ts
import { describe, it, expect } from "vitest";
import { checkSpeech, fixSpeech, speechRetryFeedback } from "../check";
import type { DialogueLine, DialoguePerson } from "../lines";

const line = (id: string, castId: string | null, seconds = 3): DialogueLine =>
  ({ id, text: "words", castId, speaker: castId ?? "narrator", narrator: castId === null, delivery: "", language: "", seconds });
const people: DialoguePerson[] = [
  { castId: "ramya", name: "Ramya", handle: "ramya", refId: "n1", look: "", voice: "", isLead: true },
  { castId: "ram", name: "Ram", handle: "ram", refId: "n2", look: "", voice: "", isLead: false },
];
const say = (lineId: string, over: object = {}) => ({ lineId, to: "nobody", onScreen: true, delivery: "", gesture: "", listeners: [], ...over });
const cuts = [{ id: "c1", seconds: 5 }, { id: "c2", seconds: 5 }];
const base = { lines: [line("L1", "ramya"), line("L2", "ram")], people, cuts, onScreen: { c1: ["ramya", "ram"], c2: ["ram"] } };

describe("checkSpeech", () => {
  it("passes a clean placement", () => {
    expect(checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1", { to: "ram", listeners: [{ who: "ram", does: "listens" }] })] }, { cutId: "c2", speech: [say("L2")] }] })).toEqual([]);
  });
  it("finds a missing line, a repeat and lines out of order", () => {
    const missing = checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [] }] });
    expect(missing.map((p) => p.message)).toEqual(["L2 is not placed in any shot."]);
    const twice = checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1"), say("L2")] }, { cutId: "c2", speech: [say("L2")] }] });
    expect(twice.some((p) => p.message === "L2 is placed more than once.")).toBe(true);
    const order = checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L2", { onScreen: true })] }, { cutId: "c2", speech: [say("L1", { onScreen: false })] }] });
    expect(order.some((p) => p.message === "L1 comes before L2 in the script, so it cannot be placed after it.")).toBe(true);
  });
  it("finds an on-camera line whose speaker is not on screen, a narrator on camera, and a bad listener", () => {
    const off = checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [say("L2"), ] }],
      onScreen: { c1: ["ram"], c2: ["ram"] } });
    expect(off.map((p) => p.message)).toContain("L1 is on camera, but Ramya is not on screen in shot 1.");
    const narr = checkSpeech({ ...base, lines: [line("L1", null)], beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [] }] });
    expect(narr.map((p) => p.message)).toContain("L1 is a narrator line, so it is never on camera.");
    const listener = checkSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1", { listeners: [{ who: "ramya", does: "nods" }] })] }, { cutId: "c2", speech: [say("L2", { listeners: [{ who: "ramya", does: "nods" }] })] }] });
    expect(listener.map((p) => p.message)).toEqual(expect.arrayContaining([
      "L1's speaker cannot also be its listener.", "Ramya listens to L2 but is not on screen in shot 2.",
    ]));
  });
  it("trusts an on-camera line when the script does not say who is on screen", () => {
    expect(checkSpeech({ ...base, onScreen: { c1: null, c2: null }, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [say("L2")] }] })).toEqual([]);
  });
});

describe("fixSpeech", () => {
  it("places a missing line off-screen after the line before it, and says so", () => {
    const { beats, notes } = fixSpeech({ ...base, beats: [{ cutId: "c1", speech: [say("L1")] }, { cutId: "c2", speech: [] }] });
    expect(beats[0].speech.map((s) => s.lineId)).toEqual(["L1", "L2"]);
    expect(beats[0].speech[1]).toMatchObject({ onScreen: false, to: "nobody", listeners: [] });
    expect(notes).toContain("L2 was not placed by the writer: it is said off-screen in shot 1. Check it.");
  });
  it("turns an impossible on-camera line off-screen and drops bad listeners", () => {
    const { beats, notes } = fixSpeech({ ...base, onScreen: { c1: ["ram"], c2: ["ram"] },
      beats: [{ cutId: "c1", speech: [say("L1", { listeners: [{ who: "ramya", does: "nods" }] })] }, { cutId: "c2", speech: [say("L2")] }] });
    expect(beats[0].speech[0]).toMatchObject({ onScreen: false, listeners: [] });
    expect(notes).toContain("Ramya is not on screen in shot 1, so L1 is said off-screen.");
  });
  it("runs a line into the next shot when its shot is too short, and notes a clip too short for its lines", () => {
    const long = { ...base, lines: [line("L1", "ramya", 4), line("L2", "ram", 4)], cuts: [{ id: "c1", seconds: 5 }, { id: "c2", seconds: 5 }] };
    const { beats } = fixSpeech({ ...long, beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { onScreen: false })] }, { cutId: "c2", speech: [] }] });
    expect(beats[0].speech[1].runsInto).toBe("c2");
    const tooLong = fixSpeech({ ...long, cuts: [{ id: "c1", seconds: 3 }, { id: "c2", seconds: 3 }],
      beats: [{ cutId: "c1", speech: [say("L1"), say("L2", { onScreen: false })] }, { cutId: "c2", speech: [] }] });
    expect(tooLong.notes.some((n) => n.startsWith("Shot 1's lines need about"))).toBe(true);
  });
});

describe("speechRetryFeedback", () => {
  it("lists each problem by shot for the writer", () => {
    expect(speechRetryFeedback([{ cutId: "c1", lineId: "L1", message: "L1 is a narrator line, so it is never on camera." }], ["c1"]))
      .toContain("Shot 1: L1 is a narrator line, so it is never on camera.");
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dialogue/__tests__/check.test.ts`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement**

```ts
// src/lib/dialogue/check.ts
// D687 §6 — the writer's placement of the lines, checked by code. Problems go back once (the route's
// retry, as D619 does for mentions); what is still wrong is fixed here, the same way every time, with
// a note for the operator. A plan is never saved with a line missing, repeated or impossible.
import type { PlacedLine } from "@/lib/nodes/multishot-plan";
import type { DialogueLine, DialoguePerson } from "./lines";

export type SpeechProblem = { cutId: string | null; lineId: string; message: string };
export type SpeechArgs = {
  beats: Array<{ cutId: string; speech: PlacedLine[] }>;
  lines: DialogueLine[];
  people: DialoguePerson[];
  cuts: Array<{ id: string; seconds: number }>;
  /** Cast ids on screen in each cut, as the script says; null when it does not say. */
  onScreen: Record<string, string[] | null>;
};

const shotNo = (cuts: SpeechArgs["cuts"], cutId: string) => cuts.findIndex((c) => c.id === cutId) + 1;

export function checkSpeech(a: SpeechArgs): SpeechProblem[] {
  const out: SpeechProblem[] = [];
  const byHandle = new Map(a.people.map((p) => [p.handle, p]));
  const seen = new Map<string, number>();
  let lastIndex = -1;
  let lastId = "";
  for (const beat of a.beats) {
    const n = shotNo(a.cuts, beat.cutId);
    const shown = a.onScreen[beat.cutId];
    for (const s of beat.speech) {
      const index = a.lines.findIndex((l) => l.id === s.lineId);
      const line = a.lines[index];
      if (!line) continue;
      seen.set(s.lineId, (seen.get(s.lineId) ?? 0) + 1);
      if (seen.get(s.lineId) === 2) out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} is placed more than once.` });
      if (index < lastIndex) out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} comes before ${lastId} in the script, so it cannot be placed after it.` });
      else { lastIndex = index; lastId = s.lineId; }
      const speaker = a.people.find((p) => p.castId === line.castId);
      if (s.onScreen && line.narrator) out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} is a narrator line, so it is never on camera.` });
      else if (s.onScreen && shown && (!line.castId || !shown.includes(line.castId))) {
        out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId} is on camera, but ${line.speaker} is not on screen in shot ${n}.` });
      }
      for (const l of s.listeners) {
        const who = byHandle.get(l.who);
        if (!who) continue;
        if (who.castId === line.castId) out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${s.lineId}'s speaker cannot also be its listener.` });
        else if (shown && !shown.includes(who.castId)) out.push({ cutId: beat.cutId, lineId: s.lineId, message: `${who.name} listens to ${s.lineId} but is not on screen in shot ${n}.` });
      }
    }
  }
  for (const l of a.lines) if (!seen.has(l.id)) out.push({ cutId: null, lineId: l.id, message: `${l.id} is not placed in any shot.` });
  return out;
}

export function speechRetryFeedback(problems: SpeechProblem[], cutOrder: string[]): string {
  const where = (p: SpeechProblem) => (p.cutId ? `Shot ${cutOrder.indexOf(p.cutId) + 1}: ` : "");
  return "Some lines are placed wrongly. Fix only these, keep everything else, and return the whole plan again:\n" +
    problems.map((p) => `- ${where(p)}${p.message}`).join("\n");
}

const silentEntry = (lineId: string): PlacedLine => ({ lineId, to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [], runsInto: null });

export function fixSpeech(a: SpeechArgs): { beats: Array<{ cutId: string; speech: PlacedLine[] }>; notes: string[] } {
  const notes: string[] = [];
  const order = new Map(a.lines.map((l, i) => [l.id, i]));
  const placed = new Set<string>();
  let lastIndex = -1;
  // First pass: keep each line once, in script order; a line placed out of order joins the shot of
  // the line before it.
  const beats = a.beats.map((b) => ({ cutId: b.cutId, speech: [] as PlacedLine[] }));
  a.beats.forEach((b, bi) => {
    for (const s of b.speech) {
      const index = order.get(s.lineId);
      if (index === undefined || placed.has(s.lineId)) continue;
      placed.add(s.lineId);
      const target = index < lastIndex ? beats.findLastIndex((x) => x.speech.length > 0) : bi;
      beats[Math.max(0, target)].speech.push({ ...s, runsInto: null });
      lastIndex = Math.max(lastIndex, index);
    }
  });
  // Missing lines: off-screen, right after the line before them (or in the first shot).
  for (const l of a.lines) {
    if (placed.has(l.id)) continue;
    const prev = a.lines[(order.get(l.id) ?? 0) - 1];
    const at = prev ? beats.findIndex((b) => b.speech.some((s) => s.lineId === prev.id)) : 0;
    const beat = beats[Math.max(0, at)];
    const after = prev ? beat.speech.findIndex((s) => s.lineId === prev.id) + 1 : 0;
    beat.speech.splice(after, 0, silentEntry(l.id));
    notes.push(`${l.id} was not placed by the writer: it is said off-screen in shot ${shotNo(a.cuts, beat.cutId)}. Check it.`);
  }
  // Each entry: possible on camera, real listeners only.
  for (const beat of beats) {
    const shown = a.onScreen[beat.cutId];
    const n = shotNo(a.cuts, beat.cutId);
    beat.speech = beat.speech.map((s) => {
      const line = a.lines.find((l) => l.id === s.lineId)!;
      let next = s;
      const impossible = s.onScreen && (line.narrator || (shown && (!line.castId || !shown.includes(line.castId))));
      if (impossible) {
        next = { ...next, onScreen: false };
        notes.push(line.narrator ? `${s.lineId} is a narrator line, so it is said off-screen.` : `${line.speaker} is not on screen in shot ${n}, so ${s.lineId} is said off-screen.`);
      }
      const listeners = next.listeners.filter((l) => {
        const who = a.people.find((p) => p.handle === l.who);
        return who && who.castId !== line.castId && (!shown || shown.includes(who.castId));
      });
      const speakerHandle = a.people.find((p) => p.castId === line.castId)?.handle;
      const to = next.to === speakerHandle ? "nobody" : next.to;
      return { ...next, listeners, to };
    });
  }
  // D648 — timing per shot: a line that does not fit runs into the next shot; a clip too short says so.
  beats.forEach((beat, i) => {
    const cut = a.cuts.find((c) => c.id === beat.cutId);
    if (!cut || beat.speech.length === 0) return;
    const need = beat.speech.reduce((s, x) => s + (a.lines.find((l) => l.id === x.lineId)?.seconds ?? 0), 0);
    if (need <= cut.seconds) return;
    const next = beats[i + 1];
    const nextCut = next ? a.cuts.find((c) => c.id === next.cutId) : undefined;
    const last = beat.speech[beat.speech.length - 1];
    if (nextCut && next.speech.length === 0 && need <= cut.seconds + nextCut.seconds) {
      beat.speech[beat.speech.length - 1] = { ...last, runsInto: nextCut.id };
    } else {
      notes.push(`Shot ${i + 1}'s lines need about ${Math.ceil(need)} s; the shot is ${cut.seconds} s. Lengthen it or move a line.`);
    }
  });
  return { beats, notes };
}
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/dialogue`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/dialogue/check.ts src/lib/dialogue/__tests__/check.test.ts
git commit -m "feat(dialogue): check the writer's placement of lines and fix what is left (D687)"
```

---

### Task 8: Build each shot's speech into the prompt

**Files:**
- Create: `src/lib/dialogue/render.ts`
- Modify: `src/lib/nodes/multishot-plan.ts` (`renderPlan`, `checkPlanLimits`)
- Modify: `src/lib/video-gen/compose-omni-prompt.ts:27-28` (the two line patterns)
- Test: `src/lib/dialogue/__tests__/render.test.ts`, `src/lib/nodes/__tests__/multishot-plan.test.ts`, `src/lib/video-gen/__tests__/compose-omni-prompt.test.ts`

**Interfaces:**
- Consumes: `PlacedLine`, `StoredLine`, `StoredPerson`, `MultishotBeat` (Task 6).
- Produces:
  - `shotSpeech(args: { beat: MultishotBeat; prevBeat: MultishotBeat | null; lines: StoredLine[]; people: StoredPerson[]; voiceRefs?: Record<string, number> }): string`
  - `SILENT_SHOT_OPENING = "This is a silent shot:"`, `SILENT_SHOT_AVOID` (the avoid words)
  - `isSilentShotPrompt(prompt: string): boolean`
  - `renderPlan(plan, cuts, cap, refIds?, sequenceVoiceover?, opts?: { voiceRefs?: Record<string, number> })`: a plan with `lines` renders speech per shot and no sequence block.

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dialogue/__tests__/render.test.ts
import { describe, it, expect } from "vitest";
import { shotSpeech, isSilentShotPrompt } from "../render";

const people = [
  { castId: "ramya", handle: "ramya", name: "Ramya", refId: "n1", look: "the woman in the pink kurta", voice: "woman, 30s, Tamil accent" },
  { castId: "ram", handle: "ram", name: "Ram", refId: "n2", look: "the man in the navy t-shirt", voice: "man, 30s, Tamil accent" },
];
const lines = [
  { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "This one is apt!", delivery: "", language: "" },
  { id: "L2", castId: null, speaker: "narrator", narrator: true, text: "Madras Sarees.", delivery: "", language: "" },
  { id: "L3", castId: "ram", speaker: "Ram", narrator: false, text: "Really?", delivery: "", language: "Tamil" },
];
const entry = (lineId: string, over: object = {}) => ({ lineId, to: "nobody", onScreen: true, delivery: "", gesture: "", listeners: [], runsInto: null, ...over });

describe("shotSpeech", () => {
  it("writes an on-camera line in the tested form, with picture, look, voice, listener and closed mouths", () => {
    const text = shotSpeech({
      beat: { cutId: "c1", text: "", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram", delivery: "warm and quick", gesture: "open palm on 'apt'", listeners: [{ who: "ram", does: "turns to her" }] })] },
      prevBeat: null, lines, people,
    });
    expect(text).toBe(
      "Ramya (@[Ramya](n1), the woman in the pink kurta; voice: woman, 30s, Tamil accent) says on camera to Ram (@[Ram](n2), the man in the navy t-shirt), warm and quick: \"This one is apt!\" " +
      "Only Ramya's lips move. Open palm on 'apt'. Ram listens: turns to her, mouth closed.",
    );
  });
  it("names a voice reference instead of describing the voice when one is sent", () => {
    const text = shotSpeech({ beat: { cutId: "c1", text: "", people: ["ramya"], speech: [entry("L1", { to: "camera" })] }, prevBeat: null, lines, people, voiceRefs: { ramya: 1 } });
    expect(text).toContain("Ramya (@[Ramya](n1), the woman in the pink kurta) says on camera to the camera, in the voice of @Audio 1:");
  });
  it("sends a line heard over a shot with people in it as a silent shot, with no name on the voice", () => {
    const text = shotSpeech({ beat: { cutId: "c1", text: "", people: ["ramya"], speech: [entry("L3", { onScreen: false })] }, prevBeat: null, lines, people, voiceRefs: { ram: 2 } });
    expect(text.startsWith("This is a silent shot: nobody in the picture talks, and nobody mouths, whispers or lip-syncs any word.")).toBe(true);
    expect(text).toContain("From the first frame to the last, everyone on screen keeps their lips closed and their jaw still.");
    expect(text).toContain("The first second has no voice.");
    expect(text).toContain('an unseen voice (man, 30s, Tamil accent), not anyone in the picture, reads in Tamil: "Really?"');
    expect(text).not.toContain("Ram (");
    expect(text).not.toContain("@Audio");
    expect(isSilentShotPrompt(text)).toBe(true);
  });
  it("sends a narrator line over an empty shot as voiceover, and the shot after a run-on line hears it go on", () => {
    expect(shotSpeech({ beat: { cutId: "c1", text: "", people: [], speech: [entry("L2", { onScreen: false })] }, prevBeat: null, lines, people }))
      .toBe('Voiceover, off-screen: "Madras Sarees." Nobody on screen speaks.');
    const after = shotSpeech({
      beat: { cutId: "c2", text: "", people: ["ramya"], speech: [] },
      prevBeat: { cutId: "c1", text: "", speech: [entry("L1", { runsInto: "c2" })] }, lines, people,
    });
    expect(after).toBe("Ramya's voice goes on, off-screen. Nobody on screen speaks.");
  });
  it("names a person with picture and look once per shot, then by name", () => {
    const text = shotSpeech({ beat: { cutId: "c1", text: "", people: ["ramya", "ram"], speech: [entry("L1", { to: "ram" }), entry("L3", { to: "ramya" })] }, prevBeat: null, lines, people });
    expect(text.match(/@\[Ram\]\(n2\)/g)).toHaveLength(1);
    expect(text).toContain('Ram says on camera to Ramya, in Tamil: "Really?" Only Ram\'s lips move.');
  });
});
```

In `multishot-plan.test.ts`:

```ts
it("renders a plan with lines shot by shot, with no block above the shots (D687)", () => {
  const cap = multishotCapabilityFor(undefined);
  const plan = {
    version: 1, look: "", targetModel: cap.id,
    lines: [{ id: "L1", castId: null, speaker: "narrator", narrator: true, text: "Sale today.", delivery: "", language: "" }],
    beats: [{ cutId: "c1", text: "A shop front.", people: [], speech: [{ lineId: "L1", to: "nobody", onScreen: false, delivery: "", gesture: "", listeners: [], runsInto: null }] }],
  } as never;
  const out = renderPlan(plan, [{ id: "c1", text: "", seconds: 4 }] as never, cap, [], [{ text: "Sale today.", speaker: "narrator" }]);
  expect(out).toBe('[0-4s] A shop front. Voiceover, off-screen: "Sale today." Nobody on screen speaks.');
});
```

In `compose-omni-prompt.test.ts`:

```ts
it("hears the new line forms (D687)", () => {
  expect(hasSpokenLine('Ramya (x) says on camera to Ram (y), warm: "Hi"')).toBe(true);
  expect(soundDesignClause('Ramya (x) says on camera to Ram (y): "Hi"')).toContain("each said on camera by the person named");
  expect(soundDesignClause('an unseen voice (woman), not anyone in the picture, reads: "Hi"')).toContain("spoken off-screen");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dialogue src/lib/nodes src/lib/video-gen/__tests__/compose-omni-prompt.test.ts`
Expected: FAIL.

- [ ] **Step 3: Write the renderer**

```ts
// src/lib/dialogue/render.ts
// D687 §7, §13 — each shot's lines in fixed words, the same every time, in the forms that tested right.
// Pictures are cited as stored chips (`@[Name](refId)`), which `renderPlanRefs` numbers per model.
import type { MultishotBeat, PlacedLine, StoredLine, StoredPerson } from "@/lib/nodes/multishot-plan";

export const SILENT_SHOT_OPENING = "This is a silent shot:";
export const SILENT_SHOT_AVOID = "talking, speaking, lip sync, mouthing words, moving lips, open mouth, visible teeth, jaw movement";
export const isSilentShotPrompt = (prompt: string) => prompt.includes(SILENT_SHOT_OPENING);

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const lang = (l: StoredLine) => (l.language && l.language.toLowerCase() !== "english" && l.language.toLowerCase() !== "en" ? ` in ${l.language}` : "");

export function shotSpeech(args: {
  beat: MultishotBeat;
  prevBeat: MultishotBeat | null;
  lines: StoredLine[];
  people: StoredPerson[];
  voiceRefs?: Record<string, number>;
}): string {
  const { beat, lines, people, voiceRefs = {} } = args;
  const speech = beat.speech ?? [];
  const parts: string[] = [];
  const named = new Set<string>();
  const person = (castId: string | null) => people.find((p) => p.castId === castId) ?? null;
  const byHandle = (h: string) => people.find((p) => p.handle === h) ?? null;
  const cite = (p: StoredPerson, withVoice: boolean) => {
    if (named.has(p.castId)) return p.name;
    named.add(p.castId);
    const voice = withVoice && !voiceRefs[p.castId] && p.voice ? `; voice: ${p.voice}` : "";
    return `${p.name} (@[${p.name}](${p.refId})${p.look ? `, ${p.look}` : ""}${voice})`;
  };

  // A line that ran on from the shot before.
  const ranOn = args.prevBeat?.speech?.find((s) => s.runsInto === beat.cutId);
  if (ranOn) {
    const l = lines.find((x) => x.id === ranOn.lineId);
    if (l) parts.push(`${l.narrator ? "The voiceover" : `${l.speaker}'s voice`} goes on, off-screen. Nobody on screen speaks.`);
  }
  if (speech.length === 0) return parts.join(" ");

  const anyOnCamera = speech.some((s) => s.onScreen);
  const someoneVisible = beat.people === null || beat.people === undefined || beat.people.length > 0;
  const silent = !anyOnCamera && someoneVisible;
  if (silent) {
    parts.push(`${SILENT_SHOT_OPENING} nobody in the picture talks, and nobody mouths, whispers or lip-syncs any word. ` +
      "From the first frame to the last, everyone on screen keeps their lips closed and their jaw still. " +
      "The voice is a separate studio recording laid over the finished picture; the people cannot hear it and do not react to it. " +
      "The first second has no voice.");
  }

  for (const s of speech) {
    const l = lines.find((x) => x.id === s.lineId);
    if (!l) continue;
    const speaker = person(l.castId);
    const delivery = s.delivery ? `, ${s.delivery}` : "";
    if (s.onScreen && speaker) {
      const to = s.to === "camera" ? " to the camera" : byHandle(s.to) ? ` to ${cite(byHandle(s.to)!, false)}` : "";
      const who = cite(speaker, true);
      const ref = voiceRefs[speaker.castId] ? `, in the voice of @Audio ${voiceRefs[speaker.castId]}` : "";
      const listeners = s.listeners.flatMap((x) => {
        const p = byHandle(x.who);
        if (!p) return [];
        const does = x.does.trim().replace(/[.\s]+$/, "");
        return [`${cite(p, false)} listens: ${does}${/mouth/i.test(does) ? "" : ", mouth closed"}.`];
      });
      const others = (beat.people ?? []).filter((id) => id !== speaker.castId && !s.listeners.some((x) => byHandle(x.who)?.castId === id))
        .map((id) => person(id)).filter((p): p is StoredPerson => p !== null)
        .map((p) => `${p.name} keeps their mouth closed.`);
      parts.push([
        `${who} says on camera${to}${ref}${delivery}${lang(l)}: "${l.text}" Only ${speaker.name}'s lips move.`,
        s.gesture ? `${cap(s.gesture.replace(/[.\s]+$/, ""))}.` : "",
        ...listeners, ...others,
      ].filter(Boolean).join(" "));
      continue;
    }
    if (silent) {
      // Never a cast name or a voice reference here: either would tie the voice to someone on screen.
      const voice = speaker?.voice ? ` (${speaker.voice})` : "";
      parts.push(`Then an unseen voice${voice}, not anyone in the picture, reads${lang(l)}: "${l.text}"`);
      continue;
    }
    if (anyOnCamera) {
      parts.push(`${l.narrator ? "Voiceover" : `${l.speaker}'s voice`}, off-screen, not anyone in the picture${delivery}${lang(l)}: "${l.text}" Nobody on screen mouths it.`);
      continue;
    }
    // Nobody on screen: a plain voiceover, in the speaker's own voice where one is sent.
    const ref = speaker && voiceRefs[speaker.castId] ? ` in the voice of @Audio ${voiceRefs[speaker.castId]}` : speaker?.voice ? ` (${speaker.voice})` : "";
    parts.push(`${l.narrator ? "Voiceover" : `${l.speaker}'s voice`}, off-screen${ref}${delivery}${lang(l)}: "${l.text}" Nobody on screen speaks.`);
  }
  return parts.join(" ");
}

export type { PlacedLine };
```

Adjust the expected strings in the test to the renderer if a test above disagrees only in spacing
or punctuation, never in what is said: the forms are fixed by the Global Constraints.

- [ ] **Step 4: Use it in `renderPlan` and `checkPlanLimits`**

In `multishot-plan.ts`, import `shotSpeech` and add `opts?: { voiceRefs?: Record<string, number> }` as
`renderPlan`'s sixth parameter. Right after `plan = renderPlanRefs(plan, cap, refIds);`:

```ts
  // D687 — a plan with lines carries each shot's speech in that shot, and no block above the shots.
  const spoken = Boolean(plan.lines?.length);
  if (spoken) sequenceVoiceover = undefined;
  const speechFor = (cutId: string) => {
    if (!spoken) return "";
    const i = plan.beats.findIndex((b) => b.cutId === cutId);
    const beat = plan.beats[i];
    return beat ? shotSpeech({ beat, prevBeat: plan.beats[i - 1] ?? null, lines: plan.lines!, people: plan.people ?? [], voiceRefs: opts?.voiceRefs }) : "";
  };
```

`renderPlanRefs` must number the chips inside speech too, so run the speech through it: build the beat
text map as

```ts
  const byId = new Map(plan.beats.map((b) => [b.cutId, [withCamera(b.text, b.camera, cap.shotFormat), speechFor(b.cutId)].filter(Boolean).join(" ")]));
```

and move `plan = renderPlanRefs(plan, cap, refIds)` so it applies to the joined text: render the
speech from the stored plan first, then pass each joined text through `renderRefs(text, dialectForCapability(cap, refIds)).text`.
The simplest correct order inside `renderPlan`:

```ts
  const dialect = dialectForCapability(cap, refIds);
  const stored = plan;
  plan = renderPlanRefs(plan, cap, refIds);
  const speech = (cutId: string) => renderRefs(speechForStored(stored, cutId, opts?.voiceRefs), dialect).text;
  const byId = new Map(plan.beats.map((b) => [b.cutId, [withCamera(b.text, b.camera, cap.shotFormat), speech(b.cutId)].filter(Boolean).join(" ")]));
```

with `speechForStored` the `speechFor` above taking the plan as a parameter. Kling's triple branch
already replaces `;` in each beat's text, which now includes its speech.

Do the same in `checkPlanLimits`: there, `vo` is `""` and `sequenceVoiceover` is `undefined` when
`plan.lines?.length`, and the per-cut text is the same joined text, so speech counts against each
shot's budget (Kling 512).

`planCitedRefIds` and `planMissingRefs`: include each shot's speech text in the scanned texts, so a
person's picture cited only in speech is still sent and still checked.

- [ ] **Step 5: Teach Omni's sound clause the new forms**

In `compose-omni-prompt.ts`:

```ts
const NARRATOR_LINE = /(?:\bVoiceover|'s voice|not anyone in the picture)(?:, off-screen)?[^:"“]*: ["“]/;
const ON_CAMERA_LINE = /\bsays(?: on camera)?(?: to [^:"“]+)?(?:, in the voice of @Audio \d+)?(?:, [^:"“]+)?(?: \([^)]*\))?(?: in [^:"“]+)?: ["“]/;
```

Run the file's existing tests too: the old forms (`says on camera: "`, `Voiceover, off-screen: "`,
`Ram's voice, off-screen: "`) must still match.

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/dialogue src/lib/nodes src/lib/video-gen`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/dialogue/render.ts src/lib/dialogue/__tests__/render.test.ts src/lib/nodes/multishot-plan.ts src/lib/nodes/__tests__/multishot-plan.test.ts src/lib/video-gen/compose-omni-prompt.ts src/lib/video-gen/__tests__/compose-omni-prompt.test.ts
git commit -m "feat(multishot): each shot's lines in the prompt, in the tested forms (D687)"
```

---

### Task 9: The writer route places the lines

**Files:**
- Modify: `src/lib/nodes/resolve-inputs.ts` (`buildMultishotUserTurn` gains `dialogue`)
- Modify: `src/app/api/nodes/[id]/multishot-prompt/route.ts`
- Create: `src/lib/dialogue/clip-people.ts`
- Test: `src/app/api/nodes/[id]/multishot-prompt/route.test.ts`, `src/lib/dialogue/__tests__/clip-people.test.ts`

**Interfaces:**
- Consumes: `loadShotPeople` (plan 1), `getScriptNodePeople`, `shotsForNode`, `seededShots` (plan 1), `getScriptPeople` (Task 2), `castPortraits` (Task 3), `dialogueLines`, `castBlock`, `linesBlock` (Task 4), `planSchemaForCuts` (Task 5), `checkSpeech`, `fixSpeech`, `speechRetryFeedback` (Task 7).
- Produces:
  - `clipPeople(args: { people: ShotPersonWithAvatar[]; roster: RosterEntry[]; portraits: Map<string, Portrait> }): DialoguePerson[]`
  - `onScreenByCut(shots: ShotOnScreen[], cutIds: string[], people: DialoguePerson[]): Record<string, string[] | null>`

- [ ] **Step 1: Write the failing tests**

```ts
// src/lib/dialogue/__tests__/clip-people.test.ts
import { describe, it, expect } from "vitest";
import { clipPeople, onScreenByCut } from "../clip-people";
import { makeAvatar } from "@/lib/avatars/__tests__/fixtures";

const person = (castId: string, avatarNodeId: string, name: string, over: object = {}) => ({
  avatarNodeId, avatarId: `a-${castId}`, name, castId, castName: name, isLead: false, status: "used" as const,
  inShot: true, chosen: false, why: { kind: "onScreen" as const, labels: [] }, avatar: makeAvatar({ name }), ...over,
});

describe("clipPeople", () => {
  it("is the cast members in the shot, with the handle their front picture has", () => {
    const out = clipPeople({
      people: [person("ramya", "n1", "Ramya", { isLead: true }), person("ram", "n2", "Ram", { inShot: false }), person("x", "n3", "X", { castId: null })],
      roster: [{ id: "n1", handle: "ramya" }, { id: "n1:sheet", handle: "ramya-sheet" }] as never,
      portraits: new Map([["ramya", { look: "pink kurta", voice: "woman, 30s" }]]),
    });
    expect(out).toEqual([{ castId: "ramya", name: "Ramya", handle: "ramya", refId: "n1", look: "pink kurta", voice: "woman, 30s", isLead: true }]);
  });
});

describe("onScreenByCut", () => {
  it("is each cut's on-screen cast ids, or null when the script does not say", () => {
    expect(onScreenByCut([{ label: "S1", onScreen: ["ramya", "ram"], speaker: null, text: "" }, { label: null, onScreen: null, speaker: null, text: "" }], ["c1", "c2"], []))
      .toEqual({ c1: ["ramya", "ram"], c2: null });
  });
});
```

In the route test, add a case with a Multishot whose sequence has two lines, a mocked
`loadShotPeople` returning two people in the shot, a mocked `getScriptPeople` cast, a mocked
`castPortraits`, and a mocked completion whose beats carry `speech`. Assert:
- the schema sent has `speech` with `lineId.enum` `["L1","L2"]`;
- the user turn contains `"People in this clip."` and `"L1 · @"`, and does not contain `"Voiceover across the whole sequence"`;
- the saved plan has `lines` (2), `people`, and each beat's `speech` and `people`;
- with a first completion that leaves L2 unplaced and a second that places it, the request was made
  twice and the saved plan has no note about L2; with both leaving it unplaced, the saved plan places
  it off-screen and its `writerNotes` contain `"L2 was not placed by the writer"`.

Follow the file's existing mocks for `runPromptGeneration`, `rosterFor` and the OpenAI client.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/dialogue "src/app/api/nodes/[id]/multishot-prompt"`
Expected: FAIL.

- [ ] **Step 3: Write `clip-people.ts`**

```ts
// src/lib/dialogue/clip-people.ts
// D687 — the people a Multishot writer may name: cast members in the shot (plan 1's People list),
// each with the handle its front picture has in the roster, its look and its voice.
import type { ShotPersonWithAvatar } from "@/lib/avatars/presenter-server";
import type { RosterEntry } from "@/lib/nodes/mentions/roster";
import type { ShotOnScreen } from "@/lib/avatars/in-shot";
import type { Portrait } from "./portraits";
import type { DialoguePerson } from "./lines";

export function clipPeople(args: { people: ShotPersonWithAvatar[]; roster: RosterEntry[]; portraits: Map<string, Portrait> }): DialoguePerson[] {
  return args.people.flatMap((p) => {
    if (p.status !== "used" || !p.inShot || !p.castId) return [];
    const front = args.roster.find((r) => r.id === p.avatarNodeId);
    if (!front) return [];
    const portrait = args.portraits.get(p.castId);
    return [{ castId: p.castId, name: p.castName ?? p.name, handle: front.handle, refId: p.avatarNodeId,
      look: portrait?.look ?? "", voice: portrait?.voice ?? "", isLead: p.isLead }];
  });
}

export function onScreenByCut(shots: ShotOnScreen[], cutIds: string[], _people: DialoguePerson[]): Record<string, string[] | null> {
  return Object.fromEntries(cutIds.map((id, i) => [id, shots[i]?.onScreen ?? null]));
}
```

(`portraits.ts` imports `server-only`; import only its type here, as above.)

- [ ] **Step 4: Give the user turn the cast and the lines**

In `buildMultishotUserTurn`'s args add `dialogue?: { people: DialoguePerson[]; lines: DialogueLine[] }`.
Where the spanning voiceover block is pushed (`resolve-inputs.ts:447-453`):

```ts
  if (args.dialogue && args.dialogue.lines.length > 0) {
    // D687 — the writer places the lines by id; their words reach the video model through renderPlan.
    const cast = castBlock(args.dialogue.people);
    if (cast) blocks.push(cast);
    blocks.push(linesBlock(args.dialogue.lines, args.dialogue.people));
  } else if (spanning.length > 0) {
    // …the existing voiceover block, unchanged, for a write with no lines given…
  }
```

- [ ] **Step 5: Wire the route**

In `multishot-prompt/route.ts`, after `resolved` and before building `user`, for a whole write
(`scope === "all"`) with lines:

```ts
    // D687 — who is in this clip and what each line is, read once, in parallel with the roster.
    const seeded = seededShots(resolved.upstream);
    const [roster, shotPeople, scriptPeople, nodePeople] = await Promise.all([
      rosterFor(resolved.upstream, recordFor),
      loadShotPeople(nodeId, resolved.upstream),
      seeded && resolved.scriptId ? getScriptPeople(clientId, resolved.scriptId) : Promise.resolve(null),
      seeded ? getScriptNodePeople(seeded.scriptNodeId, clientId).catch(() => null) : Promise.resolve(null),
    ]);
    const { lines, unlinked } = dialogueLines(resolved.sequenceVoiceover, scriptPeople?.cast ?? []);
    const inShot = shotPeople.filter((p) => p.status === "used" && p.inShot && p.castId);
    const portraits = lines.length > 0 && scriptPeople && resolved.scriptId
      ? await castPortraits({
          clientId, scriptId: resolved.scriptId, recordFor,
          members: inShot.map((p) => {
            const c = scriptPeople.cast.find((x) => x.id === p.castId)!;
            return { castId: p.castId!, description: c?.description ?? "", look: c?.look ?? "", voice: c?.voice ?? "", avatar: p.avatar };
          }),
        })
      : new Map();
    const people = clipPeople({ people: shotPeople, roster, portraits });
    const shots = seeded ? shotsForNode(nodePeople, seeded) : [];
    const onScreen = onScreenByCut(shots, resolved.cuts.map((c) => c.id), people);
```

where `recordFor` is the object `rosterFor` already receives (lift it into a const), and
`resolved.scriptId` is the Script node's saved script id: add it to `resolveMultishotPromptInputs`'s
result from the node it already reads for the story (`node.scriptId` at `resolve-inputs.ts:360`).
Replace the existing `rosterFor` call with the one above.

Pass `dialogue: { people, lines }` to `buildMultishotUserTurn` when `lines.length > 0`, and the schema:

```ts
const speech = lines.length > 0 ? { lineIds: lines.map((l) => l.id), people: people.map((p) => p.handle) } : undefined;
const schema = scope === "cut" ? beatSchemaFor(handles) : planSchemaForCuts(cutOrder, handles, speech);
```

In `call()`, check speech beside the mentions, in the same single retry. Read the speech from the raw
answer:

```ts
          const speechBeats = (r: any) => (Array.isArray(r?.beats) ? r.beats : []).map((b: any) => ({
            cutId: String(b?.cutId ?? ""), speech: asPlacedLinesRaw(b?.speech),
          }));
          const speechArgs = (r: any) => ({ beats: speechBeats(r), lines, people, cuts: resolved.cuts, onScreen });
          let speechProblems = scope === "all" && lines.length > 0 ? checkSpeech(speechArgs(raw)) : [];
```

(`asPlacedLinesRaw`: `Array.isArray(x) ? x : []`, typed as `PlacedLine[]`; `parsePlan` narrows
properly later.) Make the retry condition `problems.length > 0 || speechProblems.length > 0`, and its
feedback both blocks joined:

```ts
const feedback = [
  problems.length > 0 ? retryFeedback(problems, cutOrder, scope !== "cut") : "",
  speechProblems.length > 0 ? speechRetryFeedback(speechProblems, cutOrder) : "",
].filter(Boolean).join("\n\n");
```

After the retry, recompute `speechProblems` on the kept answer, then fix and attach:

```ts
          let speechNotes: string[] = [];
          if (scope === "all" && lines.length > 0) {
            const fixed = fixSpeech(speechArgs(raw));
            speechNotes = fixed.notes;
            const byCut = new Map(fixed.beats.map((b) => [b.cutId, b.speech]));
            raw = { ...raw, beats: (raw.beats as any[]).map((b) => ({ ...b, speech: byCut.get(b.cutId) ?? [], people: onScreen[b.cutId] ?? null })) };
          }
```

Unlinked speakers become notes:
`const unlinkedNotes = unlinked.map((n) => \`${n} is not in this script's cast, so their lines are said by an unseen voice. Link them to someone in the cast.\`);`

In `stamped` for a whole write, add the lines and people, and the notes:

```ts
                  ...(lines.length > 0 ? {
                    lines: lines.map(({ id, castId, speaker, narrator, text, delivery, language }) => ({ id, castId, speaker, narrator, text, delivery, language })),
                    people: people.map(({ castId, handle, name, refId, look, voice }) => ({ castId, handle, name, refId, look, voice })),
                  } : {}),
```

and `writerNotes = [...dropNotes, ...speechNotes, ...unlinkedNotes, ...asWriterNotes(raw?.notes)].slice(0, 10)`.

A one-shot refine (`scope === "cut"`) sends no speech schema and keeps every shot's speech through
`mergeRefinedPlan` (Task 6).

PR #190's `withCamerasFrom(plan, previousPlan)` step on a whole write stays as it is.

- [ ] **Step 6: Run the tests and type-check**

Run: `npx vitest run src/lib/dialogue "src/app/api/nodes/[id]/multishot-prompt" src/lib/nodes && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/lib/dialogue src/lib/nodes/resolve-inputs.ts "src/app/api/nodes/[id]/multishot-prompt"
git commit -m "feat(writer): a Multishot write places every line, checked and fixed by code (D687)"
```

---

### Task 10: The video request: voices, silent shots, stale lines

**Files:**
- Modify: `src/lib/video-gen/types.ts` (`referenceAudioUrls`)
- Modify: `src/lib/video-gen/providers/seedance.ts` (several audio parts)
- Modify: `src/lib/avatars/presenter-server.ts` (`voiceReferenceFor`, `speakerVoicesForSeedance`)
- Modify: `src/lib/video-gen/resolve-prompt.ts` (stale check; `voiceRefs` on `renderResolvedPrompt`)
- Modify: `src/app/api/nodes/[id]/video-generate/route.ts:336-410`
- Modify: `src/components/nodes/multishot-prompt-focus-view.tsx` (the stale line)
- Test: `src/lib/video-gen/providers/__tests__/seedance.test.ts`, `src/lib/avatars/__tests__/presenter-server.test.ts`, `src/app/api/nodes/[id]/video-generate/route.test.ts`

**Interfaces:**
- Consumes: `StoredLine`, `StoredPerson`, `planLinesStale`, `PLAN_LINES_STALE_MESSAGE` (Task 6), `isSilentShotPrompt`, `SILENT_SHOT_AVOID` (Task 8), `avoidClause`.
- Produces:
  - `VideoGenInput.referenceAudioUrls?: string[]`
  - `voiceReferenceFor(avatar: Avatar): Promise<{ url: string; durationSeconds: number } | null>`
  - `speakerVoicesForSeedance(promptNodeId: string, promptUps: readonly UpstreamOutput[], plan: MultishotPlan): Promise<{ urls: string[]; voiceRefs: Record<string, number>; text: string } | null>`
  - `renderResolvedPrompt(resolved, refOrder, singleTakeTarget?, opts?: { voiceRefs?: Record<string, number> })`

- [ ] **Step 1: Write the failing tests**

Seedance:

```ts
it("sends every voice reference, after the images (D687)", () => {
  const body = buildSeedanceBody({ prompt: "p", params: {}, referenceUrls: ["https://x/1.png"], referenceAudioUrls: ["https://x/a.mp3", "https://x/b.mp3"] } as never, 9);
  const audio = (body.content as any[]).filter((c) => c.type === "audio_url").map((c) => c.audio_url.url);
  expect(audio).toEqual(["https://x/a.mp3", "https://x/b.mp3"]);
});
```

`presenter-server.test.ts` (with the file's mocks from plan 1):

```ts
describe("speakerVoicesForSeedance (D687)", () => {
  const plan = (speech: object[], people: string[] | null = ["ramya", "ram"]) => ({
    version: 1, look: "",
    lines: [
      { id: "L1", castId: "ramya", speaker: "Ramya", narrator: false, text: "Hi", delivery: "", language: "" },
      { id: "L2", castId: "ram", speaker: "Ram", narrator: false, text: "Hello", delivery: "", language: "" },
    ],
    people: [{ castId: "ramya", handle: "ramya", name: "Ramya", refId: "n-ramya", look: "", voice: "" }, { castId: "ram", handle: "ram", name: "Ram", refId: "n-ram", look: "", voice: "" }],
    beats: [{ cutId: "c1", text: "", people, speech }],
  }) as never;
  const say = (lineId: string, onScreen = true) => ({ lineId, to: "nobody", onScreen, delivery: "", gesture: "", listeners: [] });
  // set up two people as in plan 1's "several people" tests, each avatar with a native voice sample of 6 s

  it("gives each on-camera speaker their own reference, numbered in order of their first line", async () => {
    const v = await presenterVoices(plan([say("L1"), say("L2")]));
    expect(v?.voiceRefs).toEqual({ ramya: 1, ram: 2 });
    expect(v?.urls).toHaveLength(2);
    expect(v?.text).toContain("@Audio 1 is Ramya's voice. @Audio 2 is Ram's voice.");
  });
  it("sends no reference for a line heard over a silent shot", async () => {
    expect(await presenterVoices(plan([say("L1", false)], ["ram"]))).toBeNull();
  });
  it("stops at 30 seconds of audio in all", async () => {
    // avatars with 20 s samples: only the first fits
    expect(Object.keys((await presenterVoices(plan([say("L1"), say("L2")])))!.voiceRefs)).toEqual(["ramya"]);
  });
});
```

(`presenterVoices` = `speakerVoicesForSeedance("prompt-1", [multishot] as never, p)` with plan 1's
multishot row.)

Video-generate route: a test that a plan whose `lines` differ from the Multishot's current lines is
refused with `PLAN_LINES_STALE_MESSAGE` (422) and nothing is reserved; and a test that a plan with a
silent shot sent to a model whose params have no `negative_prompt` carries `"Avoid: talking, speaking,"`
in the prompt, while one with `negative_prompt` gets the words added there.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/lib/video-gen src/lib/avatars "src/app/api/nodes/[id]/video-generate"`
Expected: FAIL.

- [ ] **Step 3: Several audio references on Seedance**

`types.ts`, beside `referenceAudioUrl`:

```ts
  /** D687 — one voice per speaker, in the order the prompt numbers them (@Audio 1, 2…). Seedance only. */
  referenceAudioUrls?: string[];
```

`seedance.ts`, replace the single audio push:

```ts
  const audio = [...(input.referenceAudioUrls ?? []), ...(input.referenceAudioUrl ? [input.referenceAudioUrl] : [])];
  for (const url of audio.slice(0, SEEDANCE_MAX_AUDIO)) {
    content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
  }
```

with `export const SEEDANCE_MAX_AUDIO = 10; // Seedance 2.5: 10 audio references, 30 s in all (BytePlus prompt guide)`.

- [ ] **Step 4: Each speaker's voice**

In `presenter-server.ts`, pull the reference lookup out of `presenterVoiceForSeedance` and add the
speakers' version:

```ts
/** The audio Seedance is given for an avatar's voice, made on demand for a named voice (D299). */
export async function voiceReferenceFor(avatar: Avatar): Promise<{ url: string; durationSeconds: number } | null> {
  if (!avatar.voice) return null;
  const ref = matchingVoiceReference(avatar) ?? (avatar.voice.mode === "named" ? await prepareNamedVoiceReference(avatar.clientId, avatar) : null);
  return ref ? { url: ref.url, durationSeconds: ref.durationSeconds } : null;
}

const SEEDANCE_AUDIO_SECONDS = 30;

/** D687 — on Seedance, each speaker's own voice, numbered by their first line said on camera or over
 *  a shot with nobody in it. A line in a silent shot never gets one (it would tie the voice to someone
 *  on screen). At most 10, and 30 s of audio in all; the rest are described in words. */
export async function speakerVoicesForSeedance(
  promptNodeId: string,
  promptUps: readonly UpstreamOutput[],
  plan: MultishotPlan,
): Promise<{ urls: string[]; voiceRefs: Record<string, number>; text: string } | null> {
  if (!plan.lines?.length) return null;
  const order: string[] = [];
  for (const beat of plan.beats) {
    const someoneVisible = beat.people == null || beat.people.length > 0;
    const silent = someoneVisible && !(beat.speech ?? []).some((s) => s.onScreen);
    for (const s of beat.speech ?? []) {
      if (silent) continue;
      const castId = plan.lines.find((l) => l.id === s.lineId)?.castId;
      if (castId && !order.includes(castId)) order.push(castId);
    }
  }
  if (order.length === 0) return null;
  const people = (await loadShotPeople(promptNodeId, promptUps)).filter((p) => p.status === "used" && p.castId);
  const urls: string[] = [];
  const voiceRefs: Record<string, number> = {};
  const named: string[] = [];
  let seconds = 0;
  for (const castId of order) {
    if (urls.length >= SEEDANCE_MAX_AUDIO) break;
    const person = people.find((p) => p.castId === castId);
    const ref = person ? await voiceReferenceFor(person.avatar) : null;
    if (!ref || seconds + ref.durationSeconds > SEEDANCE_AUDIO_SECONDS) continue;
    seconds += ref.durationSeconds;
    urls.push(ref.url);
    voiceRefs[castId] = urls.length;
    named.push(`@Audio ${urls.length} is ${plan.people?.find((p) => p.castId === castId)?.name ?? person!.name}'s voice.`);
  }
  if (urls.length === 0) return null;
  return { urls, voiceRefs, text: `Reference only the voice timbre in each audio, not its music or sound effects. ${named.join(" ")}` };
}
```

(import `SEEDANCE_MAX_AUDIO` from the provider, or move it to `src/lib/video-gen/constants.ts` if the
provider file imports server code the avatars module must not pull in.)

- [ ] **Step 5: The request**

`resolve-prompt.ts`: after `sequenceVoiceover` is worked out, refuse a stale plan:

```ts
  if (planLinesStale(plan, sequenceVoiceover)) return { ok: false, reason: PLAN_LINES_STALE_MESSAGE };
```

and give `renderResolvedPrompt` a fourth parameter `opts?: { voiceRefs?: Record<string, number> }`,
passed on to `renderPlan(..., resolved.sequenceVoiceover, opts)`.

`video-generate/route.ts`, replacing the presenter voice block (`336-348`):

```ts
    // D299, D687 — on Seedance, the speakers' voices as audio references. A plan with lines gets one
    // per speaker; an older plan keeps the single presenter's voice.
    const plan = resolved.cuts ? (promptNode.activeOutput as MultishotPlan) : null;
    const speakers = config.provider === "seedance" && plan?.lines?.length
      ? await speakerVoicesForSeedance(promptNode.nodeId, promptUpstream, plan)
      : null;
    const presenterVoice = config.provider === "seedance" && !plan?.lines?.length
      ? await presenterVoiceForSeedance(promptNode.nodeId, promptUpstream)
      : null;
    if (speakers) prompt = renderResolvedPrompt(resolved, selection.sent, singleTake, { voiceRefs: speakers.voiceRefs });
    const voiceText = speakers?.text ?? presenterVoice?.text ?? "";
    let requestPrompt = voiceText ? `${prompt}\n\n${voiceText}` : prompt;
    // D687 — a silent shot's avoid words: the model's own field where it has one, else said in the prompt.
    if (isSilentShotPrompt(requestPrompt)) {
      if ("negative_prompt" in resolvedParams) {
        const have = String(resolvedParams.negative_prompt ?? "").trim();
        resolvedParams.negative_prompt = [have, SILENT_SHOT_AVOID].filter(Boolean).join(", ");
      } else {
        requestPrompt = `${requestPrompt}\n\n${avoidClause(SILENT_SHOT_AVOID)}`;
      }
    }
    const referenceAudioUrls = speakers?.urls ?? (presenterVoice?.referenceAudioUrl ? [presenterVoice.referenceAudioUrl] : []);
```

Pass `...(referenceAudioUrls.length ? { referenceAudioUrls } : {})` to the provider input in place of
`referenceAudioUrl`, and record `speakers: speakers ? Object.keys(speakers.voiceRefs) : undefined`
beside the existing `presenter` record in the generation's inputs. Read the lines around 300-410 first:
`selection`, `singleTake` and the `withRequestLines` step must keep their order, with the speakers'
re-render placed before `withRequestLines` so the roles line is added to the final text.

- [ ] **Step 6: Say it on the Multishot prompt**

In `multishot-prompt-focus-view.tsx`, where `writerNotes` are shown above the beats, add one line
when `planLinesStale(plan, sequenceVoiceover)`: the text `PLAN_LINES_STALE_MESSAGE`, in the same style
as a writer note. Read the component's notes block first and reuse it; no new component.

- [ ] **Step 7: Run the tests and type-check**

Run: `npx vitest run src/lib/video-gen src/lib/avatars "src/app/api/nodes/[id]/video-generate" src/components/nodes && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/lib/video-gen src/lib/avatars "src/app/api/nodes/[id]/video-generate" src/components/nodes/multishot-prompt-focus-view.tsx
git commit -m "feat(video): each speaker's voice on Seedance, silent shots' avoid words, stale lines refused (D687)"
```

---

### Task 11: Check it on real shots, then finish

**Files:**
- Modify: `docs/superpowers/specs/2026-12-21-multi-character-dialogue-design.md` (§13 results)
- Modify: the decision added in Task 1 (results line)

- [ ] **Step 1: Ask before spending**

Estimate and ask the user before any paid call. The check: on staging or dev, the Madras Sarees
vending-machine and three-person shots and the curd off-screen shot (the shots of §13). For each:
write the Multishot prompt (the writer and portrait calls, a few cents), then one take on Omni at
360p and one on Seedance 2.5 at its lowest resolution. State the per-take prices from
`node .claude/skills/creativeos-canvas/scripts/models.mjs` (or the models table) and the total, and
wait for the OK.

- [ ] **Step 2: Read the prompts before generating**

For each written plan: every line placed once and in order, the right speaker on camera, listeners on
screen, the silent-shot form only where an off-screen line plays over people, and on Seedance one
`@Audio N` per speaker. Fix the code, not the plan, for anything wrong.

- [ ] **Step 3: Generate and look**

One take each, as approved. Check frames with `python sheet.py` and listen to the audio (who speaks,
whether a visible person mouths an off-screen line). Record the results in §13 under "Plan 2, as
built" and on the decision's **Why** line.

- [ ] **Step 4: Full checks**

Run: `npx tsc --noEmit`, then `npx vitest run` (the known API-route timeout flakes pass on their own),
then `npx eslint src/lib/dialogue src/lib/nodes src/prompts src/lib/video-gen src/lib/avatars "src/app/api/nodes/[id]"`.
Expected: no new errors.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs
git commit -m "docs(spec): plan 2 as built, with results on real shots (D687)"
```

---

## Self-review notes

- Spec coverage: §4 look (Tasks 2, 3) and lines with no cast id (Task 4: exact name, else an unseen
  voice and a note; the hand link is plan 3); §5 schema (Task 5, with §13's listeners per line and
  `runsInto` by code); §6 checks with one retry and fixes (Tasks 7, 9); §7 rendering per model, Kling
  lines per shot, no block above the shots, length counted (Tasks 6, 8); §13 silent shot and avoid
  words (Tasks 8, 10), Omni's sound clause (Task 8); §15 decisions (Task 1, 10). Plan 3 keeps:
  the voiceover card on the Multishot prompt, editing placement with pickers, linking a speaker by hand.
- A one-shot refine keeps every shot's speech; re-placing one shot's lines is plan 3's picker.
- Kling's per-person voice is not built (Task 1 records why); Kling and Omni get described voices.
