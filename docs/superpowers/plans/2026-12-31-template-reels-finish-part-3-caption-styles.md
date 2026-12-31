# Template reels finish, part 3: caption styles, the preview, Finish again — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reel's captions get four styles and None, with one stressed word per line; the reel's board previews a style on the reel's own clip at once, and one press makes the finished reel again without making or listening to the clip again.

**Architecture:** The finish page (`public/reel-finish/`) learns the four styles and is loaded twice: by HyperFrames on the worker, and in an iframe on the board as the preview, so the two cannot differ. The reel keeps its chosen style; each finish keeps the style it was made with and the stressed words ranked once for its clip. A new model call ranks the words; code picks from the ranking.

**Tech Stack:** Next.js route handlers, Trigger.dev 4.9.10 task `template-reel-finish`, HyperFrames 0.9.65 (worker image only), GSAP (vendored in the page), Gemini through `generateStructured`, Supabase, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§3 "Three choices", §4 "Captions", "Finishing again", "Everything set to None", "Who decides what"). Decisions: D723 to D733 in `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` §7. The mock is board 3b, "The finished reel", on canvas `PQ99yagfc2yvXFiLa3uWnX` (file `project/R2bCaptions.dc.html`): read it before any screen work.

## Yours to answer, Cyril

These are product calls. Each has what I would do; nothing below is settled until you say so.

1. **Which style does a new reel start with,** until the app's own first pick exists (part 7)? I would start every reel on **Highlight**, which the spec calls the safe choice.
2. **Which model ranks the words to stress?** I would use **Gemini 3.8 Flash**, the model that already writes the ideas and the script. The cost is small, is ours, and takes no credits from the brand.
3. **A word still too wide at 55% of its size.** I would draw it at 55% and say so under the reel in one line. It needs a single word of about 40 letters, so it should almost never happen.
4. **What board 3b shows in this part.** Only the Caption style tiles, the preview and Finish again. The Transitions and End card sections come with their own parts, and the line "The app picked Editorial for this story" comes with part 7.
5. **A change of style is saved on the reel at once,** so a colleague opening the reel sees the same choice and the same "settings changed" line. Only the file waits for the press.

## Global Constraints

