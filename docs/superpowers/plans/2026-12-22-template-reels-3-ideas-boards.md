# Template reels, slice 3 (concept, ideas, rough boards, the Reels list): Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a saved product, a team member picks a concept, has ideas written, ticks up to 3, and gets one rough board per idea, drawn in the background and charged; every reel is found again in a Reels list, and the cost shows all along the way.

**Architecture:** A reel is its own row (`template_reels`) with one row per shot (`template_reel_shots`), so two sketches finishing together never overwrite each other. Ideas are a short background job whose result is read back by id, so the server never trusts idea text from the browser. One Trigger.dev task per reel writes the script and then draws each sketch through the existing billed image run, with a generation owned by the reel. Screens poll one query per screen while anything is working.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching a page or route), Trigger.dev tasks, TanStack Query v5, zod, Gemini through `generateStructured`, the existing image run `runBilledImageGeneration`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-template-reels-ideas-boards-design.md` (decisions D687–D693, roadmap §7). Read it with `docs/superpowers/specs/2026-12-09-template-reels-design.md` §3, §5, §7. Screens: https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX boards 2a, 3a, Wa, Wb (the Make it row on 3a is not built here).

## Global Constraints

- Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"` (a lower-case `c:` folder breaks every vitest file).
- Never copy from `spikes/`. Never commit `.env.example` or `.env.local`: commit with explicit paths, never `git commit -a`.
- Never run SQL or apply a migration. Never call Gemini, an image model or any outside address from a test: every outside call is a parameter with a stand-in (`generate`, `draw`, `trigger`).
- Ask Cyril before every push.
- Limits, verbatim from the spec: at most **5** ideas per press, at most **5** stories (one per line), at most **3** ticked ideas and **3** reels on one page; a reel is about **20 s**; an idea keeps **every** shot of the concept, in order.
- The sketch model is fixed: `PANEL_MODEL_ID`, aspect `9:16`. No model choice on any screen in this slice.
- Everything that draws shows its cost first, in credits, and nothing draws when the credits do not cover it.
- Ideas and scripts read the concept, the product's details, its `maySay` lines and the category's rules. Never the brand KB.
- Permissions: writing ideas, starting boards and redrawing need `generate`; changing a shot's words needs `edit`; removing a reel needs `delete`; reading needs `view`.
- Screen words: "reel", "idea", "concept", "rough board", "shot", "avatar"; never job, batch, generation, sketch model, scaffold, fixed, variable.
- No explaining text on screens and no extra actions (no confirm steps): one press per action. One filled button per screen or card.
- Controls are shadcn primitives from `src/components/ui/*`; Lucide icons, 1.5 stroke; colours only through the CSS variables. Reuse `PanelImage`, `Skeleton`, `EditableField`, `GatedButton`, `AvatarCreditCost` before building anything like them.
- API routes use `apiError` / `apiOk`, `withClient` / `withAccess`, `withTryCatch`. Browser data goes service → `src/hooks/queries/reels.ts` → components. Nothing per row fetches.
- A paid task uses `retry: { maxAttempts: 1 }`.
- Each new file has one responsibility and stays under about 200 lines.
- Clean before a task is done: `npx tsc --noEmit`, `npx eslint <files touched>`, the task's vitest files one file at a time. Four old failures are not yours: `with-team.test.ts` (2), `model-page.test.tsx`, `video-edit/route.test.ts`.

## Review Focus

1. **Two sketches of one reel finish in the same second, or a person edits a shot's words while that shot is drawing.** Both sketches are kept and the words are not overwritten. → Task 2 tests (`setSketch` writes sketch columns only; `saveShotText` writes `details` only).
2. **Someone tries to remove a reel while it is being written or drawn** (a second tab, a stale page, a direct request). The trash is disabled on screen and the server refuses with 409; the reel and its drawing carry on untouched. A reel whose task died must not keep the trash disabled for ever: after `REEL_STUCK_MS` it reads `failed` and can be removed. → Task 2 and Task 9 tests.
3. **Credits run out part-way through a board.** The remaining shots are not started, the reel reads "Needs a fix" with the credit message, and Try again draws only the shots without a sketch. → Task 8 tests.
4. **Idea ids sent at Next that are not in the job named, a job of another client or another product, a rule-breaking idea, or a fourth reel on a page.** Each is refused with nothing created. → Task 9 tests.
5. **The model returns an idea whose angle is not one of the product's answers, a rule that is not one of the category's, or a different number of shots than the concept.** The idea is dropped, or its `breaks` is cleared, never shown as written. → Task 3 tests.

Also pinned: a shot left "drawing" for more than 10 minutes reads as failed (Task 1), and a concept with `sound: "music"` or `onScreen: "none"` gets no spoken line (Task 5).

## File map

| File | What it holds |
|---|---|
| `src/lib/reels/schema.ts`, `constants.ts` | Create: types, limits, screen strings, the four steps |
| `src/lib/reels/rules.ts` | Create: pure rules (concepts for a product, ticking, stories, states, room for ideas) |
| `src/lib/reels/rows.ts`, `src/lib/db/reels.ts` | Create: row mappers, every read and write of the two tables |
| `supabase/migrations/0127_template_reels.sql`, `src/lib/reels/migration-0127.test.ts` | Create |
| `src/prompts/reel-ideas.ts`, `src/lib/reels/ideas/{clean,run,start,status,types,view}.ts`, `trigger/template-reel-ideas.ts` | Create: the ideas job |
| `src/prompts/reel-script.ts`, `src/lib/reels/board/script.ts` | Create: the script for one reel |
| `src/lib/reels/cost.ts`, `src/lib/billing/available.ts` | Create: what a board costs; what the agency has left |
| `src/lib/reels/board/{sketch-prompt,draw,run,start}.ts`, `trigger/template-reel-board.ts` | Create: drawing |
| `src/lib/image-gen/billed-run.ts`, `src/lib/db/generations.ts`, `src/lib/storage/paths.ts`, `src/lib/storage/index.ts`, `src/lib/jobs/types.ts`, `src/lib/jobs/reconcile.ts` | Modify: a reel as an owner; a sketch's storage path; the new job kind |
| `src/app/api/clients/[id]/reels/**`, `src/app/api/reels/route.ts` | Create: routes |
| `src/services/reels.service.ts`, `src/hooks/queries/reels.ts` | Create |
| `src/app/clients/[id]/scripts/template/products/[productId]/ideas/page.tsx`, `.../template/reels/[batchId]/page.tsx` | Create: steps 2 and 3 |
| `src/components/template-reels/ideas/*`, `board/*`, `reels-list/*`, `reel-cost-line.tsx` | Create |
| `src/components/template-reels/template-steps.tsx`, `use-add-product-form.ts`, `product-details-panel.tsx`, `choose-product-dialog.tsx`, `src/lib/products/constants.ts` | Modify: four steps; step 1 goes on to step 2 |
| `src/app/clients/[id]/scripts/(library)/page.tsx`, `src/components/scripts/scripts-library.tsx`, `src/app/(home)/page.tsx`, `src/components/clients/clients-home-tabs.tsx` | Modify: the Reels tab |
| `docs/database-schema.md`, `docs/auth-production-migration.md`, the handoff | Modify |

