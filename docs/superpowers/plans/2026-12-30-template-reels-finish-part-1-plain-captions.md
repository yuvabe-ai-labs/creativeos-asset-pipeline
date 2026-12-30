# Reel finish, part 1: plain captions and the plumbing — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a reel's upright clip is made, the app listens to it, lays plain captions over it on the background worker, saves the finished file beside the clip, and plays it on the reel's board.

**Architecture:** One web page (`public/reel-finish/`) holds the clip with captions over it; its line-breaking and fitting rules are plain JavaScript modules that the page, the worker's browser and the tests all load from the same files. A new background task downloads the clip, asks the app's existing speech service for the words, has HyperFrames record the page with Chrome, checks the file, and uploads it. Each clip version has one row in a new table that holds the finish's state, its step lines, the heard words and the finished file's address; the board and the Reels list read that row with the reel, in the queries they already make.

**Tech Stack:** Trigger.dev 4.9.10 (`puppeteer()` build extension, `additionalPackages`), HyperFrames 0.9.65 (installed in the worker image only), GSAP 3.15.0 (vendored into the page), ElevenLabs speech-to-text (`src/lib/transcribe/elevenlabs.ts`), ffprobe, Supabase, TanStack Query, vitest.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (D723 to D729). Proof this builds on: `C:\tmp\hyperframes-spike\worker\RESULTS.md` and `LEDGER.md`. Screen: board [3b](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bCaptions).

## What part 1 is, and is not

In: finishing starts by itself for an upright clip; listening; plain captions (one fixed look, words as heard); the render on the worker; the file check (sound, shape, length); saving; the board plays the finished reel with a link to the clip as it was made; the two step lines; a finish that fails is tried once more by itself, then shows "could not be finished" with Try again; the Reels list keeps a reel under Working while it is finished.

Not in, each in a later part: fixing names from the script, the check on captions and its ways out (2); the four styles, stressed words, the settings on the board, the preview, Finish again, finishing an older reel when it is opened (3); placing clear of faces and products (4); transitions (5); the end card (6); the first pick (7).

Until part 2 lands a misheard brand name can reach the screen. Part 1 goes to staging only.

## Global Constraints

- **Worktree:** `.claude/worktrees/reel-finish`, branch `docs/reel-finish`. No second worktree.
- **HyperFrames is never added to `package.json`.** It is installed into the worker image with `additionalPackages({ packages: ["hyperframes@0.9.65"] })`. To run it on the laptop use `npx --yes hyperframes@0.9.65` from the scratchpad, never from the repo root.
- **Before any file under `trigger/` or `trigger.config.ts` is written, load the `trigger-authoring-chat-agent` skill** (CLAUDE.md). Every `@/lib` import inside a task is dynamic (see `trigger/editor-render.ts`).
- **Before the migration, load the `database-schema` skill.** Never run SQL or apply a migration; Cyril applies 0130.
- **Secrets:** never print a key, never read the values in `.env` files.
- **The clip is never changed or replaced.** The finished file is a second file; `node_versions.output` is not touched.
- **Finishing is not charged** (D723): no credits are reserved or settled, and no `generations` row is written.
- **A paid request is never made twice** (performance rule 12): the heard words are saved before the render starts, and a second attempt reads them back.
- **Only an upright (9:16) clip is finished.** Only a reel's newest clip is finished.
- **Screen words:** the on-screen person is "avatar"; no spec jargon. Controls are shadcn primitives from `src/components/ui/`.
- **Nothing per item** (performance rule 1): the board and the list read finishes in the reads they already make, one query for all reels.
- **Frame and safe area** (spec §7): 1080 × 1920; captions stay 220 px from the top, 420 from the bottom, 60 from each side.
- **Motion in the page:** easing `cubic-bezier(0.22,1,0.36,1)` only.
- **Windows:** run vitest from `/c/Users/...` (upper-case drive path), not `c:\`.

## Decisions this plan makes (recorded as D730 in Task 2)

1. **A finish is a row of a new table, `reel_clip_finishes`, one per clip version.** It has its own life (working, done, failed, tried again, later stopped and finished again) and holds what is worked out once per clip (the words now; cuts and boxes later). `node_versions` is the canvas's shared table and takes none of this. Rejected: columns on `node_versions`; a `background_jobs` row (its state would have to be joined to a version on every list read, and it is swept after a time).
2. **The page lives in `public/reel-finish/` as plain `.mjs` modules with no build step.** The worker copies the folder into its image; part 3's preview can load the same files from the app. Vitest imports the same modules. Rejected: an inline script as the proof had (cannot be tested), a bundling step (a generated file that can drift).
3. **GSAP is vendored** (`public/reel-finish/vendor/gsap.min.js`, 3.15.0), so a render never depends on a CDN.
4. **The speech service is the app's own, ElevenLabs,** called directly through `transcribeUrl`. Its cost is logged on the run and charged to nobody.
5. **Plain captions are Highlight's lines without its moving box:** Gilroy SemiBold, white, a soft dark shadow, centred at the bottom of the safe area, at most 3 words or 18 characters a line.
6. **A wrong file is a failed finish:** no sound, not 1080 × 1920, or more than 0.15 s off the clip's own measured length.
7. **Finishing does not run on a laptop's `trigger dev`** (no HyperFrames, no Chrome): the task fails with a plain log line. It runs on the deployed staging worker.

## Review Focus

- **The clip has no voice.** Expected: no render, the finish is done with no file, the board says "This clip has no voice, so there are no captions.", the reel is Done. Pinned in Task 6.
- **The speech service answered with an error.** Expected: never asked again by the automatic second attempt; the finish fails with its plain line. Pinned in Task 6.
- **Make it again is pressed while the older clip is still being finished.** Expected: the older finish ends quietly and never moves the reel; the new clip is the one finished. Pinned in Tasks 7 and 9.
- **The finish row is missing or its read fails** (a wide clip, a reel made before this, migration not applied yet). Expected: the board and list behave exactly as slice 4 does today; a failed read is never read as "failed finish". Pinned in Task 8.
- **A long word** ("niacinamide,") at full size is wider than the safe width. Expected: that line is made smaller, never below 55%. Pinned in Task 3 (the sum) and looked at in Task 4.

---

### Task 1: The worker image can render

**Files:**
- Modify: `trigger.config.ts`
- Create: `src/lib/reels/finish/__tests__/worker-config.test.ts`

**Interfaces:**
- Produces: a worker image with Chrome (`PUPPETEER_EXECUTABLE_PATH`), ffmpeg (`FFMPEG_PATH`), `hyperframes@0.9.65` in its `node_modules`, and the folders `public/reel-finish/` and `src/fonts/gilroy/` at the same paths under `process.cwd()`.

- [ ] **Step 1: Write the failing test.** It reads `trigger.config.ts` as text and `package.json` as JSON.

```ts
it("installs HyperFrames in the image, pinned", () => expect(config).toContain('additionalPackages({ packages: ["hyperframes@0.9.65"] })'));
it("installs Chrome", () => expect(config).toContain("puppeteer()"));
it("copies the page and its fonts", () => { expect(config).toContain("./public/reel-finish/**"); expect(config).toContain("./src/fonts/gilroy/**"); });
it("keeps HyperFrames out of the app", () => expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("hyperframes"));
```

- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish/__tests__/worker-config.test.ts`. Expected: 3 fail, the last passes.
- [ ] **Step 3: Change `trigger.config.ts`.** Import `additionalPackages` from `@trigger.dev/build/extensions/core` and `puppeteer` from `@trigger.dev/build/extensions/puppeteer`. Extensions become `[ffmpeg(), puppeteer(), additionalPackages({ packages: ["hyperframes@0.9.65"] }), additionalFiles({ files: ["./src/fonts/captions/**", "./src/fonts/gilroy/**", "./public/reel-finish/**"] })]`. Add a comment: D723, why HyperFrames is not an app dependency (it bumps three app packages), and that no `runtime` is set because the default build is node-24.
- [ ] **Step 4:** Run the test. Expected: PASS, 4 tests.
- [ ] **Step 5: Commit.** `git commit -m "build(reels): Chrome and HyperFrames in the worker image"`

