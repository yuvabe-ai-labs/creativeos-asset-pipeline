# Template reels finish, part 4: captions stay off faces and the product — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished reel's captions never sit on a face or the product's label: the app finds where they are in the clip, once, and each shot's captions move to the nearest clear place inside the safe area.

**Architecture:** The finish run gains one step between "stress" and "render". It measures the clip's cuts with ffmpeg, takes a frame every half second, and asks a model to box the product, its label and any face in each. The answer is cleaned by code and kept on the clip's finish row, so it is asked once per clip. One pure file, `public/reel-finish/place.mjs`, decides where each shot's captions go from those boxes. The finish page runs it (in the render and in the board's preview), and the worker runs the same function to say what was moved, so the three cannot differ.

**Tech Stack:** Trigger.dev 4.9.10 task `template-reel-finish`, ffmpeg (already in the worker image), Gemini through `generateStructured`, HyperFrames 0.9.65 (worker image only), Supabase, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§4 "Captions", the placement bullet and the last bullet; "The check", as changed by D732 and D733; "Who decides what", the rows "Where the cuts are", "Where the product, its label and faces are" and "Where each shot's captions sit"; §7 "My calls", the safe area and the two shares). Decisions D723 to D737 in `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7. The test this was tried in is `C:\tmp\hyperframes-spike\mock\look.mjs` and `mock\patch-place.mjs` (outside the repo; a guide, nothing is copied unread).

## Answered by Cyril, 1 January 2027

The six product calls this part turns on. All settled ("yes all six stand"); D738 records them.

1. **Gemini 3.8 Flash looks at the frames:** one small request per frame, a frame every half second (a 16 s clip is 32 requests). The cost is ours and takes no credits from the brand.
2. **A shot with no clear place:** that shot's captions are left off, the reel is finished anyway, and a line under it says so.
3. **Reels already finished** keep their captions where they are. Placement reaches them the next time they are finished (a new clip, or Finish again after a style change). No way to finish again in the same style is added.
4. **When the looking fails,** the reel is finished with its captions where they always sat, the step's line says so, and it looks again the next time it is finished. A failed look never stops a reel.
5. **The line while it works:** "Keeping captions off the product and faces…", then "Captions placed · Moved in 2 of 5 shots", or "· Nothing in the way".
6. **A caption over a small part of the label** (under a quarter of it): nothing is said. This changes the spec's "lets it through, and says so" for that one case; note it in the spec in Task 6.

## Where this stands (for a new session)

- **Built, 1 January 2027.** Tasks 1 to 5 are on `feat/reel-finish-placement` (worktree `.claude/worktrees/reel-finish-placement`, cut from `origin/staging` b29e4818), with one fresh review of the whole branch at the end. Not merged, not pushed: Cyril says when.
- Owed before it is live: Cyril applies migration 0133, then the worker is deployed, then the website. Then one real reel is finished on staging and a shot with a face low in the frame is looked at: that is the first time a model is asked from the app, and the first time the board's preview shows a kept look.
- What the local render showed, and what it did not, is in the finish spec under "Proven since (1 January 2027)".
- Next is part 5 (transitions). The next ADR is D739 and the next migration 0134.

## Global Constraints

- Never add `hyperframes` to the app's `package.json`.
- Before any Trigger.dev code, load the `trigger-authoring-chat-agent` skill. Before the migration, load the `database-schema` skill.
- Never run SQL or apply a migration. Cyril applies 0133 before the merge. Order on deploy: migration, then worker, then website.
- Never read values in `.env` files. Never deploy from the laptop. Never make a paid run to test.
- Work in `.claude/worktrees/reel-finish-placement`, on `feat/reel-finish-placement`, cut from `origin/staging`. Run `npm install` there; never link `node_modules`.
- A model only finds; code decides (D726). No box reaches the page without being cleaned.
- The look is asked once per clip and kept. Finish again, Try again and a second attempt never ask again when it is kept.
- A finish never fails because the look failed, or because it could not be kept.
- Captions move only on a cut: one position per shot, for every line in it.
- The safe area is `SAFE` in `public/reel-finish/captions.mjs` (220 top, 420 bottom, 60 each side, on 1080 x 1920). Import it; never restate the numbers.
- The app fixes what it can and says so (D733). Nothing here stops a reel to ask.
- Nothing new on the screen but one step line and one note under the reel, both through the components that show them today (`FinishLines`, `ClipFinishNote`).
- Tests first, watched failing. Run vitest from the upper-case path `/c/Users/cyril varghese/...`. After a full run, `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- Files are CRLF: edit with scripts that normalise and restore line endings.
- After the build, update the workflow page (`C:\tmp\reel-flow\gen.mjs`, artifact slug `89fbb4f6-8739-4270-a65b-03a19a3ee366`): step "Find the product and faces, place captions" becomes built, with the model named.