---

### Task 1: Types, limits and the pure rules

**Files:**
- Create: `src/lib/reels/schema.ts`, `src/lib/reels/constants.ts`, `src/lib/reels/rules.ts`
- Modify: `src/lib/products/constants.ts` (`TEMPLATE_REEL_STEPS`), `src/components/template-reels/template-steps.tsx` (`current: 0|1|2|3`)
- Test: `src/lib/reels/__tests__/rules.test.ts`, `src/lib/reels/__tests__/fixtures.ts`

**Interfaces — Produces:**
```ts
// schema.ts
export type AngleAnswer = { key: string; name: string; value: string };
export type IdeaShot = { label: BeatLabel; job: string; begins: string; camera: string; light: string;
  happens: string; framing: string; movement: string; product: string };
export type ReelIdea = { id: string; title: string; angle: AngleAnswer[]; place: string;
  story: string | null; breaks: string | null; shots: IdeaShot[] };
export type ShotText = IdeaShot & { seconds: number; sound: string; line: string; speaker: string };
export type ShotTextKey = keyof ShotText;                       // "label" is never editable
export type SketchStatus = "none" | "drawing" | "ready" | "failed";
export type ReelShot = { id: string; position: number; text: ShotText;
  sketch: { status: SketchStatus; url: string | null; error: string | null } };
export type ReelStatus = "writing" | "drawing" | "ready" | "failed";
export type Reel = { id: string; clientId: string; batchId: string; productId: string; productName: string;
  conceptName: string; onScreen: OnScreen; sound: Sound; title: string; angle: AngleAnswer[]; place: string;
  story: string | null; status: ReelStatus; error: string | null; shots: ReelShot[]; credits: number };
export type ReelRow = { id: string; batchId: string; clientId: string; clientName: string; clientSlug: string;
  title: string; productName: string; conceptName: string; status: ReelStatus; error: string | null;
  credits: number; startedBy: string; mine: boolean; createdAt: string };
export type ReelGroup = "needs_you" | "working" | "done";
export type IdeaPick = { jobId: string; ideaId: string };

// constants.ts
export const REEL_LIMITS = { ideas: 5, stories: 5, ticked: 3, perPage: 3, seconds: 20, storyChars: 300 } as const;
export const REEL_SKETCH_ASPECT = "9:16";
export const SKETCH_RUNNING_TIMEOUT_MS = 600_000;
export const SKETCH_TIMED_OUT = "This sketch took too long. Try again.";
export const REEL_STUCK_MS = 15 * 60 * 1000;   // the board task's own limit (Cyril, 2026-12-22)
export const REEL_STOPPED = "This reel stopped. Try again.";
export const REEL_STATE_LABEL: Record<ReelStatus, string> =
  { writing: "Drawing the board", drawing: "Drawing the board", ready: "Check the board", failed: "Needs a fix" };
export const ideasPath = (slug: string, productId: string) => `${templatePath(slug, productId)}/ideas`;
export const reelsPath = (slug: string, batchId: string, reelId?: string) =>
  `/clients/${slug}/scripts/template/reels/${batchId}${reelId ? `#reel-${reelId}` : ""}`;

// rules.ts (pure)
export function conceptsForProduct(concepts: TemplateConcept[], productType: string): TemplateConcept[];
export function parseStories(text: string): string[];
export function ideaRoom(details: ProductDetails, fields: readonly ScaffoldField[]): { count: number; short: ScaffoldField | null };
export function canTick(ticked: readonly ReelIdea[], idea: ReelIdea): boolean;
export function sketchStatusNow(status: SketchStatus, startedAt: string | null, now: number): SketchStatus;
export function reelStatusNow(status: ReelStatus, updatedAt: string, now: number): ReelStatus;   // writing/drawing older than REEL_STUCK_MS reads failed
export function reelGroup(status: ReelStatus): ReelGroup;
export function isReelLive(reel: { status: ReelStatus }): boolean;
```

- [ ] **Step 1: Write the failing tests** in `rules.test.ts`, with a fixture concept (6 shots, `productTypes: ["night cream"]`, active) and the Skin category from `@/lib/products/__tests__/fixtures`:

```ts
it("offers only switched-on concepts that suit the type; an empty list suits every type", () => {
  expect(conceptsForProduct([night, { ...night, id: "b", active: false }, { ...night, id: "c", productTypes: ["sunscreen"] },
    { ...night, id: "d", productTypes: [] }], "night cream").map((c) => c.id)).toEqual(["a", "d"]);
});
it("reads stories one per line, trimmed, blanks dropped, first 5 only, each cut at 300", () => {
  expect(parseStories(" a \n\n b \n" + "c\n".repeat(9))).toHaveLength(5);
  expect(parseStories("x".repeat(400))[0]).toHaveLength(300);
});
it("has room for as many ideas as there are different angles, up to 5", () => {
  expect(ideaRoom(details({ who: 3, concern: 3, moment: 3 }), skin.fields)).toEqual({ count: 5, short: null });
  expect(ideaRoom(details({ who: 1, concern: 1, moment: 2 }), skin.fields).count).toBe(2);
  expect(ideaRoom(details({ who: 2, concern: 0, moment: 2 }), skin.fields)).toMatchObject({ count: 0, short: { key: "concern" } });
});
it("ticks up to 3 and never a rule-breaking idea", () => {
  expect(canTick([i1, i2], i3)).toBe(true);
  expect(canTick([i1, i2, i3], i4)).toBe(false);
  expect(canTick([], { ...i1, breaks: "Never show the product on broken skin" })).toBe(false);
});
it("reads a sketch drawing for more than 10 minutes as failed", () => {
  expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:10:01Z"))).toBe("failed");
  expect(sketchStatusNow("drawing", "2026-12-22T10:00:00Z", Date.parse("2026-12-22T10:09:00Z"))).toBe("drawing");
});
it("groups reels by who they wait for", () => {
  expect(["writing", "drawing", "ready", "failed"].map((s) => reelGroup(s as ReelStatus)))
    .toEqual(["working", "working", "needs_you", "needs_you"]);
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/reels/__tests__/rules.test.ts` — FAIL (module not found).
- [ ] **Step 3: Implement** the three files. `ideaRoom.count` is the product of the answer counts of the `angleFields(fields)`, capped at 5; `short` is the first angle field with no answer, and then `count` is 0. Set `TEMPLATE_REEL_STEPS = ["Product", "Concept and ideas", "Rough boards", "Make it"]` and narrow `TemplateSteps`' `current`.
- [ ] **Step 4: Run** the test file, then `src/components/template-reels/__tests__/add-product.test.tsx` — PASS (fix its step expectations to four).
- [ ] **Step 5: Commit** `feat(reels): types, limits and rules for ideas and rough boards (D687, D692)`.