### Task 2: The table, migration 0130

**Files:**
- Create: `supabase/migrations/0130_reel_clip_finishes.sql`
- Create: `src/lib/reels/__tests__/migration-0130.test.ts`
- Modify: `docs/database-schema.md`, `docs/auth-production-migration.md`, `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7, add D730)

**Interfaces:**
- Produces: table `reel_clip_finishes`:

| column | type | notes |
| --- | --- | --- |
| `id` | uuid pk | `default gen_random_uuid()` |
| `org_id` | uuid not null | references `organizations(id)` |
| `reel_id` | uuid not null | references `template_reels(id) on delete cascade` |
| `version_id` | uuid not null unique | references `node_versions(id) on delete cascade` |
| `status` | text not null | check in (`'working'`, `'done'`, `'failed'`), default `'working'` |
| `steps` | jsonb not null | default `'[]'`; a list of `{ key, result }` |
| `words` | jsonb | null until listened; `[]` means no voice |
| `output` | text | the finished file's address; null when nothing was laid over |
| `error` | text | the plain line for a person |
| `run_token` | uuid not null | the run that owns the row; a newer start replaces it |
| `created_at`, `updated_at` | timestamptz not null | `default now()` |

Index `reel_clip_finishes_reel_idx on (reel_id)`. Row level security enabled, no policies (the server reads it with the service role).

- [ ] **Step 1: Write the failing migration text test,** modelled on `src/lib/reels/__tests__/migration-0128.test.ts`: the file exists; it contains `create table if not exists reel_clip_finishes`, `version_id uuid not null unique references node_versions(id) on delete cascade`, the three-value status check, `enable row level security`, the reel index, and ends with `notify pgrst, 'reload schema';`. It contains no `create policy`.
- [ ] **Step 2:** Run it. Expected: FAIL, no such file.
- [ ] **Step 3: Write the migration,** idempotent, with a header comment saying what a finish is and why it is a table of its own (decision 1 above).
- [ ] **Step 4:** Run the test, and `npx vitest run src/lib/db/schema-map.test.ts` after adding the table's heading to `docs/database-schema.md` (bump "up to 0130"). Expected: both PASS.
- [ ] **Step 5: Write the docs.** `docs/auth-production-migration.md`: 0130's section (apply order, a verify query that counts the table's columns, rollback `drop table reel_clip_finishes`). ADR log §7: **D730 — How a reel's finish is stored and made**, in the log's form (Decision / Why / Rejected / Refines D723 / Originated → this plan), carrying the seven decisions above.
- [ ] **Step 6: Commit.** `git commit -m "feat(reels): migration 0130, a clip's finish (D730)"`

### Task 3: The caption rules

**Files:**
- Create: `public/reel-finish/captions.mjs`
- Create: `src/lib/reels/finish/__tests__/captions.test.ts`

**Interfaces:**
- Produces, exported from `captions.mjs` (plain JavaScript with JSDoc types, no imports):
  - `LINE_LIMITS = { maxWords: 3, maxChars: 18 }`, `PAUSE = 0.28`, `HOLD = 0.45`, `FLOOR = 0.55`, `SAFE = { top: 220, bottom: 420, side: 60, width: 960 }`
  - `buildLines(words, clipSeconds) → Array<{ from: number, to: number, start: number, end: number }>`: `words` is `Array<{ text, start, end }>`; `from` and `to` are word indexes, both included.
  - `fitScale({ widestWord, rows, lineWidth }) → number`: the size to draw a line at, 1 when it fits.

Rules, from the test's template (read there, not copied unread): a line ends at a word ending in `.`, `!` or `?`, at a pause longer than 0.28 s before the next word, when it holds 3 words or 18 characters (each word counts its length plus 1), and at the last word. A line starts at its first word's start and ends at the smallest of: its last word's end + 0.45, the next line's start − 0.02, the clip's end − 0.02. `fitScale`: if `widestWord` is over 960, scale by `960 / widestWord`; if the line still takes more than two rows at that scale, scale so that `lineWidth × scale ≤ 2 × 960`; never below 0.55.

- [ ] **Step 1: Write the failing tests.**

```ts
const w = (text: string, start: number, end: number) => ({ text, start, end });
it("ends a line at a sentence end", () => {
  expect(buildLines([w("with", 2.08, 2.32), w("this.", 2.32, 2.8), w("Dealing", 2.8, 3.2)], 20).map((l) => [l.from, l.to])).toEqual([[0, 1], [2, 2]]);
});
it("ends a line at a pause longer than 0.28 s", () => {
  expect(buildLines([w("skin", 17.1, 17.5), w("find", 18.16, 18.6)], 20)).toHaveLength(2);
});
it("ends a line at three words", () => {
  expect(buildLines([w("a", 0, 0.1), w("b", 0.1, 0.2), w("c", 0.2, 0.3), w("d", 0.3, 0.4)], 20).map((l) => [l.from, l.to])).toEqual([[0, 2], [3, 3]]);
});
it("ends a line at 18 characters", () => {
  expect(buildLines([w("pigmentation", 0, 0.5), w("niacinamide", 0.5, 1)], 20)).toHaveLength(2);
});
it("a line stays 0.45 s after its last word", () => expect(buildLines([w("Hi.", 1, 1.4)], 20)[0].end).toBeCloseTo(1.85));
it("a line gives way to the next one", () => expect(buildLines([w("Hi.", 1, 1.4), w("Yes.", 1.5, 1.9)], 20)[0].end).toBeCloseTo(1.48));
it("no line outlasts the clip", () => expect(buildLines([w("Purplle.", 19.12, 19.92)], 20)[0].end).toBeCloseTo(19.98));
it("no words, no lines", () => expect(buildLines([], 20)).toEqual([]));
it("a line that fits is not changed", () => expect(fitScale({ widestWord: 400, rows: 1, lineWidth: 700 })).toBe(1));
it("a word too wide is made to fit", () => expect(fitScale({ widestWord: 1200, rows: 1, lineWidth: 1200 })).toBeCloseTo(0.8));
it("three rows become two", () => expect(fitScale({ widestWord: 500, rows: 3, lineWidth: 2400 })).toBeCloseTo(0.8));
it("never below 55%", () => expect(fitScale({ widestWord: 3000, rows: 1, lineWidth: 3000 })).toBe(0.55));
```

- [ ] **Step 2:** Run `npx vitest run src/lib/reels/finish/__tests__/captions.test.ts`. Expected: FAIL, the module is missing. (If vitest will not import a `.mjs` from `public/`, add `allowJs` handling for that one path in the vitest config and note it in the commit.)
- [ ] **Step 3: Write `captions.mjs`** to the rules above.
- [ ] **Step 4:** Run the tests. Expected: PASS, 12 tests.
- [ ] **Step 5: Commit.** `git commit -m "feat(reels): where a caption line breaks and how small it may go"`

### Task 4: The page, rendered on the laptop

**Files:**
- Create: `public/reel-finish/index.template.html`, `public/reel-finish/page.mjs`, `public/reel-finish/hyperframes.json`
- Create: `public/reel-finish/vendor/gsap.min.js`, `public/reel-finish/vendor/GSAP-LICENSE.txt`
- Create: `src/lib/reels/finish/page.ts`, `src/lib/reels/finish/__tests__/page.test.ts`
- Create: `scripts/reel-finish-local.mjs`

**Interfaces:**
- Consumes: `buildLines`, `fitScale`, `SAFE` from Task 3.
- Produces:
  - The page. Composition variables: `words` (a JSON string of `Array<{ text, start, end }>`). `index.template.html` carries the token `__SECONDS__` wherever a duration is written (HyperFrames reads durations from the markup, before any script runs) and expects, beside it at render time, `assets/reel.mp4` and `assets/fonts/Gilroy-SemiBold.ttf`.
  - `pageHtml(template: string, seconds: number): string` in `page.ts`: replaces every `__SECONDS__` with the seconds to 3 decimals; throws if the template has none.
  - `renderVars(words: HeardWord[]): { words: string }` in `page.ts`.

- [ ] **Step 1: Write the failing tests** in `page.test.ts`: `pageHtml("<v data-duration=\"__SECONDS__\"> __SECONDS__", 20.0123)` equals `"<v data-duration=\"20.012\"> 20.012"`; a template with no token throws; `renderVars([{ text: "Hi", start: 0, end: 0.3 }])` equals `{ words: '[{"text":"Hi","start":0,"end":0.3}]' }`.
- [ ] **Step 2:** Run them. Expected: FAIL. Then write `page.ts`. Run again. Expected: PASS, 3 tests.
- [ ] **Step 3: Vendor GSAP.** In the scratchpad: `npm pack gsap@3.15.0`, unpack, copy `dist/gsap.min.js` and the licence text. Do not add `gsap` to `package.json`.
- [ ] **Step 4: Write the page.** Read `C:\tmp\hyperframes-spike\worker\reel\index.html` first as the guide for how a HyperFrames composition is shaped (root with `data-composition-id="main"`, the `<video>` with `data-has-audio`, the `data-start` / `data-duration` / `data-track-index` attributes, the paused GSAP timeline registered at `window.__timelines["main"]`, variables from `window.__hyperframes.getVariables()`). The new page has only: the clip filling the frame (`object-fit: cover`), and one captions layer. `page.mjs` is loaded with `<script type="module">`; it builds one element per line from `buildLines`, shows and hides each on the timeline (a 0.12 s fade in, 0.1 s out), and after `document.fonts.ready` measures every line and applies `fitScale`. Look: Gilroy SemiBold 64 px, white, `text-shadow: 0 2px 6px rgba(11,15,25,.65), 0 0 2px rgba(11,15,25,.9)`, centred, bottom edge 420 px from the bottom, max width 960 px. No scrim, no hook title, no effects layers.
- [ ] **Step 5: Write `scripts/reel-finish-local.mjs`.** Usage: `node scripts/reel-finish-local.mjs <clip.mp4> <words.json> <out.mp4>`. It builds a folder in the OS temp directory (the page folder, the Gilroy font, the clip, `index.html` from the template with the clip's ffprobe length, `vars.json`), then runs `npx --yes hyperframes@0.9.65 render . -c index.html --variables-file vars.json -o <out> --fps 24 --quality draft --quiet` there, and prints the output's size, length and whether it has sound.
- [ ] **Step 6: Render the proof's clip.** Convert `C:\tmp\hyperframes-spike\worker\reel\assets\transcript.json` to the words shape (drop `id`), then run the script on `assets/reel.mp4`, writing to the scratchpad.
  Expected: an upright 1080 × 1920 file of about 20 s with sound. **If the module script does not run under HyperFrames (no captions in the file), stop and bring it to Cyril:** decision 2 would have to change, and that is not the builder's call.
- [ ] **Step 7: Look at it.** Pull six frames (the proof's `frameSheet` in `C:\tmp\hyperframes-spike\worker\src\render.mjs` shows how) and check by eye: captions in Gilroy, inside the safe area, readable on the brightest frame, "niacinamide," fits, nothing on screen after the last word's hold. Show Cyril the frame sheet.
- [ ] **Step 8: Commit.** `git commit -m "feat(reels): the finish page, plain captions over the clip"`

### Task 5: The finish's types, words and database functions

**Files:**
- Modify: `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/db/types.ts`
- Create: `src/lib/db/reel-finishes.ts`, `src/lib/db/reel-finishes.test.ts`
- Create: `src/lib/reels/finish/rows.ts`, `src/lib/reels/finish/__tests__/rows.test.ts`

**Interfaces:**
- Produces, in `schema.ts`:
  - `HeardWord = { text: string; start: number; end: number }`
  - `FinishStatus = "working" | "done" | "failed"`
  - `FinishStepKey = "listen" | "render"`
  - `FinishStep = { key: FinishStepKey; result: string | null }` (`result` null while that step runs)
  - `ClipFinish = { status: FinishStatus; url: string | null; steps: FinishStep[]; error: string | null; noVoice: boolean }`
  - `ReelClip` gains `finish: ClipFinish | null`; `ReelRow` gains `finish: FinishStatus | null` (its newest clip's).
- Produces, in `constants.ts`:
  - `REEL_FINISH_TASK = "template-reel-finish"`
  - `FINISH_STEP_LABEL: Record<FinishStepKey, { now: string; done: string }>` = listen: "Listening to the clip…" / "Listened to the clip"; render: "Making the finished reel…" / "Finished reel made"
  - `FINISH_FAILED = "This reel could not be finished. Try again."`
  - `FINISH_NO_VOICE = "This clip has no voice, so there are no captions."`
  - `FINISH_WIDE = "Captions and an end card are for upright clips for now."`
  - `FINISH_STUCK_MS = 35 * 60 * 1000` (two attempts of the task's 15 minutes, and a margin)
  - `FINISH_BUSY = "This reel is still being finished."`
- Produces, in `db/types.ts`: `ReelFinishRow = { id, org_id, reel_id, version_id, status, steps, words, output, error, run_token, created_at, updated_at }`.
- Produces, in `db/reel-finishes.ts` (service role, columns named, never `*`):
  - `claimFinish(args: { orgId: string; reelId: string; versionId: string }): Promise<string | null>`: inserts a working row and returns its new `run_token`; if the version already has a row, takes it over only when it is failed or stuck (`updated_at` older than `FINISH_STUCK_MS`), setting status working, steps `[]`, error null, a new token, and keeping `words`. Returns null when a live run holds it.
  - `getFinishForRun(versionId: string, token: string): Promise<ReelFinishRow | null>` (null when the token is no longer the row's).
  - `saveFinishWords(versionId, token, words: HeardWord[]): Promise<void>`
  - `setFinishSteps(versionId, token, steps: FinishStep[]): Promise<void>`
  - `completeFinish(versionId, token, output: string | null): Promise<void>`
  - `failFinishIfLive(versionId, token, error: string): Promise<void>`
  - `listReelFinishes(reelIds: string[]): Promise<ReelFinishRow[]>`: one query, `.in("reel_id", reelIds)`; an empty list asks nothing.
  Every write is filtered by `run_token`, so a run that was replaced writes nothing.
- Produces, in `finish/rows.ts`:
  - `toClipFinish(row: ReelFinishRow | undefined, now: number): ClipFinish | null`: a working row older than `FINISH_STUCK_MS` reads as failed with `FINISH_FAILED`; `noVoice` is `status === "done" && output === null`; steps read loosely (a wrong shape becomes `[]`).

- [ ] **Step 1: Write the failing tests.** `rows.test.ts`: no row → null; a done row with an address → `{ status: "done", url, noVoice: false }`; a done row without → `noVoice: true`; a working row 36 minutes old → failed with `FINISH_FAILED`; steps that are not a list → `[]`. `reel-finishes.test.ts`, with the Supabase client mocked as `src/lib/db/reels.test.ts` does: `listReelFinishes([])` makes no query; `claimFinish` on a fresh version returns a token; on a version with a live row returns null; `completeFinish` filters on `version_id` and `run_token`.
- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3: Write the types, constants and the two modules.**
- [ ] **Step 4:** Run both test files and `npx tsc --noEmit`. Expected: PASS; tsc reports only the two places that build a `ReelClip` or a `ReelRow` without `finish` (fixed in Task 8). If it reports more, list them in the commit message.
- [ ] **Step 5: Commit.** `git commit -m "feat(reels): a clip's finish, its types and its row"`

### Task 6: The finish itself

**Files:**
- Create: `src/lib/reels/finish/render.ts`, `src/lib/reels/finish/__tests__/render.test.ts`
- Create: `src/lib/reels/finish/run.ts`, `src/lib/reels/finish/__tests__/run.test.ts`
- Modify: `src/lib/storage/paths.ts`, `src/lib/storage/index.ts`

**Interfaces:**
- Consumes: Task 4's `pageHtml`, `renderVars`; Task 5's database functions and types; `transcribeUrl` and `TranscribeError` from `src/lib/transcribe/elevenlabs.ts`.
- Produces, in `render.ts` (ported from the proof's `src/render.mjs`, read first; types added):
  - `renderArgs(out: string): string[]` → `["render", ".", "-c", "index.html", "--variables-file", "vars.json", "-o", out, "--fps", "24", "--quality", "draft", "--quiet"]`
  - `renderPage(args: { dir: string; out: string }): Promise<{ ok: boolean; seconds: number; tail: string }>`: runs the HyperFrames command found in the image (resolved at run time with `createRequire`, so the bundler never sees it), with `HYPERFRAMES_BROWSER_PATH` from `PUPPETEER_EXECUTABLE_PATH`, `HYPERFRAMES_FFMPEG_PATH` from `FFMPEG_PATH`, `HYPERFRAMES_NO_TELEMETRY=1`. Never throws for a failed render. Throws `FinishNotHere` when HyperFrames is not installed (a laptop).
  - `measure(file: string): Promise<{ width: number; height: number; seconds: number; hasAudio: boolean }>`
  - `fileFaults(made, clipSeconds: number): string[]`: `"size 720x1280, wanted 1080x1920"`, `"20.40 s long, the clip is 20.00 s"` (limit 0.15 s), `"no sound"`.
- Produces, in `storage`: `pathForReelFinish({ clientId, reelId, versionId, token })` → `clients/<clientId>/reels/<reelId>/finished/<versionId>-<token>.mp4` and `uploadReelFinish(args & { body: Buffer }): Promise<UploadResult>`. The token is in the name so a finish made again never overwrites a file someone is watching.
- Produces, in `run.ts`:
  - `type FinishPayload = { reelId: string; clientId: string; versionId: string; clipUrl: string; token: string }`
  - `class FinalFinishFailure extends Error` (a failure that must not be tried again)
  - `runReelFinish(payload: FinishPayload, deps: FinishDeps): Promise<"done" | "no-voice" | "replaced">`
  - `FinishDeps = { getFinish, saveWords, setSteps, complete, listen(url): Promise<HeardWord[]>, download(url, toFile): Promise<void>, buildPage(dir, { clipFile, seconds, words }): Promise<void>, render, measure, upload(file): Promise<string>, tmpDir(): Promise<string>, log }`

What `runReelFinish` does, in order: read the row by token (gone or replaced → `"replaced"`, nothing else happens); if `words` is null, set the listen step running, call `listen`, save the words; with no words, complete with no file and return `"no-voice"`; else set the listen step's result to `"<n> words heard"` and the render step running; download the clip, measure it, build the page folder, render, measure the result; any `fileFaults` or a failed render throws an ordinary error carrying the last 2000 characters of the render's output; upload; set the render step's result to `"Done"`; complete with the address. `listen` maps ElevenLabs' `{ t, s, e }` to `HeardWord`; a `TranscribeError` with `reason "no-speech"` is `[]`; one with `answered: true` becomes `FinalFinishFailure`.

- [ ] **Step 1: Write the failing tests.**
  `render.test.ts`: `renderArgs("/tmp/o.mp4")` equals the list above; `fileFaults({ width: 1080, height: 1920, seconds: 20.08, hasAudio: true }, 20)` is `[]`; `fileFaults({ width: 720, height: 1280, seconds: 20.4, hasAudio: false }, 20)` is the three sentences above in that order.
  `run.test.ts`, every dep a `vi.fn()`:

```ts
it("listens, renders, uploads and completes", async () => { /* returns "done"; complete called with the uploaded address; steps end [{listen,"48 words heard"},{render,"Done"}] */ });
it("does not listen twice: words already on the row are used", async () => { /* getFinish returns words → listen not called */ });
it("saves the words before the render starts", async () => { /* saveWords's call order is before render's */ });
it("a clip with no voice is done with no file and no render", async () => { /* listen → [] ; returns "no-voice"; render, upload not called; complete(…, null) */ });
it("stops quietly when a newer run holds the row", async () => { /* getFinish → null ; returns "replaced"; nothing else called */ });
it("a speech service that answered with an error is final", async () => { /* listen rejects FinalFinishFailure → rejects with it; render not called */ });
it("a render that failed throws with its output", async () => { /* render → { ok:false, tail:"boom" } → rejects /boom/; complete not called */ });
it("a file with no sound is a failure", async () => { /* measure of the output hasAudio:false → rejects /no sound/; upload not called */ });
```

- [ ] **Step 2:** Run both. Expected: FAIL.
- [ ] **Step 3: Write `render.ts`, the two storage functions and `run.ts`.**
- [ ] **Step 4:** Run both. Expected: PASS, 3 + 8 tests.
- [ ] **Step 5: Commit.** `git commit -m "feat(reels): the finish run, listen then render then check then save"`

### Task 7: The task, and starting by itself

**Files:**
- Create: `trigger/template-reel-finish.ts`
- Create: `src/lib/reels/finish/start.ts`, `src/lib/reels/finish/__tests__/start.test.ts`
- Modify: `src/lib/reels/clip/complete.ts`, `src/lib/reels/clip/__tests__/complete.test.ts`
- Create: `src/app/api/clients/[id]/reels/[reelId]/finish/route.ts`, `route.test.ts`

**Interfaces:**
- Consumes: Task 6's `runReelFinish`, `FinishPayload`, `FinalFinishFailure`, `FinishNotHere`; Task 5's `claimFinish`, `failFinishIfLive`.
- Produces:
  - The task `template-reel-finish`: payload `FinishPayload`, `machine: "medium-2x"`, `maxDuration: 900`, `retry: { maxAttempts: 2 }`. `run` builds the real deps and calls `runReelFinish`; a `FinalFinishFailure` or `FinishNotHere` is rethrown as `AbortTaskRunError` (no second attempt), anything else is rethrown as it is (one more attempt). `onFailure` calls `failFinishIfLive(versionId, token, FINISH_FAILED)`. The raw reason goes to `logger.error`, never to the row.
  - `startReelFinish(args: { orgId: string; clientId: string; reelId: string; versionId: string; clipUrl: string; shape: ClipShape }, deps?: { trigger?: typeof tasks.trigger }): Promise<"started" | "wide" | "busy">` in `start.ts`: a wide clip → `"wide"`, nothing written; `claimFinish` null → `"busy"`; else triggers the task with the payload and `{ machine: process.env.REEL_FINISH_MACHINE }` when that variable is set, and returns `"started"`. If the trigger call throws, it fails the row with `FINISH_FAILED` and rethrows.
  - `POST /api/clients/:id/reels/:reelId/finish` → 202 `{ started: true }`. Try again: `withClient(req, params, { need: "generate" }, …)` and `withTryCatch`, as the clip route. It reads the reel with `getReel`, takes its newest ready clip, refuses with 409 and `FINISH_BUSY` when `startReelFinish` says busy, 409 and `FINISH_WIDE` when wide, 404 when the reel has no ready clip, 409 and `CLIP_BUSY` when a clip is being made.

- [ ] **Step 1: Write the failing tests.**
  `start.test.ts`: a 16:9 clip returns `"wide"` and neither claims nor triggers; a claimed version triggers `REEL_FINISH_TASK` once with the token from the claim and returns `"started"`; a null claim returns `"busy"` and does not trigger; a trigger that throws fails the row and rethrows.
  `complete.test.ts`, added cases: after a clip is settled, `startReelFinish` is called once with the new version's id, the stored address and the clip's shape; when `startReelFinish` throws, `completeReelClip` still resolves and the version and the settle are as before (a finish that cannot start never fails a paid clip). Inject it as `deps.startFinish`, defaulting to the real one.
  `route.test.ts`, modelled on the clip route's: 202 on a failed finish; 409 with `FINISH_BUSY`; 404 for a reel with no ready clip; a caller without `generate` is refused by `withClient`.
- [ ] **Step 2:** Run the three. Expected: FAIL.
- [ ] **Step 3: Load the `trigger-authoring-chat-agent` skill, then write the task,** following `trigger/editor-render.ts` for the dynamic imports and `onFailure`.
- [ ] **Step 4: Write `start.ts`, the change to `completeReelClip` (the call goes after `settleFinishedVideo`, in its own try/catch that logs with `logClip`), and the route.**
- [ ] **Step 5:** Run the three test files, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 6: Commit.** `git commit -m "feat(reels): a made clip is finished by itself; Try again finishes it once more"`

### Task 8: The reel and the list read the finish

**Files:**
- Modify: `src/lib/db/reels.ts`, `src/lib/reels/clip/rows.ts`, `src/lib/reels/rows.ts`, `src/lib/reels/rules.ts`, `src/lib/reels/constants.ts`, `src/hooks/queries/reels.ts`
- Modify tests: `src/lib/reels/clip/__tests__/rows.test.ts`, `src/lib/reels/__tests__/rules.test.ts`, `src/lib/reels/__tests__/row-label.test.ts`, `src/lib/db/reels.test.ts`, `src/hooks/queries/reels.test.ts`, `src/lib/reels/__tests__/fixtures.ts`

**Interfaces:**
- Consumes: `listReelFinishes`, `toClipFinish`, the types of Task 5.
- Produces:
  - `toReelClips(versions, run, now, finishes?: ReadonlyMap<string, ReelFinishRow>)`: each ready clip's `finish` is `toClipFinish(finishes.get(version.id), now)`; a making or failed clip's is null.
  - `withShots` adds `listReelFinishes(ids)` to its one `Promise.all`. `listReelRows` adds the same call to its `Promise.all`; a row's `finish` is the status of the finish whose `version_id` equals its newest video run's `version_id` when that run succeeded, else null.
  - **A failed finishes read is logged and treated as "no finishes",** in both places: the reels still load as slice 4 shows them. It is never turned into a failed finish.
  - `reelGroup(row: { status; clip; finish })`: as today, and also `"working"` when `clip === "ready"` and `finish === "working"`; `"needs_you"` when `finish === "failed"`.
  - `isReelBusy` is unchanged (a finish does not lock the board; spec §7). A new `isReelFinishing(reel)`: its newest clip is ready and its finish is working.
  - `reelRowLabel`: `finish === "working"` → "Finishing the reel"; `"failed"` → "Could not be finished"; `"done"` → "Reel finished"; otherwise as today.
  - `reelsPollMs` also polls while any reel is finishing (the batch's reels by `isReelFinishing`, the list's rows by `finish === "working"`).

- [ ] **Step 1: Write the failing tests.**

```ts
// rules.test.ts
it("a reel whose clip is being finished is working", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "working" })).toBe("working"));
it("a reel whose finish failed needs you", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "failed" })).toBe("needs_you"));
it("a finished reel is done", () => expect(reelGroup({ status: "ready", clip: "ready", finish: "done" })).toBe("done"));
it("a ready clip with no finish is done, as before", () => expect(reelGroup({ status: "ready", clip: "ready", finish: null })).toBe("done"));
it("a clip being made again is working whatever the older finish says", () => expect(reelGroup({ status: "ready", clip: "making", finish: "failed" })).toBe("working"));
```

  `rows.test.ts`: a version with a done finish row gives `clip.finish.status === "done"` and its address; a version with none gives `finish: null`; the making clip's `finish` is null. `row-label.test.ts`: the three new labels. `reels.test.ts`: `withShots` and `listReelRows` each make exactly one finishes query whatever the number of reels; when that query fails the reels are returned with `finish: null`. `queries/reels.test.ts`: `reelsPollMs` returns `REELS_POLL_MS` for a list with one finishing row and `false` when every finish is done.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Make the changes.** Update `fixtures.ts` so existing fixtures carry `finish: null`.
- [ ] **Step 4:** Run `npx vitest run src/lib/reels src/lib/db/reels.test.ts src/hooks/queries/reels.test.ts` and `npx tsc --noEmit`. Expected: PASS, and every slice 4 test still passes unchanged apart from the added `finish: null`.
- [ ] **Step 5: Commit.** `git commit -m "feat(reels): the board and the Reels list know a reel is being finished"`

### Task 9: The board plays the finished reel

**Files:**
- Modify: `src/components/template-reels/make/use-clip-view.ts`, `clip-player.tsx`, `make-it-row.tsx`
- Create: `src/components/template-reels/make/finish-lines.tsx`
- Modify: `src/services/reels.service.ts`, `src/hooks/queries/reels.ts`
- Modify tests: `make/__tests__/use-clip-view.test.ts`, `make/__tests__/make-it-row.test.tsx`; create `make/__tests__/finish-lines.test.tsx`

**Interfaces:**
- Consumes: `ClipFinish`, `FINISH_STEP_LABEL`, `FINISH_NO_VOICE`, `FINISH_WIDE`, the finish route.
- Produces:
  - `ClipView` gains `finish: ClipFinish | null` (the shown clip's), `isNewest: boolean`, and `playUrl(asMade: boolean): string | null` → the finished file when the finish is done and has one and `asMade` is false, else the clip.
  - `retryFinish(clientId, reelId)` in `reels.service.ts` and `useRetryFinish(clientId, batchId)` in `hooks/queries/reels.ts`: on success it invalidates the batch's key; the mutation's error is shown where the button is.
  - `FinishLines({ finish }: { finish: ClipFinish })`: the step lines, each with its result once done and the running one marked.

What the Clip box shows (the same `ClipPlayer` on the board and anywhere else it is used; one new optional prop for Try again, passed only by the board):

| The shown clip | The video | Under it |
| --- | --- | --- |
| Newest, finish working | the clip as made | the step lines |
| Finish done, with a file | the finished reel | a link, "Watch the clip as it was made"; when watching that, "Watch the finished reel" |
| Finish done, no voice | the clip as made | `FINISH_NO_VOICE` |
| Newest, finish failed | the clip as made | the finish's error as an alert, and Try again (a `GatedButton`, `mayGenerate`) |
| An older version, finish failed or working | the clip as made | nothing (older versions are read-only) |
| Wide clip | the clip as made | `FINISH_WIDE` |
| No finish (a reel made before this) | the clip as made | nothing, as today |

Stepping to another version goes back to the finished form. Make it again stays where it is and is not locked by a finish.

- [ ] **Step 1: Find the existing step lines first.** The ideas page already shows lines of this kind (`IDEAS_STEPS`, `src/lib/reels/ideas/view.ts` and the component under `src/components/template-reels/ideas/` that draws them). `FinishLines` renders that same line component with the finish's steps; if the markup is inside a larger component, move the line into its own file and use it from both. Do not hand-build a second look.
- [ ] **Step 2: Write the failing tests.** `use-clip-view.test.ts`: `playUrl(false)` is the finished address for a done finish and the clip's for a working one; `playUrl(true)` is always the clip's; `isNewest` is false for a stepped-to older version. `finish-lines.test.tsx`: with steps `[{ key: "listen", result: "48 words heard" }, { key: "render", result: null }]` it shows "Listened to the clip", "48 words heard" and "Making the finished reel…". `make-it-row.test.tsx`: each row of the table above (the video's `src`, the words under it, Try again present only for the newest clip's failed finish and calling the mutation once on a press; "Make it again" enabled while a finish is working).
- [ ] **Step 3:** Run them. Expected: FAIL.
- [ ] **Step 4: Make the changes.**
- [ ] **Step 5:** Run `npx vitest run src/components/template-reels`, `npx tsc --noEmit` and `npm run lint`. Expected: PASS, no new lint findings in the touched files.
- [ ] **Step 6: Look at it.** With `npm run dev` and a reel that has a clip, set one finish row's values by hand in a test fixture or mocked response (not in the database) to see each of the seven states on the real board; check the narrow-screen layout too.
- [ ] **Step 7: Commit.** `git commit -m "feat(reels): the board plays the finished reel and says what is being done"`

### Task 10: On staging, and the questions left to it

**Files:**
- Modify: `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§8 "Proven since"), the ADR log (D730, in place), `docs/performance-checklist.md` only if a rule changed.

