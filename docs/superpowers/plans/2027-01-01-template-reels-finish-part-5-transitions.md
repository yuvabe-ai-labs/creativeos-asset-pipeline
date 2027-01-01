# Template reels finish, part 5: transitions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A finished reel plays a short effect over some of the cuts already in its clip. A person only switches transition tiles on or off; a model suggests, once per clip, and code decides which cut gets which.

**Architecture:** The reel's settings gain the list of allowed transitions (no migration: `finish_settings` is jsonb). The clip's finish row gains one column holding the clip's cuts, the script's shot count and the model's answer, asked once and kept. One pure file, `public/reel-finish/transitions.mjs`, decides which cut gets which from that, the allowed set and the caption words. The finish page (in the render and in the board's preview), the worker and the board all run that one function, so they cannot differ. The run no longer stops when captions are off or no voice is heard: it records whenever there is a caption or a transition to lay over the clip.

**Tech Stack:** Trigger.dev 4.9.10 task `template-reel-finish`, ffmpeg (in the worker image), Gemini 3.8 Flash through `generateStructured`, HyperFrames 0.9.65 (worker image only), GSAP (vendored in the page), Supabase, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§4 "Transitions", "Everything set to None", "Who decides what": the rows "Where the cuts are", "Which transitions suit each cut, and which cuts matter most", "Whether the voice is mid-sentence at a cut", "Which cut gets which transition"; §7 "Decided by Cyril (2027-01-01), for transitions"). The screen is board 3b of the template-reels canvas, `https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bCaptions` (file `project/R2bCaptions.dc.html`): read it before Task 6. The test this was tried in is `C:\tmp\hyperframes-spike\trans\transitions.mjs` and the transition block of `trans\index.html` (outside the repo; a guide, nothing is copied unread).

## Answered by Cyril, 1 January 2027

1. **Asked once per clip and kept.** The model ranks the transitions for each cut and orders the cuts by importance. A tile press asks nothing.
2. **Gemini 3.8 Flash**, text only. Its cost is part of making the clip, recorded like listening and the look, charged to nobody.
3. **Cuts that don't match the script's shots:** every cut stays plain, the model is not asked, and the line under the clip says why.
4. **At most half the cuts, rounded up.** When more could take one, the cuts the model put first keep theirs.
5. **The tiles are built as board 3b draws them**, under Caption style.
6. **Whip** enlarges the picture while it slides; checked on a local render; the tile is left out only if the fix fails.
7. **In the preview** the clip's play bar moves with the picture during a Zoom or a Whip. Accepted for now.
8. **The worker's look** (it draws without a graphics card) is checked by Cyril on staging after the merge.
9. **The voice is heard even when captions are off**, when a transition is allowed.
10. **A caption stays readable through every transition** and is never moved, resized or hidden by one. A white flash under a white caption is checked in each of the four styles.

## Where this stands (for a new session)

- **Built, 1 January 2027, on `feat/reel-finish-transitions`** (worktree `.claude/worktrees/reel-finish-transitions`, cut from `origin/staging` 0f984bb1). All seven tasks are done, each reviewed, then the whole branch reviewed and its findings fixed. Committed on the branch only: not merged, not pushed. Migration 0134 is written and **not applied**.
- Still owed: Cyril applies 0134, then the worker, then the website; his look at the tiles in the app, at Whip (now 1.42, not a quarter bigger) and at the centred glow of the light leak; and the staging check in Task 7 Step 5.
- Part 4 (D738, migration 0133, applied) is on staging and **not yet checked there by Cyril**. Nothing here may assume it is proven. Part 4's own plan still says "not merged"; that line is out of date.
- The next ADR is D739 and the next migration 0134.
- Not merged, not pushed until Cyril says. Staging deploys by itself on a push (Vercel and the Trigger worker).

## Global Constraints

