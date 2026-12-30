# Reel finish, part 0: a browser on the worker — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Find out whether a Trigger.dev worker can render the reel finish (a web page recorded by Chrome through HyperFrames), and how long and how much memory it takes.

**Architecture:** A throwaway Trigger.dev project, outside the app's repo, holding one task. The task copies the laptop test's template (with its test clip) to a temp folder, runs the HyperFrames CLI against the Chrome that Trigger.dev's `puppeteer()` build extension installs, measures the file with ffprobe, and returns the numbers and one small picture of six frames. A local script triggers the run, saves the result, and builds the same picture from the laptop's render so the two can be looked at side by side. Nothing touches the app's `trigger.config.ts`, the staging worker or any app code.

**Tech Stack:** Node 22, `@trigger.dev/sdk` 4.9.10 and `@trigger.dev/build` 4.9.10 (the app's versions), `hyperframes` 0.9.65 (the version the laptop test used), ffmpeg and ffprobe.

**Spec:** `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (§6, §8, D723: "The first thing built is proof that a browser runs on the worker; if it does not, the design comes back to Cyril").

## Global Constraints

- **Throwaway, outside the repo.** All code goes in `C:\tmp\hyperframes-spike\worker\`. Nothing is added to the app's `src/`, `trigger/` or `trigger.config.ts`. The only repo change is the results written into the spec and D723 (Task 4).
- **Its own Trigger.dev project.** Never deploy this to the staging project (`proj_oowdgamapcwpnltwkxde`) or production. The project ref comes from the environment variable `TRIGGER_PROOF_PROJECT_REF`; the config throws if it is missing or equals the staging ref.
- **Pinned versions.** `hyperframes` 0.9.65 exactly (0.10.x needs Node 22.19 or later, which the worker may not have). Trigger.dev packages 4.9.10 exactly.
- **Worker runtime is `node-22`.** HyperFrames 0.9.65 needs Node 22 or later; the app's worker runs the default runtime today.
- **No secrets in files.** The scratch project's secret key is read from the shell's `TRIGGER_SECRET_KEY`. Do not read the app's `.env` files.
- **No telemetry.** Set `HYPERFRAMES_NO_TELEMETRY=1` wherever HyperFrames runs.
- **The template is used as it is.** Copy it from `C:\tmp\hyperframes-spike\trans`; do not change `end-over.html`, the compositions or `p-editorial.json`.
- **A paid task never retries by itself here either:** `retry: { maxAttempts: 1 }`.
- **Windows shell:** run Node scripts from Git Bash with forward-slash paths.

## What counts as passing

Proposed by the builder, for Cyril to change before Task 3:

1. The run finishes on `medium-2x` (the machine the Editor's render uses) or, failing that, `large-1x`.
2. The file is 1080 × 1920, has sound, and is within 0.15 s of the clip's length (the laptop check's own limits).
3. The render takes 180 s or less. The laptop took about 28 s to 40 s.
4. Looked at side by side with the laptop's render, the captions are in the right fonts, the same size and in the same place, and the end card is there.

## Review Focus

- **Chrome refuses to start as root in the container** (the "no usable sandbox" error). HyperFrames 0.9.65 has no visible `--no-sandbox` setting. Expected: the task reports Chrome's own error text, not a bare non-zero exit. Pinned in Task 1 (stderr is captured) and handled in Task 3, step 4.
- **The worker's Node is older than 22.** Expected: the task fails at once with the Node version in the message. Pinned in Task 2.
- **The page cannot reach `cdn.jsdelivr.net`** (the template loads GSAP from it). Expected: the render fails or the captions do not move; either is recorded as a finding, not worked around.
- **The fonts do not load,** so captions are in a fallback font with different line breaks. Expected: visible in the side-by-side picture. Pinned in Task 3, step 6.
- **The worker runs out of memory part-way.** Expected: the run's failure and the last memory reading are recorded, and the run is tried once on the next machine size, not retried on the same one.

---

### Task 1: The render and measure functions, run on the laptop

**Files:**
- Create: `C:\tmp\hyperframes-spike\worker\package.json`
- Create: `C:\tmp\hyperframes-spike\worker\reel\` (a copy of the template)
- Create: `C:\tmp\hyperframes-spike\worker\src\render.mjs`
- Create: `C:\tmp\hyperframes-spike\worker\src\render.test.mjs`
- Create: `C:\tmp\hyperframes-spike\worker\local.mjs`

**Interfaces:**
- Produces, all exported from `src/render.mjs`:
  - `renderArgs({ comp, vars, out, workers }) → string[]` — the HyperFrames CLI arguments.
  - `renderReel({ dir, comp, vars, out, workers, env }) → Promise<{ ok: boolean, seconds: number, exitCode: number | null, stderrTail: string }>`
  - `measure(file) → Promise<{ width: number, height: number, seconds: number, hasAudio: boolean }>`
  - `frameSheet(file) → Promise<Buffer>` — one JPEG, six frames in a row.
  - `verdict(measured, clipSeconds) → { ok: boolean, problems: string[] }`
  - `peakMemoryMb() → number | null`

- [ ] **Step 1: Set up the folder**

`package.json`: `"type": "module"`, `"private": true`, dependencies `hyperframes` `0.9.65`, `@trigger.dev/sdk` `4.9.10`; devDependencies `@trigger.dev/build` `4.9.10`, `trigger.dev` `4.9.10`; script `"test": "node --test src"`. Copy from `C:\tmp\hyperframes-spike\trans` into `reel/`: `end-over.html`, `index.html`, `hyperframes.json`, `p-editorial.json`, and the folders `compositions/` and `assets/` (with `reel.mp4` and `fonts/`). Run `npm install`.

- [ ] **Step 2: Write the failing tests** in `src/render.test.mjs` (Node's built-in `node:test` and `node:assert/strict`)

```js
test("renderArgs builds the same command the laptop test used", () => {
  assert.deepEqual(renderArgs({ comp: "end-over.html", vars: "p-editorial.json", out: "/tmp/o.mp4", workers: 1 }),
    ["render", ".", "-c", "end-over.html", "--variables-file", "p-editorial.json", "-o", "/tmp/o.mp4", "--fps", "24", "--quality", "draft", "--quiet", "--workers", "1"]);
});
test("renderArgs leaves workers to HyperFrames when none is given", () => {
  assert.equal(renderArgs({ comp: "a.html", vars: "v.json", out: "o.mp4" }).includes("--workers"), false);
});
test("verdict passes a file of the right shape, length and sound", () => {
  assert.deepEqual(verdict({ width: 1080, height: 1920, seconds: 20.08, hasAudio: true }, 20), { ok: true, problems: [] });
});
test("verdict names each fault", () => {
  const v = verdict({ width: 720, height: 1280, seconds: 20.4, hasAudio: false }, 20);
  assert.equal(v.ok, false);
  assert.deepEqual(v.problems, ["size 720x1280, wanted 1080x1920", "20.40 s long, the clip is 20.00 s", "no sound"]);
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npm test` in `C:/tmp/hyperframes-spike/worker`
Expected: FAIL, `renderArgs` and `verdict` are not exported.

- [ ] **Step 4: Write `src/render.mjs`**

- `renderArgs` and `verdict` as the tests fix them. The length limit is 0.15 s.
- `renderReel` runs HyperFrames as a child process with `process.execPath` and the CLI file found by resolving `hyperframes/package.json` and joining its `bin.hyperframes`; `cwd` is `dir`; `env` is merged over `process.env` with `HYPERFRAMES_NO_TELEMETRY=1`. It times the run and keeps the last 4000 characters of stderr and stdout together as `stderrTail`. It never throws for a non-zero exit; it returns `ok: false`.
- `measure` runs ffprobe (`process.env.FFPROBE_PATH ?? "ffprobe"`) for the video stream's width and height, the format's duration, and whether an audio stream exists.
- `frameSheet` runs ffmpeg (`process.env.FFMPEG_PATH ?? "ffmpeg"`) to take six frames evenly spread over the file, each scaled to 270 px wide, tiled 6 × 1, as one JPEG at quality 5, returned as a Buffer.
- `peakMemoryMb` reads `/sys/fs/cgroup/memory.peak` and returns megabytes rounded, or `null` when the file is not there (as on Windows).

- [ ] **Step 5: Run the tests to see them pass**

Run: `npm test`
Expected: PASS, 4 tests.

- [ ] **Step 6: Write `local.mjs` and run the whole thing on the laptop**

`local.mjs` copies `reel/` to a new folder under `os.tmpdir()`, calls `renderReel` on `end-over.html` with `p-editorial.json`, then `measure`, `verdict` (clip length from `measure` on `reel/assets/reel.mp4`) and `frameSheet`, and writes `out/laptop.mp4`, `out/laptop-sheet.jpg` and `out/laptop.json`.

Run: `node local.mjs`
Expected: prints `ok: true`, a render time near the earlier test's 28 s to 40 s, and `problems: []`. Open `out/laptop-sheet.jpg`: six frames with Editorial captions and the end card over the last shot.

- [ ] **Step 7: Commit**

`C:\tmp\hyperframes-spike` is not a git repository. Run `git init` in `C:\tmp\hyperframes-spike\worker` only, add a `.gitignore` with `node_modules`, `out`, `.trigger`, then `git add -A && git commit -m "proof: render and measure functions, laptop run"`.

### Task 2: The task and its config

**Files:**
- Create: `C:\tmp\hyperframes-spike\worker\trigger.config.ts`
- Create: `C:\tmp\hyperframes-spike\worker\trigger\proof.ts`
- Create: `C:\tmp\hyperframes-spike\worker\run.mjs`

**Interfaces:**
- Consumes: everything Task 1 exports from `src/render.mjs`.
- Produces: the task `worker-browser-proof`, payload `{ workers?: number }`, output
  `{ node: string, chrome: string | null, machine: string | null, render: { ok, seconds, exitCode, stderrTail }, measured: { width, height, seconds, hasAudio } | null, verdict: { ok, problems } | null, peakMemoryMb: number | null, sheetBase64: string | null }`.

- [ ] **Step 1: Write `trigger.config.ts`**

- `project`: `process.env.TRIGGER_PROOF_PROJECT_REF`. Throw `"Set TRIGGER_PROOF_PROJECT_REF to a scratch Trigger.dev project"` when it is missing, and `"Never deploy the proof to staging"` when it equals `proj_oowdgamapcwpnltwkxde`.
- `runtime: "node-22"`, `dirs: ["./trigger"]`, `maxDuration: 900`.
- `build.external: ["hyperframes"]`, so the package and its CLI file are installed in the image, not bundled.
- `build.extensions: [ffmpeg(), puppeteer(), additionalFiles({ files: ["./reel/**"] })]`, with `ffmpeg` and `additionalFiles` from `@trigger.dev/build/extensions/core` and `puppeteer` from `@trigger.dev/build/extensions/puppeteer`.

- [ ] **Step 2: Write `trigger/proof.ts`**

A `task` with `id: "worker-browser-proof"`, `machine: "medium-2x"`, `maxDuration: 900`, `retry: { maxAttempts: 1 }`. In `run`:

1. If the major part of `process.versions.node` is under 22, throw `AbortTaskRunError` with `Node ${process.versions.node}: HyperFrames needs 22 or later`.
2. Copy `reel/` (resolved from `process.cwd()`) to a new folder under `os.tmpdir()`.
3. Call `renderReel` with `env: { HYPERFRAMES_BROWSER_PATH: process.env.PUPPETEER_EXECUTABLE_PATH, HYPERFRAMES_FFMPEG_PATH: process.env.FFMPEG_PATH }`, leaving out any that is undefined, and `workers` from the payload.
4. If the render is ok: `measure`, `verdict`, `frameSheet` as base64. If not: those three are `null`.
5. Return the output above. `chrome` is the first line of `<PUPPETEER_EXECUTABLE_PATH> --version` or `null`; `machine` is `ctx.machine?.name ?? null`.

Log the render's `stderrTail` with `logger.error` when it failed. Never throw after step 1: a failed render is a result to read, not a crashed run.

- [ ] **Step 3: Write `run.mjs`**

Usage: `node run.mjs [machine] [workers]`. With `TRIGGER_SECRET_KEY` from the shell it triggers `worker-browser-proof` by id (`tasks.trigger` from `@trigger.dev/sdk`, with `{ machine }` in the options when given), waits with `runs.poll`, then writes `out/worker-<machine>.json` without `sheetBase64`, and `out/worker-<machine>-sheet.jpg` from it. It prints the run's status, `render.seconds`, `peakMemoryMb`, `verdict` and, when the render failed, `stderrTail`. Exit with `"Set TRIGGER_SECRET_KEY to the scratch project's key"` when it is missing.

- [ ] **Step 4: Check it builds**

Run: `TRIGGER_PROOF_PROJECT_REF=proj_x npx trigger.dev@4.9.10 deploy --dry-run`
Expected: the build completes and lists one task, `worker-browser-proof`. (A real ref is not needed for a dry run. If the CLI asks to log in, stop: that is Task 3's first step.)

Run: `TRIGGER_PROOF_PROJECT_REF=proj_oowdgamapcwpnltwkxde npx trigger.dev@4.9.10 deploy --dry-run`
Expected: FAIL with "Never deploy the proof to staging".

- [ ] **Step 5: Commit**

`git add -A && git commit -m "proof: the worker task, its config and the run script"`

### Task 3: Deploy, run and read the result

**Files:**
- Create: `C:\tmp\hyperframes-spike\worker\out\` (results, not committed)
- Create: `C:\tmp\hyperframes-spike\worker\RESULTS.md`

**Interfaces:**
- Consumes: the task and `run.mjs` from Task 2; `out/laptop-sheet.jpg` and `out/laptop.json` from Task 1.
- Produces: `RESULTS.md`, read by Task 4.

- [ ] **Step 1: Cyril's part, before anything is deployed**

Stop and ask Cyril for three things; do not create or guess any of them:
1. A scratch Trigger.dev project (a new one on his account, or one he already keeps for local runs), and its project ref.
2. That project's production secret key, set in the shell as `TRIGGER_SECRET_KEY`, not written to a file.
3. `npx trigger.dev@4.9.10 login`, which opens a browser.
Also confirm the pass limits in "What counts as passing".

- [ ] **Step 2: Deploy**

Run: `TRIGGER_PROOF_PROJECT_REF=<ref> npx trigger.dev@4.9.10 deploy`
Expected: the image builds with Chrome and ffmpeg, and the deploy reports one task. Note the build time and image size if the CLI prints them. If the build fails while installing Chrome, record the error in `RESULTS.md` and go to step 5.

- [ ] **Step 3: First run, the Editor's machine size**

Run: `node run.mjs medium-2x`
Expected, if all is well: status COMPLETED, `render.ok: true`, `verdict.ok: true`, a render time and a peak memory figure. Record all of it.

- [ ] **Step 4: If Chrome did not start**

Read `stderrTail`. For a sandbox error ("No usable sandbox", "Running as root without --no-sandbox"), look in `node_modules/hyperframes/dist` for how extra Chrome arguments can be passed (search for `args`, `HYPERFRAMES_` and `PUPPETEER_`). If a supported setting exists, add it to the `env` in `trigger/proof.ts`, deploy again and repeat step 3. Record exactly what was changed. If none exists, record that and go to step 5; do not patch HyperFrames' files.

- [ ] **Step 5: Other sizes, only as far as needed**

- If step 3 ran out of memory or took over 180 s: `node run.mjs large-1x`, and if that passes, also `node run.mjs medium-2x 1` (one Chrome worker) to see whether fewer workers fit the smaller machine.
- If step 3 passed: `node run.mjs small-2x` once, to learn whether a cheaper machine is enough.
Never run the same failing size twice.

- [ ] **Step 6: Look at the pictures**

Open `out/laptop-sheet.jpg` beside each `out/worker-<machine>-sheet.jpg`. Check, frame by frame: the caption font is Gilroy with the stressed word in Clash Display; lines break in the same places; captions sit at the same height; the end card shows over the last shot. Send both pictures to Cyril: whether they match is his call as well as the builder's.

- [ ] **Step 7: Write `RESULTS.md`**

One table, a row per run: machine, workers, status, render seconds, peak memory, verdict, problems. Then, in plain sentences: did Chrome start and what it took; do the pictures match; which machine size is the smallest that passes; and each line of "Review Focus" with what was seen. End with one line: **passed**, **passed with changes** (list them), or **failed** (the reason).

- [ ] **Step 8: Commit**

`git add RESULTS.md trigger src && git commit -m "proof: results"`

### Task 4: Record the result where the design lives

**Files:**
- Modify: `docs/superpowers/specs/2026-12-30-template-reels-finish-design.md` (the "Not proven by the test" paragraph in §8, and §6's last lines)
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (D723, in place)

**Interfaces:**
- Consumes: `RESULTS.md` from Task 3.

- [ ] **Step 1: If it passed**

In the spec's §8, take "a browser on the worker" out of "Not proven by the test" and add one sentence after it with the date, the machine size, the render time and the peak memory. In D723 add one sentence to **Decision.** with the same figures and the worker runtime (`node-22`), and anything Task 3 step 4 had to set. Note that the app's own worker will need the `puppeteer()` extension and the `node-22` runtime, which part 1's plan must check against the existing tasks.

- [ ] **Step 2: If it failed**

Change nothing in D723. In the spec's §6 add a dated paragraph saying what failed, with the error, and set the status line at the top to "back with Cyril: the worker-browser proof failed". Then stop and bring it to Cyril with the two ways on: driving the same page with Playwright ourselves and joining the frames with ffmpeg, or the Editor's ffmpeg captions.

- [ ] **Step 3: Commit, in the `reel-finish` worktree on `docs/reel-finish`**

```bash
git add docs/superpowers/specs/2026-12-30-template-reels-finish-design.md docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md
git commit -m "docs(reels): the worker-browser proof, result recorded"
```

- [ ] **Step 4: Take the proof down**

Ask Cyril before deleting the scratch project or its deploy. Leave `C:\tmp\hyperframes-spike\worker` in place: part 1's plan will read it.