- [ ] **Step 1: Before anything is pushed,** run the whole suite (`npx vitest run`), `npx tsc --noEmit`, `npm run lint`, then the code review (`superpowers:requesting-code-review`). Fix what it finds.
- [ ] **Step 2: Stop and ask Cyril** for two things; do neither yourself: to apply migration 0130 to the staging database, and to say yes to merging this branch into `staging` and pushing (CI then deploys the worker; never deploy from this laptop).
- [ ] **Step 3: Check the deploy.** The staging worker's new version lists `template-reel-finish`. Note the image build time against the last deploy's, since every task's image now carries Chrome.
- [ ] **Step 4: Make one upright clip on staging** with a voice. Expected: the reel sits under Working with "Finishing the reel"; the board shows the two lines in turn; then the finished reel plays with captions and "Watch the clip as it was made" plays the original. Compare the two files' lengths.
- [ ] **Step 5: Settle what the proof left open,** and write each answer down:
  - **Memory / machine size.** Set `REEL_FINISH_MACHINE=small-2x` on the staging project's environment (Cyril, in the dashboard, or by the CLI) and finish once more with Try again on a row failed by hand, or with a new clip. Passes → make `small-2x` the task's machine. Fails → stay on `medium-2x`. Never the same failing size twice.
  - **The 404.** Read the run's log for "Failed to load resource". With GSAP vendored it should be gone; if it is still there, name the file.
  - **Local runs.** Confirm a laptop `trigger dev` run fails with the plain `FinishNotHere` line and the reel shows Try again.
- [ ] **Step 6: The other cases, on staging:** a clip with no voice; a wide clip; Make it again while a finish is running; a reel made before today (nothing changes for it).
- [ ] **Step 7: Record it.** Add the measured render time, the machine size and the 404's answer to the spec's "Proven since" paragraph and to D730. Commit: `git commit -m "docs(reels): part 1 on staging, what it measured"`.
- [ ] **Step 8: Stop.** Part 2's plan is written next, and only after Cyril has watched a finished reel on staging.