- Never add `hyperframes` to the app's `package.json`.
- Before any Trigger.dev code, load the `trigger-authoring-chat-agent` skill. Before the migration, load the `database-schema` skill.
- Never run SQL or apply a migration. Cyril applies 0134 before the merge. Order on deploy: migration, then worker, then website.
- Never read values in `.env` files. Never deploy from the laptop. Never make a paid run to test: no test or local render asks a model or a speech service.
- Work in `.claude/worktrees/reel-finish-transitions`, on `feat/reel-finish-transitions`. Run `npm install` there first; never link `node_modules`.
- A model only suggests; code decides (D726). Nothing the model answers reaches the page without `cleanTransitions`. Code never plays a transition the model did not rank for that cut.
- The model is asked once per clip and the answer is kept. Finish again, Try again, a second attempt and a tile press never ask again when it is kept.
- A finish never fails because of transitions: cuts that cannot be measured, a request that fails and a save that fails all end in plain cuts and a line that says so. A failed answer is not kept, so the next finish asks again.
- The app fixes what it can and says so (D733). Nothing here stops a reel to ask.
- The limits, exactly: plain when `cuts.length !== shots - 1`; plain where the voice is mid-sentence; never the same transition on two neighbouring cuts; at most `Math.ceil(cuts.length / 2)` cuts with one.
- The five kinds and their tile order: `flash`, `leak`, `zoom`, `whip`, `dip`. Labels: Flash, Light leak, Zoom, Whip, Dip to dark. A reel starts with `flash`, `leak`, `zoom`, `dip`.
- Captions are drawn over every transition. No transition changes a caption's place, size or timing.
- Part 4 is not changed: the look keeps its own `cuts`, and `place.mjs` is not touched.
- Every control is a shadcn primitive from `src/components/ui/*`. The tiles reuse the caption tiles' markup through one shared component (UI consistency: extend, don't fork).
- Nothing loads per reel on the board's open (performance rule 1): the new column stays out of `LIST_COLUMNS` and is read with the preview.
- Tests first, watched failing. Run vitest from the upper-case path `/c/Users/cyril varghese/...`. After a full run, `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- Files are CRLF: edit with scripts that normalise and restore line endings.
- After the build, update the workflow page from `C:\tmp\reel-flow\gen.mjs` (artifact slug `89fbb4f6-8739-4270-a65b-03a19a3ee366`, public: publish with `shared_live: "public"`): steps 15 "Find the cuts" and 19 "Transitions" lose `plan: 5` and gain `wait: true`; the `later` row for part 5 is removed.

## Review Focus

1. **A reel finished before this part.** Its settings have no `transitions` and its `made_with` has none. Both read as the four defaults, so it shows the four tiles on and no Finish again. Turning a tile on or off then offers Finish again.
2. **Captions off, or no voice, with a tile on.** The reel is listened to, recorded with transitions only, and plays the new file. The board does not say "no voice" as if nothing was made, and does say the clip has no captions.
3. **A cut in the clip's first or last fraction of a second.** An effect that would start before 0 or end after the clip's end is clamped inside the clip; the finished file is still the clip's length to within 0.15 s.
4. **The model answers nonsense:** a kind that is not one of the five, the same kind twice for a cut, more or fewer cuts than the clip has, an order that names a cut twice or a cut that does not exist, or nothing. Code keeps what it can use; an empty answer is every cut plain.
5. **The second attempt of a run** whose first attempt kept the answer and then failed in the render: it reads the answer back and asks nothing. The same for Finish again after a tile press.

Each has a test in the task that owns the code (named below).

---

## File map

| File | What it is for |
|---|---|
| `supabase/migrations/0134_reel_finish_transitions.sql` (new) | One column (Task 1) |
| `src/lib/db/types.ts`, `src/lib/db/reel-finishes.ts`, `docs/database-schema.md` | The column, saving it, reading it for the preview, the clip's shots |
| `src/lib/reels/schema.ts`, `constants.ts`, `rules.ts`, `finish/rows.ts` | The types, the words, "are two settings the same" |
| `public/reel-finish/transitions.mjs`, `transitions.d.mts` (new) | Cleaning the kept answer, mid-sentence, which cut gets which, each effect's timing; pure, no imports |
| `src/prompts/reel-transitions.ts` (new) | What the model is asked |
| `src/lib/reels/finish/transitions.ts` (new) | The request, its answer cleaned |
| `src/lib/reels/finish/run.ts`, `deps.ts`, `page.ts`, `preview.ts`, `start.ts` | The run's new order, the page's variable, the preview's data, "same settings" |
| `public/reel-finish/page.mjs`, `preview.mjs`, `preview.d.mts`, `index.template.html` | The three overlay layers, zoom and whip, in the render and the preview |
| `src/app/api/clients/[id]/reels/[reelId]/finish/settings/route.ts`, `src/lib/db/reels.ts`, `src/hooks/queries/reels.ts`, `src/services/reels.service.ts` | Saving the tiles |
| `src/components/template-reels/make/choice-tiles.tsx` (new), `caption-style-tiles.tsx`, `transition-tiles.tsx` (new), `finish-settings.tsx`, `finish-preview.tsx`, `use-clip-view.ts`, `clip-finish-note.tsx`, `make-it-row.tsx` | The tiles, the line under the clip, Finish again |
| `scripts/reel-finish-local.mjs` | A local render with transitions |

---

### Task 1: The column, the types and the words

**Files:**
- Create: `supabase/migrations/0134_reel_finish_transitions.sql`
- Modify: `src/lib/db/types.ts`, `src/lib/db/reel-finishes.ts`, `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/rules.ts`, `src/lib/reels/finish/rows.ts`, `docs/database-schema.md`, the ADR log (D739)
- Test: `src/lib/db/reel-finishes.test.ts`, `src/lib/reels/finish/__tests__/rows.test.ts`, the existing tests of `constants.ts` and `rules.ts`

**Interfaces:**
- Produces:
  - Column `reel_clip_finishes.transitions jsonb null`. Null means the clip's cuts have not been measured.
  - `type TransitionKind = "flash" | "leak" | "zoom" | "whip" | "dip"`
  - `type ClipTransitions = { cuts: number[]; shots: number; ranked: TransitionKind[][] | null; order: number[] }`. `cuts`: seconds. `shots`: how many shots the script the clip was made from has. `ranked`: per cut, best first; an empty list is "plain"; null is "not asked yet". `order`: cut indexes, most important first.
  - `type FinishSettings = { captionStyle: CaptionStyle; transitions: TransitionKind[] }`
  - `FinishStepKey` gains `"transitions"`; `FINISH_STEP_KEYS = ["listen", "check", "stress", "place", "transitions", "render"]`
  - `FinishNote["key"]` gains `"transitions"` and `"no-voice"`
  - `TRANSITIONS = ["flash", "leak", "zoom", "whip", "dip"] as const`, `TRANSITION_LABEL`, `DEFAULT_TRANSITIONS: TransitionKind[] = ["flash", "leak", "zoom", "dip"]`
  - `FINISH_STEP_LABEL.transitions = { now: "Choosing transitions…", done: "Transitions chosen" }`
  - `type TransitionWhy = "ok" | "no-cuts" | "none-allowed" | "no-match" | "not-ranked"`
  - `transitionsResult(used: number, cuts: number, why: TransitionWhy): string` → `"On 2 of 4 cuts"` (`"On 1 of 1 cut"`); with `used === 0` and why `"ok"`: `"Plain cuts only"`; `"no-cuts"`: `"The clip has no cuts"`; `"no-match"`: `"Plain cuts only: the clip's cuts don't match the script's shots"`; `"not-ranked"`: `"Could not choose transitions, so every cut is plain"`
  - `transitionsNote(perCut: Array<TransitionKind | null>, why: TransitionWhy): string | null` → `"In this reel: a dip to dark on the first cut, a light leak on the third cut."`; none used: `"In this reel: plain cuts only."`; `"no-match"`: `"In this reel: plain cuts only. Its cuts don't match the script's shots."`; `"none-allowed"`: `null`. Names: a flash, a light leak, a zoom, a whip, a dip to dark. Ordinals first to tenth, then "cut 11".
  - `FINISH_SETTINGS_FAILED` becomes `"Could not save the setting. Try again."`
  - `sameFinishSettings(a: FinishSettings, b: FinishSettings): boolean` in `rules.ts`: same caption style and the same set of transitions, in any order.
  - `readFinishSettings(value)` also reads `transitions`: an array gives its valid kinds, each once, in `TRANSITIONS` order; anything else gives `DEFAULT_TRANSITIONS`.
  - `saveFinishTransitions(versionId: string, token: string, transitions: ClipTransitions): Promise<void>`
  - `getFinishHeard` returns `{ words; stressed; look; transitions }` (all `unknown`)
  - `getClipShots(versionId: string): Promise<ShotText[]>`; `getClipScript` becomes the spoken lines of `getClipShots` (one query, one place)
  - `readClipTransitions(value: unknown): ClipTransitions | null` in `rows.ts` (written in Task 2 Step 5)

- [ ] **Step 1:** Run `npm install` in the worktree. Load the `database-schema` skill. Write the migration: `alter table reel_clip_finishes add column if not exists transitions jsonb;` then `notify pgrst, 'reload schema';`, with a comment in the style of 0133 saying what it holds, that null means not measured, "a column, not a table" and "no index".
- [ ] **Step 2:** Write failing tests: `saveFinishTransitions` patches `{ transitions }` filtered by version and token; `getFinishHeard` selects `words, stressed, look, transitions`; `COLUMNS` includes `transitions` and `LIST_COLUMNS` does not; `getClipShots` returns every shot, also one with an empty line; `transitionsResult` and `transitionsNote` return the exact strings above (one test per string, the twelfth cut included); `sameFinishSettings` is true for `["dip","flash"]` against `["flash","dip"]` and false for a different style or set; `readFinishSettings({ captionStyle: "slam" })` has the four defaults, `readFinishSettings({ captionStyle: "slam", transitions: ["dip", "dip", "wipe"] })` has `["dip"]`, and an empty array stays empty (Review Focus 1); `readFinishNotes` keeps a `transitions` and a `no-voice` note; `readFinishSteps` keeps a `transitions` step.
- [ ] **Step 3:** Run them. Expected: FAIL (names not defined).
- [ ] **Step 4:** Add the types, constants and functions. Add `transitions: unknown` to `ReelFinishRow`.
- [ ] **Step 5:** Run them. Expected: PASS. Run `npx tsc --noEmit`. Expected: errors only where a `FinishSettings` literal lacks `transitions` (tests and callers). Fix each by adding `transitions: DEFAULT_TRANSITIONS` in fixtures; the callers that build settings are changed in Tasks 4 and 6, so give them the default for now. Run again. Expected: clean.
- [ ] **Step 6:** Add the column to `docs/database-schema.md` under `reel_clip_finishes`. Append **D739** to the ADR log §7: what was decided (Cyril's ten answers above), why, and what was rejected: asking the model again on each tile press (a wait before the preview, and a different reel for the same tiles); the worker handing the page a finished list (the preview would need a request per press or a second copy of the rules); keeping the cuts only in the look (skipped or failed on exactly the clips that still need transitions); working out which shots a cut sits between from the heard words when the counts differ (an effect inside one shot marks a beat that is not there); the first cuts keeping theirs at the limit (the closing shot loses its transition first).
- [ ] **Step 7:** Commit.

### Task 2: Which cut gets which (pure)

**Files:**
- Create: `public/reel-finish/transitions.mjs`, `public/reel-finish/transitions.d.mts`
- Modify: `src/lib/reels/finish/rows.ts` (`readClipTransitions`)
- Test: `src/lib/reels/finish/__tests__/transitions-rules.test.ts`, `rows.test.ts`

**Interfaces:**
- Produces (all in `transitions.mjs`, plain JavaScript, no imports):
  - `KINDS = ["flash", "leak", "zoom", "whip", "dip"]`
  - `LIMITS = { maxCuts: 40, sentenceLead: 0.25 }`
  - `TIMING = { flash: { in: 0.1, out: 0.35, peak: 0.9 }, dip: { in: 0.2, out: 0.3, peak: 1 }, leak: { in: 0.3, out: 0.5, shift: 40 }, zoom: { in: 0.25, out: 0.45, scale: 1.18 }, whip: { in: 0.2, out: 0.35, shift: 12, scale: 1.25, blur: 60 } }`. Seconds; `shift` in percent of the frame's width. Whip's `scale` must cover its slide: `scale >= 1 + 2 * shift / 100`.
  - `cleanTransitions(value: unknown): ClipTransitions | null`: null unless an object with an array `cuts`. `cuts`: finite, above 0, ascending, at most `maxCuts`. `shots`: a whole number of 0 or more, else 0. `ranked`: null unless an array; else exactly one list per cut (missing ones empty, extras dropped), each holding only kinds in `KINDS`, each once. `order`: whole numbers that are a cut's index, each once, then every cut not named, in clip order.
  - `midSentence(cut: number, words: Array<{ text: string; start: number }>): boolean`: false with no words. False when some word ending in `.`, `!` or `?` has `start <= cut` and the word after it is missing or starts at `cut - sentenceLead` or later. True otherwise.
  - `pickTransitions(args: { kept: ClipTransitions | null; allowed: string[]; words: Array<{ text: string; start: number }> }): { perCut: Array<TransitionKind | null>; used: number; why: TransitionWhy }`
  - `effectSpans(perCut, cuts: number[], clipSeconds: number): Array<{ kind: TransitionKind; index: number; cut: number; from: number; to: number }>`: one per cut that has a transition; `from = max(0, cut - TIMING[kind].in)`, `to = min(clipSeconds, cut + TIMING[kind].out)`; a cut at or past `clipSeconds` gives none (Review Focus 3).
- `pickTransitions`, in words. `kept` null or no cuts: every answer empty, why `"no-cuts"`. `allowed` without any kind of `KINDS`: all plain, `"none-allowed"`. `cuts.length !== shots - 1`: all plain, `"no-match"`. `ranked` null: all plain, `"not-ranked"`. Otherwise why is `"ok"`: the limit is `Math.ceil(cuts.length / 2)`; the cuts are taken in `order`; a cut is skipped once the limit is reached, and when `midSentence`; else it gets the first kind of its ranking that is allowed and is not what the cut before it or the cut after it already has; none left is plain. `used` counts cuts with a transition.

- [ ] **Step 1:** Write the failing tests, each with numbers written out:
  - `cleanTransitions`: `null`, `"x"`, `[]` and `{}` give null; cuts `[4.2, NaN, -1, 2, 9.8]` keep `[4.2, 9.8]`; a ranked of one list for two cuts gives two lists, the second empty; `["dip", "dip", "wipe", "flash"]` gives `["dip", "flash"]`; order `[1, 1, 7]` for three cuts gives `[1, 0, 2]`; `ranked: "x"` gives `ranked: null` (Review Focus 4).
  - `midSentence`: words `"again."` at 3.0 and `"So"` at 4.1, cut at 4.2: false (the next word starts within 0.25 s before the cut). The same with `"So"` at 3.5: true. A cut before any sentence end: true. No words: false.
  - `pickTransitions`: the four-cut example of the spec discussion: ranked `[["dip","flash"],["flash"],["leak"],["dip"]]`, order `[3, 1, 0, 2]`, `shots: 5`, all allowed, nothing mid-sentence gives `[null, "flash", null, "dip"]`, used 2.
  - Never twice running: ranked `[["dip"],["dip","zoom"]]`, three shots, order `[0, 1]` gives `["dip", null]` at a limit of 1; with three cuts, four shots and order `[0, 1, 2]`, ranked `[["dip"],["dip","zoom"],["dip"]]` gives `["dip", "zoom", null]`.
  - A neighbour picked earlier in the order still counts, whichever side it is on: three cuts, `shots: 4`, order `[1, 0, 2]`, ranked `[["dip","flash"],["dip"],[]]` gives `["flash", "dip", null]`.
  - Mid-sentence beats importance: the most important cut mid-sentence is plain, and the next one takes its place.
  - Rounded up: three cuts allow two; one cut allows one.
  - A kind not allowed is passed over for the next in the ranking; nothing allowed in a cut's ranking is plain.
  - `shots: 5` with three cuts: all plain, `"no-match"`. `ranked: null`: `"not-ranked"`. `allowed: []`: `"none-allowed"`. `kept: null`: `perCut: []`, `"no-cuts"`.
  - `effectSpans`: a flash on a cut at 0.05 starts at 0; a dip on a cut 0.1 s before the end stops at the clip's end; whip's `scale >= 1 + 2 * shift / 100`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Write `transitions.mjs` and its `.d.mts` (types mirror `schema.ts`; the file has no imports, so the local render script and the tests load it as it is).
- [ ] **Step 4:** Run them. Expected: PASS.
- [ ] **Step 5:** `readClipTransitions` in `rows.ts`: `cleanTransitions(value)`. Test null and a kept value. Run. Expected: PASS.
- [ ] **Step 6:** Commit.

### Task 3: Asking the model

**Files:**
- Create: `src/prompts/reel-transitions.ts`, `src/lib/reels/finish/transitions.ts`
- Test: `src/lib/reels/finish/__tests__/transitions.test.ts`

**Interfaces:**
- Consumes: `generateStructured` from `@/lib/image-analysis/gemini`; `REEL_WRITE_MODEL`; `cleanTransitions`, `KINDS` (Task 2); `ShotText`; `RecordFor`.
- Produces:
  - `reelTransitionsPrompt = { id: "reel-transitions", version: "1.0.0", model: REEL_WRITE_MODEL }`
  - `REEL_TRANSITIONS_SYSTEM: string`, `transitionsUser(args: { shots: ShotText[]; cuts: number[]; product: string }): string`
  - `rawTransitionsSchema = z.object({ cuts: z.array(z.object({ suits: z.array(z.string()) })), order: z.array(z.number()) })` (loose on purpose, like `rawLookSchema`)
  - `TRANSITIONS_TIMEOUT_MS = 30_000`
  - `rankTransitions(args: { shots: ShotText[]; cuts: number[]; product: string; recordFor?: RecordFor }, deps?: { ask?: typeof generateStructured; timeoutMs?: number }): Promise<{ ranked: TransitionKind[][]; order: number[] }>`: one request; the answer through `cleanTransitions({ cuts, shots: shots.length, ranked, order })`; throws when the request fails or does not answer in time. Called only when `cuts.length === shots.length - 1`, so cut `i` is between shot `i + 1` and shot `i + 2`.
- The system text says: the cuts are already in the clip and a transition is a brief effect laid over one; what each of the five is for (from the test: flash "energy: a reveal, the product arriving, a result"; leak "soft: a change of mood or time, a glow or after moment"; zoom "going closer: the next shot is a close-up of the product or its texture"; dip "a pause: a change of place or time, or just before the closing shot"; whip "speed: a jump to a different place or a quick list of things"); for each cut, list every transition that suits it, best first, and an empty list where the same action carries straight across or nothing changes in mood; a reel reads better with few effects; then put the cuts in order of how much each matters to the story, most important first, as cut numbers from 1. It does not mention which transitions are allowed, the mid-sentence rule or the limits: code holds those, and the answer must not depend on the tiles.
- The user text: one line per shot (label, job, what happens, framing, movement, how the product appears, the spoken line or "no voice"), then one line per cut: `Cut 1 at 4.2 s: from shot 1 to shot 2`.

- [ ] **Step 1:** Write the failing tests with a fake `ask`: an answer of `{ cuts: [{ suits: ["dip", "wipe"] }, { suits: [] }], order: [2, 1] }` for two cuts gives `ranked: [["dip"], []]` and `order: [1, 0]` (cut numbers from 1 become indexes from 0); one entry for two cuts gives two lists; the request is made once with `reelTransitionsPrompt.model`; `recordFor` reaches it; the user text names each shot's line and each cut's time and shots; the system text does not contain the words "allowed" or "mid-sentence"; a rejected `ask` throws; an `ask` that never answers throws after `timeoutMs` (use 20).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Write the prompt file and `transitions.ts`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit.

### Task 4: The run's new order

**Files:**
- Modify: `src/lib/reels/finish/run.ts`, `deps.ts`, `page.ts`, `start.ts`
- Test: `src/lib/reels/finish/__tests__/run.test.ts`, `page.test.ts`, `start.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3; `measureVideoFile` from `@/lib/media/ffmpeg`.
- Produces:
  - `FinishDeps.getShots: (versionId: string) => Promise<ShotText[]>` replaces `getScript`; the run takes the spoken lines from it (`line.trim()`, empty ones dropped).
  - `FinishDeps.cuts: (clipFile: string) => Promise<number[]>` (deps: `measureVideoFile(file, 60_000)`, its `cuts`)
  - `FinishDeps.rankTransitions` (Task 3's function) and `FinishDeps.saveTransitions` (Task 1's)
  - `buildPage` args: `style: CaptionStyle` (now also `"none"`), and `transitions: { cuts: number[]; perCut: Array<TransitionKind | null> } | null`
  - `renderVars(words, style, stressed, look, transitions)` returns a fifth string, `transitions`: the object as JSON text, `"null"` when there is none