## Review Focus

1. **The size of a line is worked out from its letters, not measured.** The page and the worker must agree, so neither measures the drawn text. A long line in Karaoke (its dark backing is wider than its words) or a stressed word in Editorial (96 px against 60) must still be cleared of a face: the rectangle errs large.
2. **A clip with no cut found,** or cuts that do not match the script's shot count: it is one shot, placed once. Nothing divides by a shot count.
3. **The model returns nonsense:** a box outside the frame, upside down, a kind that is not one of the three, a thousand boxes, or nothing. Code drops what it cannot use; an empty look places nothing and says "Nothing in the way".
4. **A reel finished before this part** (no look on its row) opens on the board and is previewed: captions at home, no error, no request for a look from the preview.
5. **The second attempt of a run** whose first attempt saved the look and then failed in the render: it reads the look back and asks nothing.

Each has a test in the task that owns the code (named below).

---

## File map

| File | What it is for |
|---|---|
| `supabase/migrations/0133_reel_finish_look.sql` (new) | One column (Task 1) |
| `src/lib/db/types.ts`, `src/lib/db/reel-finishes.ts`, `docs/database-schema.md` | The column, saving it, reading it for the preview |
| `src/lib/reels/schema.ts`, `constants.ts` | `LookBox`, `ClipLook`, the `place` step, the `no-place` note, their words |
| `public/reel-finish/place.mjs`, `place.d.mts` (new) | Cleaning a look, a line's rectangle, placing a clip's lines; pure, no imports but `captions.mjs` |
| `src/prompts/reel-look.ts` (new) | What the model is asked about one frame |
| `src/lib/media/ffmpeg.ts` | `measureVideoFile`, `framesEvery` |
| `src/lib/reels/finish/look.ts` (new) | Cuts, frames, the requests, the cleaned look |
| `src/lib/reels/finish/run.ts`, `deps.ts`, `page.ts`, `rows.ts`, `preview.ts` | The step, the page's variable, the preview's data |
| `public/reel-finish/page.mjs`, `preview.mjs`, `index.template.html` | Applying the placement in the render and the preview |
| `src/components/template-reels/make/finish-preview.tsx` | Passing the look to the framed page |

---

### Task 1: The column, the types and the words

**Files:**
- Create: `supabase/migrations/0133_reel_finish_look.sql`
- Modify: `src/lib/db/types.ts`, `src/lib/db/reel-finishes.ts`, `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/finish/rows.ts`, `docs/database-schema.md`, the ADR log (D738)
- Test: `src/lib/db/reel-finishes.test.ts`, `src/lib/reels/finish/__tests__/rows.test.ts`

