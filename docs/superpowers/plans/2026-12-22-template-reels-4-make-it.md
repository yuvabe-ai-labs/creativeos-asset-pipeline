# Reels from a template, slice 4: Make it — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Under each rough board a person picks a video model, a shape and an avatar, presses Make it once, and gets that reel's clip of about 20 s, kept as a version, with Make it again and Try again.

**Architecture:** No new table (D711). Each press of Make it is an ordinary `generations` row owned by the reel, started by the existing `video-generate` background task and finished by the existing webhook, which learns that a reel is a valid owner. A finished clip is a row of the canvas's versions table, `node_versions`, owned by the reel instead of a node. A clip being made or failed is the reel's video generation, as a canvas video is, so a clip has no status of its own and the existing sweep handles a stuck one. Charging a finished video stays in one function shared with canvas videos. Nothing about review is built.

**Tech Stack:** Next.js (this repo's version: read `node_modules/next/dist/docs/` before writing route or page code), Supabase through the service role, Trigger.dev (`video-generate`, unchanged), TanStack Query v5, vitest, shadcn/Base UI controls.

**Spec:** `docs/superpowers/specs/2026-12-22-template-reels-make-it-design.md` (decisions D704–D710). Slice 3's spec and plan are the model for style: `docs/superpowers/plans/2026-12-22-template-reels-3-ideas-boards.md`. Screens: board [3a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-87905d457ee6) (the Make it row) and [4a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-59ef20438841) (the clips). Build the screens to match the boards exactly.

## Global Constraints

- Work only in `.claude/worktrees/template-reels`, branch `feat/template-reels`. Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"` (a lower-case `c:` folder breaks every vitest file).
- Never run SQL or apply a migration; Cyril applies them. Never push; ask first. Never commit `.env.example` or `.env.local`; add files by path, never `git commit -a`. Never copy from `spikes/`.
- Load the `database-schema` skill before Task 1. Next migration is `0128` (check `git ls-tree --name-only origin/staging supabase/migrations/ | tail -3` first). **D711** is already in the ADR log; the next free number is **D703**.
- The three models, and no others: `SEEDANCE_MODEL_ID`, `HAPPY_WAN_MODEL_ID`, `HAPPY_WAN_PRIME_MODEL_ID` from `src/lib/ai-models/model-ids.ts`. The two shapes: `"9:16"` (default) and `"16:9"`.
- **A clip is never paid for twice and a failed clip is always refunded.** One attempt per run (the task already has `maxAttempts: 1`); never retry after the provider answered.
- **Canvas videos and canvas versions must not change.** Task 1 touches `node_versions`, `src/lib/db/versions.ts` and `src/lib/db/generations.ts`; Task 3 touches `src/lib/generations/complete.ts`. Their existing tests must pass unchanged before and after.
- **A reel's versions and video runs are read on the server only.** The browser's read rules go through the node, so it never sees them; do not add a policy or a Realtime subscription for them.
- Screen words: "avatar" (never presenter), "clip", "reel", "board", "version". Never job, batch, generation, scaffold, fixed, variable. No confirm step, no "Not yet", no Stop, no Send for client review.
- Controls are shadcn primitives from `src/components/ui/*` only (`Button`, `ToggleGroup`, `Checkbox`); Lucide icons at 1.5 stroke; colours through the CSS variables. A screen file must not import from a server-only module (only `npm run build` catches it).
- Data: services in `src/services/reels.service.ts`, keys and hooks in `src/hooks/queries/reels.ts`, components call the hooks. No per-reel request on mount: the page's one read (`useBatch`) carries the clips.
- Routes: `withClient`, `withTryCatch`, `apiError`, `apiOk`. Independent reads in `Promise.all`. IDs and URLs from the browser are checked against the reel.
- Video never completes on localhost. Tests use stand-ins; the click-through happens on staging (Task 9).

## Review Focus

1. **Make it pressed twice, or in two tabs:** one clip, one charge. (Task 1's unique index on the reel's running video generation, Task 4's test.)
2. **A clip whose run died silently:** after the stuck-video sweep fails and refunds its generation, the reel reads as failed with Try again, and a new clip can start. A run that died before it reserved anything is not seen by the sweep: Make it fails it after `CLIP_STUCK_MS`. (Tasks 1 and 4.)
3. **A late or repeated webhook for a reel's clip:** nothing is charged twice and no second version is written. (Task 3.)
6. **A canvas never sees a reel's version:** not in a version list, the approval queue, an approval or label action, or the browser. (Task 1's checked list and Step 6.)
4. **A board whose seconds don't fit the model, or a Seedance clip with every picture unticked:** refused before anything is recorded or reserved. (Tasks 2 and 4.)
5. **A picture or avatar address sent by the browser that is not this reel's or this brand's:** refused. (Task 4.)

---

### Task 1: A reel's clips in the canvas's versions table (migration 0128, types, database functions)

**Files:**
- Create: `supabase/migrations/0128_reel_clip_versions.sql`, `src/lib/reels/clip/rows.ts`, `src/lib/reels/__tests__/migration-0128.test.ts`, `src/lib/reels/clip/__tests__/rows.test.ts`
- Modify: `src/lib/db/versions.ts` (+ `versions.test.ts`), `src/lib/db/generations.ts` (+ its test), `src/lib/db/types.ts`, `src/lib/db/reels.ts`, `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/rules.ts` (+ its test), `docs/database-schema.md`, `docs/auth-production-migration.md`, `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (D711, only if Step 6 finds more)

**No new table (D711).** Cyril chose this on 2026-12-22. A finished clip is a row of `node_versions` owned by its reel instead of a node. A clip being made, or one that failed, is not a version: it is the reel's video row in `generations`, exactly as a canvas video that is running or failed is. So a clip has no status column of its own.

**What was checked in the code before choosing this:**

- `set_node_version_org_id` (0030) finds the agency through the node. It learns to find it through the reel.
- `touch_canvas_via_node` (0008) updates `canvases … where n.id = coalesce(new.node_id, old.node_id)`: with no node it changes nothing. Left as it is.
- The approval queue (`review_queue_items`, 0031/0032) joins `nodes.active_version_id` to a version, so a version with no node never appears in it or in `org_review_counts`.
- The browser's read rule (0065) is `node_client_id(node_id) in (select auth_client_ids())`: null for a reel's version, so the browser never reads one, by a query or over Realtime. Reel versions are read on the server only. The same holds for a reel's `generations` rows today.
- Every action that takes a version id from the browser (`approval.ts`, `eval.ts`) resolves it in `src/lib/permissions/targets.ts` with `nodes!inner`, which finds nothing for a reel's version, so it is refused.
- Every route that reads a version by id (`compose/select`, `composite-generate`, `image-generate`, `lip-sync`, `video-edit`, `dubbing/complete.ts`, `dubbing/source.ts`) already compares `version.node_id` with its node.
- Every other read of the table filters by `node_id` or by ids taken from a canvas.

**D711 is already recorded in the ADR log** (2026-12-22). If Step 6 finds a reader of the table that is not in the list above, add it to D711's "Why".

**Interfaces — Produces:**

```ts
// src/lib/db/types.ts
// NodeVersionRow gains `reel_id: string | null`. `node_id` stays `string` on this type: every
// canvas read returns canvas rows. A reel's versions are read only through ReelVersionRow.
export type ReelVersionRow = Pick<NodeVersionRow, "id" | "inputs_used" | "params_used" | "model_used" | "output" | "created_at"> & { reel_id: string };
/** A reel's video run, as read for its clip state. */
export type ReelVideoRun = Pick<GenerationRow, "id" | "status" | "error" | "model_used" | "params_snapshot" | "inputs_snapshot" | "version_id" | "created_at"> & { reel_id: string };

// src/lib/db/versions.ts
// insertVersion takes `nodeId?: string; reelId?: string` and throws unless exactly one is given.
export async function listReelVersions(reelIds: string[]): Promise<ReelVersionRow[]>; // one query, error is null, oldest first, only the columns above

// src/lib/db/generations.ts
/** Each reel's newest video run (one row per reel, through the SQL function, so the row limit never cuts it). */
export async function latestReelVideoRuns(reelIds: string[]): Promise<Map<string, ReelVideoRun>>;
/** True when the insert failed on `generations_one_reel_video_running` (Postgres code 23505). */
export function isReelVideoBusy(error: unknown): boolean;
/** A reel's video run still `running` past CLIP_STUCK_MS is failed (the caller refunds it). Returns its id and org, or null. */
export async function failStaleReelVideo(reelId: string, nowMs?: number): Promise<{ generationId: string; orgId: string } | null>;

// src/lib/reels/schema.ts
export type ClipStatus = "making" | "ready" | "failed";
export type ClipShape = "9:16" | "16:9";
/** Who is on screen: one of the brand's avatars, or a picture used for this reel only. */
export type ClipAvatar = { kind: "avatar"; avatarId: string; url: string } | { kind: "picture"; url: string };
/** What a clip was made from, kept under `clip` in the run's inputs_snapshot and so in the version's inputs_used. */
export type ClipRecord = { shape: ClipShape; seconds: number; avatar: ClipAvatar | null; skipped: string[]; pictures: string[]; shots: ShotText[] };
/** `id` is the version's id when ready, the run's id when making or failed.
 *  `version` counts the reel's ready clips from 1, oldest first; null unless ready. */
export type ReelClip = { id: string; status: ClipStatus; error: string | null; modelId: string; shape: ClipShape;
  seconds: number; videoUrl: string | null; avatar: ClipAvatar | null; skipped: string[]; version: number | null; createdAt: string };
// Reel gains:    clips: ReelClip[] (the ready ones oldest first, then the one being made or failed, if any);  pictures: string[]
// ReelRow gains: clip: ClipStatus | null (from its newest video run; null when it has none)

// src/lib/reels/constants.ts
export const CLIP_STUCK_MS = 70 * 60 * 1000; // the sweep refunds a reserved video at 50 minutes and runs every 15; this covers a run that never reserved
export const CLIP_STOPPED = "This clip stopped. Nothing was charged. Try again.";
export const CLIP_FAILED = "Could not make this clip. Nothing was charged. Try again.";
export const CLIP_PERSON_REFUSED = "Seedance refused a picture that shows a person. Nothing was charged. Untick that picture on the board, or try again.";
export const CLIP_BUSY = "This reel's clip is still being made.";

// src/lib/reels/clip/rows.ts (no server-only: pure)
export function readClipRecord(inputs: unknown): ClipRecord | null;                 // loose: wrong shapes become null, [] or defaults
export function clipErrorText(raw: string | null): string;                           // one of the three sentences above when raw is one of them, else CLIP_STOPPED
export function toReelClips(versions: readonly ReelVersionRow[], run: ReelVideoRun | null): ReelClip[];
//   every version → a ready clip, numbered from 1 (videoUrl = output, seconds = params_used.durationSeconds);
//   run running → one more, making;  run failed → one more, failed, with clipErrorText;  run succeeded → nothing more (its version is already there)
export function clipStateOf(run: Pick<ReelVideoRun, "status"> | null): ClipStatus | null; // running → making, succeeded → ready, failed → failed

// src/lib/reels/rules.ts
export function latestClip(clips: readonly ReelClip[]): ReelClip | null;        // the last of the list
export function latestReadyClip(clips: readonly ReelClip[]): ReelClip | null;
export function isReelBusy(reel: { status: ReelStatus; clips: readonly { status: ClipStatus }[] }): boolean; // board live, or a clip making
export function reelGroup(row: { status: ReelStatus; clip: ClipStatus | null }): ReelGroup;
//   board writing/drawing or clip making → "working";  board failed or clip failed → "needs_you";
//   clip ready → "done";  otherwise (board ready, no clip) → "needs_you"
```

- [ ] **Step 1: Write the migration test** `migration-0128.test.ts`, in the style of the 0127 text test. The file: has `alter table node_versions alter column node_id drop not null`; adds `reel_id uuid references template_reels(id) on delete cascade` with `add column if not exists`; drops then adds the constraint `node_versions_one_owner check (num_nonnulls(node_id, reel_id) = 1)`; has `create index if not exists node_versions_reel_idx on node_versions (reel_id, created_at) where reel_id is not null`; has `create or replace function set_node_version_org_id` whose body reads `from template_reels`; has `create unique index if not exists generations_one_reel_video_running on generations (reel_id) where reel_id is not null and type = 'video' and status = 'running'`; creates `template_reel_latest_video(p_reel_ids uuid[])` with `security definer`, `set search_path = public`, the revoke from `public, anon, authenticated` and the grant to `service_role`; ends with `notify pgrst, 'reload schema';`; and never contains `create table`, `create policy` or `touch_canvas`.
- [ ] **Step 2: Run it** — `npx vitest run src/lib/reels/__tests__/migration-0128.test.ts` → FAIL (no file).
- [ ] **Step 3: Write `0128_reel_clip_versions.sql`.** Header comment in 0127's style: what a reel's version is, that the browser never reads one, and what `inputs_used.clip` holds. Then, in this order:

```sql
alter table node_versions alter column node_id drop not null;
alter table node_versions add column if not exists reel_id uuid references template_reels(id) on delete cascade;
alter table node_versions drop constraint if exists node_versions_one_owner;
alter table node_versions add constraint node_versions_one_owner check (num_nonnulls(node_id, reel_id) = 1);
create index if not exists node_versions_reel_idx on node_versions (reel_id, created_at) where reel_id is not null;

create or replace function set_node_version_org_id() returns trigger
language plpgsql as $$
begin
  if new.org_id is null and new.node_id is not null then
    select cl.org_id into new.org_id
      from nodes n
      join canvases cv on cv.id = n.canvas_id
      join clients  cl on cl.id = cv.client_id
     where n.id = new.node_id;
  elsif new.org_id is null and new.reel_id is not null then
    select r.org_id into new.org_id from template_reels r where r.id = new.reel_id;
  end if;
  return new;
end;
$$;

-- One clip being made per reel: Make it pressed twice, or in two tabs, starts one.
create unique index if not exists generations_one_reel_video_running
  on generations (reel_id) where reel_id is not null and type = 'video' and status = 'running';

create or replace function template_reel_latest_video(p_reel_ids uuid[])
returns table (id uuid, reel_id uuid, status text, error text, model_used text, params_snapshot jsonb,
               inputs_snapshot jsonb, version_id uuid, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select distinct on (g.reel_id) g.id, g.reel_id, g.status, g.error, g.model_used, g.params_snapshot,
         g.inputs_snapshot, g.version_id, g.created_at
    from generations g
   where g.reel_id = any(p_reel_ids) and g.type = 'video'
   order by g.reel_id, g.created_at desc
$$;
revoke all on function template_reel_latest_video(uuid[]) from public, anon, authenticated;
grant execute on function template_reel_latest_video(uuid[]) to service_role;

notify pgrst, 'reload schema';
```

  Check the column types of `generations.status`, `error` and `model_used` in 0007 and its later migrations and match the function's return types to them. No change to `template_reel_credits`, to any policy, or to `touch_canvas_via_node`.
- [ ] **Step 4: Write the failing tests.**
  - `versions.test.ts`: `insertVersion({ reelId })` inserts `reel_id` and a null `node_id`; with both ids, or neither, it throws before any insert. `listReelVersions([])` makes no query.
  - generations test: `isReelVideoBusy` is true for `{ code: "23505", message: '… "generations_one_reel_video_running"' }` and false for another 23505 and for any other error; `failStaleReelVideo` fails a run started 71 minutes ago and leaves one started 69 minutes ago.
  - `rows.test.ts`: `toReelClips` with two versions and a succeeded run gives two ready clips numbered 1 and 2; with a running run it adds a making clip with a null `version`; with a failed run whose error is the sweep's "Generation timed out — no response from provider" it adds a failed clip reading `CLIP_STOPPED`; a failed run reading `CLIP_PERSON_REFUSED` keeps that sentence. `readClipRecord` of a wrong shape gives a null avatar and `[]` skipped. `clipStateOf` for each status and null.
  - rules: `reelGroup` for each of the five cases in the comment above; `isReelBusy` true for a ready board with a making clip.
- [ ] **Step 5: Implement** the types, constants, rules, `rows.ts`, and the functions in `versions.ts` and `generations.ts`. Then make `withShots` in `src/lib/db/reels.ts` read `listReelVersions(ids)` and `latestReelVideoRuns(ids)` in its existing `Promise.all` and fill `Reel.clips` (through `toReelClips`) and `Reel.pictures`; make `listReelRows` add one `latestReelVideoRuns` to its `Promise.all` and fill `ReelRow.clip` with `clipStateOf`. Update every caller of `reelGroup` and every test fixture that builds a `Reel`, a `ReelRow` or a `NodeVersionRow`.
- [ ] **Step 6: Canvas versions must not change.** Run `grep -rn "node_versions" src trigger --include=*.ts --include=*.tsx -l` and confirm each file is in the checked list above; a file that is not gets the same check (does it filter by node, or compare the node?) and a line in D711. Then `npx vitest run src/lib/db src/lib/reels src/lib/permissions src/components/template-reels` → PASS; `npx tsc --noEmit` → clean.
- [ ] **Step 7: Docs.** `docs/database-schema.md`: bump "up to 0128"; under `node_versions` say a version belongs to a node or to a reel (`reel_id`, the check, the index, the trigger's second path, "a reel's versions are read on the server only"); under `generations` add the unique index and `template_reel_latest_video`. `docs/auth-production-migration.md`: section "Migration 0128" with apply order (after 0127), verify queries (`select count(*) from node_versions where node_id is null and reel_id is null` → 0; the constraint in `pg_constraint`; both indexes in `pg_indexes`) and rollback (drop the function and both indexes, drop the constraint, delete the reels' versions, drop `reel_id`, set `node_id` not null again, restore 0030's trigger function). The ADR log and the spec's §8 already say this (D711); change them only if Step 6 found something new.
- [ ] **Step 8: Commit** — `feat(reels): a reel's clips are versions in the canvas's versions table (0128, D711)`.

---

### Task 2: What a clip is made from (pure)

**Files:**
- Create: `src/lib/reels/clip/models.ts`, `src/lib/reels/clip/prompt.ts`, `src/lib/reels/clip/request.ts`, `src/lib/reels/clip/cost.ts`, tests beside them in `src/lib/reels/clip/__tests__/`

No reads, no writes, no `server-only`: the browser uses `models.ts`, `request.ts` (the checks) and `cost.ts`.

**Interfaces — Produces:**

```ts
// models.ts
export const CLIP_MODEL_IDS = [SEEDANCE_MODEL_ID, HAPPY_WAN_MODEL_ID, HAPPY_WAN_PRIME_MODEL_ID] as const;
export type ClipModelId = (typeof CLIP_MODEL_IDS)[number];
export const CLIP_DEFAULT_MODEL: ClipModelId = SEEDANCE_MODEL_ID;
export const CLIP_SHAPES = [{ id: "9:16", label: "Upright 9:16" }, { id: "16:9", label: "Wide 16:9" }] as const;
export const CLIP_DEFAULT_SHAPE: ClipShape = "9:16";
export const SEEDANCE_NO_PHOTO = "Seedance can't use a real person's photo.";
export function isClipModel(id: string): id is ClipModelId;
export function takesPhoto(modelId: ClipModelId): boolean;           // false for Seedance only
/** Whether this avatar can go to this model: a photo never goes to Seedance; a brand avatar goes to
 *  Seedance only when its front was made with Seedream (isSeedanceFaceModel on front.source.modelId). */
export function avatarFits(modelId: ClipModelId, avatar: ClipAvatar, madeWithSeedream: boolean): boolean;

// request.ts
export const CLIP_REFUSALS = {
  notReady: "Finish the board first.",
  noAvatar: "Choose an avatar first.",
  noPicture: "Keep at least one product picture ticked.",
  tooLong: (label: string, max: number) => `${label} makes up to ${max} s. Shorten the shots.`,
  tooShort: (label: string, min: number) => `${label} needs at least ${min} s. Lengthen the shots.`,
} as const;
export function clipSeconds(shots: readonly { text: { seconds: number } }[]): number;
/** The first reason Make it is off, or null. `limits` come from the model's catalog row
 *  (its duration param's min and max), `label` is the model's name. */
export function clipRefusal(args: { reel: Pick<Reel, "status" | "onScreen" | "shots">; modelId: ClipModelId; label: string;
  limits: { min: number; max: number }; avatar: ClipAvatar | null; pictureCount: number; skipped: readonly string[] }): string | null;
export function needsAvatar(onScreen: OnScreen): boolean;           // "person" only (D706: hands and none have no avatar part)
/** The pictures sent, in order: the product's pictures minus `skipped` (Seedance only; the other
 *  two send all), then the avatar's picture last. */
export function clipReferences(args: { modelId: ClipModelId; pictures: readonly string[]; skipped: readonly string[]; avatar: ClipAvatar | null }): { urls: string[]; avatarIndex: number | null };

// prompt.ts
export function clipPrompt(args: { modelId: ClipModelId; reel: Pick<Reel, "productName" | "place" | "sound" | "shots">;
  pictureCount: number; avatarIndex: number | null }): string;

// cost.ts
/** A clip's credits, or null while the price is not known. The same sum the server reserves. */
export function clipCredits(price: AiModelPrice | null, settings: CreditSettings | null,
  args: { seconds: number; resolution: string; audioEnabled: boolean; images: number }): number | null; // videoEstimateUsd then creditsFromUsd
```

**The prompt, exactly.** One block per line group, in this order:

1. The pictures, named in the model's own way: Seedance `@Image 1` … (1-based), HappyWan and Prime `Image 1` …. One sentence: `<names of the product pictures> show the product, <productName>. Keep it exactly as pictured.` and, when there is an avatar, `<name of the avatar picture> is the person on screen. Keep her or him the same in every shot.` (write "the person" neutrally: `Keep this person the same in every shot.`).
2. `Setting: <place>.` when place is not empty.
3. The shots, one line each, timed from the shots' own seconds, cumulative: Seedance `0-3s: …`, HappyWan and Prime `Shot 1 [0–3 s] …` (an en dash, a space before `s`). These are the forms `renderPlan` uses for `bare-timecode` and `wan-shot` (`src/lib/nodes/multishot-plan.ts:280-321`); take the form from `multishotCapabilityFor(modelId).shotFormat` so the two stay in step, and do not call `renderPlan` (it needs a canvas plan).
4. A shot's text is its words joined as sentences, in this order, empty ones left out: `begins`, `happens`, `Framing: …`, `Movement: …`, `Camera: …`, `Light: …`, `Product: …`, `Sound: …`, and, when `line` is not empty, `<speaker> says: "<line>"`.
5. Last line, always: `NO_ON_SCREEN_TEXT_LINE` (import it; grep `src/` for its home) and `Natural sound only. No music.`

- [ ] **Step 1: Write the failing tests.**
  - `clipPrompt` for Seedance with two pictures and an avatar: contains `@Image 1`, `@Image 2`, `@Image 3 is the person on screen`, a line starting `0-3s: ` and one starting `3-6s: ` for two 3 s shots, `says: "Twelve-hour shift."`, and ends with the no-music line; contains no `Shot 1 [`.
  - `clipPrompt` for HappyWan: `Image 1` (no `@`), `Shot 1 [0–3 s] `, `Shot 2 [3–6 s] `.
  - A shot with an empty `line` has no `says:`; a reel with `sound: "music"` has no `says:` at all and still ends with `No music.`
  - `clipReferences`: Seedance drops the skipped URLs and puts the avatar last with the right `avatarIndex`; HappyWan ignores `skipped`.
  - `clipRefusal`: returns `notReady` for a board that is writing, drawing or failed; `noAvatar` for `onScreen: "person"` with no avatar and null for `"hands"`; `noPicture` on Seedance when every picture is skipped (and not on HappyWan); `tooLong("Seedance 2.5", 30)` for 31 s; `tooShort` under the minimum; null for a good 20 s reel.
  - `avatarFits`: a picture never fits Seedance; a brand avatar fits Seedance only with `madeWithSeedream`; everything fits the other two.
  - `clipCredits` equals `creditsFromUsd(videoEstimateUsd(price, …), settings)` for a fixture price, and is null with a null price.
- [ ] **Step 2: Run** `npx vitest run src/lib/reels/clip` → FAIL.
- [ ] **Step 3: Implement the four files.**
- [ ] **Step 4: Run** the same command → PASS.
- [ ] **Step 5: Commit** — `feat(reels): what a clip is made from, by model (D704, D705)`.

---

### Task 3: A finished video may belong to a reel

**Files:**
- Modify: `src/lib/generations/complete.ts`, `src/lib/generations/complete.test.ts`, `src/lib/storage/index.ts` and `src/lib/storage/paths.ts` (+ their tests)
- Create: `src/lib/reels/clip/complete.ts`, `src/lib/reels/clip/__tests__/complete.test.ts`

**Interfaces:**
- Consumes: `insertVersion({ reelId })`, `CLIP_FAILED`, `CLIP_PERSON_REFUSED` (Task 1); `getReelForRun` (slice 3).
- Produces:

```ts
// src/lib/generations/complete.ts — extracted from the tail of completeGeneration ("4. Compute cost and mark succeeded"), behaviour unchanged
export async function settleFinishedVideo(args: { generation: GenerationRow; input: VideoGenerationSucceeded;
  storedVideoUrl: string; versionId?: string }): Promise<void>;
// src/lib/storage/index.ts
export async function uploadReelClip(args: { clientId: string; reelId: string; generationId: string; body: Buffer; contentType: string }): Promise<UploadResult>;
// src/lib/reels/clip/complete.ts (server-only)
export function plainClipFailure(raw: string): string; // CLIP_PERSON_REFUSED when raw contains "appear to show a real person" (explainSeedanceError's words), else CLIP_FAILED
export async function completeReelClip(generation: GenerationRow, input: CompleteGenerationInput,
  deps: { failAndRefund: (generationId: string, orgId: string, error: string) => Promise<void> }): Promise<void>;
```

`completeReelClip`, in order, the same steps the canvas's video takes with the reel in the node's place: read the reel (`getReelForRun(generation.reel_id)`); none, or its agency differs from `generation.org_id` → `failAndRefund` with a "Dropped:" reason, as the node path does. `input.status === "failed"` → log the raw reason, `failAndRefund(…, plainClipFailure(raw))`: the failed generation is the failed clip, nothing else is written. A result that is not a plain video (`!isVideoSucceeded(input)`) → fail and refund. Otherwise download with `videoDownloadHeaders(generation.model_used)`, `uploadReelClip`, then `insertVersion({ reelId, operatorUserId: generation.user_id, inputsUsed: generation.inputs_snapshot ?? {}, paramsUsed: { ...(generation.params_snapshot ?? {}), durationSeconds: input.durationSeconds }, modelUsed: generation.model_used, output: storedVideoUrl })`, then `settleFinishedVideo({ generation, input, storedVideoUrl, versionId: version.id })`. There is no active pointer to move: a reel's latest clip is its newest version. A failed download or upload → fail and refund with `CLIP_FAILED`. The already-ended check at the top of `completeGeneration` stays the only idempotency guard.

In `completeGeneration`, inside `if (!generation.node_id)`, before the voice-preview check: `if (generation.reel_id) { await completeReelClip(generation, input, { failAndRefund }); return; }`. Sketches never arrive here (they finish inside their own run), so a reel's generation at this webhook is always a clip. Check `GenerationRow` has `reel_id`; add it if 0127's code did not.

- [ ] **Step 1: Run the existing tests first** — `npx vitest run src/lib/generations/complete.test.ts` → PASS. Note the count.
- [ ] **Step 2: Extract `settleFinishedVideo`** with no behaviour change (the voice-change branches move with it). Run the same command → the same count PASS. Commit — `refactor(generations): settling a finished video is one function`.
- [ ] **Step 3: Write the failing tests** in `src/lib/reels/clip/__tests__/complete.test.ts` (stand-ins for the db, storage and fetch, in the style of `complete.test.ts`): a succeeded video for a reel's generation uploads under the reel, writes one version with `reelId`, the stored URL as its output and the reported seconds in `paramsUsed.durationSeconds`, and settles once with that version's id; a failed one refunds, fails the generation with `CLIP_FAILED` and writes no version; a raw error containing `appear to show a real person` gives `CLIP_PERSON_REFUSED`; a generation whose reel is of another agency is dropped and refunded; a provider download answering 500 refunds, fails the generation and writes no version. And in `complete.test.ts`: a generation with `reel_id` and no `node_id` is no longer answered with "has no node", and a second delivery for a generation that already succeeded settles nothing (Review Focus 3).
- [ ] **Step 4: Run** → FAIL. **Step 5: Implement** `uploadReelClip` (path helper `pathForReelClip({ clientId, reelId, generationId, ext })` beside `pathForVideoGen`, under the client's folder), `complete.ts`, and the branch. **Step 6: Run** `npx vitest run src/lib/generations src/lib/reels/clip src/lib/storage` → PASS.
- [ ] **Step 7: Commit** — `feat(reels): a finished video can belong to a reel (D710, D711)`.

---

### Task 4: Starting a clip (Make it, Try again, and the board's lock)

**Files:**
- Create: `src/lib/reels/clip/start.ts`, `src/lib/reels/clip/price.ts`, `src/app/api/clients/[id]/reels/[reelId]/clip/route.ts`, tests beside each
- Modify: `src/app/api/clients/[id]/reels/[reelId]/draw/route.ts`, `…/[reelId]/shots/[shotId]/route.ts`, `…/[reelId]/route.ts` (DELETE), their tests, `src/lib/permissions/route-coverage.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3; `videoRun`, `currentPrice`, `videoEstimateUsd`, `creditsFromUsd`, `creditSettingsAt`, `insertGeneration`, `reserveCredits`, `refundReservation`, `failGeneration`, `creditLimitError`, `getAvatar`, `isOwnStoredUrl`.
- Produces:

```ts
// POST /api/clients/:id/reels/:reelId/clip → 202 { clipId }   (clipId is the generation's id)
// MakeClipBody lives in src/lib/reels/schema.ts (the service and the row use it too)
export type MakeClipBody = { modelId: ClipModelId; shape: ClipShape;
  avatar: { kind: "avatar"; avatarId: string } | { kind: "picture"; url: string } | null; skipped: string[] };
// src/lib/reels/clip/start.ts (server-only)
export class ClipRefused extends Error { status: 400 | 402 | 404 | 409 | 502 }
export async function startClip(args: { orgId: string; clientId: string; reelId: string; userId: string; userEmail: string | null;
  body: MakeClipBody; mock?: boolean }, deps?: { trigger?: typeof tasks.trigger }): Promise<{ clipId: string }>;
// src/lib/reels/clip/price.ts (server-only)
export async function clipPrice(modelId: ClipModelId, args: { seconds: number; images: number }): Promise<{ credits: number; price: AiModelPrice; params: Record<string, unknown>; label: string; limits: { min: number; max: number } } | ClipRefused>;
```

`startClip`, in this order, so a refusal records and reserves nothing:

1. `Promise.all`: `getReelForRun(reelId)`, `getAiCatalog()`, the avatar when `body.avatar.kind === "avatar"` (`getAvatar(clientId, avatarId)`). Reel missing or of another client → 404.
2. Resolve the avatar to a `ClipAvatar`: a brand avatar must exist, not be archived and have a `front` (its `url`); a picture's `url` must be one of the reel's pictures, or `isOwnStoredUrl(url)` and under this client's product-picture folder (the Upload path, Task 6). Anything else → 400 "That can't be used." `avatarFits` false → 400 `SEEDANCE_NO_PHOTO`. Every `skipped` entry not among the reel's pictures is dropped.
3. `videoRun(catalog, modelId)` not ok → 409 with its message. Params: the model's defaults from its catalog row, with `duration` set to `clipSeconds`, and the shape set on whichever of `ratio` (Seedance) or `aspect_ratio` (HappyWan) the row has; if the row's options do not include the shape → 400 "This model can't make that shape." Validate with the spec's schema exactly as the canvas route does (`src/app/api/nodes/[id]/video-generate/route.ts`), and run `validateAgainstRules` with `referenceCount` and no frames.
4. `clipRefusal(...)` not null → 409 with that sentence.
5. `failStaleReelVideo(reelId)`; when it returns a run, `refundReservation` for it (idempotent; nothing to refund when it never reserved).
6. `insertGeneration({ reelId, orgId, clientId, userId, userEmail, type: "video", modelUsed: modelId, modelPriceId: price.id, paramsSnapshot: params, inputsSnapshot: { prompt, referenceUrls, clip: <ClipRecord: shape, seconds, avatar, skipped, pictures sent, each shot's text> } })`. When it throws and `isReelVideoBusy(error)` → 409 `CLIP_BUSY`, with nothing reserved: the unique index is the only guard against two presses. Then `reserveCredits` (not ok → `creditLimitError`, status 402), then `trigger("video-generate", { generationId, modelId, prompt, referenceUrls, params, mockMode: mock })`.
7. Any failure after the generation is inserted: `failGeneration` with `CLIP_FAILED` and `refundReservation` (each `.catch(() => null)`). The failed generation is the failed clip. Rethrow as `ClipRefused`.

No avatar voice is sent (spec §7: the model voices the lines).

The route: `withClient(req, params, { need: "generate" }, …)` + `withTryCatch("Could not make the clip. Try again.", …)`; zod body (`modelId` one of `CLIP_MODEL_IDS`, `shape` one of the two, `skipped` up to 12 URLs); `mock` is `body.mock === true` exactly as the canvas route reads it. Maps `ClipRefused` to `apiError(message, status)`.

**The lock:** in the draw route, the shot-text route and DELETE, after the reel is read: `if (isReelBusy(reel)) return apiError(isReelLive(reel) ? REEL_BUSY : CLIP_BUSY, 409)`. (`Reel.clips` is on the reel since Task 1.) Register the new route in `route-coverage.test.ts` as a `generate` route.

- [ ] **Step 1: Write the failing tests** for `startClip` (stand-ins for db, catalog and trigger): a good press inserts one generation with `reelId`, type `video` and the clip record under `inputsSnapshot.clip`, reserves once and triggers `video-generate` once with the reel's prompt and the sent pictures; an insert refused by the unique index → 409 `CLIP_BUSY` with no reservation and nothing triggered (Review Focus 1); a refused reservation → 402, the generation failed, nothing triggered; a trigger that throws → generation failed with `CLIP_FAILED`, reservation refunded; a picture URL of another brand → 400 with nothing inserted (Review Focus 5); a 31 s board on Seedance → 409 with nothing inserted (Review Focus 4); Seedance with every picture skipped → 409; a photo on Seedance → 400; a brand avatar with no front → 400; a video run of the reel still running after `CLIP_STUCK_MS` is failed and refunded before the new one is inserted (Review Focus 2). Route tests: 404 for a bad id, 400 for an unknown model, the 202 body, a member without Generate refused. Lock tests: draw, shot-text and DELETE each answer 409 `CLIP_BUSY` for a reel with a making clip.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run src/lib/reels/clip "src/app/api/clients/[id]/reels" src/lib/permissions` → PASS.
- [ ] **Step 5: Commit** — `feat(reels): Make it starts a reel's clip (D708)`.

---

### Task 5: Create avatar

**Files:**
- Create: `src/lib/reels/clip/avatar.ts`, `src/app/api/clients/[id]/reels/[reelId]/avatar/route.ts`, tests beside each
- Modify: `src/lib/image-gen/billed-run.ts` (the owner type), `src/lib/avatars/generate.ts`, `src/lib/permissions/route-coverage.test.ts`

**Interfaces — Produces:**

```ts
// billed-run.ts: an avatar made for a reel is charged to both, so the reel's "credits so far" counts it
export type GenerationOwner = { avatarId: string; reelId?: string } | { scriptId: string } | { reelId: string };
// avatars/generate.ts: AvatarGenerationArgs gains `reelId?: string`, passed into `owner`
// src/lib/reels/clip/avatar.ts (server-only)
export const AVATAR_FAILED = "Could not create the avatar. Nothing was charged. Try again.";
export function reelAvatarName(reel: Pick<Reel, "angle" | "title">): string;        // the angle's "who" value, else the reel's title; cut to 60 characters
export function reelAvatarPrompt(reel: Pick<Reel, "angle" | "place">): string;      // buildAvatarFrontPrompt({ description: <who value>, attributes: {}, styleId: <the default style's id> })
export async function createReelAvatar(args: { orgId: string; clientId: string; reelId: string; userId: string; userEmail: string | null }): Promise<Avatar>;
// POST /api/clients/:id/reels/:reelId/avatar → 201 { avatar: Avatar }
```

`createReelAvatar`: read the reel (404 when not this client's); `createDraftAvatar({ clientId, userId, name: reelAvatarName(reel) })`; `runAvatarGeneration({ …, avatarId, reelId, slot: "front", modelId: SEEDANCE_FACE_MODEL_ID, aspect: <the Studio's front aspect; grep the Studio's front route for it>, prompt: reelAvatarPrompt(reel), referenceUrls: [], batchId: null })`; then set the avatar's `front` to the generated image exactly as the Studio's "use this picture" route does (`src/app/api/clients/[id]/avatars/[avatarId]/front/route.ts`: reuse its function, do not rebuild the `AvatarImage`). If the image fails, `archiveAvatar` the empty draft and throw `AVATAR_FAILED` (the billed run already refunded). `insertGeneration` writes both `avatar_id` and `reel_id`: the owner check allows it, and `template_reel_credits` then counts it.

One picture, no choosing, no sheet, no voice (spec, D706). The route needs `generate`.

- [ ] **Step 1: Write the failing tests:** `reelAvatarName` gives the "who" answer and falls back to the title; `reelAvatarPrompt` contains the who value and `AVATAR_FRAMING_CLAUSE`; `createReelAvatar` creates one draft, runs one billed image on `SEEDANCE_FACE_MODEL_ID` with `owner: { avatarId, reelId }`, and returns an avatar whose front is the generated image; when the image run throws, the draft is archived and the error is `AVATAR_FAILED`; a billed-run test that `owner: { avatarId, reelId }` reaches `insertGeneration` as both ids. Route: 201 body, 404 for another brand's reel, no Generate refused.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run src/lib/reels/clip src/lib/avatars src/lib/image-gen "src/app/api/clients/[id]/reels"` → PASS.
- [ ] **Step 5: Commit** — `feat(reels): Create avatar makes a brand avatar from the reel's Who (D706)`.

---

### Task 6: Service and query hooks

**Files:**
- Modify: `src/services/reels.service.ts`, `src/hooks/queries/reels.ts` (+ `src/hooks/queries/__tests__/` in the style already there)

**Interfaces — Produces:**

```ts
// reels.service.ts
makeClip(clientId: string, reelId: string, body: MakeClipBody): Promise<{ clipId: string }>;   // "Could not make the clip. Try again."
createAvatar(clientId: string, reelId: string): Promise<{ avatar: Avatar }>;                    // "Could not create the avatar. Try again."
// hooks/queries/reels.ts
export function reelsPollMs(reels): number | false;        // now: while any board is live OR any clip is making (isReelBusy / row.clip === "making")
export function useMakeClip(clientId: string, batchId: string);      // onSettled: invalidate batch, list and all
export function useCreateReelAvatar(clientId: string);               // onSuccess: invalidate avatarKeys.list(clientId)
export function useClipCredits(modelId: ClipModelId, seconds: number, images: number): number | null; // useModelPrice + useCreditSettings + clipCredits, resolution and audio from the model's defaults
export function useClipModels(): Array<{ id: ClipModelId; label: string; limits: { min: number; max: number }; shapes: ClipShape[] }>; // from useVideoModels(), in CLIP_MODEL_IDS order
export function useAvatarCredits(): number | null;                   // estimateAvatarImageCredits for SEEDANCE_FACE_MODEL_ID
```

The upload of a photo reuses the product picture upload as it is: the same service call slice 2's picture grid uses (`products/pictures/sign`, then PUT). It stores a file under the brand's product pictures and returns its URL; nothing is added to the product.

- [ ] **Step 1: Failing tests:** `reelsPollMs` returns `REELS_POLL_MS` for a ready board with a making clip and for a list row with `clip: "making"`, false when nothing is live; `useClipModels`'s pure part (`clipModelsFrom(videoModels)`) keeps only the three ids in order and reads each one's duration limits and its shape options.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run src/hooks src/services` → PASS. **Step 5: Commit** — `feat(reels): clip and avatar requests through the query layer`.

---

### Task 7: The Make it row (board 3a)

**Files:**
- Create in `src/components/template-reels/make/`: `make-it-row.tsx`, `avatar-tile.tsx`, `picture-choices.tsx`, `use-make-it.ts`, `__tests__/use-make-it.test.ts`
- Modify: `src/components/template-reels/board/reel-board.tsx`, `reel-board-header.tsx`, `rough-boards.tsx`, `src/lib/reels/constants.ts` (`makePath`)

Match board 3a exactly: the row is laid out like a shot row (`ShotRow`'s grid: read it and reuse its column classes), the avatar tile where the sketch is.

**Interfaces — Produces:**

```ts
// use-make-it.ts: the row's choices and what follows from them; the pure part is tested
export type MakeChoice = { modelId: ClipModelId; shape: ClipShape; avatar: ClipAvatar | null; skipped: string[] };
export function initialChoice(reel: Reel): MakeChoice;   // from the reel's newest clip when it has one (Make it again, Try again), else the defaults
export function withModel(choice: MakeChoice, modelId: ClipModelId, madeWithSeedream: boolean): MakeChoice; // keeps the avatar when avatarFits, else clears it
export function useMakeIt(reel: Reel, clientId: string, batchId: string): { choice; setModel; setShape; setAvatar; toggleSkipped;
  models; brandAvatars; refusal: string | null; cost: number | null; make: () => void; making: boolean; createAvatar: () => void; creatingAvatar: boolean; upload: (file: File) => void };
// constants.ts
export const makePath = (slug: string, batchId: string, reelId?: string) => `${reelsPath(slug, batchId)}/make${reelId ? `#reel-${reelId}` : ""}`;
```

What the row shows (all from the hook; the components hold no rules):

- **Avatar tile** (only when `needsAvatar(reel.onScreen)`): empty → dashed tile labelled "Avatar" with, on Seedance, `Create avatar` and under it the cost (`AvatarCreditCost` + "credits"); on the other two, `Upload`. Set → the avatar's picture, no button.
- **Video model** and **Shape**: `ToggleGroup` (the same one the concept page uses for On screen and Sound; find it and reuse its classes).
- **Seedance only:** the label "Product pictures to send", the line `SEEDANCE_NO_PHOTO + " Untick any picture that shows a person."`, and every product picture with a `Checkbox`, all ticked unless in `skipped`.
- **The other two:** "Choose one of the product's pictures for the avatar", every product picture as a pressed/unpressed `Button`; the chosen one has the primary border.
- **Always:** "Or one of the brand's avatars" ("Or use one of the brand's avatars" on Seedance), from `useAvatars(clientId)` (one request for the page, not per reel: call it in `RoughBoards` and pass the list down), only those with a front, and on Seedance only those made with Seedream. Picking one sets it; picking another replaces it.
- **Make it** (primary, right): `Make it · ✦ N credits` through `GatedButton allowed={mayGenerate}`, disabled with `disabledReason={refusal}` when `refusal` is not null, or while pending. A refused press shows the server's sentence in a toast, with `creditRefusalMessage` for a 402 (reuse `refusal()` from `reel-board.tsx`; move it to a shared file since it now has two users).

In `ReelBoard`: render `<MakeItRow>` under the shots, open or closed, when the board is `ready` and no clip is making. While a clip is making, the header shows only a small outline link `Making the clip` to `makePath(slug, batchId, reel.id)` in place of its three controls (so `ReelBoardHeader` gains `making: boolean` and `makeHref: string`), the row is hidden, and `ShotRow` gets `busy` and `locked` true. `RoughBoards`' intro gains the sentence "The sketches are only for seeing the shots: the clip is made from the words, the product's pictures and the avatar." and its cost line counts clips through `reel.credits` as it does today.

- [ ] **Step 1: Failing tests** for the pure part: `initialChoice` of a reel with no clip is Seedance, `"9:16"`, no avatar, nothing skipped; with a failed newest clip it is that clip's model, shape, avatar and skipped; `withModel` from HappyWan with a picture avatar to Seedance clears it, and keeps a Seedream brand avatar; back to HappyWan keeps whatever is set.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the hook, then the three components, then the board changes. **Step 4: Run** `npx vitest run src/components/template-reels` → PASS; `npx tsc --noEmit`; `npx eslint src/components/template-reels src/lib/reels`.
- [ ] **Step 5: Commit** — `feat(reels): the Make it row under every board`.

---

### Task 8: The clips page (board 4a) and the Reels list

**Files:**
- Create: `src/app/clients/[id]/scripts/template/reels/[batchId]/make/page.tsx`, `src/components/template-reels/make/making-reels.tsx`, `clip-card.tsx`, `use-clip-view.ts` (+ test)
- Modify: `src/components/template-reels/reels-list/reel-list-row.tsx`, `use-reels-view.ts` (+ test), `src/lib/reels/constants.ts`

The page is step 4 (`<TemplateSteps current={3} />`), reads `listBatch` on the server like the boards page and hands it to `MakingReels`, which uses the same `useBatch` (one read, followed while a clip is making). Title "Making the reels"; under it "You can leave this page. Every reel stays in the Reels list." A grid of up to three cards, one per reel that has at least one clip; a reel with none is not shown. At the bottom, `ReelCostLine`.

**A card** (`ClipCard`), matching 4a:

- Head: `Reel N · <concept> · <place>`, the title, then `<model label> · <shape label>` of the clip on screen.
- Status line: ready → `Clip made · version N`; making → `Making the clip` (primary tint, `aria-live="polite"`); failed → the clip's `error` (destructive text, `role="alert"`).
- The clip: ready → a `<video controls playsInline>` of the clip on screen, in a box of its shape (`aspect-[9/16]` at the board's width, or `aspect-video` full width); making → the dark placeholder with "Making the clip"; failed with no ready clip → the dashed placeholder "No clip yet".
- Versions, when the reel has more than one ready clip: `‹ Version 2 of 3 ›`, two icon `Button`s (`ChevronLeft`, `ChevronRight`, `aria-label` "Earlier version" / "Later version"), stepping with `stepVersionId` from `src/lib/versions/viewing.ts` over the ready clips. It opens on the newest.
- Foot: ready and nothing making → `Make it again` (outline), a link to the board (`reelsPath(slug, batchId, reel.id)`); newest clip failed → `Try again · ✦ N credits` (primary, `GatedButton`), which calls `useMakeClip` with that clip's model, shape, avatar and skipped (`initialChoice`), its cost from `useClipCredits`.

```ts
// use-clip-view.ts
export function clipView(reel: Reel, viewedId: string | null): { ready: ReelClip[]; shown: ReelClip | null; newest: ReelClip | null;
  state: "making" | "ready" | "failed"; canStep: { earlier: boolean; later: boolean } };
// constants.ts: REEL_STATE_LABEL is joined by
export const CLIP_STATE_LABEL: Record<ClipStatus, string> = { making: "Making the clip", ready: "Clip made", failed: "Needs a fix" };
export function reelRowLabel(row: Pick<ReelRow, "status" | "clip" | "error">): string; // the clip's label when it has one and the board is ready, else the board's
```

**The Reels list:** `groupReels` passes the row to the new `reelGroup`. A row's button: clip ready or making → `Open reel` to `makePath(…)`; otherwise `Open board` as today. Done's rows also show `Make it again` (outline, to the board). The row shows `reelRowLabel`. Still no request per row.

- [ ] **Step 1: Failing tests:** `clipView` — with ready v1, ready v2 and a making third: `state` is making, `shown` is v2, `ready.length` 2; with a failed newest and one ready: `state` failed, `shown` the ready one; `viewedId` of v1 shows v1 with `canStep.earlier` false and `later` true. `groupReels` puts a ready-clip row under Done, a making-clip row under "The app is working", a failed-clip row and a ready board with no clip under "Needs you". `reelRowLabel` for each.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npx vitest run src/components/template-reels src/lib/reels` → PASS.
- [ ] **Step 5: Commit** — `feat(reels): the clips page and the Done group`.

---

### Task 9: Whole-branch checks, the handoff, and what staging needs

**Files:**
- Modify: `docs/superpowers/specs/2026-12-16-template-reels-handoff.md`

- [ ] **Step 1:** `npx tsc --noEmit` → clean. `npx eslint src trigger` → no error in a file this slice touched.
- [ ] **Step 2:** `npx vitest run` → everything passes except the four old failures the handoff names (`with-team.test.ts` ×2, `model-page.test.tsx`, `video-edit/route.test.ts`). A route test that times out in the full run is re-run on its own.
- [ ] **Step 3:** `npm run build` → succeeds. This is the only check that catches a screen importing a server-only module.
- [ ] **Step 4:** Update the handoff: a "Slice 4, as built" section (what a person can do, the routes and files, the calls made while building that the spec did not pin), the table row for slice 4, next ADR and next migration, and the two lists below.
- [ ] **Step 5: Commit** — `docs(reels): handoff after slice 4`.

**What Cyril must do before it works on staging** (write this into the handoff; do none of it yourself):
1. Apply `0128_reel_clip_versions.sql` (steps in `docs/auth-production-migration.md`). It changes `node_versions` and `generations`, tables the canvas uses: apply it at a quiet moment and run its verify queries.
2. Decide on pushing `feat/template-reels` and merging it into `staging`: slices 3 and 4 both ride on it, and the staging Trigger project gets `template-reel-ideas` and `template-reel-board` only then. `video-generate` is already deployed and is not changed.

**Click-through owed on staging:**
- Make it on Seedance with Create avatar: the avatar's cost, then the clip's, both land in "credits so far"; the avatar appears in the brand's avatars.
- Make it on HappyWan with a product picture, and on HappyWan Prime with an upload, in both shapes.
- Seedance with a picture of a person left ticked: the plain sentence, nothing charged; untick it and try again.
- Make it pressed twice quickly, and in two tabs: one clip.
- After a reel's clip is made: open a canvas of the same brand; its video versions, the approval queue and its counts are as before.
- Leave while a clip is made; find the reel under "The app is working", then under Done.
- Make it again after rewording a shot: version 2 appears, version 1 still plays with the arrows.
- A board edited to 31 s on Seedance: Make it is off and says why.
- A member without Generate: Make it, Create avatar and Try again are off, with the reason.
- A concept with hands only, and one with nobody on screen: no avatar part.
- HappyWan: do the lips follow the spoken lines, and do six shots hold? (The model's own guide warns about both.)