---

### Task 2: The tables and the database layer

**Files:**
- Create: `supabase/migrations/0127_template_reels.sql`, `src/lib/reels/migration-0127.test.ts`, `src/lib/reels/rows.ts`, `src/lib/db/reels.ts`
- Modify: `docs/database-schema.md` ("up to 0127", two new headings, `generations.reel_id`), `docs/auth-production-migration.md` (section "Migration 0127": apply order, verify queries, rollback)
- Test: `src/lib/reels/__tests__/rows.test.ts`, `src/lib/db/reels.test.ts`

Check `git ls-tree --name-only origin/staging supabase/migrations/ | tail -3` first; if `0127` is taken, use the next free number everywhere in this plan.

**The migration (idempotent; RLS on, no policies; ends with `notify pgrst, 'reload schema';`):**

`template_reels`: `id` uuid PK · `org_id` → organizations · `client_id` uuid, composite FK `(client_id, org_id)` → clients `(id, org_id)` cascade · `batch_id` uuid not null · `product_id` → client_products restrict · `concept_id` → template_concepts set null · `product_name`, `concept_name` text not null · `on_screen` check person/hands/none · `sound` check voice/music · `pictures` jsonb array (the product's pictures at Next) · `idea` jsonb object (`{title, angle, place, story}`) · `status` check writing/drawing/ready/failed default writing · `error` text · `trigger_run_id` text · `removed_at` timestamptz · `removed_by`, `created_by` → auth.users set null · `created_at`, `updated_at`. Indexes: `(client_id, created_at desc) where removed_at is null`, `(org_id, created_at desc) where removed_at is null`, `(batch_id)`, `(product_id)`, `(concept_id)`, `(created_by)`.

`template_reel_shots`: `id` uuid PK · `org_id` → organizations · `reel_id` → template_reels cascade · `position` int · `details` jsonb object (a `ShotText`) · `sketch_status` check none/drawing/ready/failed default none · `sketch_url`, `sketch_error` text · `sketch_started_at` timestamptz · `generation_id` → generations set null · unique `(reel_id, position)`. Indexes: `(reel_id)`, `(generation_id)`, `(org_id)`.

`generations`: `add column if not exists reel_id uuid references template_reels(id) on delete cascade`, index `generations_reel_id_idx`, and `generations_owner_check` re-made as `node_id is not null or avatar_id is not null or script_id is not null or reel_id is not null or record_only`.

A reel is never deleted by the app: removing sets `removed_at`, so the `generations` rows that record what its sketches cost are kept (a real delete would cascade to them). A reel can't be removed while it is `writing` or `drawing` (Cyril, 2026-12-22), so no charge is ever in flight when it goes. Write both in the migration's header comment.

**Interfaces — Produces (`src/lib/db/reels.ts`, `server-only`, service role, every query scoped by `client_id` except the home list):**
```ts
export async function listConceptsOfCategory(categoryId: string): Promise<TemplateConcept[]>;   // active only
export async function insertReels(args: { orgId: string; clientId: string; userId: string; batchId: string;
  product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[] }): Promise<string[]>;      // also inserts each reel's shots from the idea, text half-filled, seconds 0
export async function countReelsInBatch(clientId: string, batchId: string): Promise<number>;
export async function getReel(clientId: string, reelId: string): Promise<Reel | null>;         // null when removed
export async function getReelForRun(reelId: string): Promise<{ reel: Reel; orgId: string; pictures: string[]; createdBy: string | null } | null>; // the task's read: no client scope, null when removed
export async function listBatch(clientId: string, batchId: string): Promise<Reel[]>;
export async function listReelRows(args: { clientIds: string[] | null; orgId: string; userId: string }): Promise<ReelRow[]>;
export async function setReelStatus(reelId: string, status: ReelStatus, error?: string | null): Promise<void>;
export async function setReelRunId(reelId: string, runId: string): Promise<void>;
export async function saveScript(reelId: string, shots: ShotText[]): Promise<void>;             // writes details by position
export async function saveShotText(clientId: string, reelId: string, shotId: string, key: ShotTextKey, value: string | number): Promise<boolean>;
export async function setSketch(shotId: string, sketch: { status: SketchStatus; url?: string | null; error?: string | null; generationId?: string | null }): Promise<void>;
export async function removeReel(clientId: string, reelId: string, userId: string): Promise<"removed" | "busy" | "missing">; // one update: where removed_at is null and (status in ('ready','failed') or updated_at older than REEL_STUCK_MS); "busy" when the row exists but is being written or drawn
export async function reelCredits(reelIds: string[]): Promise<Map<string, number>>;            // sum of generations.credits_charged where status succeeded
```
`listReelRows` and `listBatch` each make a fixed number of queries whatever the number of reels (reels, their shots where needed, one `reelCredits`, one client-name read); `Reel.shots[].sketch.status` is passed through `sketchStatusNow`, and `Reel.status` through `reelStatusNow(status, updatedAt, now)` (in `rules.ts`, Task 1): `writing` or `drawing` not updated for `REEL_STUCK_MS` (15 minutes, in `constants.ts`, the task's own limit) reads `failed` with `"This reel stopped. Try again."`.

- [ ] **Step 1: Write the failing tests.** `migration-0127.test.ts` reads the SQL and asserts it contains `create table if not exists template_reels`, `create table if not exists template_reel_shots`, `foreign key (client_id, org_id) references clients (id, org_id) on delete cascade`, `removed_at`, `unique (reel_id, position)`, `reel_id is not null or record_only`, `enable row level security` twice, `notify pgrst`, and does not match `/create policy/i`. `rows.test.ts`: a shot row with `sketch_status: "drawing"` started 11 minutes ago maps to `failed` with `SKETCH_TIMED_OUT`; a row with a loose `details` object maps every missing text key to `""` and `seconds` to `0`. `reels.test.ts` (the fake-client style of `src/lib/db/products.test.ts`): `saveShotText` updates only `details`; `setSketch` never writes `details`; `getReel` and `listBatch` filter `removed_at is null`; `removeReel` sets `removed_at` and `removed_by` and returns `"removed"` for a `ready` or `failed` reel, `"busy"` and no write for one that is `writing` or `drawing`, `"removed"` for a `drawing` reel not updated for 16 minutes, and `"missing"` for another client's reel; a `drawing` row last updated 16 minutes ago maps to `failed`; `listReelRows` with `clientIds: []` returns `[]` without querying.
- [ ] **Step 2: Run** the three files — FAIL.
- [ ] **Step 3: Implement** the migration, `rows.ts` (`REEL_COLUMNS`, `SHOT_COLUMNS`, `toReel`, `toReelShot`, `toReelRow`), `db/reels.ts`, and the two docs. Run `npx vitest run src/lib/db/schema-map.test.ts`.
- [ ] **Step 4: Run** all four files — PASS.
- [ ] **Step 5: Commit** `feat(reels): tables for a reel and its shots; a generation can belong to a reel (0127)`.

---

### Task 3: The ideas prompt and its cleaner

**Files:**
- Create: `src/prompts/reel-ideas.ts`, `src/lib/reels/ideas/clean.ts`, `src/lib/reels/ideas/types.ts`
- Test: `src/prompts/__tests__/reel-ideas.test.ts`, `src/lib/reels/ideas/__tests__/clean.test.ts`

**Interfaces — Produces:**
```ts
// prompts/reel-ideas.ts (pure, no server-only; shaped like prompts/product-read.ts)
export const REEL_WRITE_MODEL = "gemini-3.8-flash";
export const REEL_IDEAS_SYSTEM: string;
export const rawIdeasSchema: z.ZodType<RawIdeas>;        // { ideas: Array<{ title, angle: Record<string,string>, place, story, breaks, shots: Array<{happens, framing, movement, product}> }> }
export function buildIdeasUser(input: IdeasInput): string;
export const reelIdeasPrompt = { id: "reel-ideas", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
// ideas/types.ts
export type IdeasInput = { category: TemplateCategory; concept: TemplateConcept; product: ClientProduct;
  stories: string[]; avoid: AngleAnswer[][]; count: number };
export type IdeasJobInput = { productId: string; conceptId: string; stories: string[]; keep: IdeaPick[] };
export type IdeasJobResult = { productId: string; conceptId: string; ideas: ReelIdea[] };
export type IdeasStatus = { status: JobStatus; phase: string | null; error: string | null; ideas: ReelIdea[] };
// ideas/clean.ts
export function cleanIdeas(raw: RawIdeas, input: IdeasInput, newId: () => string): ReelIdea[];
```

The system prompt states, as rules: keep every shot of the concept in order; `begins`, `camera`, `light` and `job` are never rewritten; write `happens`, `framing`, `movement`, `product` for this product; take one answer per angle detail, only from the answers given; no two ideas share an angle, and none repeats an angle in `avoid`; name one place that fits the moment of use; one idea per story, built around it; say nothing about the product that its details or "may say" lines do not; follow every category rule, and when an idea cannot, set `breaks` to that rule's exact text. The user message carries the concept (idea, camera story, feel, on screen, sound, shot sheet), the product's details as `name: value` lines from `detailsForFields`, the `maySay` values, the rules, the stories and `avoid`.

- [ ] **Step 1: Write the failing tests.**

```ts
it("drops an idea whose angle is not one of the product's answers", …);          // who: "astronaut"
it("drops an idea with a different number of shots than the concept", …);
it("drops a second idea with the same angle, and one that repeats an angle in avoid", …);
it("clears breaks when it is not one of the category's rules, and keeps it when it is", …);
it("copies label, job, begins, camera and light from the concept, whatever the model sent", …);
it("gives a story idea its story, and an idea with no story null", …);
it("returns at most input.count ideas, story ideas first", …);
it("names the angle by the category's field names, in the category's order", …);   // angle[0] = { key: "who", name: "Who", value: "Working woman" }
```
and in the prompt test: `buildIdeasUser` contains every `maySay` value, every rule, every shot's `begins`, and does not contain the string "brand".

- [ ] **Step 2: Run** both files — FAIL.
- [ ] **Step 3: Implement.** `cleanIdeas` matches an angle value to the product's answers ignoring case and surrounding space, and writes the product's own spelling.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): the ideas prompt and what is kept of its answer (D671, D672)`.

---

### Task 4: The ideas job

**Files:**
- Create: `src/lib/reels/ideas/run.ts`, `start.ts`, `status.ts`, `view.ts`, `trigger/template-reel-ideas.ts`
- Modify: `src/lib/jobs/types.ts` (`JobKind` gains `"template-reel-ideas"`), `src/lib/jobs/reconcile.ts` (`RECONCILED_JOB_KINDS`), `src/lib/reels/constants.ts`
- Test: `src/lib/reels/ideas/__tests__/run.test.ts`, `start.test.ts`, `view.test.ts`

Mirror `src/lib/products/read/` file for file.

**Interfaces — Consumes:** Task 2 `listConceptsOfCategory`; Task 3. **Produces:**
```ts
export const REEL_IDEAS_JOB_KIND = "template-reel-ideas";
export const IDEAS_STEPS = [{ now: "Reading the concept and the product…", done: "Read the concept and the product" },
                            { now: "Writing ideas…", done: "Ideas written" }] as const;
export const IDEAS_FAILED = "Could not write ideas. Try again.";
export const IDEAS_NO_ROOM = (detail: string) => `Add more answers to "${detail}" on the product to get ideas.`;
export async function startReelIdeas(args: { orgId: string; clientId: string; userId: string; input: IdeasJobInput },
  deps?: { trigger: typeof tasks.trigger }): Promise<{ jobId: string }>;
export async function runReelIdeas(jobId: string, deps?: { generate: typeof generateStructured }): Promise<void>;
export async function getReelIdeasStatus(jobId: string, clientId: string): Promise<IdeasStatus | null>;
export async function ideasFromPicks(clientId: string, productId: string, conceptId: string, picks: IdeaPick[]): Promise<ReelIdea[] | null>; // null when any pick is not found
export function ideasLines(status: IdeasStatus | undefined, starting: boolean): StatusLine[];
export const templateReelIdeasTask;   // id "template-reel-ideas", maxDuration 300, retry { maxAttempts: 1 }, onFailure fails a live job
```
`runReelIdeas` loads the product, its category and the concept; checks the concept is active, belongs to the product's category and suits its type; reads the kept ideas' angles through `ideasFromPicks` as `avoid`; asks for `min(REEL_LIMITS.ideas, ideaRoom(...).count) - keep.length` ideas; fails the job with `IDEAS_NO_ROOM(short.name)` when there is no room. It passes `recordFor = { orgId, clientId, userId }` so the cost is recorded; nothing is charged.

- [ ] **Step 1: Write the failing tests.** `run.test.ts`: the result holds `productId`, `conceptId` and the cleaned ideas; `generate` is called once with `reelIdeasPrompt.model`; a product with no answer for an angle detail fails the job with `IDEAS_NO_ROOM("Concern")` and never calls `generate`; a `generate` that throws fails the job with `IDEAS_FAILED`; a job that is not `queued` does nothing; a concept of another category fails with `IDEAS_FAILED`. `start.test.ts`: a trigger that throws fails the job and rethrows `IDEAS_FAILED`. `view.test.ts`: `ideasLines` while starting shows the first step's `now`. `ideasFromPicks`: a pick whose job has another `client_id`, another `productId`, another kind, or is not `succeeded`, or whose `ideaId` is not in the result, returns `null`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the three files and `src/lib/journey/kb-copilot/__tests__/job-failed.test.ts` — PASS.
- [ ] **Step 5: Commit** `feat(reels): ideas written in the background, read back by id`.

---

### Task 5: The script for one reel

**Files:**
- Create: `src/prompts/reel-script.ts`, `src/lib/reels/board/script.ts`
- Test: `src/prompts/__tests__/reel-script.test.ts`, `src/lib/reels/board/__tests__/script.test.ts`

**Interfaces — Produces:**
```ts
export const REEL_SCRIPT_SYSTEM: string;
export const rawScriptSchema: z.ZodType<RawScript>;      // { shots: Array<{ seconds: number; sound: string; line: string; speaker: string }> }
export function buildScriptUser(input: ScriptInput): string;
export const reelScriptPrompt = { id: "reel-script", version: "1.0.0", model: REEL_WRITE_MODEL } as const;
export type ScriptInput = { reel: Reel; maySay: string[]; rules: string[]; details: Array<{ name: string; value: string }> };
export function cleanScript(raw: RawScript, reel: Reel): ShotText[];
export async function writeScript(reel: Reel, input: ScriptInput, deps?: { generate: typeof generateStructured }): Promise<ShotText[]>;
```
The system prompt states: one entry per shot, same order; the seconds add up to about 20; a spoken line claims only what a "may say" line says, and with none it describes the use and the moment and claims nothing; follow every rule; a reel with `sound: "music"` or `onScreen: "none"` has no spoken line.

- [ ] **Step 1: Write the failing tests.**

```ts
it("keeps one entry per shot and throws when the model returns a different number", …);
it("scales the seconds to add up to 20, each at least 1, as whole numbers", …);     // [10,10,10,10] → [5,5,5,5]; [1,1,30] → sums to 20
it("blanks line and speaker for a music-only reel, and for a reel with nobody on screen", …);
it("keeps the idea's happens, framing, movement, product and the concept's begins, camera, light", …);
```
Prompt test: the user message contains every `maySay` line and every rule, and "claims nothing" appears in the system prompt.

- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): the script for a reel, about 20 s, claiming only what the product may say`.

---

### Task 6: What a board costs, and what the agency has left

**Files:**
- Create: `src/lib/reels/cost.ts`, `src/lib/billing/available.ts`
- Modify: `src/lib/image-gen/billed-run.ts` (`GenerationOwner` gains `{ reelId: string }`), `src/lib/db/generations.ts` (`insertGeneration` takes `reelId`, writes `reel_id`)
- Test: `src/lib/reels/__tests__/cost.test.ts`, `src/lib/billing/__tests__/available.test.ts`, the existing `billed-run` and `generations` tests gain one case each

**Interfaces — Produces:**
```ts
// reels/cost.ts (pure; used by the browser and the server)
export function sketchReferenceCount(pictureCount: number, cap: number): number;   // min(pictures, cap)
export function sketchCredits(images: ImageModels, price: AiModelPrice | null, settings: CreditSettings | null, pictureCount: number): number | null;
export function boardsCredits(perSketch: number | null, shotCounts: number[]): number | null;
export function boardsCovered(left: number | null, perSketch: number, shotCounts: number[]): number;   // how many whole boards, in order
export const NOT_ENOUGH = (covered: number, wanted: number) =>
  covered === 0 ? "You don't have the credits for a board." : `Your credits cover ${covered} of ${wanted} boards. Untick ${wanted - covered} to go on.`;
// billing/available.ts (server-only)
export async function availableCredits(orgId: string): Promise<number | null>;     // null: no limit applies
```
`sketchCredits` is `estimatePanelCredits(images, price, sketchReferenceCount(pictureCount, panelReferenceCap(images)), REEL_SKETCH_ASPECT, settings)`. `availableCredits` reads the same open grants and mode that `summarizeBilling` is fed (find its caller in `src/lib/billing/`) and returns `.left`, or `null` for a mode with no limit.

- [ ] **Step 1: Write the failing tests.** `boardsCredits(12, [6, 6, 7])` is `228`; `boardsCredits(null, [6])` is `null`; `boardsCovered(150, 12, [6, 6, 7])` is `2`; `boardsCovered(null, 12, [6, 6])` is `2`; `NOT_ENOUGH(2, 3)` is `"Your credits cover 2 of 3 boards. Untick 1 to go on."`; `sketchReferenceCount(12, 5)` is `5`. `insertGeneration({ reelId })` writes `reel_id` and no other owner column.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): a board's cost, and a generation owned by a reel (D691)`.

