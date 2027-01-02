# A concept's shots say what happens: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A concept drafted from a video describes the shots really in it, each shot carries a "What happens" line, and the ideas writer keeps that action in every reel, the concept's ending included.

**Architecture:** Three links of the existing chain change and nothing new is added to it. The concept read shows Gemini 5 frames a second. A concept beat gains one string, `happens`, stored inside the existing `beats` jsonb (no migration). The ideas prompt is given that string per shot and told to keep it; what it writes already reaches the clip prompt and the Seedance rewrite (D744) unchanged.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before touching a route or page), TypeScript, zod v4, `@google/genai` 2.28.0, vitest, shadcn (Base UI registry).

**Spec:** `docs/superpowers/specs/2027-01-02-template-reels-concept-what-happens-design.md`

## Global Constraints

- Work only in the worktree `.claude/worktrees/concept-what-happens` (branch `feat/concept-what-happens`, from `origin/staging`). Run `npm install` there first: never link `node_modules`.
- Run vitest from the upper-case drive path: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/concept-what-happens"`.
- No migration and no SQL. `beats` is jsonb with no key check (0119, 0124).
- A concept saved before this has no `happens`. It reads as `""`, still saves, and its reels are written as today.
- The shot limit stays 12 (`LIMITS.beats`).
- D748 stays: a shot is written for how this product is really used.
- Prompt files stay pure (no `server-only`). Bump a prompt's `version` when its words change.
- Controls are shadcn primitives from `src/components/ui/*`; colours only through the CSS variables; labels in sentence case; the words on screen are "What happens".
- Commit after each task. Never push: Cyril says when.
- No paid clip and no sketches. Task 7 costs three Gemini Flash requests and one Astra request.

## Review Focus

1. A draft job that finished before this change is opened again by its `?job=` address: its beats have no `happens` and its result has no `leftOutShots`. The form must open, with `""` and `0`. (Task 3)
2. A concept saved before this goes to the ideas writer: the shot line must carry no empty "what happens:" part, and the D722 closing action still applies. (Task 5)
3. A video the app could not measure, with more than 12 shots written by the model: the last shot is still kept. (Task 3)
4. A video with 12 shots or fewer: nothing is left out and the form shows no line about it. (Task 3)
5. An admin types or pastes more than 600 characters into "What happens": it is cut at 600 on the card and refused over 600 on save. (Tasks 2, 4)

---

### Task 1: The concept read shows the model 5 frames a second

**Files:**
- Modify: `src/lib/templates/constants.ts` (next to `TEMPLATE_DRAFT_MODEL`)
- Modify: `src/lib/image-analysis/gemini.ts:9` (`GeminiPart`)
- Modify: `src/lib/templates/draft/run.ts:53-56` (the `parts` array)
- Test: `src/lib/templates/draft/__tests__/run.test.ts`

**Interfaces:**
- Produces: `TEMPLATE_DRAFT_FPS = 5` (constants.ts). `GeminiPart` becomes `{ text: string } | { inlineData: { mimeType: string; data: string }; videoMetadata?: { fps: number } }`.

- [ ] **Step 1: Write the failing test.** In "reads the video and stores a cleaned draft, saying each step as it goes", add:

```ts
const parts = generate.mock.calls[0][0].parts;
expect(parts[1]).toMatchObject({ inlineData: { mimeType: "video/mp4" }, videoMetadata: { fps: 5 } });
```

- [ ] **Step 2: Run it.** `npx vitest run src/lib/templates/draft/__tests__/run.test.ts` → FAIL: `videoMetadata` missing.
- [ ] **Step 3: Implement.** Add the constant with a comment giving the reason (Gemini samples 1 frame a second unless asked; a 9.4 s, 13-shot reel read at 1 had most shots wrong, at 5 every shot right; the SDK allows up to 24). Widen `GeminiPart`. In `run.ts` put `videoMetadata: { fps: TEMPLATE_DRAFT_FPS }` on the video part. No ceiling for long videos: a 60 s video at 5 is about 300 frames.
- [ ] **Step 4: Run the file and `npx tsc --noEmit`.** Both pass (the other callers of `generateStructured` send no `videoMetadata`).
- [ ] **Step 5: Commit.** `fix(templates): the concept read shows the model 5 frames a second`

### Task 2: A concept shot has a `happens` line

