# Finishing template reels, part 2: the check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A reel's captions are spelt as its script spells them, and a reel whose captions say something the script does not is stopped before its file is made, with two free ways out.

**Architecture:** Two pure functions sit between listening and rendering in `runReelFinish`: one gives each heard word the script's spelling, one checks the captions and answers with faults (stop) and notes (let through). A stopped finish keeps its heard words, so both ways out run the same task again and never pay to listen. "Captions off" is the first of the reel's finish settings, stored on the reel.

**Tech Stack:** TypeScript, Vitest, Supabase (migration 0131), Trigger.dev (the existing `template-reel-finish` task), TanStack Query.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` — "Captions" (names from the script), "The check", "Who decides what", §7.

## Global Constraints

- Listening is never paid for twice: every way out reuses the words kept on the finish (rule 12, D730).
- The clip as the video model made it stays watchable in every state.
- "The script" is the one the clip was made from: the `clip.shots[].line` kept in the clip version's `inputs_used` (written by `startReelClip`). Never the board as it reads now.
- A model decides nothing here. Spelling, and whether a reel passes, are code.
- Both ways out are free. Neither charges credits, neither makes a clip.
- Every state under the clip follows a mock on canvas `PQ99yagfc2yvXFiLa3uWnX`. The stopped state is not drawn yet: Task 6 draws it and Cyril approves it before Task 7 builds it.
- Never run SQL or apply a migration; Cyril applies 0131. Merging to `staging` needs Cyril's yes. Never deploy from the laptop.
- shadcn controls only; one look per concept; query → hook → component layers.

## What this part checks, and what it leaves

Checked now, in code, before the file is made:

| Found | Result | Words on the board |
| --- | --- | --- |
| A caption word that is not in the script | stops | `A caption says "<word>", which is not in the script.` (at most 3 shown, then `and N more`) |
| A caption still on screen after the clip ends | stops | `A caption runs past the end of the clip.` |
| A caption on screen for under 0.35 s | let through, noted | `One caption is on screen too briefly to read.` / `N captions are …` |

Already checked on the file (part 1), and still a failed finish, not a stop: no sound, wrong shape, wrong length.

Left to the part that creates the risk, and said so in D732:
- A word wider than the frame at its smallest size, and a caption outside the safe area → part 3 (styles change the sizes; the plain style at 55% fits a 45-letter word).
- Text that can't be read against the footage → part 3 (the plain style has a dark edge on every letter).
- A caption over a face or the label; a shot with no clear place → part 4 (placement).

## Review Focus

- The model says a word the script does not have ("um", an ad-lib): the reel stops, the word is named, and Keep it anyway makes the file with that word in it.
- The model skips a line of the script: nothing stops (only heard words are checked).
- A name heard wrong ("Purple" for "Purplle") between two words that match: it takes the script's spelling and nothing stops.
- A number heard as digits ("12") where the script has a word ("twelve"), in a gap of equal length: it takes the script's spelling.
- A clip record with no shots (an older clip): spelling is skipped, the check does not run, and the reel is finished as in part 1.
- Two people press a way out at once: one run starts, the other is refused as busy.
- Captions off, then on again: the finish runs again and may stop again; nothing is listened to again.

---

### Task 1: The table can hold a stopped finish and a reel's settings

**Files:**
- Create: `supabase/migrations/0131_reel_finish_check.sql`, `src/lib/reels/__tests__/migration-0131.test.ts`
- Modify: `docs/database-schema.md`, `docs/auth-production-migration.md`, the ADR log (append D732), `src/lib/db/types.ts`

**Interfaces:**
- Produces, on `reel_clip_finishes`: status check becomes `working | done | failed | stopped`; `faults jsonb not null default '[]'`; `notes jsonb not null default '[]'`; `kept boolean not null default false`; `as_made text check (as_made in ('no-voice', 'captions-off'))`, backfilled `'no-voice'` where `status = 'done' and output is null`.
- Produces, on `template_reels`: `finish_settings jsonb not null default '{}'` (this part reads only `{ "captions": "off" }`; part 3 adds the style to the same column).
- `ReelFinishRow` and `ReelFinishListRow` gain `faults`, `notes`, `kept`, `as_made`.

- [ ] **Step 1:** Load the `database-schema` skill. Write the migration text test (each column, the new check, the backfill, idempotent forms, `notify pgrst`). Run: FAIL.
- [ ] **Step 2:** Write the migration (drop and re-add the status check by name inside a guarded block). Run: PASS.
- [ ] **Step 3:** Update the schema map, the migration guide (apply, verify, rollback) and append D732: the check's two kinds of result, what this part checks and leaves, where settings live, why a stop keeps the words. Run `npx vitest run src/lib/db/schema-map.test.ts`: PASS.
- [ ] **Step 4:** Commit `feat(db): 0131 — a finish the check stopped, and a reel's finish settings`.