---

### Task 7: Drawing one sketch

**Files:**
- Create: `src/lib/reels/board/sketch-prompt.ts`, `src/lib/reels/board/draw.ts`
- Modify: `src/lib/storage/paths.ts`, `src/lib/storage/index.ts` (`uploadReelSketch`)
- Test: `src/lib/reels/board/__tests__/sketch-prompt.test.ts`, `draw.test.ts`

**Interfaces — Consumes:** Task 2 `setSketch`; Task 6. **Produces:**
```ts
export function buildSketchPrompt(input: { reel: Reel; shot: ReelShot; pictureCount: number }): string;
export async function uploadReelSketch(args: { clientId: string; reelId: string; shotId: string; ext: string; body: Buffer; contentType: string }): Promise<UploadResult>;
     // path clients/{clientId}/reels/{reelId}/sketches/{shotId}/{uuid}.{ext}
export async function drawSketch(args: { reel: Reel; shot: ReelShot; orgId: string; userId: string | null; pictures: string[] },
  deps?: { run: typeof runBilledImageGeneration }): Promise<void>;   // throws CreditLimitError; any other failure is written on the shot
```
`buildSketchPrompt` is built from the shot's words (what happens, framing, movement, product in frame, how it begins, camera, light), the reel's place, the "who" answer of its angle when someone is on screen, a line saying which reference images are the product, then `PANEL_STYLE_BLOCK` and `styleReferenceClause(pictureCount + 1)` from `src/lib/scripts/visualise/panel-prompt.ts`. No spoken line and no sound in it. `drawSketch` sets the shot `drawing`, calls the billed run with `owner: { reelId }`, `modelId: PANEL_MODEL_ID`, `aspect: REEL_SKETCH_ASPECT`, the first `panelReferenceCap` pictures then `HOUSE_STYLE_REF.dataUrl` last, `store: uploadReelSketch`, `inputsSnapshot: { slot: "reel-sketch", shotId, prompt, referenceUrls }`, then sets `ready` with the url and generation id.