- Never add `hyperframes` to the app's `package.json`. It lives in the worker image (`additionalPackages`).
- Before any Trigger.dev code, load the `trigger-authoring-chat-agent` skill, as `CLAUDE.md` says.
- Never run SQL or apply a migration. Cyril applies 0132 before the merge. Order on deploy: migration, then worker, then website.
- Never read values in `.env` files. Never deploy from the laptop. Never touch project `proj_mlnaizhphqpdqwzctaag`.
- Work in `.claude/worktrees/reel-finish`, on a new branch `feat/reel-finish-part-3` cut from `origin/staging`. No second worktree.
- Controls are shadcn primitives from `src/components/ui/*`; colours only through the CSS variables; two font families only (Clash Display, Gilroy).
- Screens follow board 3b. A state the board does not draw is asked about, never invented.
- Listening is paid once per clip (rule 12). The new model call is asked once per clip and kept; neither is repeated by Finish again or Try again.
- A finish never fails because the ranking failed: it goes on with no stressed words.
- The app fixes what it can and says so (D733). Nothing here stops a reel to ask.
- Tests first, watched failing. Run vitest from the upper-case path `/c/Users/cyril varghese/...`. After a full run, `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- Files are CRLF: edit with scripts that normalise and restore line endings.
- Every copilot or pipeline change is followed by an update of the workflow page (`C:\tmp\reel-flow\gen.mjs`, artifact slug `89fbb4f6-8739-4270-a65b-03a19a3ee366`).

## Review Focus

1. A reel finished before this part (no `made_with`, no `stressed`) opens on the board: it shows its style as the default, offers no Finish again until a style is picked, and nothing errors.
2. Finish again is pressed, then the worker fails twice: the reel must go back to finished with its earlier file, not to "could not be finished".
3. Two people change the style of one reel at the same moment, or one presses Finish again while the other changes it: one run, the last saved style, no lost write.
4. The ranking model returns a word that is not in the captions, the same word five times, or nothing: code drops what it cannot use and the reel is finished.
5. The preview is opened on a clip whose words were all left out (D733), on a clip with no voice, and on a 16:9 clip: no empty iframe, no error, the same lines the finished reel shows.

Each of these has a test in the task that owns the code (named below).

---

## File map

| File | What it is for |
|---|---|
| `supabase/migrations/0132_reel_finish_styles.sql` | Three columns (Task 1) |
| `src/lib/reels/schema.ts`, `constants.ts` | `CaptionStyle`, `FinishSettings`, labels, limits |
| `public/reel-finish/styles.mjs` (new) | Each style's line limits and which words it marks; pure, no imports |
| `public/reel-finish/captions.mjs` | `buildLines` takes limits; `chooseStressed` |
| `public/reel-finish/page.mjs`, `index.template.html` | Draws the four styles; preview mode |
| `src/prompts/reel-stress.ts` (new) | The ranking prompt |
| `src/lib/reels/finish/stress.ts` (new) | The ranking call and its cleaning |
| `src/lib/reels/finish/words.ts` (new) | `captionWords`: heard words to the words drawn, shared by the run and the preview |
| `src/lib/reels/finish/run.ts`, `deps.ts`, `page.ts`, `start.ts` | The run with a style, None, the stress step, Finish again |
| `src/lib/db/reel-finishes.ts`, `src/lib/db/reels.ts` | The new columns; claiming a done finish again |
| `src/app/api/clients/[id]/reels/[reelId]/finish/route.ts` | `again` beside `retry` |
| `src/app/api/clients/[id]/reels/[reelId]/finish/settings/route.ts` (new) | Saving the reel's style |
| `src/app/api/clients/[id]/reels/[reelId]/finish/preview/route.ts` (new) | What the preview draws |
| `src/services/reels.service.ts`, `src/hooks/queries/reels.ts` | The three calls and their hooks |
| `src/components/template-reels/make/finish-settings.tsx`, `caption-style-tiles.tsx`, `finish-preview.tsx` (new) | The screen |

---

### Task 1: The columns, their types and their record

**Files:**
- Create: `supabase/migrations/0132_reel_finish_styles.sql`, `src/lib/reels/__tests__/migration-0132.test.ts`
- Modify: `src/lib/db/types.ts`, `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `docs/database-schema.md`, `docs/auth-production-migration.md`, the ADR log (new **D734**)

**Interfaces:**
- Produces:
  - `template_reels.finish_settings jsonb not null default '{}'`
  - `reel_clip_finishes.made_with jsonb` (null: made before this part) and `reel_clip_finishes.stressed jsonb` (null: not ranked yet; `[]`: ranked, none)
  - `type CaptionStyle = "none" | "highlight" | "karaoke" | "slam" | "editorial"`
  - `type FinishSettings = { captionStyle: CaptionStyle }`
  - `CAPTION_STYLES: readonly CaptionStyle[]` in tile order (None, Highlight, Karaoke, Slam, Editorial), `CAPTION_STYLE_LABEL: Record<CaptionStyle, string>`, `DEFAULT_CAPTION_STYLE: CaptionStyle = "highlight"`
  - `readFinishSettings(value: unknown): FinishSettings` in `src/lib/reels/finish/rows.ts`: anything unknown becomes the default
  - `ReelFinishRow` gains `made_with: unknown; stressed: unknown`; the reel row type gains `finish_settings: unknown`

Load the `database-schema` skill first. Columns, not a table: each is one value of one reel or one finish.