### Task 2: A heard word takes the script's spelling

**Files:**
- Create: `src/lib/reels/finish/spell.ts`, `src/lib/reels/finish/__tests__/spell.test.ts`

**Interfaces:**
- Produces: `spellFromScript(words: HeardWord[], lines: string[]): { words: HeardWord[]; strangers: number[] }`. `words` has the same length and times as the input. `strangers` are the indexes of words that match nothing in the script.

The rule, fixed here because the tests do not determine it:
1. A word's key is its lower-case letters and digits only (`"Purplle,"` → `purplle`). The script's words are every line split on spaces, in shot order.
2. Anchors: the longest common run of keys in order (the classic longest-common-subsequence table; a reel has under 200 words).
3. An anchored heard word takes the script word's spelling, with the script's capitals and without its closing punctuation (`.,!?;:"”`).
4. Between two anchors (or an end), when the heard gap and the script gap hold the same number of words, they are paired in order and each heard word takes the script's spelling.
5. Any other heard word keeps its heard spelling, and is a stranger unless its key appears anywhere in the script.

- [ ] **Step 1: Failing tests:** the Review Focus cases 3 and 4; an exact match keeps times and takes capitals (`"dermdoc"` → `"DermDoc"`); an ad-lib between anchors with unequal gaps is a stranger; a word the script has elsewhere is not a stranger; empty `lines` → input returned, no strangers; closing punctuation dropped, an apostrophe kept (`"that's"`). Run: FAIL.
- [ ] **Step 2:** Implement. Run: PASS.
- [ ] **Step 3:** Commit `feat(reels): captions take the script's spelling`.

### Task 3: The check

**Files:**
- Create: `src/lib/reels/finish/check.ts`, `src/lib/reels/finish/__tests__/check.test.ts`
- Modify: `src/lib/reels/constants.ts`, `src/lib/reels/schema.ts`

**Interfaces:**
- Consumes: `buildLines` from `public/reel-finish/captions.mjs` (the same lines the page draws).
- Produces: `FinishFault = { key: "not-in-script" | "past-the-end"; text: string }`, `FinishNote = { key: "too-brief"; text: string }` in `schema.ts`; `TOO_BRIEF_SECONDS = 0.35`, `PAST_END_SECONDS = 0.05` and the sentences of the table above in `constants.ts`.
- `checkCaptions(args: { words: HeardWord[]; strangers: number[]; clipSeconds: number }): { faults: FinishFault[]; notes: FinishNote[] }`.

- [ ] **Step 1: Failing tests:** one stranger → one fault naming the word; five strangers → three named and "and 2 more"; a line ending 0.2 s after the clip → `past-the-end`; one 0.2 s line → one note, singular; two → plural; clean words → both empty. Run: FAIL.
- [ ] **Step 2:** Implement. Run: PASS. Commit `feat(reels): the check on a reel's captions`.

### Task 4: The finish stops, keeps and leaves captions off

**Files:**
- Modify: `src/lib/reels/finish/run.ts`, `deps.ts`, `src/lib/db/reel-finishes.ts`, `src/lib/db/reels.ts`, their tests