- [ ] **Step 1: Write the failing tests.** Prompt: contains the shot's `happens`, the place, `PANEL_STYLE_BLOCK`; for `onScreen: "none"` it does not contain the "who" answer; it never contains the shot's `line`. Draw: a run that succeeds leaves the shot `ready` with its url; a run that throws `ModelRefusedError` leaves it `failed` with that message and does not throw; a run that throws `CreditLimitError` leaves it `failed` and rethrows; the references end with the house style and never exceed the cap + 1.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): one rough sketch, drawn and charged through the billed image run`.

---

### Task 8: Drawing a board in the background

**Files:**
- Create: `src/lib/reels/board/run.ts`, `src/lib/reels/board/start.ts`, `trigger/template-reel-board.ts`
- Test: `src/lib/reels/board/__tests__/run.test.ts`, `start.test.ts`

**Interfaces — Consumes:** Tasks 2, 5, 6, 7; `runQueue` and `GENERATE_ALL_CONCURRENCY` from `src/lib/scripts/visualise/`. **Produces:**
```ts
export type BoardPayload = { reelId: string; clientId: string; userId: string | null; shotIds: string[] | "missing" | "all" };
export async function runReelBoard(payload: BoardPayload, deps?: { write: typeof writeScript; draw: typeof drawSketch }): Promise<void>;
export async function startReels(args: { orgId: string; clientId: string; userId: string; batchId: string | null;
  product: ClientProduct; concept: TemplateConcept; ideas: ReelIdea[] }, deps?: { trigger: typeof tasks.trigger }): Promise<{ batchId: string; reelIds: string[] }>;