- [ ] **Step 1: Failing tests.** `migration-0132.test.ts` pins: the three `add column if not exists` lines with their types and defaults, `notify pgrst, 'reload schema'`, and that no existing column is dropped or altered. In `src/lib/reels/finish/__tests__/rows.test.ts`: `readFinishSettings({})`, `readFinishSettings(null)`, `readFinishSettings({ captionStyle: "wavy" })` all equal `{ captionStyle: "highlight" }`; `readFinishSettings({ captionStyle: "slam" })` keeps it.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/__tests__/migration-0132.test.ts src/lib/reels/finish/__tests__/rows.test.ts`. Expected: FAIL, file and function missing.
- [ ] **Step 3:** Write the migration, the types, the constants and `readFinishSettings`. Update the schema map ("up to 0132"), the 0132 section of the deploy doc (apply first; verify: 16 columns on `reel_clip_finishes`, `finish_settings` on `template_reels`; rollback), and D734 (Decision / Why / Rejected / Refines D725, D726, D733 / Originated). D734 records Cyril's answers to "Yours to answer".
- [ ] **Step 4:** Run the two test files and `npx vitest run src/lib/db/schema-map.test.ts`. Expected: PASS. `npx tsc --noEmit`: only errors in fixtures that lack the new fields; add them.
- [ ] **Step 5:** Commit `feat(reels): where a reel's caption style and a clip's stressed words are kept (0132, D734)`.

### Task 2: The page draws four styles

**Files:**
- Create: `public/reel-finish/styles.mjs`, `public/reel-finish/styles.d.mts`, `src/lib/reels/finish/__tests__/styles.test.ts`
- Modify: `public/reel-finish/captions.mjs` (+ `.d.mts`), `page.mjs`, `index.template.html`, `src/lib/reels/finish/page.ts`, `src/lib/reels/finish/__tests__/captions.test.ts`, `page.test.ts`

**Interfaces:**
- Consumes: `CaptionStyle` (Task 1).
- Produces:
  - `STYLE_RULES: Record<"highlight" | "karaoke" | "slam" | "editorial", { maxWords: number; maxChars: number; size: number; where: "low" | "middle" }>` in `styles.mjs`. Values: highlight `{3, 18, 72, low}` (today's look and limits), karaoke `{5, 28, 56, low}`, slam `{1, 14, 150, middle}`, editorial `{4, 24, 60, low}`.
  - `buildLines(words, clipSeconds, limits = LINE_LIMITS)` (third argument new).
  - `chooseStressed(ranked: number[], lines: Array<{ from: number; to: number }>, words: Array<{ text: string }>): number[]`: walks `ranked` in order and keeps a word index when its line has none yet, the word is not a small joining word (`SMALL_WORDS`, a fixed English list in `captions.mjs`), and the total stays at or under one word in five (`Math.floor(words.length / 5)`, at least 1 when any word is ranked). Returns indexes in ascending order.
  - `renderVars(words, style, stressed): { words: string; style: string; stressed: string }` in `page.ts`.
  - Page variables `style` (default `"highlight"`) and `stressed` (JSON list of word indexes, default `"[]"`), declared in the template's `data-composition-variables`.

What each style looks like comes from board 3b and from the tested page in `C:\tmp\hyperframes-spike\cap\index.html` (read it; port the CSS, do not import the file):
- **Highlight:** upper case, white, the word being said on a brand-purple backing.
- **Karaoke:** the line on a dark rounded backing; words light up as they are said; the stressed word in yellow.
- **Slam:** one word at a time, Clash Display, upper case, mid-frame; the stressed word in yellow.
- **Editorial:** words appear as said; the stressed word larger, in Clash Display, with an underline.

Every style keeps its own dark edge or backing so it reads on the brightest frame (spec: "Readable on any footage"). The safe area and the 55% floor stay as they are.

- [ ] **Step 1: Failing tests.** In `captions.test.ts`: `buildLines` with slam's limits gives one word per line; with karaoke's gives up to five. In `styles.test.ts`, for `chooseStressed`: one per line even when two ranked words share a line; a ranked "and" is skipped; 20 words keep at most 4; a ranked index outside the words is ignored; an empty ranking gives `[]`; the same index twice counts once. In `page.test.ts`: `renderVars(words, "slam", [2])` gives `{ words, style: "slam", stressed: "[2]" }`.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish/__tests__/captions.test.ts src/lib/reels/finish/__tests__/styles.test.ts src/lib/reels/finish/__tests__/page.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write `styles.mjs`, extend `captions.mjs`, and make `page.mjs` read `style` and `stressed`, set `data-style` on `#caps`, build lines with that style's limits and add the per-word timeline steps each style needs (the word being said: `tl.set` at each word's start). CSS per style lives in the template under `#caps[data-style="…"]`.
- [ ] **Step 4:** Run the three test files. Expected: PASS.
- [ ] **Step 5: See it.** With the existing local render script (the one `page.ts`'s comment names), render the same test clip once per style on the laptop and open each file. Expected: four files, each with its look, captions inside the safe area, the clip's sound. Note what was seen in the commit body.
- [ ] **Step 6:** Commit `feat(reels): the finish page draws Highlight, Karaoke, Slam and Editorial`.

### Task 3: Ranking the words to stress

**Files:**
- Create: `src/prompts/reel-stress.ts`, `src/lib/reels/finish/stress.ts`, `src/lib/reels/finish/__tests__/stress.test.ts`

**Interfaces:**
- Consumes: `generateStructured` (`src/lib/image-analysis/gemini.ts`), `REEL_WRITE_MODEL` (`src/prompts/reel-ideas.ts`), `recordProviderCost` (`src/lib/generations/record-cost.ts`).
- Produces:
  - `REEL_STRESS_SYSTEM: string` and `stressUser(args: { product: string; lines: string[]; words: string[] }): string`
  - `rawStressSchema` (zod): `{ ranked: number[] }`, word indexes, most important first
  - `rankStressed(args: { words: HeardWord[]; lines: string[]; product: string }, deps?: { ask?: typeof generateStructured }): Promise<number[]>`: the model's ranking with anything that is not an integer index of `words` removed and repeats dropped. Throws on a failed call; the run decides what a failure means.

The prompt asks for the words a viewer must remember: the concern, a key ingredient, the result, the product or brand, where to buy (spec §4). It gives the caption words numbered, so the answer is indexes and never spellings.

- [ ] **Step 1: Failing tests** (model mocked through `deps.ask`): a clean ranking comes back as given; indexes out of range, negative, fractional or repeated are dropped; an answer with no `ranked` gives `[]`; the user text numbers every word and names the product; a thrown call propagates.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish/__tests__/stress.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the prompt and `rankStressed`. One call, temperature as `generateStructured` sets it. The cost is recorded, not charged.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(reels): a model ranks a clip's words to stress; code will pick from the ranking`.

### Task 4: The run follows the reel's style

**Files:**
- Create: `src/lib/reels/finish/words.ts`, `src/lib/reels/finish/__tests__/words.test.ts`
- Modify: `src/lib/reels/finish/run.ts`, `deps.ts`, `src/lib/db/reel-finishes.ts` (+ test), `src/lib/reels/constants.ts`, `src/lib/reels/schema.ts`, `src/lib/reels/finish/__tests__/run.test.ts`, `src/lib/reels/finish/rows.ts`, `src/components/template-reels/make/finish-lines.tsx`

**Interfaces:**
- Consumes: Tasks 1 to 3; `spellFromScript`, `namesOf`, `checkCaptions`.
- Produces:
  - `captionWords(heard: HeardWord[], script: string[], clipSeconds: number): { shown: HeardWord[]; leftOut: string[] }` in `words.ts`: drops words timed at or after the clip's end, spells from the script, leaves out strangers. This is the body `run.ts` has today, moved, so the preview route (Task 6) draws the same words.
  - `FinishDeps` gains `getSettings(reelId: string): Promise<FinishSettings>`, `getProductName(reelId: string): Promise<string>`, `rank: typeof rankStressed`, `saveStressed(versionId, token, stressed: number[]): Promise<void>`; `buildPage`'s args gain `style` and `stressed`; `complete` gains `madeWith: FinishSettings`.
  - `FinishStepKey` gains `"stress"`, between `check` and `render`: now "Choosing words to stress…", done "Words to stress chosen", result `"7 chosen"` or `"None chosen"`.
  - `FINISH_STYLE_NONE = "Captions are off for this reel."`
  - `ClipFinish` gains `madeWith: FinishSettings | null`.

Order of the run: read the finish row and the reel's settings. **Style None:** complete at once with no file, `madeWith` set, no listening, no model call (spec, "Everything set to None"); steps are empty. Otherwise: listen (or reuse), check against the script (`captionWords`), then stress: reuse `row.stressed` when it is a list, else call `rank`, keep the answer with `saveStressed` and go on; when `rank` throws, log it, use `[]` and do **not** save, so the next finish asks again. `chooseStressed` runs on the lines of the chosen style. Then build, render, check the file, complete with `madeWith`.

- [ ] **Step 1: Failing tests.** `words.test.ts`: the three cases `run.test.ts` covers today (script spelling, a stranger left out, a late word dropped) against `captionWords`. `run.test.ts`: the style reaches `buildPage`; None completes with no listen, no render and `madeWith: { captionStyle: "none" }`; the ranking is asked once and saved; a row that already has `stressed` is not ranked again (Finish again, Try again); a `rank` that throws still ends `"done"` with `stressed: []` in `buildPage` and no `saveStressed`; the step list in order is listen, check, stress, render; a clip left with fewer than 5 words still gets at most one stressed word. `reel-finishes.test.ts`: `saveStressed` writes only `stressed`, filtered by the run's token; the list read names `made_with`.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish src/lib/db/reel-finishes.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write `words.ts`, change the run, wire the real deps (`getSettings` reads `template_reels.finish_settings` by reel id; the product name from the reel's product), add the step label and the finish line.
- [ ] **Step 4:** Run the same command, then `npx tsc --noEmit`. Expected: PASS, clean.
- [ ] **Step 5:** Commit `feat(reels): a reel is finished in its own caption style, with one stressed word a line`.