**Interfaces:**
- Produces:
  - Column `reel_clip_finishes.look jsonb null`. Null means the clip has not been looked at.
  - `type LookBox = { kind: "face" | "label" | "product"; x: number; y: number; w: number; h: number }` (pixels in a 1080 x 1920 frame)
  - `type ClipLook = { cuts: number[]; frames: Array<{ t: number; found: LookBox[] }> }`
  - `FinishStepKey` gains `"place"`; `FINISH_STEP_KEYS = ["listen", "check", "stress", "place", "render"]`
  - `FinishNote["key"]` gains `"no-place"`
  - `FINISH_STEP_LABEL.place = { now: "Keeping captions off the product and faces…", done: "Captions placed" }`
  - `placeResult(moved: number, shots: number, off: number): string` → `"Nothing in the way"` when both are 0; `"Moved in 2 of 5 shots"`; with `off > 0`, `"Moved in 2 of 5 shots, left off in 1"`
  - `PLACE_NOT_LOOKED = "Could not look at the clip, so captions stay where they are"`
  - `noteNoPlace(shots: number): string` → `"In 1 shot there was no clear place for captions, so they were left off."` (plural: `"In 2 shots …"`)
  - `saveFinishLook(versionId: string, token: string, look: ClipLook): Promise<void>`
  - `getFinishHeard` returns `{ words: unknown; stressed: unknown; look: unknown }`
  - `readLook(value: unknown): ClipLook | null` in `rows.ts` (null when the column is null or not an object; otherwise `cleanLook` from Task 2, so this function is written in Task 2 Step 5)