**Interfaces:**
- `FinishDeps` gains `getScript(versionId): Promise<string[]>` (the clip record's lines, `[]` when none), `getSettings(reelId): Promise<{ captionsOff: boolean }>`, `stop(versionId, token, faults, notes): Promise<void>`; `complete` gains a fourth argument `{ asMade: "no-voice" | "captions-off" | null; notes: FinishNote[] }`.
- `runReelFinish` returns `"done" | "no-voice" | "captions-off" | "stopped" | "replaced"`.
- `reel-finishes.ts`: `stopFinish`, and `claimFinish` gains `opts?: { kept?: boolean }` and also takes over a `stopped` row. A claim resets `faults`, `notes`, `as_made`; `kept` is set from `opts`, else false.

Order inside the run, after the words are known:
1. No words → `no-voice`, as today.
2. Captions off → complete with no file, `asMade: "captions-off"`. Nothing is checked, nothing is rendered.
3. Spell from the script, check. Faults and not `kept` → `stop` and return `"stopped"`. No render.
4. Otherwise render the spelt words, as today; `complete` carries the notes, and the faults stay on the row when `kept`.

- [ ] **Step 1: Failing tests** in `run.test.ts`: each of the four branches; a stop calls neither `listen` (words on the row) nor `render`; a kept run renders with the stranger's heard spelling; captions off never calls `getScript`. In `reel-finishes.test.ts`: a claim takes a stopped row; a claim with `kept` writes it. Run: FAIL.
- [ ] **Step 2:** Implement. `getScript` reads `node_versions.inputs_used` for the one version, selecting that column only. Run `npx vitest run src/lib/reels/finish src/lib/db`: PASS.
- [ ] **Step 3:** Commit `feat(reels): a finish the check stops, keeps, or leaves without captions`.

### Task 5: The ways out, and what the board reads

**Files:**
- Modify: `src/lib/reels/finish/start.ts`, `src/app/api/clients/[id]/reels/[reelId]/finish/route.ts`, `src/lib/reels/finish/rows.ts`, `src/lib/reels/rules.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/schema.ts`, `src/services/reels.service.ts`, `src/hooks/queries/reels.ts`, their tests

**Interfaces:**
- The route takes `{ action: "retry" | "keep" | "captions-off" | "captions-on" }` (zod; a body with none is `retry`, so the deployed board keeps working).
- `startFinishOfNewest(args, action)`: `retry` only from failed; `keep` only from stopped (claims with `kept`); `captions-off` from stopped or done (writes the reel's setting, then claims); `captions-on` only while the setting is off (clears it, then claims). Each refuses with one plain line (409) otherwise.
- `FinishStatus` gains `"stopped"`. `ClipFinish` gains `faults: FinishFault[]`, `notes: FinishNote[]`, `kept: boolean`, `captionsOff: boolean`; `noVoice` now comes from `as_made`.
- `reelGroup`: stopped → `needs_you`. `reelRowLabel`: stopped → "Needs a fix" (the list board draws no other words). `isReelFinishing` and `reelsPollMs` unchanged: a stop is not live.
- `reelsService.finishAction(clientId, reelId, action)` replaces `retryFinish`; `useFinishAction(clientId, batchId)` replaces `useRetryFinish`, invalidating on settle.

- [ ] **Step 1: Failing tests:** `start.test.ts` (each action from each status; the setting written before the claim; two presses → one start); `route.test.ts` (an unknown action → 400; no raw error); `rows.test.ts`; `rules.test.ts`; `row-label.test.ts`. Run: FAIL.
- [ ] **Step 2:** Implement. Run the reel, db, hook and route tests and `npx tsc --noEmit`: PASS.
- [ ] **Step 3:** Commit `feat(reels): keep a stopped reel, or turn its captions off`.

### Task 6: Draw the stopped state, and get it approved

**Files:** the canvas `PQ99yagfc2yvXFiLa3uWnX` only (a new board beside "3 Rough boards, 4 Make it"). No app code.

- [ ] **Step 1:** Read the canvas type's `SKILL.md` and the Make it board. Draw the Clip box in four states with the design system's real controls: stopped (the faults, "Turn captions off", "Keep it anyway"); kept (the finished reel, the faults still showing); captions off (the clip as made, "Captions are off for this reel.", "Turn captions on"); let through with a note.
- [ ] **Step 2: Stop.** Show Cyril the board's link. Build Task 7 only from what he approves.

### Task 7: The board shows the check

**Files:**
- Modify: `src/components/template-reels/make/clip-finish-note.tsx`, `make-it-row.tsx`, their tests
- Create (if the note passes ~200 lines): `src/components/template-reels/make/finish-faults.tsx`

- [ ] **Step 1: Failing tests** (static markup, as the existing ones): each state of Task 6's approved board; both buttons only for the newest clip; an older stopped version shows nothing; the buttons are `GatedButton` with `mayGenerate`; the mutation's error shows where the buttons are. Run: FAIL.
- [ ] **Step 2:** Build it from the approved mock. Run `npx vitest run src/components/template-reels`, `npx tsc --noEmit`, lint on the touched files: PASS.
- [ ] **Step 3:** Commit `feat(reels): the board says why a reel was stopped, and offers the ways out`.

### Task 8: Review, then staging

- [ ] **Step 1:** Whole suite, `tsc`, lint; the whole-branch review on the most capable model; fix what it finds.
- [ ] **Step 2: Stop and ask Cyril** to apply 0131 and to say yes to merging into `staging` and pushing.
- [ ] **Step 3:** On staging, with a voice reel: a clean clip finishes with the script's spelling of the product's name; a clip with an ad-lib stops and names the word; Keep it anyway makes the file; Turn captions off leaves the clip as made; Turn captions on finishes it again. Count how many of the first five real clips the check stops, and tell Cyril: if most stop on small ad-libs, the "not in the script" rule is too strict as written and is his to loosen.
- [ ] **Step 4:** Record what was seen in the spec's "Proven since" and in D732. Stop: part 3's plan comes next.

---

## Changed on 2026-12-30, after tasks 1 to 5 were built

Cyril, on seeing the mock of the stopped state: "i dont want a sep screen for 3c it should be done internally say what was found and ask for approval to change it", and, asked what the change is: "take the words out of the captions". What that replaced above:

- **Nothing stops.** There is no `stopped` status. The reel is finished by itself with the captions as heard and stays under Done.
- **What is found** is one thing: caption words that are not in the script. It is said under the clip, in the Clip box that is already there, with one button: "Take them out of the captions".
- **The press** (`action: "trim"`) makes the finished file again without those words. Free, no listening, the clip is not made again. The finish is marked `trimmed`; the heard words stay whole. The reel then says which words were taken out.
- **Gone from this part:** "Keep it anyway", captions off and on, `template_reels.finish_settings`, `as_made`, the "past the end" fault (a word timed after the clip's end is simply never drawn). Captions off returns in part 3 as the "None" style on board 3b.
- **Migration 0131** is now three columns on `reel_clip_finishes`: `faults`, `notes`, `trimmed`.
- **Task 6** is void: board 3c was taken off the canvas. The state was agreed in words.
- **Staging checks (task 8, step 3)** become: a clean clip finishes with the script's spelling of the product's name; a clip with an ad-lib is finished, names the word under the clip, and "Take them out of the captions" makes the reel again without it.

D732 in the ADR log records the decision as it now stands.

## After the review (2026-12-30)

A fresh reviewer read the whole branch. Fixed, each with a test that failed first:

- **Spelling (`spell.ts`).** A word is respelt only when it is plausibly the same word; a word is a stranger only when the script has it in no form (hyphens, joined numbers, number words, contractions, currency signs); letters of every alphabet keep their marks. Tests: the three "review of D732" groups in `spell.test.ts`.
- **A finished reel stays finished.** A claim on a done finish keeps its file and what was found; `failFinishIfLive` puts such a row back to done instead of failing it. Tests in `reel-finishes.test.ts`.
- **The deploy note** for 0131 now says what really breaks without it and the order: 0131, worker, website.
- **The spec** carries a dated note at "The check" pointing to D732.

Left as they are (minor): a trim's first poll says it is listening; an error from one button can show above the other until the next press; `trimmed` is read by the lists but not used; a quote mark that opens a caption is dropped; the earlier finished file stays in storage after a trim; a malformed request body is treated as Try again.