### Task 5: Saving the style, and Finish again

**Files:**
- Create: `src/app/api/clients/[id]/reels/[reelId]/finish/settings/route.ts` (+ `route.test.ts`)
- Modify: `src/lib/db/reels.ts`, `src/lib/db/reel-finishes.ts` (+ test), `src/lib/reels/finish/start.ts` (+ test), `src/lib/reels/constants.ts`, `src/app/api/clients/[id]/reels/[reelId]/finish/route.ts` (+ test), `src/services/reels.service.ts`, `src/hooks/queries/reels.ts` (+ test)

**Interfaces:**
- Consumes: Tasks 1 and 4.
- Produces:
  - `PUT /api/clients/:id/reels/:reelId/finish/settings { captionStyle }` → `200 { settings }`. `withClient`, `need: "generate"`, zod `z.enum(CAPTION_STYLES)`; a reel of another brand is 404. `setReelFinishSettings(clientId, reelId, settings): Promise<FinishSettings | null>` in `src/lib/db/reels.ts` writes only when the value changed (rule 4).
  - `FINISH_ACTIONS = ["retry", "again"]`. `startFinishOfNewest(args, action, deps)`: `again` returns `"busy"` while working, `"same"` when the newest finish is done and its `madeWith` equals the reel's settings, and otherwise starts with `{ redo: true }`. `FINISH_SAME = "This reel already has this look."` → 409.
  - `claimFinish(args, opts: { redo?: boolean } = {})`: with `redo`, a done finish may be taken, and its `output`, `notes`, `made_with` stay on the row until the new run replaces them. Without it, as today.
  - `failFinishIfLive`: a working row that still has a file (`output` not null) goes back to `done`; any other is failed, as today. (This is the rule removed with the button in D733, now needed again; see commit `2af755dd` for the earlier shape and its tests.)
  - `reelsService.saveFinishSettings(clientId, reelId, settings)`, `useSaveFinishSettings(clientId, batchId)` (optimistic on the batch key, rolled back on error), and `useFinishAction` unchanged in shape.
  - The reel as the board reads it gains `finishSettings: FinishSettings`.