export async function startDraw(args: { clientId: string; reelId: string; userId: string; shotIds: string[] | "missing" | "all" },
  deps?: { trigger: typeof tasks.trigger }): Promise<void>;
export const templateReelBoardTask;   // id "template-reel-board", maxDuration 900, retry { maxAttempts: 1 }
```
`runReelBoard`: load the reel with `getReelForRun` (stop if it is missing); for the script, load the product and its category and build `ScriptInput` from `detailsForFields`, the product's `maySay` values and the category's `rules`. If any shot has `seconds === 0`, set `writing`, write the script, `saveScript`. Set `drawing`. Draw the chosen shots through `runQueue(shots, GENERATE_ALL_CONCURRENCY, work, stop)`, where `stop` is true once a `CreditLimitError` was caught. A reel can't be removed while it is drawing, so the run does not check for removal between shots. At the end: `ready` when every shot has a sketch; otherwise `failed` with the credit message, or `"Some sketches could not be drawn."`. A script that fails sets `failed` with `"Could not write this reel. Try again."`. The task's `onFailure` sets a reel still `writing` or `drawing` to `failed`. `startDraw` refuses a reel that is `writing` or `drawing`, sets `drawing` before triggering, and on a trigger failure sets `failed`. Each reel is triggered on its own, so one failing never holds up another.

- [ ] **Step 1: Write the failing tests.**

```ts
it("writes the script once, then draws every shot, and ends ready", …);
it("does not write the script again when the shots already have seconds", …);
it("draws only the shots without a sketch for 'missing'", …);
it("stops starting shots once credits run out, ends failed with the credit message", …);       // Review Focus 3
it("ends failed with 'Some sketches could not be drawn.' when one shot failed", …);
it("ends failed with 'Could not write this reel. Try again.' when the script throws, and draws nothing", …);
it("startReels inserts one reel per idea under one batch and triggers one task per reel", …);
it("startReels keeps the batch id it is given", …);
it("startDraw refuses a reel that is already drawing", …);
```
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): a board drawn in the background, each reel on its own`.

---

### Task 9: Routes, the service and the query hooks

**Files:**
- Create: `src/app/api/clients/[id]/reels/route.ts`, `reels/ideas/route.ts`, `reels/ideas/[jobId]/route.ts`, `reels/batches/[batchId]/route.ts`, `reels/[reelId]/route.ts`, `reels/[reelId]/draw/route.ts`, `reels/[reelId]/shots/[shotId]/route.ts`, `src/app/api/reels/route.ts`, each with a `route.test.ts`
- Create: `src/services/reels.service.ts`, `src/hooks/queries/reels.ts`

| Route | Need | Body → answer |
|---|---|---|
| `POST …/reels/ideas` | generate | `{ productId, conceptId, stories: string[] (≤5, each ≤300), keep: IdeaPick[] (≤3) }` → 202 `{ jobId }` |
| `GET …/reels/ideas/[jobId]` | view | → `IdeasStatus`; 404 for another client's job |
| `POST …/reels` | generate | `{ productId, conceptId, picks: IdeaPick[] (1–3), batchId?: uuid }` → 201 `{ batchId }` |
| `GET …/reels` | view | → `{ reels: ReelRow[] }` for this client |
| `GET …/reels/batches/[batchId]` | view | → `{ reels: Reel[] }`; 404 when empty |
| `PATCH …/reels/[reelId]/shots/[shotId]` | edit | `{ key: ShotTextKey except "label", value }` → `{ ok: true }` |
| `POST …/reels/[reelId]/draw` | generate | `{ shotId?: uuid, only?: "missing" }` → 202 `{ ok: true }` |
| `DELETE …/reels/[reelId]` | delete | → `{ ok: true }`; 409 `"This reel is still being drawn."` when `removeReel` says `"busy"` (Review Focus 2); 404 when `"missing"` |
| `GET /api/reels` | view (`withAccess`) | → `{ reels: ReelRow[] }` over `clientIdsWith(accessOf(caller), effectiveOrgId, "view")` |

`POST …/reels` in order: load the product and the concept in parallel (404 if either is not this client's or not offered for it); `ideasFromPicks` (400 `"Those ideas are no longer available. Write ideas again."` on null); 400 if any idea has `breaks`; 400 `"A page holds up to 3 reels."` when `picks.length + countReelsInBatch > 3`; cost check with `sketchCredits`, `availableCredits` and `boardsCovered`: when not all boards are covered answer 402 with `NOT_ENOUGH(covered, wanted)` and create nothing; then `startReels`. `POST …/draw` answers 409 `"This board is still being drawn."` from `startDraw`'s refusal, and 402 through `creditLimitError` when `availableCredits` does not cover the shots asked for.

**Interfaces — Produces:**
```ts
// reels.service.ts
export const reelsService: { startIdeas; ideasStatus; start; list; listAll; batch; saveShotText; draw; remove };
// hooks/queries/reels.ts
export const reelKeys = { ideas: (c, jobId) => […], list: (c) => […], all: () => […], batch: (c, batchId) => […] };
export function useStartIdeas(clientId: string);
export function useIdeasStatus(clientId: string, jobId: string | null);          // polls with pollWhileLive, as useProductReadingStatus
export function useStartReels(clientId: string);                                   // invalidates list, all, batch
export function useReels(clientId: string, initial?: ReelRow[]);                   // refetchInterval 4000 while any row isReelLive, else false
export function useAllReels(initial?: ReelRow[]);                                  // same
export function useBatch(clientId: string, batchId: string, initial: Reel[]);      // same
export function useSaveShotText(clientId: string, batchId: string);                // writes the batch cache at once, rolls back on error
export function useDrawReel(clientId: string, batchId: string);                    // marks the shots drawing in the cache, then invalidates
export function useRemoveReel(clientId: string, batchId: string);                  // drops the reel from batch, list and all
export function useSketchCredits(pictureCount: number): number | null;             // useImageModels + useModelPrice(PANEL_MODEL_ID) + useCreditSettings → sketchCredits
```

- [ ] **Step 1: Write the failing route tests** (the style of `src/app/api/clients/[id]/products/route.test.ts`). For `POST …/reels`: picks of another client's job → 400 and `startReels` not called; an idea with `breaks` → 400; two reels on the batch and two picks → 400; credits covering 2 of 3 → 402 with `"Your credits cover 2 of 3 boards. Untick 1 to go on."` and nothing started (Review Focus 4); a good request → 201 with the batch id. For `PATCH`: key `"label"` → 400; another client's reel → 404. For `DELETE`: a caller without `delete` → 403. For `POST …/draw`: a drawing reel → 409. For `GET /api/reels`: a caller with two clients gets rows only for those.
- [ ] **Step 2: Run** each route test file — FAIL.
- [ ] **Step 3: Implement** the routes, the service and the hooks.
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): routes and queries for ideas, reels and boards`.

---

### Task 10: Step 2, concept and ideas

**Files:**
- Create: `src/app/clients/[id]/scripts/template/products/[productId]/ideas/page.tsx`
- Create in `src/components/template-reels/ideas/`: `concept-ideas.tsx`, `concept-card.tsx`, `story-box.tsx`, `idea-row.tsx`, `idea-shots.tsx`, `use-ideas.ts`; and `src/components/template-reels/reel-cost-line.tsx`
- Modify: `src/components/template-reels/use-add-product-form.ts`, `product-details-panel.tsx`, `choose-product-dialog.tsx`
- Test: `src/components/template-reels/ideas/__tests__/concept-ideas.test.tsx`, `use-ideas.test.ts`, `src/components/template-reels/__tests__/reel-cost-line.test.tsx`

**Interfaces — Consumes:** Tasks 1, 2, 9. **Produces:**
```tsx
export function ReelCostLine({ spent, next, nextLabel }: { spent: number; next: number | null; nextLabel: string | null }): JSX.Element;
     // "Spent so far · N credits" and, when nextLabel, "{nextLabel} · N credits"; uses AvatarCreditCost for each number
