# Clip Prompt Rewrite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a reel's clip is made with Seedance, GPT-6.3 Astra rewrites the builder's prompt by following Seedance's own prompt skill, code checks the rewrite, and the board shows each step as it happens.

**Architecture:** `startClip` still records the run with the builder's prompt and answers at once. For Seedance it starts a new background task, `template-reel-clip-prompt`, in place of `video-generate`. That task asks the model, checks the answer with pure code, saves the prompt that will be sent (and the steps) on the run's `inputs_snapshot`, then starts `video-generate` itself. The board already re-reads a reel while its clip is being made, so the steps reach the screen with no new request.

**Tech Stack:** Next.js route + Trigger.dev task, `openai` SDK (Chat Completions with image inputs), Supabase (`generations`), TanStack Query (existing board polling), vitest.

**Spec:** `docs/superpowers/specs/2027-01-02-template-reels-clip-prompt-rewrite-design.md`

## Global Constraints

- Work in this worktree (`.claude/worktrees/clip-prompt-seedance`, branch `feat/clip-prompt-seedance`). **Commit or push nothing until Cyril asks**: each task ends with its tests green, not with a commit.
- Never run SQL or apply a migration. Migration files are written; Cyril applies them.
- Run vitest from the upper-case drive path: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/clip-prompt-seedance"` first.
- Files have CRLF line endings: keep them.
- Before writing `trigger/*.ts`, load the `trigger-authoring-chat-agent` skill (CLAUDE.md). Every `@/lib` import inside a task file is dynamic (those modules carry `server-only`), as in `trigger/template-reel-finish.ts`.
- Controls are shadcn primitives only. Status lines are `ThreadStatusLines` (the component the finish uses): no second design.
- Exact values from the spec: model `gpt-6.3-astra` (catalog id `openai:gpt-6.3-astra`); prices per million tokens `8.00` in, `0.40` cached in, `40.00` out, source `https://developers.openai.com/api/docs/pricing`, read 2027-01-02; wait at most `120_000` ms; longest rewrite used `12_000` characters; skill `sd25-pe` version `0.1.1`.
- Exact copy: `Writing the prompt…`, `Prompt written`, `In Seedance's own form`, `The rewrite could not be used, so the app's own prompt was sent`, `Making the clip…`, `Rewritten by GPT-6.3 Astra from the app's own prompt.`, `The rewrite could not be used, so the app's own prompt was sent.`
- Seedance only (`SEEDANCE_MODEL_ID`). Happy Wan's prompt and request are byte-for-byte what they are today; on screen it gains only the one line "Making the clip…" under the frame. Mock mode never rewrites.
- The browser is never sent the builder's prompt of a rewritten clip: only the prompt that was sent and who wrote it.
- Next ADR number is **D744**. Next migration numbers are **0136** and **0137**.

## Review Focus

1. **A reel with no spoken lines** (a music concept): the builder's prompt has no `{…}`; a rewrite with none must pass, and a rewrite that adds one must be refused. Test in Task 3.
2. **Curly quotes inside a spoken line** (`It’s` for `It's`): still word for word. Test in Task 3.
3. **The saved prompt and the sent prompt must be the same text.** If saving the rewrite on the run fails, the builder's prompt (already saved) is the one sent. Test in Task 6.
4. **The task dies before the clip is started**: the run is failed and refunded at once, never left "making" for 70 minutes; once the clip step is written nothing fails it (Seedance may already be working). Test in Task 6.
5. **A clip made before this change** (no `steps`, no `rewrite` kept): the board shows "Making the clip…" while it is made, the drawer shows no writer line, By shot reads as today. Tests in Tasks 5, 7, 8.

---

### Task 1: GPT-6.3 Astra in the model catalog, with its price

**Files:**
- Modify: `src/lib/ai-models/text-models.ts`, `src/lib/ai-models/seeds/text-price-rows.ts`, `src/lib/db/types.ts` (`RecordOnlyType`)
- Create (generated): `supabase/migrations/0136_ai_gpt_6_3_astra_model.sql`, `supabase/migrations/0137_ai_gpt_6_3_astra_price.sql`
- Modify: `docs/superpowers/plans/MIGRATIONS-PENDING.md`
- Test: `src/lib/ai-models/__tests__/text-models.test.ts`