- [ ] **Step 1: Failing tests.** Route: saves a known style; 400 for an unknown one; 404 for a bad id; 403 without `generate`; a second save of the same value writes nothing. Start: `again` on a done finish made with another style starts with `{ redo: true }`; `"same"` when equal; `"busy"` while working; `again` on a finish with no `madeWith` (made before this part) starts; two presses at once give `["started", "busy"]`. Table: the `redo` claim's update keeps `output`; `.or()` reads `status.eq.failed,status.eq.done,and(status.eq.working,updated_at.lt.<stuck>)`; `failFinishIfLive` on a row with a file writes `{ status: "done", error: null }` and does not fail it (Review Focus 2); with no file it fails as before. Hook: `useSaveFinishSettings` rolls back on error.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish src/lib/db "src/app/api/clients/[id]/reels" src/hooks/queries`. Expected: FAIL.
- [ ] **Step 3:** Write the route, the table functions, the start rule, the service and the hooks. Explicit try/catch in the routes (`withTryCatch` leaks raw errors).
- [ ] **Step 4:** Run the same command and `npx tsc --noEmit`. Expected: PASS, clean.
- [ ] **Step 5:** Commit `feat(reels): a reel keeps its caption style, and Finish again makes the reel again in it`.

### Task 6: What the preview draws