- [ ] **Step 1:** Load the `database-schema` skill. Write the migration: `alter table reel_clip_finishes add column look jsonb;` with a comment saying what it holds and that null means not looked at. No index, no policy change.
- [ ] **Step 2:** Write failing tests: `saveFinishLook` patches `{ look }` filtered by version and token; `getFinishHeard` selects `words, stressed, look`; `COLUMNS` includes `look` and `LIST_COLUMNS` does not (the board polls the list; the look stays out of it, rule 8); `placeResult` and `noteNoPlace` return the exact strings above; `readFinishNotes` keeps a `no-place` note; `readFinishSteps` keeps a `place` step.
- [ ] **Step 3:** Run them. Expected: FAIL (names not defined).
- [ ] **Step 4:** Add the types, constants and the two database functions. Add `look: unknown` to `ReelFinishRow`.
- [ ] **Step 5:** Run them. Expected: PASS. Run `npx tsc --noEmit`. Expected: clean (`finishLines` and every `Record<FinishStepKey, …>` now covers `place`).
- [ ] **Step 6:** Add the column to `docs/database-schema.md` under `reel_clip_finishes`. Append **D738** to the ADR log §7: what was decided (Cyril's six answers above), why, what was rejected (measuring the drawn text in the page: the worker could then not say what moved without a second browser pass).
- [ ] **Step 7:** Commit.

### Task 2: Where a shot's captions go (pure)

**Files:**
- Create: `public/reel-finish/place.mjs`, `public/reel-finish/place.d.mts`
- Modify: `src/lib/reels/finish/rows.ts` (`readLook`)
- Test: `src/lib/reels/finish/__tests__/place.test.ts`, `rows.test.ts`

**Interfaces:**
- Consumes: `SAFE`, `FLOOR`, `buildLines` from `captions.mjs`; `STYLE_RULES` shape from `styles.mjs`.
- Produces (all in `place.mjs`, plain JavaScript, no imports but `./captions.mjs`):
  - `FRAME = { width: 1080, height: 1920 }`
  - `HOME = { low: 1500, middle: 1060 }`: the bottom edge of a line at home, by a style's `where` (today's CSS: `bottom: 420px` and Slam's `bottom: 860px`)
  - `PLACE = { step: 20, weight: { face: 6, label: 3, product: 0.5 }, far: 0.0003, over: { face: 0.1, label: 0.25 }, margin: 12, maxBoxes: 12, maxFrames: 80 }`
  - `cleanLook(value: unknown): { cuts: number[]; frames: Array<{ t: number; found: LookBox[] }> }`: keeps finite ascending cut times above 0; keeps a frame with a finite `t >= 0`; keeps a box whose kind is one of the three and whose `x, y, w, h` are finite with `w > 0` and `h > 0`, clipped to the frame; at most `maxBoxes` a frame and `maxFrames` frames; anything else is dropped; a value that is not an object gives `{ cuts: [], frames: [] }`
  - `lineRect(line: { from: number; to: number }, words: Array<{ text: string }>, rule, stressed: number[]): { x: number; y: number; w: number; h: number }`: the line at home, worked out from its letters as `tooWide` does: each word `letters * size * rule.letter` (a stressed word at `rule.keySize` when the style has one), joined by a gap of a third of the size, plus `rule.pad`; wider than `SAFE.width` means two rows at `SAFE.width`; height `rows * size * 1.12` plus `rule.pad / 2`; centred; its bottom edge on `HOME[rule.where]`; grown by `PLACE.margin` on every side
  - `placeLines(args: { lines: Array<{ from: number; to: number; start: number; end: number }>; rects: Array<{ x; y; w; h }>; look; clipSeconds: number }): { perLine: Array<{ dy: number; off: boolean }>; shots: number; moved: number; off: number }`
- `placeLines`, in words. Shots are the spans between `0`, the cuts and the clip's end. A line belongs to the shot its midpoint falls in. For a shot, every `dy` is tried in steps of `PLACE.step` such that all its lines stay between `SAFE.top` and `FRAME.height - SAFE.bottom`. The cost of a `dy` is, summed over the shot's lines and averaged over the frames seen while each line is up (the nearest frame of the shot when none is), the share of each box the line covers times that kind's weight, plus `|dy| * PLACE.far`. The lowest cost wins; `0` wins a tie. Then, at the winning `dy`, if any line covers `over.face` of a face or `over.label` of a label in any of its frames, the whole shot is `off`. `shots` counts shots that have a line; `moved` those with `dy !== 0` and not off; `off` those left off. A look with no frames gives every line `{ dy: 0, off: false }`.

- [ ] **Step 1:** Write the failing tests, each with numbers written out:
  - `cleanLook` drops a box with `w: 0`, a kind `"hand"`, a `NaN`, clips a box reaching past x 1080, keeps 12 of 40 boxes, and returns empty for `null`, `"x"` and `[]` (Review Focus 3).
  - `lineRect` for Highlight, three short words: bottom edge at `1500 + 12`, centred on x 540, one row. For a Karaoke line of five long words: two rows, width `960 + 24`. For an Editorial line with a stressed word: taller than the same line unstressed (Review Focus 1).
  - `placeLines`, one shot, a face box over home: `dy < 0`, a multiple of 20, the line's top not above 220, `moved: 1`.
  - Nothing in the way: `dy: 0`, `moved: 0`.
  - Two shots, a face in the second only: the first stays, the second moves, and both lines of the second shot have the same `dy` (captions move only on a cut).
  - A face covering the whole band: `off: true` for every line of that shot, `off: 1`.
  - No cuts and six lines: one shot, one `dy` (Review Focus 2).
  - A product box alone at home and a face above it: the line stays on the product (a face counts most).
  - An empty look: all zero, nothing off.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Write `place.mjs` and its `.d.mts`.
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** `readLook` in `rows.ts`: null for null or a non-object, else `cleanLook(value)`. Test both. Run. Expected: PASS.
- [ ] **Step 6:** Commit.

### Task 3: Looking at the clip

**Files:**
- Create: `src/prompts/reel-look.ts`, `src/lib/reels/finish/look.ts`
- Modify: `src/lib/media/ffmpeg.ts`
- Test: `src/lib/reels/finish/__tests__/look.test.ts`, the existing ffmpeg test file for `parseVideoMeasure`

**Interfaces:**
- Consumes: `generateStructured`, `GeminiPart` from `@/lib/image-analysis/gemini`; `cleanLook`, `FRAME` from `place.mjs`; `RecordFor`.
- Produces:
  - `measureVideoFile(file: string): Promise<{ lengthSeconds: number; cuts: number[] }>` in `ffmpeg.ts`; `measureVideo(buffer, ext)` now writes its file and calls it (one implementation, two callers).
  - `framesEvery(file: string, dir: string, everySeconds: number): Promise<Array<{ t: number; file: string }>>` in `ffmpeg.ts`: one ffmpeg run, `fps=1/everySeconds`, scaled to 540 wide, JPEG; `t` is the frame's index times `everySeconds`.
  - `reelLookPrompt = { id: "reel-look", version: "1.0.0", model: REEL_WRITE_MODEL }`, `REEL_LOOK_SYSTEM(product: string): string`, `rawLookSchema = z.object({ found: z.array(z.object({ kind: z.string(), box_2d: z.array(z.number()) })) })`. The system text is the test's (`mock\look.mjs`): the three kinds and what each is, "do not return hands, props, other products or anything you are unsure of", `box_2d` as `[ymin, xmin, ymax, xmax]`, each 0 to 1000.
  - `LOOK_EVERY_SECONDS = 0.5`, `LOOK_AT_ONCE = 8`
  - `findLook(args: { clipFile: string; dir: string; product: string; recordFor?: RecordFor }, deps?: { ask?; measure?; frames?; read? }): Promise<ClipLook>`: cuts from `measureVideoFile`; frames from `framesEvery`; one request per frame, `LOOK_AT_ONCE` at a time; each `box_2d` turned into pixels of `FRAME`; the whole answer through `cleanLook`. Throws when the cuts cannot be measured or when more than half the frame requests fail; a frame whose own request fails is a frame with nothing found.

- [ ] **Step 1:** Write the failing tests with a fake `ask`, `measure` and `frames`: a `box_2d` of `[500, 250, 750, 750]` becomes `{ x: 270, y: 960, w: 540, h: 480 }`; a box of three numbers is dropped; a kind `"hand"` is dropped; 20 frames make 20 requests, never more than 8 at once; one failed request of 20 gives that frame `found: []`; 11 failed of 20 throws; the product's name is in the system text; `recordFor` reaches every request.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the prompt file, `look.ts` and the two ffmpeg functions.
- [ ] **Step 4:** Run. Expected: PASS, and the existing ffmpeg tests still pass.
- [ ] **Step 5:** Commit.

### Task 4: The step in the run

**Files:**
- Modify: `src/lib/reels/finish/run.ts`, `deps.ts`, `page.ts`
- Test: `src/lib/reels/finish/__tests__/run.test.ts`, `page.test.ts`

**Interfaces:**
- Consumes: `findLook` (Task 3), `readLook` (Task 2), `placeLines`, `lineRect` (Task 2), `saveFinishLook`, `placeResult`, `PLACE_NOT_LOOKED`, `noteNoPlace` (Task 1).
- Produces:
  - `FinishDeps.look: (args: { clipFile: string; dir: string; product: string; recordFor?: RecordFor }) => Promise<ClipLook>` and `FinishDeps.saveLook: (versionId: string, token: string, look: ClipLook) => Promise<void>`
  - `buildPage` args gain `look: ClipLook | null`
  - `renderVars(words, style, stressed, look)` returns a fourth string, `look`: the look as JSON text, `"null"` when there is none

- [ ] **Step 1:** Load the `trigger-authoring-chat-agent` skill (the task file itself does not change, but `deps.ts` runs inside it).
- [ ] **Step 2:** Write the failing tests in `run.test.ts`:
  - The steps are written in the order listen, check, stress, place, render, and the place step's result is `placeResult(...)` of what `placeLines` returns for this style's lines.
  - A look kept on the row is used and `deps.look` is not called (Review Focus 5).
  - A fresh look is saved with `saveLook` before `buildPage` is called, and handed to `buildPage`.
  - `deps.look` throws: the run still ends `"done"`, `buildPage` gets `look: null`, the step reads `PLACE_NOT_LOOKED`, `saveLook` is not called, and the log has a line.
  - `saveLook` throws: the run still ends `"done"` with the look applied.
  - A shot left off adds the note `{ key: "no-place", text: noteNoPlace(1) }`.
  - Captions `none`, no voice, and every word left out: `deps.look` is never called.
  - `deps.look` is called before `buildPage` (which moves the clip's file).
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Add `lookFor(payload, deps, row, clipFile, dir)` to `run.ts`, shaped like `rankedFor`, and the step between stress and render. In `deps.ts`: `look: findLook`, `saveLook: saveFinishLook`, and `buildPage` writes the fourth variable. In `page.ts`: the fourth variable.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Commit.

### Task 5: The page applies it, in the render and in the preview

**Files:**
- Modify: `public/reel-finish/page.mjs`, `preview.mjs`, `preview.d.mts`, `index.template.html`, `src/lib/reels/finish/preview.ts`, `src/components/template-reels/make/finish-preview.tsx`, `scripts/reel-finish-local.mjs`
- Test: `src/lib/reels/finish/__tests__/preview-page.test.ts`, `preview.test.ts`, `src/components/template-reels/make/__tests__/` (the preview's message test), the preview route's test

**Interfaces:**
- Consumes: `placeLines`, `lineRect`, `cleanLook` (Task 2); `getFinishHeard`'s `look` (Task 1).
- Produces:
  - The page's fourth declared variable: `{"id":"look","type":"string","label":"Where the product, its label and faces are, as JSON","default":"null"}`
  - `draw({ words, style, stressed, ranked, clipSeconds, look })`: after the lines are built, `placeLines` with `lineRect` of each line; a line's element gets `style.bottom = -dy + "px"`; a line that is off is not added to the page or the timeline. Nothing is measured from the DOM for placing.
  - `previewInputs` returns `look` as well: `cleanLook(message.look)` when the message has one, else `null`.
  - `FinishPreviewData` gains `look: ClipLook | null`; `previewOf` fills it with `readLook(kept.look)`.
  - `previewMessage` gains `look`; `FinishPreview` takes a `look` prop and the component that renders it passes the query's value.

- [ ] **Step 1:** Write the failing tests: `previewInputs` passes a clean look through, drops a malformed box, and gives `look: null` for a message without one; `previewOf` returns the kept look and `null` for a row without one, and makes no other read (Review Focus 4); `previewMessage` carries `look`; the route's answer has `look`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Change the page, the preview file, the template's variable list, `preview.ts` and the component. `scripts/reel-finish-local.mjs` takes an optional look file and passes it to `renderVars`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Render locally with no model request: `node scripts/reel-finish-local.mjs` on a clip already on disk, with the test's saved look (`C:\tmp\hyperframes-spike\trans\look-reel.json`, reshaped to `ClipLook`). Open the file and the page with `?preview=1`. Expected: in a shot where the look has a face low in the frame, the captions sit above it in both; in the others they are at home; the two match.
- [ ] **Step 6:** Commit.

### Task 6: Whole-branch checks and the record

- [ ] **Step 1:** `npx vitest run src/lib/reels src/components/template-reels "src/app/api/clients/[id]/reels" src/hooks/queries src/lib/db src/lib/media`. Expected: all pass. `npx tsc --noEmit` and `npx eslint` on the changed files. Expected: clean.
- [ ] **Step 2:** Final review by a fresh reviewer, with the Review Focus list.
- [ ] **Step 3:** Add to the finish spec, under "Proven since", what the local render showed and what it did not (no model request was made; the first real look happens on staging). Update the handoff doc.
- [ ] **Step 4:** Update the workflow page and republish it.
- [ ] **Step 5:** Tell Cyril: apply 0133, then deploy the worker, then the website; then finish one real reel on staging and look at a shot with a face low in the frame.

## Not in this part

- Transitions (part 5), the end card (part 6) and the app's first pick of a style (part 7). "A caption never sits on the end card" comes with part 6.
- "Text that can't be read against the footage" as a measured check: every style already carries its own dark edge or backing (part 3).
- Moving a caption sideways. Captions stay centred; only their height changes.