export function ConceptIdeas(props: { clientId: string; clientSlug: string; product: ClientProduct; category: TemplateCategory;
  concepts: TemplateConcept[]; batchId: string | null; spent: number }): JSX.Element;
export function useIdeas(args: { clientId: string; productId: string }): { conceptId: string | null; pickConcept(id: string): void;
  stories: string; setStories(v: string): void; ideas: ReelIdea[]; ticked: ReelIdea[]; toggle(idea: ReelIdea): void;
  write(): void; writing: boolean; lines: StatusLine[]; error: string | null; picks: IdeaPick[] };
```

The page: `loadClientPage(id, "view")`; the product, its category and `listConceptsOfCategory` in parallel; `conceptsForProduct`; `?batch=` is an existing page the new reels join. It renders `TemplateSteps current={1}` and `ConceptIdeas`. A switched-off category shows `"This product's category isn't available yet."`; no concept for the type shows `"No concept suits this product yet."`; neither offers a button.

Behaviour, from the spec §4 and board 2a:
- Concept cards play their clip (muted, on hover or focus, `preload="none"`), in a 5-column grid; one line above: `"Each clip is an example, made with another product."`
- No ideas until Write ideas is pressed. Write ideas is `Button variant="outline" size="sm"` beside the story box (`Textarea`, placeholder `"One line about a real person or moment."`). Pressing it again keeps the ticked ideas and replaces the rest; picking another concept clears ideas, ticks and stories.
- While writing, the `lines` show under the box from the moment of the press. A failure shows its message there and leaves the ideas on the page.
- An idea row: `Checkbox`, title, the angle as `Who · Concern · Moment`, the place, the story when it has one, and a disclosure that shows every shot in full (`idea-shots.tsx`). A rule-breaking idea shows `"Breaks a rule: {rule}"` and its checkbox is disabled; so is a fourth idea.
- Above the ideas: `"Tick up to 3. Each becomes its own reel."`
- When the product has too few answers the job's message (`IDEAS_NO_ROOM`) shows with a link to the product's page (`templatePath(slug, productId)`), and when fewer than 5 ideas came back because of that, one line under them: `"Add more answers to the product for more ideas."`, with the same link.
- `ReelCostLine` sits at the foot beside the one filled button, `Next: rough boards`: `spent` from the page, `next` = `boardsCredits(useSketchCredits(product.pictures.length), ticked.map((i) => i.shots.length))`, `nextLabel` `"Boards for N reels"`. The button is a `GatedButton` on `useCan("generate", clientId)`, disabled with nothing ticked or with `next === null`. On success it goes to `reelsPath(clientSlug, batchId)`; a 402 shows its message under the button.
- Step 1 goes on: after Add product, `router.replace(ideasPath(clientSlug, id))`; a saved product's page gains a filled `Next: concept and ideas` link (Save changes becomes `variant="outline"`); choosing an existing product in the dialog still opens its page.

- [ ] **Step 1: Write the failing tests.** `use-ideas.test.ts` (a stubbed service): writing again keeps ticked ideas and sends them as `keep`; picking another concept clears ideas, ticks and stories; a fourth tick is ignored; `picks` pairs each ticked idea with the job it came from. `concept-ideas.test.tsx` (`renderToStaticMarkup`): with no concepts it renders `"No concept suits this product yet."` and no button; before Write ideas it renders no checkbox; the markup holds no `<button` that is not from `src/components/ui`. `reel-cost-line.test.tsx`: `spent: 120, next: 72, nextLabel: "Boards for 1 reel"` renders both numbers; `nextLabel: null` renders only the spent part.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.** Read `node_modules/next/dist/docs/` for the page's `params` / `searchParams` shape first.
- [ ] **Step 4: Run** the three files and `add-product.test.tsx` — PASS.
- [ ] **Step 5: Commit** `feat(reels): step 2, pick a concept and tick ideas, with the cost before Next`.

---

### Task 11: Step 3, the rough boards

**Files:**
- Create: `src/app/clients/[id]/scripts/template/reels/[batchId]/page.tsx`
- Create in `src/components/template-reels/board/`: `rough-boards.tsx`, `reel-board.tsx`, `reel-board-header.tsx`, `shot-row.tsx`, `shot-sketch.tsx`, `shot-text.tsx`
- Test: `src/components/template-reels/board/__tests__/reel-board.test.tsx`, `shot-row.test.tsx`

**Interfaces — Consumes:** Tasks 1, 9, 10 (`ReelCostLine`, `useSketchCredits`). **Produces:**
```tsx
export function RoughBoards(props: { clientId: string; clientSlug: string; batchId: string; initial: Reel[] }): JSX.Element;
export function ReelBoard(props: { reel: Reel; clientId: string; batchId: string; perSketch: number | null }): JSX.Element;
```

The page: `loadClientPage(id, "view")`, `listBatch`; `notFound()` when empty; `TemplateSteps current={2}`.

Behaviour, from the spec §3–§4 and board 3a (without its Make it row):
- One card per reel, `id="reel-{id}"`, in the order started. Header: `"Reel n · {concept} · 20 s · {shots} shots · {place}"`, the title, then `Show shot details` / `Hide shot details` (`variant="link"`), `Redraw board · N credits` (`variant="outline"`) and a trash `Button variant="outline" size="icon"` with `aria-label="Remove this reel"`. No other action.
- A shot row is a two-column grid, 150px and the rest: the sketch (`PanelImage`, 9:16; a `Skeleton` while drawing; the error and `Try again · N credits` when failed) with `Redraw · N credits` (`size="xs"`, `variant="outline"`) under it; beside it the text: seconds, what happens, framing, movement, product in frame, how it begins, camera, light, sound, the spoken line and who says it. A music-only or nobody-on-screen reel shows no line and no speaker.
- Each text is an `EditableField` (its dotted-underline hover), saved on commit through `useSaveShotText`; `begins`, `camera` and `light` are `text-muted-foreground`. Seconds accepts a whole number from 1 to 20. Nothing redraws on an edit.
- With details hidden, the card shows the row of sketches only.
- `Redraw`, `Redraw board` and `Try again` are `GatedButton`s on `useCan("generate")`, disabled while that reel is `writing` or `drawing` or when the cost is unknown; the trash is gated on `useCan("delete")` and disabled while that reel is `writing` or `drawing`. A 402 or 409 shows as a toast through `creditRefusalMessage`.
- A reel that is `writing` shows `"Writing this reel…"`; `failed` shows its `error` and `Try again · N credits` for the missing shots (the count of shots without a sketch × `perSketch`).
- `ReelCostLine` at the foot: `spent` = the sum of the reels' `credits`, no next. Each card's header shows its own `credits` with `AvatarCreditCost`.
- A foot link `Other ideas` (`variant="outline"`) goes to `ideasPath(slug, productId) + "?batch=" + batchId`, hidden when the page already holds 3 reels.

- [ ] **Step 1: Write the failing tests.** `shot-row.test.tsx`: a `drawing` shot renders a skeleton and a disabled Redraw; a `failed` shot renders its error and `Try again`; a music-only reel's row has no "Spoken line"; `begins` carries `text-muted-foreground`. `reel-board.test.tsx`: the header holds exactly three controls; `Redraw board · 72 credits` for 6 shots at 12; with `perSketch: null` the redraw buttons are disabled; a `failed` reel with 2 of 6 sketches missing offers `Try again · 24 credits`.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — PASS.
- [ ] **Step 5: Commit** `feat(reels): step 3, rough boards with every shot's details, redraw and remove (D673)`.