**Files:**
- Create: `src/app/api/clients/[id]/reels/[reelId]/finish/preview/route.ts` (+ `route.test.ts`), `src/lib/reels/finish/preview.ts` (+ test)
- Modify: `src/lib/db/reel-finishes.ts`, `src/services/reels.service.ts`, `src/hooks/queries/reels.ts`

**Interfaces:**
- Consumes: `captionWords` (Task 4), `getClipScript`, `readHeardWords`.
- Produces:
  - `GET /api/clients/:id/reels/:reelId/finish/preview` → `200 { versionId, clipUrl, words: HeardWord[], ranked: number[] }` for the reel's newest ready clip. `need: "view"`. `words` are the words as drawn (`captionWords`); `ranked` is the kept ranking (`[]` when not ranked). 404 when the reel has no ready upright clip or its clip has not been listened to.
  - `previewOf(reel, deps)` in `preview.ts`: the function the route calls, with its reads in parallel (rule 5).
  - `reelKeys.finishPreview(clientId, reelId, versionId)` and `useFinishPreview(clientId, reelId, versionId, enabled)`: read once per clip version, `staleTime: Infinity`, never polled. The heard words are large, so they are never part of the board's polled read (rule 8).

The page chooses the stressed words itself from `ranked` and the lines of the style on screen, with the same `chooseStressed` the worker uses.

- [ ] **Step 1: Failing tests.** `preview.test.ts`: the words equal what the run would draw for the same heard words and script (one shared fixture with `run.test.ts`); every word left out gives `words: []`; a clip never listened to is null; a wide clip is null; an older version is never read. Route: 404 for another brand's reel; no `run_token` and no raw heard words in the body.
- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish/__tests__/preview.test.ts "src/app/api/clients/[id]/reels/[reelId]/finish/preview"`. Expected: FAIL.
- [ ] **Step 3:** Write `preview.ts`, the route, the service call and the hook.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat(reels): what a reel's preview draws, read once per clip`.

### Task 7: The same page, as a preview

**Files:**
- Modify: `public/reel-finish/page.mjs`, `index.template.html`
- Create: `public/reel-finish/preview.mjs`, `src/app/reel-finish/font/route.ts`, `src/components/template-reels/make/finish-preview.tsx` (+ test)

**Interfaces:**
- Consumes: Task 2's page, Task 6's data.
- Produces:
  - Preview mode: `/reel-finish/index.template.html?preview=1`. The page then waits for `window.postMessage({ type: "reel-finish", clipUrl, words, ranked, style })` from its parent (same origin checked), sets the clip, builds the captions, and keeps the GSAP timeline at the video's time on every animation frame. A later message with another `style` rebuilds the captions in place without reloading the clip. `style: "none"` clears them.
  - `GET /reel-finish/font` serves `src/fonts/Gilroy-SemiBold.ttf` (and Clash Display for Slam and Editorial under `?family=clash`) with a long cache; the page's `@font-face` rules get a second source pointing at it, used when `assets/fonts/…` is not there.
  - `FinishPreview({ clipUrl, words, ranked, style }: { clipUrl: string; words: HeardWord[]; ranked: number[]; style: CaptionStyle })`: an iframe of the page at 9:16, posting the message on load and whenever a prop changes. The clip's own controls play and pause it.

`page.mjs` keeps one code path for drawing: `preview.mjs` only supplies the inputs and drives the clock, so what the worker records and what the person sees come from the same lines of code.