**Files:**
- Modify: `src/lib/templates/schema.ts` (`ConceptBeat`, `LIMITS`, `BeatSchema`)
- Modify: `src/lib/templates/rows.ts` (`toBeat`)
- Modify: `src/lib/templates/fields.ts:31` (`emptyBeat`)
- Modify: `src/lib/templates/__tests__/fixtures.ts`, `src/lib/reels/__tests__/fixtures.ts` (give every beat a `happens`)
- Modify: `docs/database-schema.md:446` (load the `database-schema` skill first)
- Test: `src/lib/templates/__tests__/schema.test.ts`, `src/lib/templates/__tests__/rows.test.ts`

**Interfaces:**
- Produces: `ConceptBeat` gains `happens: string`. `LIMITS.happens = 600`. `BeatSchema.happens = z.string().trim().max(LIMITS.happens, \`Keep it under ${LIMITS.happens} characters.\`).default("")`. It is never required to save.

- [ ] **Step 1: Write the failing tests.**

```ts
// rows.test.ts
it("reads a shot's What happens line, and an older shot without one as empty", () => {
  const row = { ...conceptRow, beats: [{ ...conceptRow.beats[0], happens: "She presses the pump twice." }, conceptRow.beats[1]] };
  const beats = toConcept(row).beats;
  expect(beats[0].happens).toBe("She presses the pump twice.");
  expect(beats[1].happens).toBe("");
});

// schema.test.ts
it("saves a concept whose shots have no What happens line, and refuses one over 600 characters", () => {
  const { happens: _gone, ...old } = validForm.beats[0];
  expect(ConceptFormSchema.parse({ ...validForm, beats: [old] }).beats[0].happens).toBe("");
  const long = ConceptFormSchema.safeParse({ ...validForm, beats: [{ ...validForm.beats[0], happens: "x".repeat(601) }] });
  expect(long.success).toBe(false);
  expect(long.error!.issues[0].message).toBe("Keep it under 600 characters.");
});
```

Use the row and form fixtures those test files already build; name them as the files do. In `rows.test.ts` the second beat's row must have no `happens` key.

- [ ] **Step 2: Run them.** `npx vitest run src/lib/templates/__tests__` → FAIL.
- [ ] **Step 3: Implement** the four source changes and the two fixtures.
- [ ] **Step 4: Update the schema doc.** The `beats` line lists its keys as `label, at, job, happens, begins, camera, light, framing, movement, product, sample`, and says `happens` is what is seen in the shot, written without the sample's product, absent on a concept saved before this.
- [ ] **Step 5: Run `npx vitest run src/lib/templates src/lib/reels` and `npx tsc --noEmit`.** `tsc` now names every place that builds a `ConceptBeat` without `happens`; `src/lib/templates/draft/clean.ts` is one and is fixed in Task 3, so give it `happens: ""` for now.
- [ ] **Step 6: Commit.** `feat(templates): a concept shot has a What happens line`

### Task 3: The draft writes the line, and a long video keeps its ending

**Files:**
- Modify: `src/prompts/template-concept-draft.ts` (system text, `rawConceptDraftSchema`, version)
- Modify: `src/lib/templates/draft/clean.ts`
- Modify: `src/lib/templates/draft/view.ts` (`applyDraft`, new `leftOutShotsLine`)
- Modify: `src/components/admin/templates/use-concept-draft.ts`, `concept-draft-notes.tsx`, `concept-editor.tsx`
- Test: `src/prompts/__tests__/template-concept-draft.test.ts`, `src/lib/templates/draft/__tests__/clean.test.ts`, `src/lib/templates/draft/__tests__/view.test.ts`, `src/components/admin/__tests__/concept-draft-notes.test.tsx`

**Interfaces:**
- Consumes: `ConceptBeat.happens`, `LIMITS.happens` (Task 2).
- Produces: `rawConceptDraftSchema` beats gain `happens: z.string()`. `ConceptDraft` gains `leftOutShots: number`. `leftOutShotsLine(count: number): string | null` in view.ts. `useConceptDraft` returns `leftOutShots: number`. `ConceptDraftNotes` takes `leftOutShots: number`. `conceptDraftPrompt.version` is `"2.1.0"`.

- [ ] **Step 1: Write the failing tests.**