- The run, in order:
  1. Read the row and the settings. `"replaced"` as today.
  2. Captions `"none"` and no transition allowed: complete with no file, as today. Nothing is listened to.
  3. Listen, unless the words are kept (as today). This now also happens when captions are `"none"`.
  4. Download the clip, measure it, read the shots.
  5. The cuts, only when a transition is allowed: the kept value, else `deps.cuts` with `shots: shots.length`, `ranked: null`, `order: []`, saved at once. A failure to measure gives no kept value and is not saved.
  6. The caption steps (check, stress, place) exactly as today, but only when captions are not `"none"` and there are words. No words heard, or every word left out: the caption lines are empty, and the run goes on instead of returning.
  7. The transitions step, only when a transition is allowed: if the kept value has `ranked === null`, cuts, and `cuts.length === shots - 1`, ask `deps.rankTransitions`, and save the result. Then `pickTransitions({ kept, allowed: settings.transitions, words: shown })`. The step's result is `transitionsResult(...)`; a measure or request that failed reads as `"not-ranked"`. A note `{ key: "transitions", text }` is added when `transitionsNote` is not null.
  8. Nothing to lay over (no caption line and `used === 0`): complete with no file. Returns `"no-voice"` when there were no caption words and captions were not `"none"`, else `"done"`.
  9. Otherwise build the page, record, check the file, upload, complete, as today. When a file is made and there are no caption words while captions are not `"none"`, a note `{ key: "no-voice", text: FINISH_NO_VOICE }` is added (Review Focus 2).