---

### Task 12: The Reels list, in a brand and on the home page

**Files:**
- Create in `src/components/template-reels/reels-list/`: `reels-list.tsx`, `reel-list-row.tsx`, `use-reels-view.ts`
- Modify: `src/app/clients/[id]/scripts/(library)/page.tsx`, `src/components/scripts/scripts-library.tsx`, `src/app/(home)/page.tsx`, `src/components/clients/clients-home-tabs.tsx`
- Test: `src/components/template-reels/reels-list/__tests__/reels-list.test.tsx`, `use-reels-view.test.ts`

**Interfaces — Consumes:** Tasks 1, 2, 9. **Produces:**
```tsx
export function ReelsList(props: { rows: ReelRow[]; showBrand: boolean; whose: "mine" | "everyone"; onWhose(v: "mine" | "everyone"): void }): JSX.Element;
export function groupReels(rows: ReelRow[], whose: "mine" | "everyone"): Array<{ group: ReelGroup; title: string; rows: ReelRow[] }>;
```

- One component in both places. Inside a brand: the Scripts page gains `Tabs` (`TabsList variant="line"`, `CountTabTrigger`) `Scripts` and `Reels`, the tab kept in `?tab=reels`; the server page reads `listReelRows` with the other reads in `Promise.all` and passes them as `initial` to `useReels`; `whose` starts on `everyone`, `showBrand` false. On the home page: `ClientsHomeTabs` gains a `reels` tab beside Recent, fed by `listReelRows({ clientIds })` on the server and `useAllReels`; `whose` starts on `mine`, `showBrand` true. The Reels tab shows only when a template category is switched on.
- Groups in this order, an empty group not shown: `Needs you`, `The app is working`, `Done`. Mine / Everyone is the segmented `Tabs` (default variant). No filter for the state.
- A row: title, `{product} · {concept}`, the brand's name when `showBrand`, who started it, the state from `REEL_STATE_LABEL` (the error text for a failed reel), its `credits` with `AvatarCreditCost`, and one `Button variant="outline" size="sm"` linking to `reelsPath(slug, batchId, id)`: `Open board`. Nothing on a row fetches.
- An empty list reads `"No reels yet."` with, inside a brand, the existing `FromTemplateButton`.

- [ ] **Step 1: Write the failing tests.** `groupReels` puts `failed` and `ready` under Needs you and `writing`/`drawing` under The app is working, drops empty groups, keeps newest first, and `mine` keeps only rows with `mine: true`. The list markup: `showBrand` renders the client's name; each row holds one link whose `href` ends `#reel-{id}`; a failed row shows its error.
- [ ] **Step 2: Run** — FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the two files, plus the existing tests for `scripts-library` and `clients-home-tabs` if present — PASS.
- [ ] **Step 5: Commit** `feat(reels): the Reels list, in a brand and across brands (D664)`.

---

### Task 13: Whole-flow checks and the handoff

**Files:**
- Modify: `docs/superpowers/specs/2026-12-16-template-reels-handoff.md` (a "Slice 3, as built" section: what was built, calls made that the spec did not pin, the click-through list below, what Cyril must do)

- [ ] **Step 1:** `npx tsc --noEmit` — clean.
- [ ] **Step 2:** `npx eslint src/lib/reels src/lib/db/reels.ts src/prompts/reel-ideas.ts src/prompts/reel-script.ts src/components/template-reels src/app/api/clients/[id]/reels src/app/api/reels trigger/template-reel-ideas.ts trigger/template-reel-board.ts` — clean.
- [ ] **Step 3:** Run every test file this plan created, one at a time, and `src/lib/db/schema-map.test.ts` — all PASS.
- [ ] **Step 4:** `grep -rn -E "<(button|input|textarea|select)[ >]" src/components/template-reels` — no match.
- [ ] **Step 5:** Write the handoff section. What Cyril must do: apply `0127`, deploy the Trigger.dev tasks `template-reel-ideas` and `template-reel-board`. Click-through owed: step 1 goes on to step 2; a product with one answer per angle; Write ideas twice with one idea ticked; a story; a rule-breaking idea; Next with 1, 2 and 3 ideas and the cost before it; Next without enough credits; leave while boards draw and find them in both lists; edit a shot's words and redraw it; Redraw board; remove a reel while it draws; a member with no Generate permission; a music-only concept.
- [ ] **Step 6: Commit** `docs(reels): slice 3 as built, and what is owed`.