```ts
// template-concept-draft.test.ts
it("asks what happens in each shot, without the sample's product", () => {
  expect(CONCEPT_DRAFT_SYSTEM).toContain("- happens: what happens in this shot, in two or three sentences");
  expect(conceptDraftPrompt.version).toBe("2.1.0");
  expect(rawConceptDraftSchema.shape.beats.element.shape.happens).toBeDefined();
});

// clean.test.ts (replaces the "beats to 12" half of the 5–60 s test)
it("trims and caps What happens at 600 characters", () => {
  const draft = cleanConceptDraft(rawWith([{ ...beat, happens: `  ${"x".repeat(700)}  ` }]), null);
  expect(draft.beats[0].happens).toHaveLength(600);
});
it("keeps the last shot of a video with more than 12, leaving out a repeated one from the middle", () => {
  // 13 beats: HOOK, then eleven STEP, then OUTRO, a second apart, except that the beat after the one at 5 starts at 5.4. So the STEP at 5 runs shortest.
  const draft = cleanConceptDraft(thirteen, null);
  expect(draft.beats).toHaveLength(12);
  expect(draft.beats[0].label).toBe("HOOK");
  expect(draft.beats.at(-1)!.label).toBe("OUTRO");
  expect(draft.beats.some((b) => b.at === 5)).toBe(false);
  expect(draft.leftOutShots).toBe(1);
});
it("still keeps the first and the last when no label repeats", () => { /* 14 beats, alternating labels: length 12, first and last kept, leftOutShots 2 */ });
it("leaves nothing out of a video with 12 shots or fewer", () => { expect(cleanConceptDraft(twelve, measuredTwelve).leftOutShots).toBe(0); });

// view.test.ts
it("says how many shots were left out, or nothing", () => {
  expect(leftOutShotsLine(0)).toBeNull();
  expect(leftOutShotsLine(1)).toBe("This video has more shots than a concept holds (12). 1 repeated shot from the middle was left out; the last shot is kept.");
  expect(leftOutShotsLine(2)).toBe("This video has more shots than a concept holds (12). 2 repeated shots from the middle were left out; the last shot is kept.");
});
it("opens a draft made before What happens existed", () => {
  const { happens: _gone, ...oldBeat } = draftBeat;
  const form = applyDraft(emptyConceptForm("c1"), { ...draft, beats: [oldBeat as ConceptBeat] });
  expect(form.beats[0].happens).toBe("");
});
```

Build `thirteen`, `twelve` and the beats with the helpers the test file already has.

- [ ] **Step 2: Run them.** `npx vitest run src/prompts/__tests__/template-concept-draft.test.ts src/lib/templates/draft` → FAIL.
- [ ] **Step 3: The prompt.** Add this bullet under `beats`, after `job`, and the schema key; bump the version:

```
  - happens: what happens in this shot, in two or three sentences a different product could also follow: what the person does and how they do it, where they look, the look on their face, and what the shot does for the reel's story (what it sets up, turns or pays off). Say "a product", never this one's name. Write only what is seen in this shot.
```

- [ ] **Step 4: The cleaning.** `happens: tidy(b.happens, LIMITS.happens)`. Replace `beats.slice(0, LIMITS.beats)` with this rule, applied after the one-beat-per-cut pass, and return how many were removed as `leftOutShots`:

```
while there are more than LIMITS.beats beats:
  candidates = every beat except the first and the last
  repeated   = candidates whose label equals the label of the beat before or after it
  pool       = repeated if there is one, else candidates
  remove the pool beat that runs shortest (the next beat's `at` minus its own); on a tie, the later one
```