**Interfaces:**
- Produces: `ASTRA_MODEL_ID = "openai:gpt-6.3-astra"`, `ASTRA_SEED_HEADER`, `astraModelRows()` (label `GPT-6.3 Astra`, sort order `5`), `ASTRA_PRICE_HEADER`, `astraPriceRows()`; `RecordOnlyType` gains `"clip_prompt"`.

- [ ] **Step 1: Write the failing test**, a `describe("GPT-6.3 Astra (D744)")` block copied in shape from the `GPT-6.2 Sol (D650)` block:

```ts
it("is one text model", () => { expect(astraModelRows().map((r) => r.id)).toEqual([ASTRA_MODEL_ID]); });
it("is priced at 8 / 0.40 / 40 a million", () => {
  const [p] = astraPriceRows();
  expect(p.lines).toEqual([
    { meter: "input_token", unit_usd: 0.000008 }, { meter: "cached_input_token", unit_usd: 0.0000004 }, { meter: "text_output_token", unit_usd: 0.00004 },
  ]);
});
it("matches its migrations", () => {
  drift("0136_ai_gpt_6_3_astra_model.sql", seedSql(astraModelRows(), ASTRA_SEED_HEADER));
  drift("0137_ai_gpt_6_3_astra_price.sql", priceSql(astraPriceRows(), ASTRA_PRICE_HEADER));
});
```
Add `astraModelRows()` / `astraPriceRows()` to the existing "every registered model is priced" lists (line ~106).

- [ ] **Step 2: Run** `npx vitest run src/lib/ai-models/__tests__/text-models.test.ts`. Expected: FAIL, `astraModelRows` is not exported.
- [ ] **Step 3: Implement** the two row functions beside the Sol ones (headers begin `-- D744:`; price note `Published rate (D744).`, comment "OpenAI standard tier, prompts <= 272k tokens, read 2027-01-02"). Add `| "clip_prompt"` to `RecordOnlyType`.
- [ ] **Step 4: Generate the migrations:** `UPDATE_SEED=1 npx vitest run src/lib/ai-models/__tests__/text-models.test.ts`, then run it again without the flag. Expected: PASS, two new files in `supabase/migrations/`.
- [ ] **Step 5: Add both files to `MIGRATIONS-PENDING.md`** under Pending, in order 0136 then 0137, with the line "Until applied, each rewrite is still recorded with its tokens, without a dollar figure."
- [ ] **Step 6: Run** `npx vitest run src/lib/ai-models`. Expected: PASS.

### Task 2: The skill's text, held in the code

**Files:**
- Create: `src/prompts/seedance-skill/SKILL.md` (a copy of `.agents/skills/sd25-pe/SKILL.md` from the main checkout, byte for byte, version 0.1.1), `src/prompts/seedance-skill/text.ts` (generated), `src/prompts/seedance-skill/index.ts`
- Test: `src/prompts/seedance-skill/__tests__/skill.test.ts`

**Interfaces:**
- Produces: `SEEDANCE_SKILL: string` (the text a model is given), `SEEDANCE_SKILL_VERSION = "sd25-pe 0.1.1"`, and `skillForModel(markdown: string): string` (pure; what turns the file into that text).

- [ ] **Step 1: Write the failing test**

