# Template reels, slice 1: the Templates admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

*Rewritten 2026-12-15 for D650 (a concept is drafted from one video) and D651 (all setup is one-time, in the admin). Replaces the 2026-12-09 version. Revised 2026-12-16 for D653 (what the provider test settled: Gemini, cuts measured by the app, a fixed list of beat labels, the on-screen rule). This is **phase 1** of the admin; phase 2 (D652, a category's fields proposed from sample reels) is outlined at the end and gets its own plan. Revised again 2026-12-16 to match the step-by-step canvas and D655: its words, its empty states, finished steps kept on screen while a video is read, 6 beats in Night routine, 20 s for every seeded concept.*

**Goal:** A super-admin "Templates" section in `/admin` where a category (Skin, seeded) gets its product types and fields (fixed or variable), and each concept is added by uploading one video that the app watches and drafts for the admin to check and save.

**Architecture:** Two platform-wide tables (`template_categories` with its fields as an ordered jsonb array; `template_concepts` with its beats and the variables it uses as jsonb), seeded with Skin. The video goes browser → GCS through a sign and a finalize route. Drafting is a `background_jobs` row plus a Trigger.dev task that first measures the video's length and cuts with ffmpeg (already in the Trigger.dev image), then sends the video and those measurements to Gemini through the existing `generateStructured`; the concept page polls the job with TanStack Query and fills its form from the job's result. Nothing about a concept is stored until the admin saves, through a super-admin server action.

**Tech Stack:** Next.js App Router (read `node_modules/next/dist/docs/` before writing route or page code), Supabase (service-role client), Trigger.dev 4.8.3 (`trigger/`), `@google/genai` ^2.28 via `src/lib/image-analysis/gemini.ts`, zod 4, TanStack Query v5, vitest (node env, `renderToStaticMarkup`), shadcn on Base UI (`render` prop), Lucide.

**Spec:** [docs/superpowers/specs/2026-12-09-template-reels-design.md](../specs/2026-12-09-template-reels-design.md) §2, §5, §9. ADRs D649, D650, D651, D653, D655. Mockups: Design canvas https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Set up 1" to "Set up 4": 1a empty list, 1b add a category, 2a new category, 2b the list filled in, 3a upload, 3b reading, 3c the draft, 4a Skin with its concepts, 4b Skin is on. Where a board and this plan differ, this plan says so.

**After this plan** (separate plans): slice 2 Add product; 3 the guided flow (concept, ideas, assets, rough boards) with the Reels list in a brand and on home (D656); 4 Make it, on the canvas; 5 Make it, as a finished clip, and Review (D654). Admin phase 2 (D652, outlined at the end) comes before the second category, not before Skin.

## Global Constraints

- Work only in `.claude/worktrees/template-reels` (branch `feat/template-reels`). Run a fresh `npm install` there first (`node_modules/.bin/next` is missing); never junction `node_modules`.
- Never run SQL or apply a migration. The user applies `0119`.
- Load the `database-schema` skill before Task 1 and the `trigger-authoring-chat-agent` skill before Task 7.
- Every control is a shadcn primitive from `src/components/ui/*`; never a raw `<button>`, `<input>`, `<textarea>`, `<select>`. `<video>` is allowed (not a control). There is no `table.tsx`: lay rows out with grid, don't add a table primitive.
- Lucide icons only, `strokeWidth={1.5}`. Colours only through the CSS variables in `globals.css`; purple only for the primary action. Sentence case for card titles and field labels.
- "Add" actions are dashed-border primary chips (`border border-dashed border-primary/40 hover:bg-primary/5`).
- Admin routes: `await requireSuperAdmin()` first and outside `withTryCatch` (as `src/app/api/admin/payments/route.ts`), then `apiError` / `apiOk`. Add every new route to `ALLOWLIST` in `src/lib/permissions/route-coverage.test.ts` with the reason `"super admin (requireSuperAdmin)"`.
- Server actions: `requireSuperAdmin()` first, zod parse, `{ error?: string }` result, `revalidatePath` on success (as `src/lib/actions/billing-catalog.ts`).
- Browser reads and writes to our routes go service → query hook → component (`src/services/*.service.ts`, `src/hooks/queries/*.ts`); polling uses `refetchInterval`, never `setInterval`.
- File bytes never pass through a route: the video is PUT straight to GCS.
- Inside `trigger/*.ts`, import `@/lib/*` only with `await import(...)` (those modules are `server-only`).
- A draft is never saved on its own: only the admin's Save writes a concept.
- Copy says "avatar", never "presenter". Admin screens may say "fixed" and "variable".

**The provider test is done (2026-12-16, D653).** A throwaway page in `spikes/video-read/` (uncommitted; never commit it, and do not copy its code: rebuild from this plan) read the same reels with two Gemini models and Twelve Labs Pegasus. What it settled, and where it lands here:
- **Gemini stays; Twelve Labs is not adopted.** No new provider or key.
- **The app measures, the model describes.** Left alone, every model merged shots or drifted on times. Told the measured length and cuts, all three put every beat on the exact cut. → `measureVideo` (Task 7), the measured lines in the user message and the snapping in `cleanConceptDraft` (Task 3).
- **Beat labels are a fixed list** (`BEAT_LABELS`, Task 2); the form's label is a Select (Task 11).
- **On screen:** a person seen from behind is a person (Cyril). → the system text (Task 3).

The evidence is two videos, one a skin reel. Not settled: voice or music on some clips, a talking-to-camera reel, which Gemini model, how steady a second reading is. Task 12 Step 5 records what real reels show.

**Waiting for Cyril (written in with the suggested answer; each is a change to the seed and its tests only):**
- **Night routine has 6 beats.** The spec's example and board 3c have 6; boards 2b and 4a say 7. The old STEP and BODY (scoop, then blend) are one STEP.
- **Every seeded concept is 20 s.** A concept's length is its clip's length (D655), and a seeded concept has no clip yet. Boards 2b and 4a still show Mirror talk at 25 s and Product hero at 15 s.

**Calls made in this plan (flagged for Cyril):**
- A new category starts with one filled field, "What it is"; board 2a shows an empty row. A category can't be saved with no fields, so the filled one saves a step.
- A concept can be added only once the category has a saved variable, because a concept needs at least one. Until then the concepts area shows 2a's empty message.
- The message for removing a field a concept uses isn't drawn: it is a toast when Save is pressed, and nothing is saved (Task 6).
- Board 3b lists steps that haven't started and a line per thing the model works out. The model answers in one call, so the form shows the four steps that really happen: finished ones stay, the current one moves (Task 8).
- The switch says "On: offered in From a template" as drawn, but From a template arrives in slice 3. Leave Skin off until then.
- The video is at most **20 MB** (the app's proven inline limit, `MARKET_READ_MAX_BYTES`). A 20 s reel fits.
- The reading uses **`gemini-3.8-flash`** (already used by image analysis), through the existing `generateContent` path. In the test the cheaper `gemini-3.5-flash-lite` matched it on the one skin reel once the cuts were supplied; one reel does not justify the switch, so the model is one constant (`TEMPLATE_DRAFT_MODEL`) to change later. Google's docs now lead with a newer call shape; the app's existing video read (`read-post.ts`) already returns structured output this way, so this plan does not migrate.
- The reading's **cost is not recorded** against any agency: it is a platform action with no client, as the market video read does today.
- A concept must use **at least one variable**.
- **If the video can't be measured** (ffmpeg fails), the reading still runs: the model gives its own times and the form says they are not measured. The alternative, failing the reading, would block a concept over a step the admin can correct by hand.
- A cut is a scene change above **0.25** on ffmpeg's scene score, and a cut in the first 0.3 s is ignored (the values the test used; found on one reel, so they are constants).
- Slice 1 takes an **uploaded** video only. Bringing one in by a Pinterest link worked in the test, but waits for Cyril's answer on storing a linked video as the example clip (spec §12).

## Review Focus

1. **A variable is removed or switched to fixed while a concept still uses it.** The concept would point at nothing. → Task 6 refuses, naming the concept.
2. **The model returns a variable the category doesn't have, or a beat drawing on a variable the concept doesn't use.** → `cleanConceptDraft` drops both and reports the first in `notCovered` (Task 3).
3. **The video is too large, not a video, or its finalize names a path outside the templates folder.** → route tests in Task 5.
4. **The reading fails, or its run dies without reporting.** The page must say so and leave the form open. → `runConceptDraft` test and the reconcile list (Task 7), `draftLines` test (Task 8).
5. **Draft again over a form the admin has already edited.** → `ConceptEditor` asks before replacing (Task 11); the `applyDraft` test keeps id, category, video and on/off (Task 8).
6. **Someone who isn't a super admin calls an action or a route.** → Tasks 5, 6, 7.
7. **The model puts a beat off a cut, two beats on one shot, or a beat in a video with no cuts.** → `cleanConceptDraft` snaps every beat to a measured cut and keeps one beat per start (Task 3).
8. **ffmpeg fails or finds nothing to measure.** The reading must still finish, and say the times are not measured. → `runConceptDraft` test (Task 7).

---

### Task 1: Migration 0119 — the two tables and the Skin seed

**Files:**
- Create: `supabase/migrations/0119_reel_templates.sql`, `src/lib/templates/migration-0119.test.ts`
- Modify: `docs/database-schema.md` (bump to **0119**; add `### template_categories` and `### template_concepts` under a new "Templates" heading, platform-wide)
- Modify: `docs/auth-production-migration.md` (new section "Migration 0119 — reel templates (D649–D651)": apply after 0118, verify queries, rollback `drop table template_concepts, template_categories`)
- Modify: roadmap D649 (add the **Tables.** paragraph below)

**Interfaces — Produces:**
- `template_categories(id uuid pk, key text unique check ~ '^[a-z][a-z0-9_]{0,39}$', name text, active bool default false, product_types text[] default '{}', fields jsonb array, sort int default 0, updated_by → auth.users on delete set null, created_at, updated_at)`
- `template_concepts(id uuid pk, category_id → template_categories on delete cascade, name, idea, clip_url text null, product_types text[] default '{}', on_screen check in ('person','hands','none'), sound check in ('voice','music') default 'voice', length_seconds int check between 5 and 60 (the example clip's length, D655; not the length of the reels), beats jsonb array, variables jsonb array, active bool default true, sort int default 0, updated_by, created_at, updated_at, unique (category_id, name))`
- Indexes `template_categories (sort)`, `template_concepts_category_sort_idx on template_concepts (category_id, sort)`. RLS on, no policies.
- jsonb shapes: field `{"key","name","hint","kind"}`; beat `{"label","shot","at": number|null,"variables": [field keys]}`; concept variable `{"key","example"}`.

D649 **Tables.** text: "A category is a platform-wide entity with its own lifecycle (on, off), like `ai_models`, so it is a table with no `org_id`. Its fields are an ordered list saved together, so they are one jsonb array; each has a stable `key` that products store answers under and concepts refer to. Concepts are rows of their own: each is turned on and off, has a clip, and is edited on its own. A draft read from a video is not a table: it is the result of a `background_jobs` row, and becomes a concept only when saved (D650)."

- [ ] **Step 0:** `npm install` in the worktree; `npx vitest run src/lib/db/schema-map.test.ts` passes before any change.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/templates/migration-0119.test.ts
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0119_reel_templates.sql"), "utf8");
describe("migration 0119", () => {
  it("adds the two platform-wide tables, re-runnable, service role only", () => {
    expect(SQL).toContain("create table if not exists template_categories");
    expect(SQL).toContain("create table if not exists template_concepts");
    expect(SQL).toContain("references template_categories(id) on delete cascade");
    expect(SQL).toContain("alter table template_categories enable row level security;");
    expect(SQL).toContain("alter table template_concepts enable row level security;");
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL).toContain("check (on_screen in ('person', 'hands', 'none'))");
    expect(SQL).toContain("check (sound in ('voice', 'music'))");
    expect(SQL).toContain("check (length_seconds between 5 and 60)");
    expect(SQL).toContain("unique (category_id, name)");
    expect(SQL).toContain("create index if not exists template_concepts_category_sort_idx on template_concepts (category_id, sort)");
    expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
  });
  it("seeds Skin off, with 11 fields (6 fixed, 5 variable) and 6 concepts, without overwriting edits", () => {
    expect(SQL).toContain("on conflict (key) do nothing");
    expect(SQL).toContain("on conflict (category_id, name) do nothing");
    expect(SQL.match(/"kind": "fixed"/g)).toHaveLength(6);
    expect(SQL.match(/"kind": "variable"/g)).toHaveLength(5);
    for (const name of ["Night routine", "Texture close-up", "Mirror talk", "Ingredient spotlight", "Morning routine", "Product hero, no voice"]) expect(SQL).toContain(`'${name}'`);
    expect(SQL.match(/"example": ""/g)).toHaveLength(16);   // every seeded variable, none with a video value yet
    expect(SQL.match(/'music'/g)).toHaveLength(2);           // the check constraint + Product hero
    expect(SQL.match(/"label": /g)).toHaveLength(36);        // 6 + 6 + 6 + 6 + 5 + 7 beats
  });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/templates/migration-0119.test.ts` → FAIL (file not found).

- [ ] **Step 3: Write `0119_reel_templates.sql`.** Header comment in the style of `0112_media_cards.sql` (and no `'music'` in a comment, or the count in the test is off). jsonb columns `not null default '[]'::jsonb check (jsonb_typeof(<col>) = 'array')`. Insert Skin with `active = false`, `sort = 0`; concepts via `insert … select id from template_categories where key = 'skin'`. End with `notify pgrst, 'reload schema';`.

Skin `product_types`: Night cream, Face cream, Moisturiser, Serum, Sunscreen, Face wash, Face mask, Toner.

Skin `fields` (key · name · kind · hint):
- `what_it_is` · What it is · fixed · One line: the product and its strength
- `product_type` · Product type · fixed · One of the category's product types
- `key_ingredient` · Key ingredient · fixed · The actives named on the pack
- `routine_step` · Routine step · fixed · Morning or night, and where in the routine
- `cant_claim` · Can't claim · fixed · Words and claims to avoid for this product
- `where_to_buy` · Where to buy · fixed · The shop named in the outro
- `concern` · Concern · variable · Each skin concern it answers
- `skin_type` · Skin type · variable · Each skin type it suits
- `moment_of_use` · Moment of use · variable · When and where it is used, as a scene
- `visible_on_camera` · Visible on camera · variable · What a 2–3 s shot can show
- `who` · Who · variable · Kinds of person within the brand's audience

Skin concepts. All `length_seconds` 20 and `clip_url` null, every beat `"at": null`, every variable `"example": ""`. Beats are `LABEL: shot [variables the beat draws on]`:
- **Night routine** · The last step before bed, at the mirror. · person · voice · 20 · types Night cream, Face cream, Moisturiser, Serum · variables `moment_of_use, who, concern, visible_on_camera` · HOOK: close-up, the avatar at the mirror with the product [moment_of_use, who] · INTRO: close crop of the concern on skin [concern] · STORY: product hero on the vanity [] · STEP: macro, the scoop and the blend [visible_on_camera] · PAYOFF: face close-up, calm finish [] · OUTRO: product and logo lockup []
- **Texture close-up** · Macro on the cream, the scoop, the blend. · hands · voice · 20 · all types · variables `visible_on_camera` · HOOK: macro, the lid opens [] · STEP: scoop on a fingertip [visible_on_camera] · BODY: extreme macro of the texture [visible_on_camera] · STEP: blend on the back of the hand [visible_on_camera] · PAYOFF: skin finish, close [visible_on_camera] · OUTRO: product and logo lockup []
- **Mirror talk** · To camera: the concern, the product, the feel. · person · voice · 20 · all types · variables `who, concern, skin_type, visible_on_camera` · HOOK: avatar to camera, the concern [who, concern] · INTRO: close-up of the concern [concern, skin_type] · STORY: product held to camera [] · STEP: applies while talking [visible_on_camera] · PAYOFF: to camera, how it feels [visible_on_camera] · OUTRO: product, logo and where to buy []
- **Ingredient spotlight** · The key ingredient named and shown. · hands · voice · 20 · all types · variables `concern, visible_on_camera` · HOOK: ingredient name over a macro [concern] · INTRO: the ingredient shown [] · STORY: product hero [] · STEP: texture macro [visible_on_camera] · BODY: hand applies [visible_on_camera] · OUTRO: product and logo lockup []
- **Morning routine** · Getting ready, the step, out the door. · person · voice · 20 · types Sunscreen, Moisturiser, Face wash, Serum · variables `moment_of_use, who, concern, visible_on_camera` · HOOK: getting ready at the mirror [moment_of_use, who] · STEP: applies [concern] · BODY: the finish in daylight [visible_on_camera] · PAYOFF: heading out the door [moment_of_use] · OUTRO: product and logo lockup []
- **Product hero, no voice** · Clean macro shots and a logo lockup. · hands · music · 20 · all types · variables `visible_on_camera` · HOOK: macro of the pack [] · INTRO: a dollop on the back of a hand [visible_on_camera] · STORY: product centred, clean negative space [] · STEP: hand blends it [visible_on_camera] · BODY: extreme macro of the surface [visible_on_camera] · PAYOFF: moisturised skin, close [visible_on_camera] · OUTRO: logo lockup []

- [ ] **Step 4:** Update the three docs listed in Files.
- [ ] **Step 5: Run** `npx vitest run src/lib/templates/migration-0119.test.ts src/lib/db/schema-map.test.ts` → PASS.
- [ ] **Step 6: Commit** — `feat(templates): migration 0119 — template categories and concepts, Skin seeded (D649–D651)`

---

### Task 2: Template types, form schemas and field helpers

**Files:**
- Create: `src/lib/templates/schema.ts`, `fields.ts`, `rows.ts`, `constants.ts`
- Test: `src/lib/templates/__tests__/fields.test.ts`, `schema.test.ts`, `rows.test.ts`

**Interfaces — Produces:**
- `schema.ts`:
  - `FIELD_KINDS = ["fixed","variable"] as const` → `FieldKind`; `ON_SCREEN = ["person","hands","none"] as const` → `OnScreen`; `SOUND = ["voice","music"] as const` → `Sound`
  - `type ScaffoldField = { key: string; name: string; hint: string; kind: FieldKind }`
  - `BEAT_LABELS = ["HOOK","INTRO","STORY","STEP","BODY","PAYOFF","OUTRO"] as const` → `BeatLabel`
  - `type ConceptBeat = { label: BeatLabel; shot: string; at: number | null; variables: string[] }` (`at` in seconds, to one decimal)
  - `type VideoMeasure = { lengthSeconds: number; cuts: number[] }` (cuts in seconds, to one decimal, ascending)
  - `type ConceptVariable = { key: string; example: string }`
  - `type TemplateCategory = { id; key; name; active: boolean; productTypes: string[]; fields: ScaffoldField[]; sort: number }`
  - `type TemplateConcept = { id; categoryId; name; idea; clipUrl: string | null; productTypes: string[]; onScreen: OnScreen; sound: Sound; lengthSeconds: number; beats: ConceptBeat[]; variables: ConceptVariable[]; active: boolean; sort: number }`
  - `CategoryFormSchema` → `CategoryForm = { id: string; name: string; active: boolean; productTypes: string[]; fields: Array<{ key?: string; name: string; hint: string; kind: FieldKind }> }`
  - `ConceptFormSchema` → `ConceptForm = Omit<TemplateConcept, "id" | "sort"> & { id: string | null }`
  - `NewCategorySchema` → `{ name: string }`
- `fields.ts`:
  - `fieldKeyFor(name: string, taken: readonly string[]): string`
  - `withFieldKeys(fields: CategoryForm["fields"]): ScaffoldField[]`
  - `moveItem<T>(list: readonly T[], from: number, to: number): T[]`
  - `variableFields(fields: readonly ScaffoldField[]): ScaffoldField[]`
  - `typesStillInUse(removed: readonly string[], concepts: ReadonlyArray<Pick<TemplateConcept,"name"|"productTypes">>): string | null`
  - `variablesStillInUse(before: readonly ScaffoldField[], after: readonly ScaffoldField[], concepts: ReadonlyArray<Pick<TemplateConcept,"name"|"variables">>): string | null`
  - `conceptVariableError(form: Pick<ConceptForm,"beats"|"variables">, category: Pick<TemplateCategory,"name"|"fields">): string | null`
- `rows.ts`: `CATEGORY_COLUMNS`, `CONCEPT_COLUMNS`; `toCategory(row)`, `toConcept(row)` (a stored beat whose label is not in `BEAT_LABELS` becomes `BODY`)
- `constants.ts`: `TEMPLATES_PAGE = "/admin/templates"`; `TEMPLATE_CLIP_EXTENSIONS = ["mp4","mov","webm"] as const`; `TEMPLATE_CLIP_MAX_SIZE = 20 * 1024 * 1024`; `TEMPLATE_CLIP_MAX_LABEL = "20 MB"`; `TEMPLATE_DRAFT_MODEL = "gemini-3.8-flash"`; `TEMPLATE_DRAFT_JOB_KIND = "template-concept-draft"`; `DRAFT_STEPS = [{ now: "Opening the video…", done: "Opened the video" }, { now: "Measuring the cuts…", done: "Measured the cuts" }, { now: "Watching the video…", done: "Watched the video" }, { now: "Writing the draft…", done: "Wrote the draft" }] as const`; `DRAFT_FAILED = "Couldn't read the video. Fill the concept in by hand, or try again."`

- [ ] **Step 1: Write the failing tests**

```ts
// fields.test.ts
it("makes a key from the name, unique among the taken ones", () => {
  expect(fieldKeyFor("Can't claim", [])).toBe("cant_claim");
  expect(fieldKeyFor("Visible on camera", [])).toBe("visible_on_camera");
  expect(fieldKeyFor("Concern", ["concern"])).toBe("concern_2");
  expect(fieldKeyFor("—", [])).toBe("field");
});
it("keeps an existing field's key when it is renamed, and keys new ones without clashing", () => {
  const out = withFieldKeys([{ key: "concern", name: "Skin concern", hint: "", kind: "variable" }, { name: "Concern", hint: "", kind: "variable" }]);
  expect(out.map((f) => f.key)).toEqual(["concern", "concern_2"]);
});
it("moves an item and leaves the list alone when the move is out of range", () => {
  expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
});
it("names the concept that still suits a removed type", () => {
  expect(typesStillInUse(["Serum"], [{ name: "Night routine", productTypes: ["Night cream", "Serum"] }]))
    .toBe("Night routine still suits Serum. Take Serum off the concept first.");
});
const who = { key: "who", name: "Who", hint: "", kind: "variable" } as const;
const concern = { key: "concern", name: "Concern", hint: "", kind: "variable" } as const;
it("names the concept that still uses a variable that was removed or made fixed", () => {
  const concepts = [{ name: "Mirror talk", variables: [{ key: "who", example: "" }] }];
  expect(variablesStillInUse([who, concern], [concern], concepts)).toBe("Mirror talk still uses Who. Untick Who on the concept first.");
  expect(variablesStillInUse([who], [{ ...who, kind: "fixed" }], concepts)).toBe("Mirror talk still uses Who. Untick Who on the concept first.");
  expect(variablesStillInUse([who, concern], [who], concepts)).toBeNull();
});
it("checks a concept's variables against its category and its own beats", () => {
  const skin = { name: "Skin", fields: [who, concern, { key: "what_it_is", name: "What it is", hint: "", kind: "fixed" as const }] };
  const beat = (variables: string[]) => ({ label: "HOOK", shot: "Close-up", at: null, variables });
  expect(conceptVariableError({ variables: [{ key: "who", example: "" }], beats: [beat(["who"])] }, skin)).toBeNull();
  expect(conceptVariableError({ variables: [{ key: "price", example: "" }], beats: [beat([])] }, skin)).toBe("Skin has no variable called price.");
  expect(conceptVariableError({ variables: [{ key: "what_it_is", example: "" }], beats: [beat([])] }, skin)).toBe("What it is is a fixed detail, so a concept can't change it.");
  expect(conceptVariableError({ variables: [{ key: "who", example: "" }], beats: [beat(["concern"])] }, skin)).toBe("The HOOK beat draws on Concern, which this concept doesn't use. Tick Concern or take it off the beat.");
});
// schema.test.ts
it("refuses a category with no fields or two fields of the same name", () => {
  const base = { id: crypto.randomUUID(), name: "Skin", active: false, productTypes: [] };
  expect(CategoryFormSchema.safeParse({ ...base, fields: [] }).error?.issues[0].message).toBe("A category needs at least one field.");
  const twice = { ...base, fields: [{ name: "Concern", hint: "", kind: "fixed" }, { name: "concern", hint: "", kind: "variable" }] };
  expect(CategoryFormSchema.safeParse(twice).error?.issues[0].message).toBe("Two fields are called Concern. Give each its own name.");
});
it("refuses a concept with no beats, no variables, or a length outside 5–60 s", () => {
  const c = { id: null, categoryId: crypto.randomUUID(), name: "Night routine", idea: "Bedtime.", clipUrl: null, productTypes: [], onScreen: "person", sound: "voice", lengthSeconds: 20,
    beats: [{ label: "HOOK", shot: "Close-up", at: 0, variables: ["who"] }], variables: [{ key: "who", example: "woman 18–30" }], active: true };
  expect(ConceptFormSchema.safeParse(c).success).toBe(true);
  expect(ConceptFormSchema.safeParse({ ...c, beats: [] }).error?.issues[0].message).toBe("Add at least one beat.");
  expect(ConceptFormSchema.safeParse({ ...c, variables: [] }).error?.issues[0].message).toBe("Tick at least one variable, or every idea would be the same.");
  expect(ConceptFormSchema.safeParse({ ...c, lengthSeconds: 90 }).error?.issues[0].message).toBe("A concept runs 5 to 60 seconds.");
  expect(ConceptFormSchema.safeParse({ ...c, beats: [{ ...c.beats[0], label: "TWIST" }] }).error?.issues[0].message).toBe("Pick the beat's label from the list.");
  expect(ConceptFormSchema.safeParse({ ...c, beats: [{ ...c.beats[0], at: 3.1 }] }).success).toBe(true);
});
// rows.test.ts
it("maps rows and treats non-array jsonb as empty", () => {
  expect(toCategory({ id: "c1", key: "skin", name: "Skin", active: true, product_types: null, fields: null, sort: 0 }).fields).toEqual([]);
  const k = toConcept({ id: "k1", category_id: "c1", name: "N", idea: "i", clip_url: null, product_types: null, on_screen: "person", sound: "music", length_seconds: 15, beats: [{ label: "HOOK", shot: "s" }], variables: null, active: true, sort: 2 });
  expect(k.beats).toEqual([{ label: "HOOK", shot: "s", at: null, variables: [] }]);
  expect(k.variables).toEqual([]);
  expect(k.sound).toBe("music");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/templates` → FAIL.
- [ ] **Step 3: Implement.** Limits: category name 1–60; product type 1–40, max 40; field name 1–40, hint 0–160, max 30 fields; concept name 1–60, idea 1–200; beat label one of `BEAT_LABELS` (a label may repeat), shot 1–200, `at` null or 0–60 (decimals allowed), 1–12 beats; variable example 0–120, 1–30 variables, no key twice. `fieldKeyFor`: lower-case, apostrophes dropped, every other run of non `[a-z0-9]` → `_`, trimmed of `_`, must start with a letter (else `field`), cut to 40; suffix `_2`, `_3`… while taken. `conceptVariableError` checks in the order of the test.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): template types, form schemas and field helpers`

---

### Task 3: The draft — what the model is asked, and how its answer is cleaned

**Files:**
- Create: `src/prompts/template-concept-draft.ts` (pure, no `server-only`; pattern of `src/prompts/avatar-character.ts`)
- Create: `src/lib/templates/draft/clean.ts`
- Test: `src/prompts/__tests__/template-concept-draft.test.ts`, `src/lib/templates/draft/__tests__/clean.test.ts`

**Interfaces:**
- Consumes: Task 2 types, `variableFields`
- Produces (prompt file):
  - `CONCEPT_DRAFT_SYSTEM: string`
  - `rawConceptDraftSchema` (zod) → `RawConceptDraft = { name: string; idea: string; lengthSeconds: number; onScreen: OnScreen; sound: Sound; beats: Array<{ label: BeatLabel; shot: string; startSeconds: number; variables: string[] }>; variables: Array<{ key: string; example: string }>; notCovered: string[] }`
  - `buildConceptDraftUser(category: Pick<TemplateCategory,"name"|"productTypes"|"fields">, measured: VideoMeasure | null): string`
  - `conceptDraftPrompt = { id: "template-concept-draft", version: "1.0.0", model: TEMPLATE_DRAFT_MODEL, system: CONCEPT_DRAFT_SYSTEM } as const`
- Produces (`clean.ts`): `type ConceptDraft = Pick<ConceptForm,"name"|"idea"|"lengthSeconds"|"onScreen"|"sound"|"beats"|"variables"> & { notCovered: string[]; measured: { lengthSeconds: number; shots: number } | null }`; `cleanConceptDraft(raw: RawConceptDraft, category: Pick<TemplateCategory,"fields">, measured: VideoMeasure | null): ConceptDraft`

The system text must say, in plain sentences: you are watching one short product reel to describe its format so other reels can be written like it; describe the format, not this product; `beats` are the reel's parts in order, each with a label from this list only: HOOK, INTRO, STORY, STEP, BODY, PAYOFF, OUTRO (a label may repeat; the schema makes it an enum of `BEAT_LABELS`), the kind of shot in a few words, and the second it starts; the user message gives the reel's measured length and the exact seconds where the picture cuts; every cut starts a new shot; give one beat per shot unless two neighbouring shots clearly do the same job, and never invent a beat where there is no cut; a beat's `startSeconds` must be 0 or one of the listed cut times; use the measured length for `lengthSeconds`; `variables` may only use the keys listed in the user message, each with the value this video shows in a few words; a beat's `variables` are the listed keys that beat shows or says; if the reel turns on something none of the listed keys covers (a price, an offer, a season), name it in `notCovered` and do not invent a key; `onScreen` is `person` when any person is visible in the reel, even from behind, far away or with the face hidden, `hands` when only hands or arms are ever visible, `none` when no part of a person appears; `sound` is `voice` when someone speaks or narrates, `music` otherwise.

- [ ] **Step 1: Write the failing tests**

```ts
// template-concept-draft.test.ts
it("lists only the category's variables, by key, with their hints", () => {
  const user = buildConceptDraftUser({ name: "Skin", productTypes: ["Serum"], fields: skinFields }, null);
  expect(user).toContain("moment_of_use — Moment of use: When and where it is used, as a scene");
  expect(user).not.toContain("cant_claim");
  expect(user).toContain("Category: Skin");
  expect(user).not.toContain("Measured length");
});
it("tells the model the measured length and cuts, or that the picture never cuts", () => {
  const cat = { name: "Skin", productTypes: ["Serum"], fields: skinFields };
  const cut = buildConceptDraftUser(cat, { lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] });
  expect(cut).toContain("Measured length: 15 s.");
  expect(cut).toContain("The picture cuts at these seconds: 3.1, 6.6, 11.1. So the reel has 4 shots.");
  expect(buildConceptDraftUser(cat, { lengthSeconds: 8, cuts: [] })).toContain("The picture never cuts: the reel is one continuous shot.");
});
it("only lets the model use the fixed beat labels", () => {
  expect(rawConceptDraftSchema.safeParse({ ...validRaw, beats: [{ ...validRaw.beats[0], label: "TWIST" }] }).success).toBe(false);
});
// clean.test.ts
const raw = { name: " Night routine ", idea: "Last step before bed.", lengthSeconds: 21.6, onScreen: "person", sound: "voice",
  beats: [{ label: "HOOK", shot: " At the mirror ", startSeconds: 0.44, variables: ["who", "price", "skin_type"] }],
  variables: [{ key: "who", example: "woman 18–30" }, { key: "price", example: "₹499" }, { key: "what_it_is", example: "cream" }, { key: "who", example: "again" }],
  notCovered: ["a festive offer"] } as const;
it("keeps only the category's variables, once each, and reports what it dropped", () => {
  const d = cleanConceptDraft(raw, { fields: skinFields }, null);
  expect(d.variables).toEqual([{ key: "who", example: "woman 18–30" }]);
  expect(d.notCovered).toEqual(["a festive offer", "price"]);
});
it("keeps a beat's variables only when the concept uses them, and tidies the rest", () => {
  const d = cleanConceptDraft(raw, { fields: skinFields }, null);
  expect(d.beats).toEqual([{ label: "HOOK", shot: "At the mirror", at: 0.4, variables: ["who"] }]);   // not measured: the model's own time, to one decimal
  expect(d.name).toBe("Night routine");
  expect(d.lengthSeconds).toBe(22);
  expect(d.measured).toBeNull();
});
it("puts every beat on a measured cut, one beat per start, and takes the measured length", () => {
  const beat = (label: string, startSeconds: number) => ({ label, shot: "s", startSeconds, variables: [] });
  const drifted = { ...raw, lengthSeconds: 14, beats: [beat("HOOK", 0.2), beat("STEP", 3.4), beat("BODY", 3.0), beat("PAYOFF", 10.8)] };
  const d = cleanConceptDraft(drifted, { fields: skinFields }, { lengthSeconds: 15.2, cuts: [3.1, 6.6, 11.1] });
  expect(d.beats.map((b) => [b.label, b.at])).toEqual([["HOOK", 0], ["STEP", 3.1], ["PAYOFF", 11.1]]);
  expect(d.lengthSeconds).toBe(15);
  expect(d.measured).toEqual({ lengthSeconds: 15, shots: 4 });
});
it("keeps one beat when the picture never cuts", () => {
  const three = { ...raw, beats: [0, 2, 5].map((t) => ({ label: "BODY", shot: "s", startSeconds: t, variables: [] })) };
  expect(cleanConceptDraft(three, { fields: skinFields }, { lengthSeconds: 8, cuts: [] }).beats).toHaveLength(1);
});
it("holds the length to 5–60 s and the beats to 12", () => {
  const many = { ...raw, lengthSeconds: 140, beats: Array.from({ length: 15 }, () => raw.beats[0]) };
  const d = cleanConceptDraft(many, { fields: skinFields }, null);
  expect(d.lengthSeconds).toBe(60);
  expect(d.beats).toHaveLength(12);
});
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `cleanConceptDraft`: trim strings and cut them to Task 2's limits; round and clamp the length; a variable is kept when its key is one of `variableFields(category.fields)` and not seen before; a key that is no field of the category is appended to `notCovered` (once); a fixed field's key is dropped without a note; With `measured`: `lengthSeconds` is the measured length (rounded, clamped); each beat's `at` is the nearest of `[0, ...measured.cuts]` to its `startSeconds`; beats are put in order of `at`, and a later beat with the same `at` is dropped (so there is never more than one beat per shot, and only one in a video with no cuts); `measured` in the draft is `{ lengthSeconds, shots: cuts.length + 1 }`. Without it: `at` = `startSeconds` to one decimal, clamped 0–60, and `measured` is null. `buildConceptDraftUser` adds the measured lines exactly as in the test, after the list of variables.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): the concept draft prompt and its cleaning`

---

### Task 4: Database access for templates

**Files:**
- Create: `src/lib/db/templates.ts` (`import "server-only"`, `createServerSupabase`), `src/lib/db/templates.test.ts`

**Interfaces:**
- Consumes: Task 2 `toCategory`, `toConcept`, column strings, `fieldKeyFor`, `withFieldKeys`
- Produces:
  - `listTemplateCategories(): Promise<Array<TemplateCategory & { conceptCount: number; clipCount: number }>>` — one query, embedded `template_concepts(id, clip_url)`, ordered by `sort`, `name`
  - `getTemplateCategory(id: string): Promise<{ category: TemplateCategory; concepts: TemplateConcept[] } | null>` — one query, concepts embedded, sorted by `sort`, `name`
  - `addTemplateCategory(name: string, userId: string): Promise<string>` — key from `fieldKeyFor`, `active: false`, one starter field `{ key: "what_it_is", name: "What it is", hint: "One line: the product", kind: "fixed" }`
  - `saveTemplateCategory(form: CategoryForm, userId: string): Promise<void>`
  - `saveTemplateConcept(form: ConceptForm, userId: string): Promise<string>` — insert when `id` is null (`sort` = current max + 1), else update; writes `clip_url`, `sound`, `beats`, `variables`

- [ ] **Step 1: Write the failing test** — chainable Supabase stub as other `src/lib/db/*.test.ts` files; assert: `getTemplateCategory("missing")` → `null`; `saveTemplateCategory` sends `fields` from `withFieldKeys` and `updated_by: "admin-1"`; `saveTemplateConcept({ id: null, … })` inserts with `sort` one above the highest and with `sound`, `variables`, `clip_url`; a Supabase error is thrown, never swallowed.
- [ ] **Step 2: Run** `npx vitest run src/lib/db/templates.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Select only the listed columns.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): read and write template categories and concepts`

---

### Task 5: Uploading a concept's video — storage path, sign and finalize routes

**Files:**
- Modify: `src/lib/storage/paths.ts` (add `TEMPLATE_CLIPS_PREFIX = "templates/clips/"` and `pathForTemplateClip(args: { id: string; ext: string }): string` → `templates/clips/${id}.${ext}`), test in `src/lib/storage/paths.test.ts`
- Modify: `src/lib/storage/index.ts` (add `signTemplateClip(args: { id: string; ext: string; contentType: string }): Promise<SignedUploadResult>` via `_sign`; `isTemplateClipUrl(url: string): boolean` → the URL equals `publicUrlFor(path)` for a path matching `^templates/clips/<uuid>\.(mp4|mov|webm)$`)
- Create: `src/app/api/admin/templates/clips/sign/route.ts` (POST) + `route.test.ts`
- Create: `src/app/api/admin/templates/clips/route.ts` (POST = finalize) + `route.test.ts`
- Modify: `src/lib/permissions/route-coverage.test.ts` (`ALLOWLIST`: `"admin/templates/clips/sign"`, `"admin/templates/clips"`)

**Interfaces:**
- Consumes: `requireSuperAdmin`, `TEMPLATE_CLIP_*` (Task 2), `publicUrlFor`, `validateFileSize`, `apiError`, `apiOk`, `withTryCatch`
- Produces: sign `POST { filename, contentType, size }` → `{ signedUrl, path, url }` (the id is a server-made `randomUUID()`); finalize `POST { path }` → `{ clipUrl }` (built on the server from `path`). The browser calls both through `uploadViaSignedUrl` (Task 8). These are the first platform-level storage paths; every other path sits under `clients/`.

- [ ] **Step 1: Write the failing tests**

```ts
// sign route
it("is 404 for anyone but a super admin", …)            // requireSuperAdmin rejects → rejects; signTemplateClip never called
it("refuses a file that isn't mp4, mov or webm", async () => {
  const res = await POST(req({ filename: "clip.gif", contentType: "image/gif", size: 10 }));
  expect(res.status).toBe(400);
  expect((await res.json()).error).toBe("Upload a video: mp4, mov or webm.");
});
it("refuses a video over 20 MB", async () => {
  const res = await POST(req({ filename: "a.mp4", contentType: "video/mp4", size: 21 * 1024 * 1024 }));
  expect(res.status).toBe(400);
});
it("signs a PUT under the templates folder with a new id", async () => {
  const res = await POST(req({ filename: "Night Routine.MP4", contentType: "video/mp4", size: 5_000_000 }));
  expect(m.signTemplateClip).toHaveBeenCalledWith({ id: expect.stringMatching(UUID), ext: "mp4", contentType: "video/mp4" });
  expect(res.status).toBe(200);
});
// finalize route
it("refuses a path outside the templates folder or with a second folder in it", async () => {
  for (const path of ["clients/c1/x.mp4", `templates/clips/../${ID}.mp4`, `templates/clips/a/${ID}.mp4`, `templates/clips/${ID}.gif`]) {
    expect((await POST(req({ path }))).status).toBe(400);
  }
});
it("returns the public URL it builds from the path", async () => {
  const path = `templates/clips/${ID}.mp4`;
  expect(await (await POST(req({ path }))).json()).toEqual({ clipUrl: `https://storage.example/${path}` });
});
// paths.test.ts
expect(pathForTemplateClip({ id: ID, ext: "mp4" })).toBe(`templates/clips/${ID}.mp4`);
```

- [ ] **Step 2: Run** `npx vitest run src/lib/storage/paths.test.ts src/app/api/admin/templates/clips src/lib/permissions/route-coverage.test.ts` → FAIL.
- [ ] **Step 3: Implement.** The content type must start with `video/` and the extension be in `TEMPLATE_CLIP_EXTENSIONS`. A replaced video's old object is left in storage (videos are few and small).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): upload a concept's video straight to storage`

---

### Task 6: Super-admin actions

**Files:**
- Create: `src/lib/actions/templates.ts` (`"use server"`), `src/lib/actions/templates.test.ts` (mock style of `billing-catalog.test.ts`)

**Interfaces:**
- Consumes: Task 2 schemas and helpers; Task 4 functions; `isTemplateClipUrl` (Task 5)
- Produces: `type TemplateActionResult = { error?: string; id?: string }`; `addTemplateCategoryAction(input: { name: string })`; `saveTemplateCategoryAction(form: CategoryForm)`; `saveTemplateConceptAction(form: ConceptForm)` — all `Promise<TemplateActionResult>`. Each revalidates `TEMPLATES_PAGE` and `${TEMPLATES_PAGE}/${categoryId}`; a thrown write returns `{ error: "Could not save the change. Try again." }` and logs.

- [ ] **Step 1: Write the failing tests**

```ts
it("are for super admins only", async () => {
  m.requireSuperAdmin.mockRejectedValue(new Error("NOT_FOUND"));
  await expect(saveTemplateCategoryAction(category)).rejects.toThrow("NOT_FOUND");
  await expect(saveTemplateConceptAction(concept)).rejects.toThrow("NOT_FOUND");
  await expect(addTemplateCategoryAction({ name: "Hair" })).rejects.toThrow("NOT_FOUND");
  expect(m.saveTemplateCategory).not.toHaveBeenCalled();
});
it("refuses to drop a product type a concept still suits", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream", "Serum"] }, concepts: [{ name: "Night routine", productTypes: ["Serum"], variables: [] }] });
  await expect(saveTemplateCategoryAction({ ...category, productTypes: ["Night cream"] }))
    .resolves.toEqual({ error: "Night routine still suits Serum. Take Serum off the concept first." });
});
it("refuses to remove a variable a concept still uses", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [{ name: "Mirror talk", productTypes: [], variables: [{ key: "who", example: "" }] }] });
  await expect(saveTemplateCategoryAction({ ...category, fields: category.fields.filter((f) => f.key !== "who") }))
    .resolves.toEqual({ error: "Mirror talk still uses Who. Untick Who on the concept first." });
  expect(m.saveTemplateCategory).not.toHaveBeenCalled();
});
it("refuses a concept that suits a type its category doesn't cover", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream"] }, concepts: [] });
  await expect(saveTemplateConceptAction({ ...concept, productTypes: ["Shampoo"] }))
    .resolves.toEqual({ error: "Skin doesn't cover Shampoo. Add it to the category's product types first." });
});
it("refuses a concept whose variable the category doesn't have", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [] });
  await expect(saveTemplateConceptAction({ ...concept, variables: [{ key: "price", example: "" }], beats: [{ label: "HOOK", shot: "s", at: null, variables: [] }] }))
    .resolves.toEqual({ error: "Skin has no variable called price." });
});
it("refuses a video that isn't one of ours", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [] });
  m.isTemplateClipUrl.mockReturnValue(false);
  await expect(saveTemplateConceptAction({ ...concept, clipUrl: "https://elsewhere.example/x.mp4" }))
    .resolves.toEqual({ error: "Upload the video again." });
});
it("saves a concept, returns its id and refreshes both pages", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [] });
  m.isTemplateClipUrl.mockReturnValue(true);
  m.saveTemplateConcept.mockResolvedValue("k1");
  await expect(saveTemplateConceptAction(concept)).resolves.toEqual({ id: "k1" });
  expect(m.revalidatePath).toHaveBeenCalledWith("/admin/templates");
  expect(m.revalidatePath).toHaveBeenCalledWith(`/admin/templates/${cat.id}`);
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/actions/templates.test.ts` → FAIL.
- [ ] **Step 3: Implement.** A missing category returns `{ error: "That category no longer exists." }`. A null `clipUrl` is allowed (a seeded concept has none).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): super-admin actions for categories and concepts`

---

### Task 7: Reading the video in the background

**Files:**
- Modify: `src/lib/jobs/types.ts` (add `"template-concept-draft"` to `JobKind`), `src/lib/jobs/reconcile.ts` (add it to `RECONCILED_JOB_KINDS`)
- Create: `src/lib/templates/draft/types.ts` (pure), `run.ts`, `start.ts`, `status.ts` (all three `server-only`)
- Create: `trigger/template-concept-draft.ts`
- Modify: `src/lib/media/ffmpeg.ts` (add `parseVideoMeasure` and `measureVideo`), test in `src/lib/media/__tests__/ffmpeg.test.ts`
- Create: `src/app/api/admin/templates/drafts/route.ts` (POST) + `route.test.ts`; `src/app/api/admin/templates/drafts/[jobId]/route.ts` (GET) + `route.test.ts`
- Modify: `src/lib/permissions/route-coverage.test.ts` (`"admin/templates/drafts"`, `"admin/templates/drafts/[jobId]"`)
- Test: `src/lib/templates/draft/__tests__/run.test.ts`

**Interfaces:**
- Consumes: `insertJob`, `getJob`, `setJobRunId`, `startJob`, `setJobPhase`, `succeedJob`, `failJob` (`src/lib/jobs/db.ts`); `generateStructured`, `GeminiPart` (`src/lib/image-analysis/gemini.ts`); `getTemplateCategory` (Task 4); Task 3 prompt and `cleanConceptDraft`; `isTemplateClipUrl` (Task 5); `contentTypeForExt` (`src/lib/storage/paths.ts`); `tasks` from `@trigger.dev/sdk`
- Produces:
  - `types.ts`: `type DraftJobInput = { categoryId: string; clipUrl: string }`; `type DraftStatus = { status: "queued" | "running" | "succeeded" | "failed"; phase: string | null; error: string | null; draft: ConceptDraft | null }`
  - `ffmpeg.ts`: `parseVideoMeasure(stderr: string): VideoMeasure | null` (pure); `measureVideo(video: Buffer, ext: string): Promise<VideoMeasure>`
  - `run.ts`: `runConceptDraft(jobId: string, deps?: { fetchImpl?: typeof fetch; generate?: typeof generateStructured; measure?: typeof measureVideo }): Promise<ConceptDraft | null>`
  - `start.ts`: `startConceptDraft(args: { categoryId: string; clipUrl: string; orgId: string; userId: string }): Promise<{ jobId: string }>` — `insertJob({ orgId, clientId: null, kind: "template-concept-draft", input, phaseMessage: "Queued…", createdBy: userId })`, `tasks.trigger("template-concept-draft", { jobId })`, `setJobRunId`; on a trigger failure `failJob(jobId, "Couldn't start reading the video. Try again.")` and rethrow
  - `status.ts`: `getConceptDraftStatus(jobId: string): Promise<DraftStatus | null>` — null when the job is missing or of another kind
  - Routes: `POST /api/admin/templates/drafts { categoryId, clipUrl }` → `{ jobId }` (202); `GET /api/admin/templates/drafts/[jobId]` → `DraftStatus`
  - Task: `templateConceptDraftTask`, id `"template-concept-draft"`, `maxDuration: 600`, `retry: { maxAttempts: 1 }` (a retry would pay for the reading twice), payload `{ jobId: string }`, an `onFailure` that calls `failJob(jobId, DRAFT_FAILED)` when the job is still live (as `trigger/editor-export.ts`)

`runConceptDraft` steps, each with its line (the `now` texts of `DRAFT_STEPS`, Task 2, never typed again): `startJob(jobId, "Opening the video…")` → fetch `clipUrl`; a non-ok response, an empty body or more than `TEMPLATE_CLIP_MAX_SIZE` bytes fails the job → `setJobPhase(jobId, "Measuring the cuts…")` → `measure(bytes, ext)`; if it throws, log it and carry on with `measured = null` → `setJobPhase(jobId, "Watching the video…")` → `generate({ model, system, schema: rawConceptDraftSchema, parts: [{ text: buildConceptDraftUser(category, measured) }, { inlineData: { mimeType, data: base64 } }] })` with **no `recordFor`** → `setJobPhase(jobId, "Writing the draft…")` → `cleanConceptDraft(raw, category, measured)` → `succeedJob(jobId, draft, "Draft ready")`. Any throw: log it, `failJob(jobId, DRAFT_FAILED)`, return null. The mime type comes from the response's `content-type`, else from the URL's extension through `contentTypeForExt`.

`measureVideo` is one ffmpeg run in the file's existing `inTempDir` pattern, sharing the stderr capture `probeDurationSeconds` already has (pull it out as a private helper; both call it): `["-hide_banner", "-i", input, "-vf", "select='gt(scene,0.25)',showinfo", "-an", "-f", "null", "-"]`, with stderr collected whole (not through `run`, whose `-loglevel error` hides what is read here). `parseVideoMeasure` reads the length from the `Duration: hh:mm:ss.xx` line and each cut from a `pts_time:<seconds>` value, rounds both to one decimal, drops cuts at or before 0.3 s, sorts and de-duplicates; no `Duration` line → null, and `measureVideo` throws "ffmpeg could not measure the video". ffmpeg is already in the Trigger.dev image (`trigger.config.ts`, `FFMPEG_PATH`); there is no `ffprobe` there, which is why the length comes from the same run. Locally the Trigger.dev dev worker needs `ffmpeg` on the PATH.

- [ ] **Step 1: Write the failing tests**

```ts
// run.test.ts — jobs db and templates db mocked
it("reads the video and stores a cleaned draft, saying each step as it goes", async () => {
  m.getJob.mockResolvedValue({ id: "j1", input: { categoryId: "c1", clipUrl: CLIP } });
  m.getTemplateCategory.mockResolvedValue({ category: skin, concepts: [] });
  const generate = vi.fn().mockResolvedValue(rawDraft);
  const measure = vi.fn().mockResolvedValue({ lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] });
  const draft = await runConceptDraft("j1", { fetchImpl: videoFetch(1000, "video/mp4"), generate, measure });
  expect(m.startJob).toHaveBeenCalledWith("j1", "Opening the video…");
  expect(m.setJobPhase.mock.calls.map((c) => c[1])).toEqual(["Measuring the cuts…", "Watching the video…", "Writing the draft…"]);
  expect(measure).toHaveBeenCalledWith(expect.any(Buffer), "mp4");
  expect(generate.mock.calls[0][0].parts[0].text).toContain("The picture cuts at these seconds: 3.1, 6.6, 11.1.");
  expect(draft?.measured).toEqual({ lengthSeconds: 15, shots: 4 });
  expect(generate.mock.calls[0][0].parts[1]).toEqual({ inlineData: { mimeType: "video/mp4", data: expect.any(String) } });
  expect(generate.mock.calls[0][0].recordFor).toBeUndefined();
  expect(m.succeedJob).toHaveBeenCalledWith("j1", draft, "Draft ready");
});
it("fails the job with a sentence, and saves nothing, when the model throws", async () => {
  …generate rejects…
  expect(m.failJob).toHaveBeenCalledWith("j1", "Couldn't read the video. Fill the concept in by hand, or try again.");
  expect(m.succeedJob).not.toHaveBeenCalled();
});
it("fails the job when the video can't be fetched or is over 20 MB, without calling the model", …)
it("fails the job when its category has gone", …)
it("still drafts when the video can't be measured, with no measured lines and measured: null", async () => {
  …measure rejects…
  expect(generate.mock.calls[0][0].parts[0].text).not.toContain("Measured length");
  expect(m.succeedJob).toHaveBeenCalledWith("j1", expect.objectContaining({ measured: null }), "Draft ready");
  expect(m.failJob).not.toHaveBeenCalled();
});
// ffmpeg.test.ts
it("reads the length and the cuts from ffmpeg's output", () => {
  const out = "  Duration: 00:00:15.02, start: 0.000000\n[Parsed_showinfo_1 @ 0x1] n:0 pts:1 pts_time:0.2 \n[Parsed_showinfo_1 @ 0x1] n:1 pts:2 pts_time:3.1333 \n[Parsed_showinfo_1 @ 0x1] n:2 pts:3 pts_time:6.6 \n[Parsed_showinfo_1 @ 0x1] n:3 pts:4 pts_time:11.0667 ";
  expect(parseVideoMeasure(out)).toEqual({ lengthSeconds: 15, cuts: [3.1, 6.6, 11.1] });
  expect(parseVideoMeasure("  Duration: 00:00:08.00, start: 0")).toEqual({ lengthSeconds: 8, cuts: [] });
  expect(parseVideoMeasure("Invalid data found when processing input")).toBeNull();
});
// drafts route
it("is 404 for anyone but a super admin", …)
it("refuses a video that isn't one of ours", async () => {
  m.isTemplateClipUrl.mockReturnValue(false);
  expect((await POST(req({ categoryId: C, clipUrl: "https://elsewhere.example/x.mp4" }))).status).toBe(400);
  expect(m.startConceptDraft).not.toHaveBeenCalled();
});
it("starts the reading for the admin's own org and answers 202 with the job id", async () => {
  m.requireSuperAdmin.mockResolvedValue({ userId: "admin-1", orgId: "org-1", platformRole: "super_admin" });
  m.startConceptDraft.mockResolvedValue({ jobId: "j1" });
  const res = await POST(req({ categoryId: C, clipUrl: CLIP }));
  expect(res.status).toBe(202);
  expect(m.startConceptDraft).toHaveBeenCalledWith({ categoryId: C, clipUrl: CLIP, orgId: "org-1", userId: "admin-1" });
});
it("answers 502 with a sentence when the task can't be started", …)   // "Couldn't start reading the video. Try again."
// [jobId] route
it("is 404 for a job of another kind", …)                              // getConceptDraftStatus → null
it("returns the status, the line and the draft", …)
```

- [ ] **Step 2: Run** `npx vitest run src/lib/templates/draft src/lib/media/__tests__/ffmpeg.test.ts src/app/api/admin/templates/drafts src/lib/permissions/route-coverage.test.ts` → FAIL.
- [ ] **Step 3: Implement.** `background_jobs.org_id` is not null, so the job belongs to the admin's own org (`CallerContext.orgId`) with no client; it is only a carrier for the status, and nothing is billed.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): read a concept's video in the background and draft it (D650)`

---

### Task 8: Browser side of uploading and drafting

**Files:**
- Create: `src/services/template-drafts.service.ts`, `src/hooks/queries/template-drafts.ts`, `src/lib/templates/draft/view.ts`
- Test: `src/lib/templates/draft/__tests__/view.test.ts`

**Interfaces:**
- Consumes: `uploadViaSignedUrl` (`src/lib/uploads/client.ts`), `readJson` (`./read-json`), `DraftStatus`, `ConceptDraft`, `JOB_LIVE_STATUSES`, `StatusLine` (`src/lib/journey/thread/schema.ts`)
- Produces:
  - Service `templateDraftsService`: `uploadClip(file: File, onProgress?: (percent: number) => void): Promise<{ clipUrl: string }>` (sign `/api/admin/templates/clips/sign`, finalize `/api/admin/templates/clips`); `start(input: { categoryId: string; clipUrl: string }): Promise<{ jobId: string }>`; `status(jobId: string): Promise<DraftStatus>`
  - Hooks: `templateDraftKeys = { status: (jobId: string) => ["template-draft", jobId] as const }`; `useConceptDraftStatus(jobId: string | null)` (polls every 1500 ms while the status is missing or live, then `false`); `useStartConceptDraft()`; `useUploadConceptClip()` (mutations)
  - `view.ts`: `draftLines(status: DraftStatus | undefined, uploadPercent: number | null): StatusLine[]`; `applyDraft(form: ConceptForm, draft: ConceptDraft): ConceptForm`; `emptyConceptForm(categoryId: string): ConceptForm`

- [ ] **Step 1: Write the failing tests**

```ts
it("says what is happening from the first moment", () => {
  expect(draftLines(undefined, 40)).toEqual([{ text: "Uploading the video… 40%", state: "running" }]);
  expect(draftLines(undefined, null)).toEqual([{ text: "Starting…", state: "running" }]);
  expect(draftLines({ status: "running", phase: "Watching the video…", error: null, draft: null }, null)).toEqual([
    { text: "Opened the video", state: "done" }, { text: "Measured the cuts", state: "done" }, { text: "Watching the video…", state: "running" }]);
  expect(draftLines({ status: "queued", phase: "Queued…", error: null, draft: null }, null)).toEqual([{ text: "Queued…", state: "running" }]);   // a line that is no step stands alone
  expect(draftLines({ status: "succeeded", phase: "Draft ready", error: null, draft }, null)).toEqual([{ text: "Draft ready. Check it and save.", state: "done" }]);
  expect(draftLines({ status: "failed", phase: null, error: "Couldn't read the video. Fill the concept in by hand, or try again.", draft: null }, null))
    .toEqual([{ text: "Couldn't read the video. Fill the concept in by hand, or try again.", state: "failed" }]);
});
it("fills the form from a draft and keeps what a draft doesn't know", () => {
  const form = { ...emptyConceptForm("c1"), id: "k1", clipUrl: CLIP, productTypes: ["Serum"], active: false };
  const next = applyDraft(form, draft);
  expect(next).toMatchObject({ id: "k1", categoryId: "c1", clipUrl: CLIP, productTypes: ["Serum"], active: false, name: draft.name, beats: draft.beats, variables: draft.variables, sound: draft.sound });
});
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** `draftLines` finds the status's phase in `DRAFT_STEPS`: the steps before it as `done`, then the phase as `running`. `emptyConceptForm`: empty name and idea, `clipUrl: null`, no types, `person`, `voice`, 20 s, no beats, no variables, `active: true`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): upload and draft hooks for the concept page`

---

### Task 9: The Templates list page and its nav tab

**Files:**
- Modify: `src/components/admin/admin-section-nav.tsx` (add `{ label: "Templates", href: "/admin/templates", active: (p) => p.startsWith("/admin/templates") }` after Payments)
- Create: `src/lib/admin/templates-page.ts` + `src/lib/admin/__tests__/templates-page.test.ts`
- Create: `src/app/admin/templates/page.tsx`, `loading.tsx`, `error.tsx` (as `src/app/admin/payments/`)
- Create: `src/components/admin/templates/templates-list.tsx`, `add-category-dialog.tsx`
- Test: `src/components/admin/__tests__/templates-list.test.tsx`

**Interfaces:**
- Consumes: `listTemplateCategories` (Task 4), `addTemplateCategoryAction` (Task 6), `adminPageClass`
- Produces (`templates-page.ts`): `categorySummary(c: { fields: ScaffoldField[]; conceptCount: number; clipCount: number }): string`; `conceptSummary(c: Pick<TemplateConcept,"lengthSeconds"|"onScreen"|"sound"|"beats">): string`; `conceptChanges(c: Pick<TemplateConcept,"variables">, fields: readonly ScaffoldField[]): string`

- [ ] **Step 1: Write the failing tests**

```ts
expect(categorySummary({ fields: skinFields, conceptCount: 6, clipCount: 4 })).toBe("11 fields · 6 fixed, 5 variable · 6 concepts · 4 with a video");
expect(categorySummary({ fields: [oneFixed], conceptCount: 1, clipCount: 0 })).toBe("1 field · 1 fixed, 0 variable · 1 concept · none with a video");
expect(conceptSummary(nightRoutine)).toBe("20 s · person · voice · 6 beats");
expect(conceptSummary(productHero)).toBe("20 s · hands only · music only · 7 beats");
expect(conceptChanges(nightRoutine, skinFields)).toBe("Changes: Moment of use, Who, Concern, Visible on camera");
// templates-list.test.tsx
const html = renderToStaticMarkup(<TemplatesList categories={[{ ...skin, conceptCount: 6, clipCount: 4 }]} />);
expect(html).toContain("Skin");
expect(html).toContain("Off");
expect(html).toContain('href="/admin/templates/');
expect(html).toContain("Add a category");
const none = renderToStaticMarkup(<TemplatesList categories={[]} />);
expect(none).toContain("No categories yet");
expect(none).toContain("A category is a kind of product, like Skin or Hair. Add one to start.");
expect(none).toContain("Add a category");
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Page: `export const dynamic = "force-dynamic"`, `requireSuperAdmin()`, title "Templates", one line under it: "What each category asks about a product, and the concepts it offers. You set this up one time." Cards in the admin style (white, `shadow-card`): name, On/Off badge, `categorySummary`. "Add a category" is a dashed primary chip opening a Dialog (1b) titled "Add a category", with "It starts switched off. The team sees it only when you switch it on.", one name Input, Cancel and "Add category"; on success `router.push` to the new category.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): Admin › Templates list and nav tab`

---

### Task 10: A category's page — product types, fields, concept cards

**Files:**
- Create: `src/app/admin/templates/[id]/page.tsx` (`notFound()` when the category is missing), `loading.tsx`
- Create in `src/components/admin/templates/`: `category-editor.tsx` (client: name Input, on/off Switch, Save Button; holds the form), `product-types-input.tsx`, `scaffold-fields-editor.tsx`, `concepts-section.tsx`, `concept-card.tsx`
- Test: `src/components/admin/__tests__/scaffold-fields-editor.test.tsx`, `concept-card.test.tsx`, `concepts-section.test.tsx`

**Interfaces:**
- Consumes: Task 2 types, `moveItem`; `saveTemplateCategoryAction`; `conceptSummary`, `conceptChanges` (Task 9)
- Produces: `ScaffoldFieldsEditor({ fields, onChange })`; `ConceptCard({ concept, fields }: { concept: TemplateConcept; fields: ScaffoldField[] })` — a link to `${TEMPLATES_PAGE}/${categoryId}/concepts/${id}`; `ConceptsSection({ category, concepts })`

Layout as boards 2a, 2b and 4a ({name} is the category's): under the title, "A one-time setup: what {name} asks about every product, and the concepts it offers. People making reels choose from these and can't change them. Changes apply to what's made after them." The switch reads "On: offered in From a template" / "Off: being set up". "Product types it covers" card; "What it asks about a product" card, with a count line and "Fixed = the same in every reel of the product. Variable = it can change from reel to reel, so it gives you different ideas.", and with one row per field (name Input, hint Input, Fixed/Variable ToggleGroup, move up/down and remove as ghost icon Buttons with `aria-label`), then the "Add a field" dashed chip; "Concepts" grid of `ConceptCard`s (the video or, without one, the one-line idea in its place; name, On/Off, `conceptSummary`, `conceptChanges`) and a dashed tile "Add a concept from a video" ("Upload one video; the app drafts the concept for you to check.") linking to `${TEMPLATES_PAGE}/${id}/concepts/new`. While the saved category has no variable, `ConceptsSection` shows only "No concepts yet" and "Finish the list above first. Concepts use the variables in it." (2a), with no tile. One Save for the category; `toast.error` with the action's sentence on failure, `toast.success("Saved")` otherwise, or `toast.success("{name} is on")` when the save switched it on.

- [ ] **Step 1: Write the failing tests**

```ts
const html = renderToStaticMarkup(<ScaffoldFieldsEditor fields={[{ key: "concern", name: "Concern", hint: "Each skin concern it answers", kind: "variable" }]} onChange={() => {}} />);
expect(html).toContain('value="Concern"');
expect(html).toContain("Variable");
expect(html).toContain('aria-label="Move Concern up"');
expect(html).toContain('aria-label="Remove Concern"');
expect(html).toContain("Add a field");
// concept-card.test.tsx
const card = renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: null }} fields={skinFields} />);
expect(card).toContain("20 s · person · voice · 6 beats");
expect(card).toContain("Changes: Moment of use, Who, Concern, Visible on camera");
expect(card).toContain(`href="/admin/templates/${nightRoutine.categoryId}/concepts/${nightRoutine.id}"`);
expect(card).not.toContain("<video");
// concepts-section.test.tsx
const blank = renderToStaticMarkup(<ConceptsSection category={{ ...skin, fields: [oneFixed] }} concepts={[]} />);
expect(blank).toContain("No concepts yet");
expect(blank).toContain("Finish the list above first. Concepts use the variables in it.");
expect(blank).not.toContain("Add a concept from a video");
const ready = renderToStaticMarkup(<ConceptsSection category={skin} concepts={[]} />);
expect(ready).toContain("Add a concept from a video");
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** One component per file, named exports, each under ~200 lines.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): edit a category's product types and fields, list its concepts`

---

### Task 11: The concept page — video in, draft, check, save

**Files:**
- Create: `src/app/admin/templates/[id]/concepts/new/page.tsx`, `src/app/admin/templates/[id]/concepts/[conceptId]/page.tsx` (both: `requireSuperAdmin()`, `getTemplateCategory(id)`, `notFound()` when the category or the concept is missing; both render `ConceptEditor`), a `loading.tsx` for each
- Create in `src/components/admin/templates/`: `concept-editor.tsx` (client; holds the form), `use-concept-draft.ts`, `concept-video-panel.tsx`, `concept-draft-status.tsx`, `concept-about-fields.tsx`, `concept-beats-editor.tsx`, `concept-variables-editor.tsx`
- Test: `src/components/admin/__tests__/concept-variables-editor.test.tsx`, `concept-beats-editor.test.tsx`, `concept-draft-status.test.tsx`

**Interfaces:**
- Consumes: Task 8 hooks and `view.ts`; `saveTemplateConceptAction`; `variableFields`; `ThreadStatusLines` (`src/components/journey/thread-status-lines.tsx`) — reuse it for the lines, don't build another
- Produces:
  - `ConceptEditor({ category, concept }: { category: TemplateCategory; concept: TemplateConcept | null })`
  - `useConceptDraft(args: { categoryId: string; onDraft: (draft: ConceptDraft) => void }): { upload: (file: File) => Promise<string>; draftFrom: (clipUrl: string) => void; lines: StatusLine[]; reading: boolean; notCovered: string[]; failed: boolean }` — the job id is kept in the URL (`?job=`) with `router.replace`, so a reload returns to the same reading
  - `ConceptVariablesEditor({ fields, variables, onChange }: { fields: ScaffoldField[]; variables: ConceptVariable[]; onChange: (next: ConceptVariable[]) => void })` — one row per variable field: a Checkbox, the field's name, and an "In this video" Input enabled when ticked
  - `ConceptBeatsEditor({ beats, used, fields, onChange }: { beats: ConceptBeat[]; used: string[]; fields: ScaffoldField[]; onChange: (next: ConceptBeat[]) => void })` — rows of "In the video" (seconds Input, one decimal), label Select over `BEAT_LABELS`, shot Input, and "Draws on" as a toggle per used variable; add, remove, at most 12
  - `ConceptDraftStatus({ lines, live, onFillByHand }: { lines: StatusLine[]; live: boolean; onFillByHand: () => void })`

Behaviour, matching boards 3a, 3b and 3c:
- **Title and the line under it:** new: "New concept", "One video makes one concept. The app watches it and writes the first draft."; while reading: "The app is watching the video and filling in the concept. You check it before anything is saved."; with a form: the concept's name, "A concept made from one video. Ideas keep its beats and shots, and change its variables."
- **New concept, no video yet:** the page shows only a drop zone ("Add one video that shows the format", "Drop it here. Up to 20 MB: mp4, mov or webm.", "Choose a video") and a quiet "Fill it in by hand" Button.
- **After a video is chosen:** it uploads with its percent in the lines, then the reading starts on its own. The video plays in the left column (`<video controls muted>`); the right column shows the lines, skeleton rows and "Reading a video takes up to a minute. You can leave this page; the draft will be here when you come back."; "Fill it in by hand" shows the empty form at once and leaves the reading running.
- **Draft arrives:** `applyDraft` fills the form; a banner says "Drafted from the video. Check each part and correct anything wrong. Nothing is saved until you press Save concept." with a "Draft again" Button. Above the beats, one line from `draft.measured`: "Measured: 15 s, 4 shots" ("1 shot" for a video that never cuts), or, when it is null, "Couldn't measure this video, so the times are the app's best guess. Check them against the video." Each `notCovered` item shows as a note: "The video also turns on {item}. {Category} has no variable for it." with a link "Add a field to {Category}" to the category page.
- **Reading failed:** the failed line stays, the empty form is shown, and "Try again" starts a new reading of the same video.
- **Existing concept:** opens straight to the form. "Replace video" uploads, sets the form's video, and asks in an AlertDialog "Draft the concept again from this video? It replaces what's in the form." (Draft again / Keep the form).
- **Draft again with unsaved edits:** the same AlertDialog first.
- **Save concept** (the button's words): `saveTemplateConceptAction(form)`; on success `toast.success("Saved")` and `router.push` to the category page; on failure `toast.error` with the action's sentence. Unticking a variable also removes it from every beat's "Draws on". An unticked row reads "Not used: it stays out of this concept's ideas"; a beat that draws on nothing reads "Same in every reel".
- **About:** name Input, one-line idea Textarea, length Input (seconds), on screen Select (Person / Hands only / Nobody), sound Select (Voice / Music only), product types as Checkboxes (none ticked = all), on/off Switch.

- [ ] **Step 1: Write the failing tests**

```ts
// concept-variables-editor.test.tsx
const html = renderToStaticMarkup(<ConceptVariablesEditor fields={skinFields} variables={[{ key: "who", example: "woman 18–30" }]} onChange={() => {}} />);
expect(html).toContain("Who");
expect(html).toContain('value="woman 18–30"');
expect(html).toContain("Skin type");            // every variable field is listed, ticked or not
expect(html).not.toContain("Can't claim");      // fixed fields are not
// concept-beats-editor.test.tsx
const beats = renderToStaticMarkup(<ConceptBeatsEditor beats={[{ label: "HOOK", shot: "At the mirror", at: 0, variables: ["who"] }]} used={["who", "concern"]} fields={skinFields} onChange={() => {}} />);
expect(beats).toContain("HOOK");                // the label is a Select, so assert its text, not an input value
expect(beats).toContain('aria-label="Label of beat 1"');
expect(beats).toContain('aria-label="HOOK draws on Who"');
expect(beats).toContain('aria-label="HOOK draws on Concern"');
expect(beats).not.toContain("Skin type");
expect(beats).toContain("Add a beat");
// concept-draft-status.test.tsx
const status = renderToStaticMarkup(<ConceptDraftStatus lines={[{ text: "Watching the video…", state: "running" }]} live onFillByHand={() => {}} />);
expect(status).toContain("Watching the video…");
expect(status).toContain('aria-live="polite"');
expect(status).toContain("Fill it in by hand");
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** One component per file, each under ~200 lines; no prop drilling beyond one level (pass the form slice and its setter).
- [ ] **Step 4: Run** the three tests → PASS.
- [ ] **Step 5: Commit** — `feat(templates): add a concept from a video, check the draft and save`

---

### Task 12: Verify the slice

- [ ] **Step 1:** `npx tsc --noEmit` → no errors.
- [ ] **Step 2:** `npm run lint` → no new errors in the files this plan touched.
- [ ] **Step 3:** `npx vitest run src/lib/templates src/prompts/__tests__/template-concept-draft.test.ts src/lib/db/templates.test.ts src/lib/actions/templates.test.ts src/lib/storage src/app/api/admin/templates src/lib/admin src/components/admin src/lib/permissions/route-coverage.test.ts src/lib/db/schema-map.test.ts` → all pass. (A 5 s timeout on a cold first run is the known flake; re-run before investigating.)
- [ ] **Step 4:** Tell the user migration 0119 is ready to apply (they apply it), and that the new task needs a Trigger.dev deploy for staging. Once applied, run the app and the Trigger.dev dev worker, sign in as a super admin, and check:
  - the Templates tab; Skin listed Off with "11 fields · 6 fixed, 5 variable · 6 concepts · none with a video";
  - add a category "Test": its page says "No concepts yet" until a variable is saved, then offers "Add a concept from a video" (there is no delete in this slice, so tell the user the row is there);
  - switch a field to Variable and Save; removing "Who" is refused, naming a concept;
  - "Add a concept from a video" with a real 20 s reel: the lines move (uploading, opening, measuring, watching, writing) and finished ones stay, a draft fills the form, its variables are all Skin's, the form says "Measured: … s, … shots", there is at most one beat per shot and each beat's time is 0 or a cut you can see in the video, and every label is from the list; save it and see its card show the video;
  - reload during a reading and land back on the same reading;
  - a 30 MB file is refused with a sentence; a non-super-admin gets a 404 on `/admin/templates`.
- [ ] **Step 5:** Record what the real reading got right and wrong (beats, times, variables) in the hand-off, so the prompt can be tuned from evidence. Include what the test left open (spec §12): a reel of someone talking to camera, a reel where voice or music is unclear, the same reel read twice, and whether the 0.25 cut threshold misses a soft cut or splits a shot.
- [ ] **Step 6: Commit** any fixes — `fix(templates): …`

---

## Phase 2 (outline only — its own plan, after phase 1 has read real reels)

**Goal (D652, spec §9):** for a new category, the super admin uploads several sample reels; the app proposes the category's fields (fixed or variable, each with a name and a hint); the admin checks and saves; each sample can then be drafted into a first concept.

**What phase 1 leaves ready for it, so nothing is rebuilt:**
- Video upload (Task 5) is not tied to a concept: the same sign and finalize routes take the sample reels.
- The job pattern (Task 7): a second job kind, `template-category-draft`, with input `{ categoryId, clipUrls: string[] }`, the same status route shape and the same lines.
- The fields editor (Task 10) is where the proposal lands: `ScaffoldFieldsEditor` takes any `CategoryForm["fields"]`, so a proposal is applied to the form and saved through `saveTemplateCategoryAction`, unchanged.
- Each sample's `clipUrl` is passed to `startConceptDraft` (Task 7) to draft a concept from it.

**What phase 2 adds:** a prompt and cleaning step for a fields proposal; a "Propose fields from sample reels" entry on a category that is off; a multi-video drop zone; a review state on the fields card; "Draft concepts from these reels".

**To settle before planning it (spec §12):** how many samples; whether product pages are also read for the fixed details; whether every sample becomes a concept. The test (2026-12-16) ran it end to end in **two steps**: describe each reel on its own, then compare the descriptions as text and propose the fields, each with how many reels it was seen in, how sure the proposal is and what it left out. So each video is its own request inside the 20 MB inline limit, and Gemini's file upload path is not needed. On two unrelated reels it reported low confidence and proposed almost nothing; a real set of about 10 reels from one category has not been run, and phase 2 is not planned until one has.