- The step lines written are only the steps that run: for captions off, `listen`, `transitions`, `render`.
- `start.ts`: `startFinishOfNewest` answers `"same"` with `sameFinishSettings(made, reel.finishSettings)`.

- [ ] **Step 1:** Load the `trigger-authoring-chat-agent` skill (the task file does not change, but `deps.ts` runs inside it).
- [ ] **Step 2:** Write the failing tests in `run.test.ts` (fakes for every dep, as the file does today):
  - Captions on, tiles on: the steps are written in the order listen, check, stress, place, transitions, render; `buildPage` gets `transitions: { cuts, perCut }` equal to what `pickTransitions` returns; `complete` gets a `transitions` note and `madeWith` with the tiles.
  - Captions `"none"`, a tile on: `listen` is called; the steps are listen, transitions, render; `buildPage` gets `style: "none"` and `words: []`; the run ends `"done"` with a file (Review Focus 2).
  - No voice, a tile on, two cuts for three shots: a file is made, with a `no-voice` note; the result is `"done"`.
  - Captions `"none"` and `transitions: []`: nothing is listened to, measured or built; `complete` gets no file.
  - No voice and every cut plain: no file, `"no-voice"`, `render` not called.
  - A kept answer is used: `deps.cuts` and `deps.rankTransitions` are not called (Review Focus 5).
  - Cuts kept with `ranked: null` and matching counts: `rankTransitions` is called once, and `saveTransitions` gets the ranking before `buildPage` is called.
  - Three cuts for five shots: `rankTransitions` is not called; the step reads the `"no-match"` string; the note says why.
  - `deps.cuts` throws: the run still ends `"done"`, the step reads the `"not-ranked"` string, nothing is saved, the log has a line.
  - `deps.rankTransitions` throws: the same, and the kept value still has `ranked: null`.
  - `saveTransitions` throws (both times): the run still ends `"done"` with the transitions applied.
  - `deps.cuts` is called before `buildPage` (which moves the clip's file).
  - `start.test.ts`: the same style with a different set of tiles starts a finish; the same set in another order answers `"same"`.
  - `page.test.ts`: `renderVars` returns `transitions` as JSON, `"null"` for none.
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Change `run.ts`: add `cutsFor` and `transitionsFor`, shaped like `lookFor`, and reorder the run as above. `run.ts` is near 200 lines: move `keepWords`, `rankedFor`, `lookFor` and the two new helpers to `src/lib/reels/finish/kept.ts`, each exported, and import them. Change `deps.ts` and `page.ts`.
- [ ] **Step 5:** Run. Expected: PASS, and every test of part 1 to 4 in `run.test.ts` still passes with `getShots` in place of `getScript`.
- [ ] **Step 6:** Commit.

### Task 5: The page plays them, in the render and in the preview

**Files:**
- Modify: `public/reel-finish/index.template.html`, `page.mjs`, `preview.mjs`, `preview.d.mts`, `src/lib/reels/finish/preview.ts`, `src/app/api/clients/[id]/reels/[reelId]/finish/preview/route.ts` (its comment), `src/components/template-reels/make/finish-preview.tsx`, `scripts/reel-finish-local.mjs`
- Test: `src/lib/reels/finish/__tests__/preview-page.test.ts`, `preview.test.ts`, `src/components/template-reels/make/__tests__/finish-preview.test.tsx`, the preview route's test

**Interfaces:**
- Consumes: `pickTransitions`, `effectSpans`, `cleanTransitions`, `TIMING` (Task 2); `getFinishHeard`'s `transitions` (Task 1).
- Produces:
  - The page's fifth declared variable: `{"id":"transitions","type":"string","label":"The clip's cuts and the transition on each, as JSON: {cuts,perCut}","default":"null"}`
  - Three layers in the page, between the video and the captions: `#fx-flash` (white), `#fx-dip` (`#0b0f19`), `#fx-leak` (the test's warm gradient, `mix-blend-mode: screen`), each `class="clip fx"`, `opacity: 0`, `pointer-events: none`, with `data-start="0" data-duration="__SECONDS__"` and track indexes 1, 2, 3; the caption layer moves to track index 4. An inline SVG filter `#hblur` (one `feGaussianBlur`) for whip.
  - `draw({ words, style, stressed, ranked, clipSeconds, look, transitions })`: `style: "none"` draws no captions; `transitions` is `{ cuts, perCut }` or null; for each of `effectSpans(...)`, the timeline gains that effect. Every effect uses the page's own `ease` and `easeIn` (no other easing). Flash and dip: opacity 0 to `peak` from `from` to the cut, back to 0 by `to`. Leak: the same with opacity 1, sliding `shift` percent in from one side and out the other, the side alternating by cut index. Zoom: the footage scales 1 to `scale` and back. Whip: the footage scales to `scale`, slides `shift` percent and back from the other side, and the filter's blur goes 0 to `blur` and back; the side alternates by cut index. `clear()` also puts the footage and the three layers back (no transform, no filter, opacity 0).
  - `previewInputs` returns `transitions` (`cleanTransitions(message.transitions)`, null without one) and `allowed` (the message's array of strings, else `[]`).
  - `startPreview`'s redraw: `pickTransitions({ kept: inputs.transitions, allowed: inputs.allowed, words })`, then `draw(...)` with `{ cuts, perCut }`. With `style: "none"` it still draws, with no words.
  - `FinishPreviewData` gains `transitions: ClipTransitions | null`; `previewOf` fills it with `readClipTransitions(kept.transitions)`.
  - `previewMessage` gains `transitions` and `allowed`; `FinishPreview` takes both as props.

- [ ] **Step 1:** Write the failing tests: `previewInputs` passes a clean `transitions` through, drops an unknown kind, gives `null` for a message without one and `allowed: []` for a message without that; `previewOf` returns the kept value and `null` for a row without one, and makes no other read; `previewMessage` carries both; the route's answer has `transitions`; the template declares the fifth variable, has the three layers before `#caps-layer`, and `#caps-layer` has the highest track index (read the file as text, as `preview-page.test.ts` does today).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Change the template, `page.mjs`, `preview.mjs`, `preview.ts` and the component. `scripts/reel-finish-local.mjs` takes an optional seventh argument, a JSON file `{ cuts, perCut }`, and passes it to `renderVars`; its usage line says so.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Render locally with no model request and no listening: `node --experimental-strip-types scripts/reel-finish-local.mjs` on the test's clip (`C:\tmp\hyperframes-spike\trans\assets\reel.mp4`) with the words the test kept (the `words` of `C:\tmp\hyperframes-spike\trans\p-highlight.json`), once per kind: a file `{ cuts, perCut }` with that kind on every cut (write the five files in the scratchpad; the cuts come from `ffmpeg` on the clip, as `measureVideoFile` runs it). For each render, take the frames at the cut and 0.1 s either side with ffmpeg and look at them. Expected:
  - Whip: no blank strip at either edge in any frame. **If a strip shows,** raise `scale` until it does not; if it cannot be hidden, remove `"whip"` from `TRANSITIONS` and `KINDS`, say so in the spec and to Cyril, and go on.
  - Flash, in Highlight, Karaoke, Slam and Editorial, with a caption on screen at the cut: every word readable at the peak. **If one is not,** lower `TIMING.flash.peak` until it is, and record the number in the spec.
  - Every kind: the caption at the cut is in the same place and the same size as in the frame before the effect starts.
  - The finished file's length equals the clip's to within 0.15 s.
- [ ] **Step 6:** Open the page with `?preview=1` framed by the app (`npm run dev`, a reel already finished on the local database, or the component's story if there is none): a tile press changes the effects at once; the play bar moves during a zoom (accepted).
- [ ] **Step 7:** Commit.

### Task 6: The tiles, the line and Finish again

**Files:**
- Create: `src/components/template-reels/make/choice-tiles.tsx`, `transition-tiles.tsx`
- Modify: `caption-style-tiles.tsx`, `finish-settings.tsx`, `use-clip-view.ts`, `clip-finish-note.tsx`, `make-it-row.tsx`, `src/app/api/clients/[id]/reels/[reelId]/finish/settings/route.ts`, `src/lib/db/reels.ts`, `src/hooks/queries/reels.ts`, `src/services/reels.service.ts`
- Test: `src/components/template-reels/make/__tests__/make-it-row.test.tsx`, `use-clip-view.test.ts`, the settings route's test, `src/lib/db/reels` test, `src/hooks/queries` test of `withFinishSettings`

**Interfaces:**
- Consumes: Tasks 1, 2 and 5. Read board 3b first (the link in the header): the section is titled "Transition", its line reads "The ones the app may use. It decides where each one goes, from the script.", and the tiles are five in a row under Caption style.
- Produces:
  - `ChoiceTiles<T extends string>({ items, isOn, onPress, disabled })`: the grid and the tile `Button` that `CaptionStyleTiles` has today (`aria-pressed`, the primary border when on), with `items: Array<{ id: T; label: string; sample: ReactNode }>`. `CaptionStyleTiles` renders it; nothing about its look changes.
  - `TransitionTiles({ on, onToggle, disabled })`: `ChoiceTiles` over `TRANSITIONS`, each with a small sample on the dark of a clip, drawn from the board's gradients through the theme's colours (no hardcoded colour outside the sample's own gradient stops, which are the effect itself).
  - `FinishSettings` gains `transitions`, `onToggleTransition`; it renders a second `ChoiceGroup title="Transition"` with the board's line and `TransitionTiles`.
  - `CaptionView` gains `transitions: TransitionKind[]` (the reel's) and `changed` becomes: the finished reel's tiles differ from the reel's, or its style differs and the reel has a file or was made with `"none"`. Compared with `sameFinishSettings`'s set rule. (A clip with no voice has no captions in any style, but its tiles can change.)
  - `ClipFinishNote` gains `transitionsLine?: string | null`: when given, it is said in place of the kept `transitions` note.
  - Settings route: the body is `{ captionStyle, transitions }`, both required, `transitions` an array of `TRANSITIONS` with at most 5 entries; the error for a bad body is `"Unknown setting"`. `setReelFinishSettings` writes only when `sameFinishSettings` says the kept settings differ (rule 4). `withFinishSettings` returns the same array when they are the same.
  - `make-it-row.tsx`: `pickStyle` and a new `toggleTransition` both save the reel's whole settings with the one mutation. While another look is tried, the line under the clip is `transitionsNote` of `pickTransitions({ kept: preview.transitions, allowed: chosen tiles, words: preview.words })`; `FinishPreview` gets `transitions` and `allowed`.

- [ ] **Step 1:** Write the failing tests:
  - The five tiles render under Caption style with Flash, Light leak, Zoom and Dip to dark pressed and Whip not, for a reel whose settings have no `transitions` (Review Focus 1). Every tile is a `Button` with `aria-pressed`.
  - A press on Whip saves `{ captionStyle, transitions }` with `whip` added; a press on Flash saves it without `flash`; the last tile off saves `[]`.
  - `clipView`: tiles equal to what the reel was made with, in another order: `changed` false. A tile more: `changed` true, also for a finished clip with no voice and no file. A reel made before this part with the four defaults: `changed` false.
  - `ClipFinishNote` says the kept `transitions` note under a finished reel, and `transitionsLine` in its place when given. A `no-voice` note is said when the reel has a file.
  - The route: `{ captionStyle: "slam" }` alone is a 400; `transitions: ["wipe"]` is a 400; a good body is saved and returned.
  - `setReelFinishSettings` does not write when only the order of the tiles differs.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Build `ChoiceTiles`, move `CaptionStyleTiles` onto it, then the rest.
- [ ] **Step 4:** Run. Expected: PASS, and the existing caption-tile tests pass unchanged.
- [ ] **Step 5:** In the browser (`npm run dev`), on a reel with a finished clip: the section matches board 3b; a tile press shows "You changed the settings…" and Finish again; pressing the tile back removes it. Screenshot it for Cyril.
- [ ] **Step 6:** Commit.

### Task 7: Whole-branch checks and the record

- [ ] **Step 1:** `npx vitest run src/lib/reels src/components/template-reels "src/app/api/clients/[id]/reels" src/hooks/queries src/lib/db src/lib/media src/prompts`. Expected: all pass. `npx tsc --noEmit` and `npx eslint` on the changed files. Expected: clean. `git checkout -- src/lib/ai-models/__tests__/__snapshots__`.
- [ ] **Step 2:** Final review by a fresh reviewer, with the Review Focus list and the Global Constraints.
- [ ] **Step 3:** Add to the finish spec, under "Proven since", what the local renders showed (whip's edge, the flash in four styles, the file's length) and what they did not: no model was asked, so the first real ranking happens on staging; the worker draws without a graphics card, so how zoom and whip look and how long they take there is not known; only one script was tried. Set "Where this stands" in this plan to built.
- [ ] **Step 4:** Update the workflow page as the Global Constraints say, and republish it.
- [ ] **Step 5:** Tell Cyril: apply 0134, then the worker deploys, then the website. Then, on staging: finish one reel whose clip's cuts match its script, with the four default tiles; watch each cut; turn Whip on and Finish again; turn captions to None and Finish again; and note how long the "Making the finished reel" step takes against a reel with no transitions.

## Not in this part

- The end card (part 6) and the app's first pick of a caption style (part 7). The transition request asks only about transitions; part 7 adds the style and the end card to the same request.
- Working out which shots a cut sits between when the clip's cuts do not match the script: such a clip gets plain cuts.
- A play bar of the preview's own, so it does not move during a zoom or a whip.
- Changing part 4: the look keeps its own cuts.
- The cost breakdown per step (a to-do on the workflow page).