- [ ] **Step 5: The form.** `applyDraft` gives every beat `happens: b.happens ?? ""`. `useConceptDraft` returns `leftOutShots: draft?.leftOutShots ?? 0`. `ConceptEditor` passes it to `ConceptDraftNotes`, which shows `leftOutShotsLine(leftOutShots)` in the same warning block it uses for the places warning (one look for a draft's warnings), when it is not null.
- [ ] **Step 6: Add a `concept-draft-notes.test.tsx` case:** with `leftOutShots={1}` the sentence is on screen; with `0` it is not.
- [ ] **Step 7: Run** `npx vitest run src/prompts/__tests__/template-concept-draft.test.ts src/lib/templates src/components/admin` and `npx tsc --noEmit`. All pass.
- [ ] **Step 8: Commit.** `feat(templates): the concept draft writes what happens in each shot and keeps a long video's ending`

### Task 4: The shot card shows and edits the line

**Files:**
- Modify: `src/components/admin/templates/concept-shot-card.tsx`
- Modify: `src/components/admin/templates/concept-shot-sheet.tsx` (the intro sentence)
- Test: `src/components/admin/__tests__/concept-shot-sheet.test.tsx`

**Interfaces:**
- Consumes: `ConceptBeat.happens`, `LIMITS.happens`.

- [ ] **Step 1: Write the failing test.**

```tsx
it("shows each shot's What happens line and saves an edit to it, cut at 600 characters", async () => {
  // render the sheet with one beat whose happens is "She presses the pump twice."
  expect(screen.getByLabelText("What happens in shot 1")).toHaveTextContent("She presses the pump twice.");
  // commit "x".repeat(700) into that field, the way the file's other edit tests do
  expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ happens: "x".repeat(600) })]);
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/components/admin/__tests__/concept-shot-sheet.test.tsx` → FAIL.
- [ ] **Step 3: Implement.** On the card, between the header row and the "Kept in every reel" row: a label "What happens" (the same `text-xs font-semibold text-muted-foreground` as a cell label) over a full-width `EditableField multiline`, `ariaLabel={\`What happens in shot ${n}\`}`, `placeholder="Optional"`, committing `happens.slice(0, LIMITS.happens)`. The sheet's intro becomes: "Everything the app read from each shot. Every reel made from this concept does what “What happens” says with its own product, keeps the first row as written, and films the second row again. Click any text to change it."
- [ ] **Step 4: Run the test file, `npx tsc --noEmit` and `npx eslint src/components/admin/templates`.** All pass.
- [ ] **Step 5: Commit.** `feat(templates): the shot card shows what happens in the shot`

### Task 5: The ideas writer keeps the line, and the concept's ending wins

**Files:**
- Modify: `src/prompts/reel-ideas.ts` (`REEL_IDEAS_SYSTEM`, `buildIdeasUser`, version, header comment)
- Test: `src/prompts/__tests__/reel-ideas.test.ts`

**Interfaces:**
- Consumes: `concept.beats[i].happens`.
- Produces: `reelIdeasPrompt.version` is `"1.5.0"`. Nothing in `rawIdeasSchema` or `cleanIdeas` changes: the idea's own `happens` is the same field that already goes to the clip prompt.

- [ ] **Step 1: Write the failing tests.**

```ts
it("gives each shot's What happens, and nothing for a shot saved without one", () => {
  const concept = { ...fixtureConcept, beats: [{ ...fixtureConcept.beats[0], happens: "She presses the pump twice." }, { ...fixtureConcept.beats[1], happens: "" }] };
  const lines = buildIdeasUser({ ...input, concept }).split("\n");
  expect(lines.find((l) => l.startsWith("1. "))).toContain(" | what happens: She presses the pump twice. | begins: ");
  expect(lines.find((l) => l.startsWith("2. "))).not.toContain("what happens:");
});
it("keeps a shot's action and lets the concept's ending win", () => {
  expect(REEL_IDEAS_SYSTEM).toContain('When a shot comes with "what happens", that is the shot.');
  expect(REEL_IDEAS_SYSTEM).toContain("Add no action the line does not have, and leave none out. Two sentences at most: a shot runs a second or two.");
  expect(REEL_IDEAS_SYSTEM).toContain("The concept's ending wins.");
  expect(REEL_IDEAS_SYSTEM).toContain('Where a story rule above and a shot\'s "what happens" disagree, the shot wins.');
  expect(reelIdeasPrompt.version).toBe("1.5.0");
});
```

The D722 and D748 tests already in the file must still pass untouched.

- [ ] **Step 2: Run them.** `npx vitest run src/prompts/__tests__/reel-ideas.test.ts` → FAIL.
- [ ] **Step 3: The user message.** In the shot line, after `job: ${b.job}`, add ` | what happens: ${b.happens}` only when `b.happens` is not empty.
- [ ] **Step 4: The system text.** Three additions, word for word:

  At the end of the story list, before "When nobody is on screen…":

  ```
  - The story is told through the concept's shots as they happen. Choose a person, a want and a trouble that those actions can tell. Where a story rule above and a shot's "what happens" disagree, the shot wins.
  ```

  Under "For each idea:", after the bullet that begins "How each shot begins…":

  ```
  - When a shot comes with "what happens", that is the shot. Write happens as that same action for this product: the same thing done the same way, the same look and where the eyes go, the same place in the story. Change only the person, the place and the product, and what this product's real use needs. Add no action the line does not have, and leave none out. Two sentences at most: a shot runs a second or two.
  - The concept's ending wins. When the last shot comes with "what happens", end the reel as it says and add no closing action of your own. The closing action asked for above is only for a last shot that comes without one.
  ```

  Add `(D<n>)` to the file's header comment once Task 6 has the number.
- [ ] **Step 5: Run** `npx vitest run src/prompts src/lib/reels` and `npx tsc --noEmit`. All pass.
- [ ] **Step 6: Commit.** `feat(reels): an idea keeps what happens in each of the concept's shots, its ending included`

### Task 6: Record the decision

**Files:**
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7, appended)
- Modify: `docs/superpowers/specs/2027-01-02-template-reels-concept-what-happens-design.md` (status line)
- Modify: `src/prompts/reel-ideas.ts`, `src/prompts/template-concept-draft.ts`, `src/lib/templates/draft/clean.ts` (the D-number in their header comments)