- [ ] **Step 1: Failing test** (`renderToStaticMarkup`): `FinishPreview` renders an iframe whose `src` is `/reel-finish/index.template.html?preview=1`, with a title, at 9:16. For the page: export the message handler's pure part from `preview.mjs` as `previewInputs(message, origin, ownOrigin)` and test that a message from another origin, or without `type: "reel-finish"`, is ignored.
- [ ] **Step 2:** Run `npx vitest run src/components/template-reels/make src/lib/reels/finish/__tests__`. Expected: FAIL.
- [ ] **Step 3:** Write the preview mode, the font route and the component.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5: See it.** `npm run dev`, open a reel with a finished clip, and compare the preview with the finished file frame for frame at three moments, in each style. Expected: the same line breaks, sizes and positions.
- [ ] **Step 6:** Commit `feat(reels): the finish page is its own preview`.

### Task 8: The board

**Files:**
- Create: `src/components/template-reels/make/finish-settings.tsx`, `caption-style-tiles.tsx` (+ tests)
- Modify: `src/components/template-reels/make/make-it-row.tsx`, `clip-finish-note.tsx`, `use-clip-view.ts`, their tests

**Interfaces:**
- Consumes: `useSaveFinishSettings`, `useFinishAction`, `useFinishPreview`, `FinishPreview`, `CAPTION_STYLES`, `ClipFinish.madeWith`, `reel.finishSettings`.
- Produces: the Caption style section of board 3b beside the reel's newest clip.

Read board 3b first. What is built: the heading "Caption style", five tiles (None, Highlight, Karaoke, Slam, Editorial), the selected one with the primary border; the preview in place of the plain player while the reel's style differs from the finished one; under it, "You changed the settings. The finished reel still has the last look." and the primary button **Finish again**; "Watch the clip as it was made" as today. Rules:
- The tiles show only for the newest clip, upright, once it has been listened to. An older version has none (spec, "Older versions").
- A tile press saves at once. Nothing is made.
- Finish again shows only when the reel's style differs from the finished reel's `madeWith` (a finish with no `madeWith` counts as Highlight). It is a `GatedButton` on `generate`; its error shows above it.
- With None finished: the clip plays as made, the line `FINISH_STYLE_NONE` shows, and the link to the clip as made does not (spec).
- While it is finished again, the lines show as for any finish, and the tiles are disabled.
- The tiles are buttons from the design system, with `aria-pressed`; no native control.

- [ ] **Step 1: Failing tests** (static markup): five tiles in order with the chosen one pressed; no tiles on an older version, a wide clip, or a clip not yet listened to; the "changed" line and Finish again only when the styles differ; a reel finished before this part shows Highlight pressed and no Finish again (Review Focus 1); None finished shows its line and no "as it was made" link; a viewer without `generate` sees the tiles and cannot press Finish again; the error shows above the button; a clip with every word left out shows the tiles and its note (Review Focus 5).
- [ ] **Step 2:** Run `npx vitest run src/components/template-reels`. Expected: FAIL.
- [ ] **Step 3:** Build it from the board. Split files at about 200 lines.
- [ ] **Step 4:** Run `npx vitest run src/components/template-reels`, `npx tsc --noEmit`, `npx eslint` on the touched files. Expected: PASS, clean.
- [ ] **Step 5:** Commit `feat(reels): caption styles, the preview and Finish again on the reel's board`.

### Task 9: Review, then staging

- [ ] **Step 1:** Whole suite (`npx vitest run`; expected: only the four failures staging has: `with-team.test.ts` ×2, `model-page.test.tsx`, `video-edit/route.test.ts`), `npx tsc --noEmit`, lint. Restore the two snapshot files.
- [ ] **Step 2:** The whole-branch review by a fresh reviewer on the most capable model, given the Review Focus list. Fix Critical and Important findings test-first, in one pass; list the minors.
- [ ] **Step 3: Stop and ask Cyril** to apply 0132, and for his yes to merge `feat/reel-finish-part-3` into `staging` and push. CI deploys the worker.
- [ ] **Step 4:** On staging, with a voice reel: a new clip is finished in Highlight with one stressed word a line; each other style previews at once and matches its finished file; Finish again makes the reel again without a new clip and without listening again (the finish shows no "Listening" line); None plays the clip as made; an older version has no tiles.
- [ ] **Step 5:** Record what was seen in the spec's "Proven since" and in D734. Update the workflow page (steps 16 and 23 become built; Gemini 3.8 Flash named for the ranking) and board 3b if the build differs from it. Stop: part 4's plan comes next.