```ts
const md = readFileSync(resolve(__dirname, "../SKILL.md"), "utf8");
it("leaves out only the self-update section", () => {
  const text = skillForModel(md);
  expect(text).not.toContain("## Self-update before triggering");
  expect(text).not.toContain("could not automatically update");
  expect(text).toContain("# Seedance 2.5 Prompt Optimizer\n\n## Purpose");
  // Every other line of the file is there, in order.
  const kept = md.replace(/\r\n/g, "\n").split("\n").filter((_, i, all) => i < all.indexOf("## Self-update before triggering") || i >= all.indexOf("## Purpose"));
  expect(text.split("\n")).toEqual(kept);
});
it("is the text in the code", () => { expect(SEEDANCE_SKILL).toBe(skillForModel(md)); });
it("names the version in the file", () => { expect(md).toContain("skill_version: 0.1.1"); expect(SEEDANCE_SKILL_VERSION).toBe("sd25-pe 0.1.1"); });
```
With `UPDATE_SKILL=1` set, the second test writes `text.ts` instead of asserting (the seed tests' own pattern).

- [ ] **Step 2: Run** `npx vitest run src/prompts/seedance-skill`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** `skillForModel` normalises line endings to `\n` and drops the lines from `## Self-update before triggering` up to, not including, `## Purpose`. `text.ts` is generated as `export const SKILL_LINES: readonly string[] = [` one `JSON.stringify(line),` per line `];` so a change to the skill reads as a line diff. `index.ts` exports `SEEDANCE_SKILL = SKILL_LINES.join("\n")`. Header comment of `text.ts`: generated, how to regenerate, and that the file carries no licence line (a known risk in the spec).
- [ ] **Step 4: Generate and run:** `UPDATE_SKILL=1 npx vitest run src/prompts/seedance-skill`, then without the flag. Expected: PASS.

### Task 3: The check (pure code decides)

**Files:**
- Create: `src/lib/reels/clip/rewrite-check.ts`
- Test: `src/lib/reels/clip/__tests__/rewrite-check.test.ts`
- Fixtures: `src/lib/reels/clip/__tests__/fixtures/rewrite-builder.txt` and `rewrite-astra.txt`: copies of `C:\tmp\reel-quality-path\refs\prompt-new-builder.txt` and `prompt-skill-gpt-6.3-astra.txt` (the real pair from 2 January, the second with its stray first line). Also `rewrite-astra-storyboard.txt`, a copy of `C:\tmp\reel-quality-path\refs\prompt-skill-gpt-6.3-astra-storyboard.txt`: a second real answer, with its shots headed `Shot 1 | 0–2s`; check it against the same builder fixture with the storyboard line of `prompt-new-builder-storyboard.txt` added and `pictureCount: 10`. They name a client's product; replace the brand and product names with `ACME` and `Body Lotion` in both before saving.

**Interfaces:**
- Produces:
```ts
export const REWRITE_MAX_CHARS = 12_000;
export type RewriteRefusal = "empty" | "too-long" | "spoken-lines" | "shot-times" | "pictures";
/** The user message: the task, then the builder's prompt. The same words the 2 January test used, without the line about the self-update section. */
export function rewriteBrief(builderPrompt: string, pictureCount: number): string;
/** The model's answer with a wrapping code fence and any "could not automatically update" line removed. */
export function cleanRewrite(raw: string): string;
export function checkRewrite(args: { builderPrompt: string; rewrite: string; pictureCount: number }):
  { ok: true; prompt: string } | { ok: false; reason: RewriteRefusal };
```

- [ ] **Step 1: Write the failing tests.** Each starts from the fixture pair and changes one thing:

```ts
it("passes the real pair, and drops the stray note", () => {
  const r = checkRewrite({ builderPrompt: builder, rewrite: astra, pictureCount: 9 });
  expect(r.ok).toBe(true);
  if (r.ok) { expect(r.prompt.startsWith("【Generation Goal】")).toBe(true); expect(r.prompt).not.toContain("could not automatically update"); }
});
it("refuses a changed spoken line", () => expect(check(astra.replace("{my skin feels so tight.}", "{my skin feels tight.}"))).toEqual({ ok: false, reason: "spoken-lines" }));
it("refuses a spoken line moved to another shot", …"spoken-lines");   // swap the {…} of the 2–4s and 5–7s shots
it("refuses a spoken line of its own", …"spoken-lines");             // add `{Buy it now.}` under 【Sound and Dialogue】
it("takes curly quotes as the same words", …ok true);               // builder `{It's quick.}` vs rewrite `{It’s quick.}`
it("passes a reel where nobody speaks", …ok true);                   // both with every {…} removed
it("refuses a speaking rewrite of a silent reel", …"spoken-lines");
it("refuses a changed time", …"shot-times");                         // `2–4s:` → `2–5s:`
it("refuses a dropped shot and an added shot", …"shot-times");
it("reads a hyphen or a dash, with or without spaces", …ok true);    // `0-2s:`, `0 – 2 s:`, `[0–2s]`
it("reads a time after a shot number", …ok true);                    // `Shot 1 | 0–2s` on its own line, the words on the next; use fixtures/rewrite-astra-storyboard.txt
it("refuses a picture that was not sent", …"pictures");              // `@Image 10`, and `@Image 0`; with pictureCount 9
it("refuses nothing but a note", …"empty");
it("refuses more than 12,000 characters", …"too-long");
it("unwraps a code fence", …ok true);
it("the brief carries the prompt and the picture count", () => {
  const b = rewriteBrief("PROMPT", 9);
  expect(b).toContain("@Image 1 to @Image 9"); expect(b.endsWith("PROMPT")).toBe(true); expect(b).not.toContain("Self-update");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip/__tests__/rewrite-check.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.** The rules the signature does not fix:
  - A shot line is one matching `/^\W{0,3}(?:shot\s+\d+\W{1,4})?(\d+)\s*s?\s*[-–—]\s*(\d+)\s*s\b/i`: the time range at the start of a line, with or without `Shot N |` before it. GPT-6.3 Astra has written both `0–2s: …` and `Shot 1 | 0–2s` (the shot's words on the next line) from the same skill on the same day. A shot's block runs to the next shot line, or to a line starting with `【`.
  - A spoken line is each `/\{([^{}]*)\}/g` match. Two are the same when equal after turning `’‘` into `'` and `“”` into `"`, collapsing whitespace and trimming.
  - Pass only when: the two prompts have the same list of (start, end); each shot has the same spoken lines in the same order; the rewrite has no `{…}` outside a shot's block; every `/@Image\s*(\d+)/g` number is from 1 to `pictureCount`; the cleaned text is not empty and at most `REWRITE_MAX_CHARS`. Check in the order empty, too-long, shot-times, spoken-lines, pictures.
  - `rewriteBrief` is these lines joined by `\n`: `Apply the skill in your instructions to one task.` / `The user's input is the prompt below. It is a video generation task with no reference video. It was submitted with N reference images, in this upload order: @Image 1 to @Image N. Each image follows its name below. Look at them, as the skill's "Assets Are Readable" state requires.` / `Follow the skill exactly as written: its principles, asset-role rules, templates, output contract and final checklist. Add no improvement of your own that the skill does not call for, and leave out nothing it requires.` / `Return the optimized prompt only, as plain text. Put nothing before it and nothing after it: no note, no heading of your own, no code fence.` / empty / `The user's input:` / empty / the prompt. With `pictureCount` 0 the second line says `It was submitted with no reference images.` and stops there.
- [ ] **Step 4: Run** the test file. Expected: PASS.

### Task 4: The rewrite call

**Files:**
- Create: `src/lib/reels/clip/rewrite.ts`
- Test: `src/lib/reels/clip/__tests__/rewrite.test.ts`, `src/lib/reels/clip/__tests__/rewrite.live.test.ts`

**Interfaces:**
- Consumes: `SEEDANCE_SKILL` (Task 2); `rewriteBrief`, `checkRewrite`, `RewriteRefusal` (Task 3); `ASTRA_MODEL_ID` (Task 1); `createOpenAI`; `openAiCost`, `RecordFor` from `@/lib/generations/record-for`; `recordProviderCost`.
- Produces:
```ts
export const REWRITE_MODEL = "gpt-6.3-astra";
export const REWRITE_TIMEOUT_MS = 120_000;
export type ClipRewrite =
  | { outcome: "used"; prompt: string; reason: null; seconds: number; usage: Record<string, unknown> | null }
  | { outcome: "refused"; reason: RewriteRefusal; seconds: number; usage: Record<string, unknown> | null }
  | { outcome: "failed"; reason: "timeout" | "error"; seconds: number; usage: null };
/** Never throws. One request, never retried. Records what the request cost whenever the model answered, used or not. */
export async function rewriteClipPrompt(
  args: { builderPrompt: string; referenceUrls: readonly string[]; recordFor?: RecordFor },
  deps?: { create?: (body: unknown, options: unknown) => Promise<{ choices: { message: { content: string | null } }[]; usage?: unknown }>; record?: typeof recordProviderCost; now?: () => number },
): Promise<ClipRewrite>;
```

- [ ] **Step 1: Write the failing tests** (`create` and `record` injected, fixtures from Task 3):
  - sends model `gpt-6.3-astra`, a system message equal to `SEEDANCE_SKILL`, and a user message whose content is the brief text, then for each URL a `{ type: "text", text: "@Image N:" }` followed by `{ type: "image_url", image_url: { url } }`; options `{ timeout: 120_000, maxRetries: 0 }`.
  - a good answer returns `outcome: "used"` with the cleaned prompt, and `record` is called once with `type: "clip_prompt"`, `modelId: "openai:gpt-6.3-astra"`.
  - an answer that changes a spoken line returns `outcome: "refused", reason: "spoken-lines"`, and `record` is still called once.
  - `create` rejecting with an error whose name is `APIConnectionTimeoutError` returns `outcome: "failed", reason: "timeout"`; any other rejection `reason: "error"`; `record` not called; nothing is thrown.
  - `record` rejecting does not change the result.
  - no `recordFor` given: `record` not called.
- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip/__tests__/rewrite.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** with `createOpenAI({ maxRetries: 0 }).chat.completions.create` as the default `create`. `seconds` is wall time, rounded.
- [ ] **Step 4: Write the live test** (`rewrite.live.test.ts`, skipped unless `CLIP_REWRITE_EVAL=1`, header comment with the command and "paid, one GPT-6.3 Astra call, about $0.37, no clip is made"): reads `fixtures/rewrite-builder.txt` and a JSON list of picture URLs from the path in `CLIP_REWRITE_REFS`, calls `rewriteClipPrompt` with the real client and no `recordFor`, expects `outcome` to be `"used"`, and prints `seconds`, `usage` and the prompt's length.
- [ ] **Step 5: Run** the unit test file. Expected: PASS. (The live test runs in Task 9.)

### Task 5: What a clip keeps about its prompt, and how it is read

**Files:**
- Modify: `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/clip/rows.ts`, `src/lib/reels/clip/models.ts`
- Test: `src/lib/reels/clip/__tests__/rows.test.ts`

**Interfaces:**
- Produces:
```ts
// schema.ts
export type ClipStepKey = "prompt" | "clip";
export type ClipStep = { key: ClipStepKey; result: string | null };
/** Who wrote the prompt that was sent: the rewrite, or the app's own after a rewrite that was not used. */
export type ClipWriter = "rewrite" | "own";
/** Kept under `rewrite` in a run's inputs_snapshot (and so in the version's inputs_used). Never sent to the browser. */
export type ClipRewriteRecord = { model: string; skill: string; outcome: "used" | "refused" | "failed"; reason: string | null;
  builderPrompt: string; seconds: number; usage: Record<string, unknown> | null };
// ClipSent gains `writer: ClipWriter | null`; ReelClip gains `steps: ClipStep[]`.
// constants.ts
export const CLIP_STEP_LABEL: Record<ClipStepKey, { now: string; done: string }> = {
  prompt: { now: "Writing the prompt…", done: "Prompt written" }, clip: { now: "Making the clip…", done: "Clip made" } };
export const CLIP_PROMPT_RESULT: Record<ClipWriter, string> = { rewrite: "In Seedance's own form", own: "The rewrite could not be used, so the app's own prompt was sent" };
export const CLIP_WRITER_LINE: Record<ClipWriter, string> = { rewrite: "Rewritten by GPT-6.3 Astra from the app's own prompt.", own: "The rewrite could not be used, so the app's own prompt was sent." };
// rows.ts
export function readClipSteps(inputs: unknown): ClipStep[];   // [] for anything that is not a list of { key: "prompt" | "clip", result: string | null }
// models.ts
export function rewritesPrompt(modelId: ClipModelId): boolean; // true for SEEDANCE_MODEL_ID only
```

- [ ] **Step 1: Write the failing tests** in `rows.test.ts`:
  - `readClipSteps` returns the steps kept, drops an entry with an unknown key, and returns `[]` for `undefined`, `{}`, `{ steps: "x" }`.
  - `readClipSent` gives `writer: "rewrite"` for `rewrite.outcome: "used"`, `"own"` for `"refused"` and `"failed"`, and `null` when no `rewrite` is kept (a clip made before this change).
  - `toReelClips`: a running run carries `steps` from its inputs; a ready clip and a failed run carry `[]`; the clip handed out never has a `builderPrompt` anywhere in it (`JSON.stringify(clips)` does not contain the fixture's builder prompt).
- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip/__tests__/rows.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Fix every place that builds a `ClipSent` or `ReelClip` in tests and fixtures (`tsc` names them).
- [ ] **Step 4: Run** `npx vitest run src/lib/reels && npx tsc --noEmit -p .`. Expected: PASS, exit 0.

### Task 6: The background step

**Files:**
- Create: `src/lib/reels/clip/prompt-run.ts`, `trigger/template-reel-clip-prompt.ts`
- Modify: `src/lib/db/generations.ts`, `src/lib/reels/clip/start.ts`
- Test: `src/lib/reels/clip/__tests__/prompt-run.test.ts`, `src/lib/reels/clip/__tests__/start.test.ts`

**Interfaces:**
- Consumes: `rewriteClipPrompt`, `ClipRewrite` (Task 4); `ClipStep`, `ClipRewriteRecord`, `CLIP_PROMPT_RESULT`, `readClipSteps`, `rewritesPrompt` (Task 5); `SEEDANCE_SKILL_VERSION` (Task 2); `ASTRA_MODEL_ID` (Task 1); `postGenerationWebhookSafely`; `CLIP_FAILED`.
- Produces:
```ts
// db/generations.ts
/** A running run's inputs_snapshot; null when the run is gone or no longer running. */
export async function getRunningInputs(generationId: string): Promise<Record<string, unknown> | null>;
/** Replaces a run's inputs_snapshot, only while it is still running. */
export async function setRunningInputs(generationId: string, inputs: Record<string, unknown>): Promise<void>;
// prompt-run.ts
export type ClipPromptPayload = { generationId: string; modelId: string; prompt: string; referenceUrls: string[]; params: Record<string, unknown>; recordFor: RecordFor };
export type ClipPromptDeps = {
  rewrite: typeof rewriteClipPrompt;
  getInputs: typeof getRunningInputs; saveInputs: typeof setRunningInputs;
  /** Starts video-generate for this run. Called at most once. */
  startVideo: (video: { generationId: string; modelId: string; prompt: string; referenceUrls: string[]; params: Record<string, unknown>; mockMode: false }) => Promise<void>;
  /** Fails the run and gives its credits back (the generation webhook's "failed"). */
  fail: (generationId: string, error: string) => Promise<void>;
  log: (message: string, data?: Record<string, unknown>) => void;
};
export async function runClipPrompt(payload: ClipPromptPayload, deps: ClipPromptDeps): Promise<{ sent: "rewrite" | "own" }>;
/** After the task has died: fails the run unless its clip step was already written. */
export async function failIfClipNotStarted(generationId: string, deps: Pick<ClipPromptDeps, "getInputs" | "fail">): Promise<void>;
```
- The task: id `template-reel-clip-prompt`, `maxDuration: 300`, `retry: { maxAttempts: 1 }`; `startVideo` is `tasks.trigger("video-generate", video, { idempotencyKey: \`reel-clip-${generationId}\` })`; `onFailure` calls `failIfClipNotStarted`.

- [ ] **Step 1: Write the failing tests** in `prompt-run.test.ts` (all deps are `vi.fn()`; `getInputs` resolves `{ prompt: "BUILDER", referenceUrls: […], clip: {…}, steps: [{ key: "prompt", result: null }] }`):
  - rewrite used: `saveInputs` is called once, before `startVideo`, with the same inputs plus `prompt: "REWRITE"`, `steps: [{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }]` and `rewrite: { model: "openai:gpt-6.3-astra", skill: "sd25-pe 0.1.1", outcome: "used", reason: null, builderPrompt: "BUILDER", seconds, usage }`; `startVideo` gets `prompt: "REWRITE"` and `mockMode: false`; returns `{ sent: "rewrite" }`.
  - rewrite refused (`reason: "spoken-lines"`): `prompt` stays `"BUILDER"`, the prompt step's result is `The rewrite could not be used, so the app's own prompt was sent`, `rewrite.outcome` is `"refused"` with its reason; `startVideo` gets `"BUILDER"`; returns `{ sent: "own" }`.
  - rewrite failed (`timeout`): the same, with `outcome: "failed"`.
  - `saveInputs` rejects after a used rewrite: `startVideo` is still called once, with `"BUILDER"`; returns `{ sent: "own" }`.
  - `getInputs` resolves `null` (the run is gone or already failed): nothing is saved, `startVideo` is not called, `fail` is not called.
  - `startVideo` rejects: `fail(generationId, CLIP_FAILED)` is called once; nothing is thrown.
  - `rewrite` is given `builderPrompt: payload.prompt`, `referenceUrls: payload.referenceUrls`, `recordFor: payload.recordFor`.
  - `failIfClipNotStarted`: calls `fail(generationId, CLIP_FAILED)` when the kept steps have no `clip` step; calls nothing when they have one, and nothing when `getInputs` resolves `null`.
- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip/__tests__/prompt-run.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `runClipPrompt`, `failIfClipNotStarted` and the two database functions** (`setRunningInputs` updates `inputs_snapshot` `where id = … and status = 'running'`; select only `inputs_snapshot`).
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Add the failing tests to `start.test.ts`:**
  - Seedance, not mock: `trigger` is called with `"template-reel-clip-prompt"` and `{ generationId, modelId, prompt, referenceUrls, params, recordFor: { orgId, clientId, userId, userEmail } }`; `insertGeneration`'s `inputsSnapshot.steps` is `[{ key: "prompt", result: null }]`.
  - Happy Wan: `trigger` is called with `"video-generate"` and today's payload; `inputsSnapshot` has no `steps`.
  - Seedance with `mock: true`: `"video-generate"` with `mockMode: true`; no `steps`.
- [ ] **Step 6: Run** `npx vitest run src/lib/reels/clip/__tests__/start.test.ts`. Expected: the three new tests FAIL.
- [ ] **Step 7: Change `startClip`** to branch on `rewritesPrompt(body.modelId) && args.mock !== true`. Update the log line 5 to name the task started.
- [ ] **Step 8: Load the `trigger-authoring-chat-agent` skill, then write `trigger/template-reel-clip-prompt.ts`** in the shape of `trigger/template-reel-finish.ts` (dynamic imports; `fail` is `postGenerationWebhookSafely({ generationId, status: "failed", error }, "clip prompt")`; `log` is `logger.info`).
- [ ] **Step 9: Run** `npx vitest run src/lib/reels && npx tsc --noEmit -p .`. Expected: PASS, exit 0.

### Task 7: The board says what is happening

**Files:**
- Create: `src/components/template-reels/make/clip-lines.tsx`
- Modify: `src/components/template-reels/make/clip-player.tsx`, `src/components/template-reels/make/make-it-row.tsx`, `src/components/template-reels/make/clip-prompt.tsx`
- Test: `src/components/template-reels/make/__tests__/clip-lines.test.tsx`, `src/components/template-reels/make/__tests__/clip-prompt.test.tsx`

**Interfaces:**
- Consumes: `ClipStep`, `CLIP_STEP_LABEL`, `CLIP_WRITER_LINE`, `ReelClip.steps`, `ClipSent.writer` (Task 5); `ThreadStatusLines`, `StatusLine`.
- Produces: `clipLines(steps: readonly ClipStep[]): StatusLine[]` and `<ClipLines steps={…} />`; `ClipPlayer` gains `making?: ReactNode`, shown under the frame only while `view.state === "making"`.

- [ ] **Step 1: Write the failing tests**

```ts
it("a clip with no steps is being made", () => expect(clipLines([])).toEqual([{ text: "Making the clip…", state: "running" }]));
it("the prompt is being written", () => expect(clipLines([{ key: "prompt", result: null }])).toEqual([{ text: "Writing the prompt…", state: "running" }]));
it("the prompt is written and the clip is being made", () =>
  expect(clipLines([{ key: "prompt", result: "In Seedance's own form" }, { key: "clip", result: null }])).toEqual([
    { text: "Prompt written · In Seedance's own form", state: "done" }, { text: "Making the clip…", state: "running" }]));
```
In `clip-prompt.test.tsx`: the drawer shows `Rewritten by GPT-6.3 Astra from the app's own prompt.` for `writer: "rewrite"`, the other sentence for `"own"`, and neither for `null`; Copy still gives `sent.prompt` exactly.

- [ ] **Step 2: Run** `npx vitest run src/components/template-reels/make`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** `clipLines` follows `finishLines` (`finish-lines.tsx`). In `make-it-row.tsx` pass `making={view.newest && <ClipLines steps={view.newest.steps} />}` to `ClipPlayer`. In `ClipPromptBody` the writer line is one `<p className="text-base text-muted-foreground">` directly under the "The exact prompt sent" row.
- [ ] **Step 4: Run** `npx vitest run src/components/template-reels && npx eslint src/components/template-reels/make`. Expected: PASS, no warnings.

### Task 8: By shot reads a rewritten prompt

**Files:**
- Modify: `src/lib/reels/clip/prompt-parts.ts`, `src/components/template-reels/make/clip-prompt-text.tsx`, `src/components/template-reels/make/clip-prompt-pictures.tsx` (only if its test needs it)
- Test: `src/lib/reels/clip/__tests__/prompt-parts.test.ts`, `src/components/template-reels/make/__tests__/clip-prompt.test.tsx`

**Interfaces:**
- Produces: `PromptPart` gains `{ kind: "heading"; text: string }` (a line that is `【…】`). In a prompt that has at least one such line, a shot is a line matching Task 3's shot pattern, and the lines after it, up to the next shot or heading, are its rows: `Sound: X` becomes `{ label: "Sound", text: "X" }`; any other line becomes `{ label: "", text: line }`. A prompt with no `【` line is read exactly as today.

- [ ] **Step 1: Write the failing tests** with `fixtures/rewrite-astra.txt` (cleaned):
  - nine shot parts, times `0–2 s` … `15–16 s`; the first has opening starting `Direct cut to an eye-level`, rows `[{ label: "Sound", text: "<Soft robe rustling.>" }, { label: "", text: "The woman speaks on screen in natural conversational English, with a slightly hurried morning delivery: {Rushing for the morning train,}" }]`.
  - every `【…】` line of the prompt is a `heading` part, in the order written.
  - "loses no word": joining every part's words back (heading text; text; for a shot its time line's own words, opening and rows) contains every non-space character of the prompt, in order. Reuse the existing "loses no word" helper.
  - `pictureLines(astra)` is the index just after the last line before the first shot that names an `@Image`.
  - `rewrite-astra-storyboard.txt`: nine shot parts too. There the shot line holds only `Shot 1 | 0–2s`, so its opening is empty and the shot's words are its first row (`{ label: "", text: … }`); the time shown is `Shot 1 · 0–2 s`.
  - the builder fixture and the old-form case still give exactly what they give today (existing tests untouched).
- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip/__tests__/prompt-parts.test.ts`. Expected: new tests FAIL.
- [ ] **Step 3: Implement.** `ClipPromptText` draws a heading as `<h4 className="mt-3 font-display text-lg font-semibold">`.
- [ ] **Step 4: Run** `npx vitest run src/lib/reels src/components/template-reels`. Expected: PASS.

### Task 9: Record the decision, and prove it end to end

**Files:**
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7, append D744), `docs/database-schema.md` (what a reel's video run keeps in `inputs_snapshot`: `steps`, `rewrite`)

- [ ] **Step 1: Append D744** to §7 in the log's form (Decision / Why / Rejected / Refines D560, D733, D735, D736, D743 / Originated → this spec). Rejected: inside the press; at board time; a builder-only rewrite; charging the brand; keeping a rewrite for Make it again. Say that D743's wording is what the rewrite is given and what is sent when it is not used.
- [ ] **Step 2: Run everything:** `npx vitest run src/lib/reels src/components/template-reels src/app/api/clients src/lib/ai-models src/prompts src/lib/generations`, `npx tsc --noEmit -p .`, `npx eslint src/lib/reels src/components/template-reels src/prompts trigger`. Expected: all pass, exit 0, no warnings.
- [ ] **Step 3: One live rewrite, text only** (about $0.37, no clip): `CLIP_REWRITE_EVAL=1 CLIP_REWRITE_REFS=C:/tmp/reel-quality-path/refs/clip-refs.json npx vitest run src/lib/reels/clip/__tests__/rewrite.live.test.ts` with the staging env loaded. Expected: `outcome: "used"`; note the seconds, the tokens and whether the stray note came back. If it is refused, read why before changing any rule.
- [ ] **Step 4: Update the workflow page** (`C:\tmp\reel-flow\gen.mjs`): step 13 from "Not built · designed 2 January" to "Built on a branch · not on staging yet" (the `branch` flag), and republish the same artifact.
- [ ] **Step 5: Report to Cyril** what was built, what was run, and what is owed from him: applying 0136 and 0137, a commit and merge when he wants it, and one real clip on staging (the app's first rewritten clip), since a background clip never completes on localhost.