- [ ] **Step 1:** `git fetch origin staging` and find the next free number: `git show origin/staging:docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md | grep -E "^### D[0-9]+" | tail -1`. It was D750 on 2 January 2027, so D751 unless the log has moved.
- [ ] **Step 2:** Append one entry in the log's form (Decision / Why / Rejected / Refines / Originated → spec). Decision: a concept's video is read at 5 frames a second; each shot has a "What happens" line; the ideas writer keeps it; the concept's ending wins over D722's closing action; a video with more than 12 shots keeps its last and leaves out a repeated middle one. Why: the pin test in the spec. Rejected: the spec's ways 1 and 3. Refines: D658, D661, D677, D701, D720, D722, D748.
- [ ] **Step 3:** Put the number in the spec's status line and the three header comments.
- [ ] **Step 4: Commit.** `docs(adr): D<n> — a concept's shots say what happens, and a reel follows it`

### Task 7: Prove it on the pin, with no paid clip

Nothing from this task goes in the repo. The script lives in the session scratchpad; `server-only` is aliased to an empty module; keys come from `.env.local`; database reads are single-row selects from staging and nothing is written.

**Inputs:** the concept `a9e5c898-e1f9-437d-8435-e09097c00b7b`, its stored clip, the category "Skin", and the product of reel `75234e2d-11d2-4ac7-ac86-efa141cd17a5` with that reel's pictures.

- [ ] **Step 1: Draft.** Measure the clip with `measureVideo`, read it with `generateStructured` (the prompt, `TEMPLATE_DRAFT_FPS`), clean with `cleanConceptDraft`. Expected: 12 beats, `leftOutShots` 1, the last beat is the wink and the kiss, and every beat's `happens` matches the frame at its time in `shots.jpg` (tube alone at 0.8 s, cap off at 1.4 s, both hands on the jaw at 3.8 s, cheek tap at 5.7 s).
- [ ] **Step 2: Ideas.** `buildIdeasUser` with that draft as the concept, `REEL_IDEAS_SYSTEM`, `cleanIdeas`. Expected, for every idea: each shot's `happens` is the concept's action with this product; no shot adds an action (no sun hat); the last shot is the wink and the kiss.
- [ ] **Step 3: Clip prompt.** Write the script for one idea with the board's script writer, build the prompt with `clipPrompt`, rewrite it with `rewriteClipPrompt`. Expected: the rewrite's outcome is `used` (a rewrite over `REWRITE_MAX_CHARS`, 12,000, is refused as `too-long` and the plain prompt goes instead, which is why an idea's line is held to two sentences), and each shot's action is still there in both, in order.
- [ ] **Step 4: Report to Cyril:** the three outputs side by side with the pin's frames, anything that did not match, and what the four requests cost. A real clip is made only on his plain yes.

### Task 8: Tell the team

- [ ] **Step 1:** Add the bug to the Bugs section of the clip prompt rewrite page (artifact `BiPbKdPpFEeY8iUeounS6c`; source `c:\tmp\reel-quality-path`, run `tools/collapse.cjs` last, upload `publish/index.html`): what was seen (a reel that did not follow its concept's video), the cause (the video read at 1 frame a second; the last shot cut at 12; no line for what happens), the fix, and the decision number.
- [ ] **Step 2:** Regenerate the reel workflow page from `C:\tmp\reel-flow\gen.mjs` (artifact `J3FP44woSzjhfcsQbsRw9X`) so the concept step shows the frame rate and the new line.
- [ ] **Step 3:** Tell Cyril what is committed and unpushed, and that saved concepts need Draft again to get the new line.
