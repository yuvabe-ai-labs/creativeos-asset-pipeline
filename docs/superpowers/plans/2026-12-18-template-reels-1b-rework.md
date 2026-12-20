# Template reels, slice 1b: the shot-sheet rework — Implementation Plan

Built on 2026-12-18. Where this plan differs from the code (migration number 0124, the host list, confirm-before-form, convert-once), the handoff's "Changed from the plan" list and D672 are right.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the built Templates admin and Add product pages in line with the model the spike settled: a category has one list of product details (some ticked "Changes between ideas") and a list of rules; a concept is a shot sheet read from one video, which can be uploaded or brought in from a Pinterest pin and is checked before it is read.

**Architecture:** The stored shapes change in place (migration `0121`): a category's `fields` lose `kind` and gain `changes`, the category gains `rules`; a concept loses `variables`, its `beats` become shot-sheet rows, and it gains `camera_story`, `feel`, `left_out` and `source`. Every existing concept is deleted. A new background job, the **pull**, sits before the existing reading: it stores a pin's video (or takes an uploaded one), measures it, and returns what the admin confirms before the reading starts. A product's stored answers do not move; they are converted when read.

**Tech Stack:** Next.js App Router (read `node_modules/next/dist/docs/` before writing route or page code), Supabase (service-role client), Trigger.dev (`trigger/`), Gemini through `generateStructured` (`src/lib/image-analysis/gemini.ts`), `ffmpeg-static` through `src/lib/media/ffmpeg.ts`, zod 4, TanStack Query v5, vitest.

**Spec:** [docs/superpowers/specs/2026-12-18-template-reels-rework-design.md](../specs/2026-12-18-template-reels-rework-design.md), part of [2026-12-09-template-reels-design.md](../specs/2026-12-09-template-reels-design.md) §4, §5, §9. Screens: https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, boards Set up 2a, 2b, 3a, 3b, 3c, 4a and Make a reel 1c. Read both specs before starting.

## Global Constraints

- Work only in `.claude/worktrees/template-reels` (branch `feat/template-reels`). Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"` (a lower-case `c:` working directory breaks vitest).
- Never run SQL or apply a migration; Cyril applies `0121`. Run `git fetch origin staging` and check `supabase/migrations` there first: if `0121` is taken, use the next free number everywhere in this plan. Never edit `0119` or `0120`.
- Never `git commit -a` and never `git add .`: `.env.example` is modified and must stay uncommitted. Add files by path. Do not push.
- Never copy from `spikes/`. The spike's findings are in the spec; its code is not a source.
- Do not call Pinterest, Gemini or any paid or outside service while building or testing. Every test stubs `fetch`, `generate` and `measure` through the `deps` argument, as `src/lib/templates/draft/__tests__/run.test.ts` does. Cyril tries real pins himself.
- Load the `database-schema` skill before Task 2 and the `trigger-authoring-chat-agent` skill before Task 7.
- Every control is a shadcn primitive from `src/components/ui/*`; anything inside a field uses `InputGroup`. Lucide icons, `strokeWidth={1.5}`. Colours only through the CSS variables. "Add" actions use `AddChip` (`src/components/admin/models/add-chip`). Text edited in place uses `EditableField` (`src/components/nodes/editable-field.tsx`).
- Admin routes call `requireSuperAdmin()` first and answer with `apiError` / `apiOk`. Browser reads and writes go service → query hook → component. Polling uses `refetchInterval`. File bytes never pass through a route.
- Inside `trigger/*.ts`, import `@/lib/*` only with `await import(...)`.
- Words on screen: **Product details**, detail, "Same in every idea", "Changes between ideas", rule, **Shot sheet**, shot, beat (for the label only), "Kept in every reel", "Filmed again for each product", "Read this video", "Not used". Never: field, scaffold, fixed, variable, variables, "Draws on". "Avatar", never "presenter".
- One file per component, named export, split near 200 lines.
- Run `npx vitest run <path>` for a task's tests, and `npx tsc --noEmit` before each commit. The known flake: a 5 s timeout on a cold module cache; re-run once before investigating.

**Calls made in this plan (flagged for Cyril):**
- **A product's stored answers keep their two stored groups** (`details.fixed`, `details.variable`, from `0120`). These names are never shown. A detail's tick decides which group is *read*: if the answer sits in the other group it is converted on read and written to the right group on the next save. So no product row is touched by the migration.
- **A list answer turned into one line** is its values joined with ", ". **A one-line answer turned into a list** becomes one value, cut to the list's 80-character limit; this only happens when an admin later ticks a detail.
- **A removed detail's answers stay on the product row**, carried over on every save, never shown.
- **The pull is a background job** like the reading (`background_jobs`, kind `template-clip-pull`), not a request: it downloads and stores up to 20 MB. It costs nothing, so nothing is recorded.
- **A pin is fetched with a plain request to the pin's page.** The app takes the first video address on the page, prefers its 720p file, and uses the pin's stream when that file has no sound. There is **no Apify fallback** in this slice: a pin whose page shows no video gets "That pin has no video we can get. Upload the video instead."
- **A pin's video over 20 MB is refused**, the same limit as an upload.
- **A shot's time is shown, not edited.** A beat added by hand has no time.
- **Limits:** a rule up to 240 characters; a shot's job up to 200; every other shot cell up to 300; "how the camera tells it" up to 800; "pace and look" up to 500. The schema refuses more than 100 rules as a safety stop only; the page never mentions it.
- **"Left out of the concept" is saved with the concept**, so it still shows when the concept is opened again. The two-places warning is shown on a fresh draft only.
- **"Fill it in by hand" is no longer offered before a video is added**, because a concept can't be saved without one. It stays once a video is there.
- **Every category is switched off by the migration**, since none will have a concept.

## Review Focus

1. **A link that is not a public Pinterest pin** (another site, an internal address, a pin link that redirects elsewhere). Nothing is requested unless the host is Pinterest's, and the video is only ever downloaded from `v1.pinimg.com`. → `parsePinUrl` and `runClipPull` tests (Task 7).
2. **A pin with no video, a private or removed pin, a video over 20 MB.** Each ends as one plain sentence on the page with the upload still open; none leaves the page waiting. → `runClipPull` tests (Task 7).
3. **The reading leaves a kept cell empty, or the admin clears one.** The draft still lands; Save concept is disabled and the page names the first shot and what it lacks. → `ConceptFormSchema` tests (Task 1), `conceptSaveProblem` test (Task 5).
4. **A product saved before this change.** Its several "Visible on camera" answers open as one line; its Skin type and Routine step answers are still on the row after Save changes. → `answers` tests and the PATCH route test (Task 9).
5. **The migration is run twice.** The second run must not delete concepts added after the first. → migration text test pins the guard (Task 2).

---

### Task 1: The shapes

**Files:**
- Modify: `src/lib/templates/schema.ts`, `src/lib/templates/rows.ts`, `src/lib/templates/fields.ts`, `src/lib/templates/__tests__/fixtures.ts`
- Test: `src/lib/templates/__tests__/schema.test.ts`, `rows.test.ts`, `fields.test.ts`

**Interfaces — Produces** (every later task uses these names):

```ts
// schema.ts
export type ScaffoldField = { key: string; name: string; hint: string; changes: boolean }; // one product detail
export const KEPT_CELLS = ["begins", "camera", "light"] as const;          // kept in every reel
export const FILMED_CELLS = ["framing", "movement", "product"] as const;   // filmed again for each product
export type ShotCell = (typeof KEPT_CELLS)[number] | (typeof FILMED_CELLS)[number];
export type ConceptBeat = { label: BeatLabel; at: number | null; job: string; sample: string } & Record<ShotCell, string>;
export type ConceptSource = { url: string; by: string; title: string; description: string };
export type TemplateCategory = { id; key; name; active; productTypes: string[]; fields: ScaffoldField[]; rules: string[]; sort };
export type TemplateConcept = { id; categoryId; name; idea; cameraStory: string; feel: string; clipUrl: string | null;
  source: ConceptSource | null; productTypes: string[]; onScreen; sound; lengthSeconds: number; beats: ConceptBeat[];
  leftOut: string[]; active: boolean; sort: number };
export const LIMITS = { categoryName: 60, productType: 40, productTypes: 40, fieldName: 40, fieldHint: 160, fields: 30,
  rule: 240, rules: 100, rulesNoteAfter: 8, conceptName: 60, idea: 200, cameraStory: 800, feel: 500, job: 200, cell: 300,
  beats: 12, leftOut: 12, leftOutItem: 120, sourceTitle: 300, sourceDescription: 2000, sourceBy: 120,
  minSeconds: 5, maxSeconds: 60 } as const;
// CategoryForm = { id, name, active, productTypes, fields: {key?, name, hint, changes}[], rules: string[] }
// ConceptForm  = TemplateConcept without sort, with id: string | null
// fields.ts
export const angleFields: (fields: readonly ScaffoldField[]) => ScaffoldField[]; // the ticked ones
export function emptyBeat(): ConceptBeat; // label "BODY", at null, every string ""
```

Removed, with every use: `FIELD_KINDS`, `FieldKind`, `ConceptVariable`, `LIMITS.shot`, `LIMITS.example`, `LIMITS.variables`, `variableFields`, `variablesStillInUse`, `conceptVariableError`. `fieldKeyFor`, `withFieldKeys` (now carrying `changes`), `moveItem` and `typesStillInUse` stay.

- [ ] **Step 1: Rewrite the fixtures.** `skinFields` becomes Skin's nine, in this order, `changes` true only for the three marked: `what_it_is`, `product_type`, `key_ingredient`, `cant_claim`, `where_to_buy`, `concern` ✓, `moment_of_use` ✓, `visible_on_camera`, `who` ✓ (names and hints as in `0119`). Add `skinRules` (the five sentences in Task 2's SQL) and `skin.rules = skinRules`. Replace the concept fixtures with one, `nightRoutine`, with two beats that have every cell filled, `cameraStory`, `feel`, `leftOut: ["the jar's brand name"]`, `source: null`.

- [ ] **Step 2: Write the failing tests.**

```ts
// schema.test.ts
it("a category form takes details with a tick, and rules", () => {
  const ok = CategoryFormSchema.safeParse({ id: SKIN_ID, name: "Skin", active: false, productTypes: [], fields: skinFields, rules: skinRules });
  expect(ok.success).toBe(true);
});
it("refuses an empty rule", () => {
  const r = CategoryFormSchema.safeParse({ id: SKIN_ID, name: "Skin", active: false, productTypes: [], fields: skinFields, rules: ["  "] });
  expect(r.error?.issues[0].message).toBe("A rule can't be empty. Write it or remove it.");
});
it("a concept can be saved with the filmed-again row empty", () => {
  const beats = nightRoutine.beats.map((b) => ({ ...b, framing: "", movement: "", product: "", sample: "" }));
  expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).success).toBe(true);
});
it("names the shot that has no job", () => {
  const beats = [nightRoutine.beats[0], { ...nightRoutine.beats[1], job: " " }];
  expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).error?.issues[0].message).toBe("Shot 2 needs its job.");
});
it("names the shot with an empty kept cell", () => {
  const beats = [{ ...nightRoutine.beats[0], light: "" }, nightRoutine.beats[1]];
  expect(ConceptFormSchema.safeParse({ ...conceptForm, beats }).error?.issues[0].message)
    .toBe("Shot 1 needs how it begins, its camera and its light.");
});
it("refuses a concept with no video", () => {
  expect(ConceptFormSchema.safeParse({ ...conceptForm, clipUrl: null }).error?.issues[0].message).toBe("Add the concept's video before saving.");
});
// rows.test.ts
it("reads a detail's tick, and an old row's kind as the tick", () => {
  expect(toCategory({ ...row, fields: [{ key: "who", name: "Who", hint: "", changes: true }] }).fields[0].changes).toBe(true);
  expect(toCategory({ ...row, fields: [{ key: "who", name: "Who", hint: "", kind: "variable" }] }).fields[0].changes).toBe(true);
  expect(toCategory({ ...row, fields: [{ key: "x", name: "X", hint: "" }] }).fields[0].changes).toBe(false);
});
it("reads rules, a shot-sheet beat and a source; anything misshapen becomes empty", () => {
  expect(toCategory({ ...row, rules: ["a", 3] }).rules).toEqual(["a"]);
  const c = toConcept({ ...conceptRow, beats: [{ label: "HOOK", at: 0, job: "j", camera: 7 }], source: "nope", left_out: null });
  expect(c.beats[0]).toEqual({ label: "HOOK", at: 0, job: "j", begins: "", camera: "", light: "", framing: "", movement: "", product: "", sample: "" });
  expect(c.source).toBeNull();
  expect(c.leftOut).toEqual([]);
});
// fields.test.ts
it("angleFields are the ticked details", () => expect(angleFields(skinFields).map((f) => f.key)).toEqual(["concern", "moment_of_use", "who"]));
it("withFieldKeys keeps the tick", () => expect(withFieldKeys([{ name: "Season", hint: "", changes: true }])[0]).toEqual({ key: "season", name: "Season", hint: "", changes: true }));
```

Delete the tests for the removed functions and for "Tick at least one variable".

- [ ] **Step 3: Run them.** `npx vitest run src/lib/templates/__tests__` → FAIL (types and messages missing).

- [ ] **Step 4: Implement** the shapes above in `schema.ts`, `rows.ts` (`CATEGORY_COLUMNS` gains `rules`; `CONCEPT_COLUMNS` becomes `id, category_id, name, idea, camera_story, feel, clip_url, source, product_types, on_screen, sound, length_seconds, beats, left_out, active, sort`) and `fields.ts`. In `ConceptFormSchema`: `label`, `job` and the three kept cells are checked in one `superRefine` over `beats` so the first failing shot is the first issue, in the order job, then kept cells; the three filmed cells and `sample` are only length-capped; `source` is `null` or the four strings within their limits; `clipUrl` is refined last. Field messages change "field" to "detail" ("Every detail needs a name.", "Two details are called X. Give each its own name.", "A category needs at least one detail.").

- [ ] **Step 5: Run them.** Same command → PASS. `npx tsc --noEmit` will fail in files later tasks own; that is expected until Task 6. Note the failing files in the commit body.

- [ ] **Step 6: Commit.** `git add src/lib/templates/schema.ts src/lib/templates/rows.ts src/lib/templates/fields.ts src/lib/templates/__tests__` → `refactor(templates): one list of details, rules, and a shot sheet per concept`

---

### Task 2: Migration 0121, its docs and the decisions

**Files:**
- Create: `supabase/migrations/0121_reel_templates_shot_sheet.sql`, `src/lib/templates/migration-0121.test.ts`
- Modify: `docs/database-schema.md`, `docs/auth-production-migration.md`, `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` (§7)

- [ ] **Step 1: Write the failing test** `migration-0121.test.ts`, reading the SQL as `migration-0119.test.ts` does:

```ts
it("adds the new columns, re-runnable", () => {
  for (const col of ["rules text[] not null default '{}'", "camera_story text not null default ''", "feel text not null default ''", "left_out text[] not null default '{}'", "source jsonb"])
    expect(SQL).toContain(`add column if not exists ${col}`);
  expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
});
it("deletes the old concepts only while the old column is still there", () => {
  const guarded = SQL.slice(SQL.indexOf("if exists (select 1 from information_schema.columns"), SQL.indexOf("end if;"));
  expect(guarded).toContain("column_name = 'variables'");
  expect(guarded).toContain("delete from template_concepts;");
  expect(guarded).toContain("update template_categories set active = false;");
  expect(guarded).toContain("drop column variables");
  expect(SQL.match(/delete from template_concepts/g)).toHaveLength(1);
});
it("gives Skin nine details, three ticked, and five rules", () => {
  expect(SQL).toContain("not in ('skin_type', 'routine_step')");
  expect(SQL).toContain("in ('who', 'concern', 'moment_of_use')");
  expect(SQL.match(/^\s+'[A-Z][^']*(?:''[^']*)*\.'[,\n]/gm)).toHaveLength(5);
  expect(SQL).not.toMatch(/client_products/);
});
```

- [ ] **Step 2: Run it.** `npx vitest run src/lib/templates/migration-0121.test.ts` → FAIL (file missing).

- [ ] **Step 3: Write the migration.** A header comment in the style of `0119` saying what changes and why (D662, D663, D666, D668), then:

```sql
alter table template_categories add column if not exists rules text[] not null default '{}';
alter table template_concepts add column if not exists camera_story text not null default '';
alter table template_concepts add column if not exists feel text not null default '';
alter table template_concepts add column if not exists left_out text[] not null default '{}';
alter table template_concepts add column if not exists source jsonb
  check (source is null or jsonb_typeof(source) = 'object');

-- Everything below runs once: it is skipped when template_concepts.variables is already gone.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'template_concepts' and column_name = 'variables') then
    -- No concept saved so far has a shot sheet (D668): seeded or drafted, all go.
    delete from template_concepts;
    update template_categories set active = false;

    -- Skin: nine details, three of them changing between ideas, and its five rules.
    update template_categories c set
      fields = (select coalesce(jsonb_agg((f - 'kind') || jsonb_build_object('changes', f->>'key' in ('who', 'concern', 'moment_of_use')) order by ord), '[]'::jsonb)
                from jsonb_array_elements(c.fields) with ordinality as t(f, ord)
                where f->>'key' not in ('skin_type', 'routine_step')),
      rules = array[
        'Show the steps in the order the product is truly used.',
        'If it goes on the face, show the face.',
        'Only what a camera can see. No claims the picture can''t show.',
        'With the sound off, it is still clear what kind of product this is.',
        'Say a product fact only in a spoken line, only if it is in the product''s details, and in plain words. Never as ad copy.'
      ]
    where c.key = 'skin';

    -- Any other category: a variable detail becomes one that changes between ideas.
    update template_categories c set
      fields = (select coalesce(jsonb_agg((f - 'kind') || jsonb_build_object('changes', f->>'kind' = 'variable') order by ord), '[]'::jsonb)
                from jsonb_array_elements(c.fields) with ordinality as t(f, ord))
    where c.key <> 'skin';

    alter table template_concepts drop column variables;
  end if;
end $$;

notify pgrst, 'reload schema';
```

- [ ] **Step 4: Run it.** Same command → PASS.

- [ ] **Step 5: Update the docs.** `docs/database-schema.md`: bump "up to **0121**", and rewrite the `template_categories` and `template_concepts` entries (new columns, `variables` gone, the shape of `fields` and `beats`, `source = { url, by, title, description }` or null). `docs/auth-production-migration.md`: a "Migration 0121" section after 0120 with: apply after 0120 and **before** this code is deployed; it deletes every concept and switches every category off; verify with `select key, active, jsonb_array_length(fields), cardinality(rules) from template_categories;` (Skin: `false, 9, 5`) and `select count(*) from template_concepts;` (0); rollback is not possible for the deleted concepts, and that was decided (D668). The videos of deleted concepts stay in storage, unused.

- [ ] **Step 6: Append three decisions to the ADR log** (roadmap §7, after D668; if D669 is taken on `origin/staging`, use the next free numbers and say so in the commit), each as Decision / Why / Rejected / Refines / Originated:
  - **D669 — What a concept and a category must have.** Save concept needs every shot's label, job and kept row; the filmed-again row may be empty. A category can be switched on only once it has a concept. Rules have no limit; a note shows past eight. A video with more than one place gets a warning, nothing is blocked. Rejected: every cell required (the reading sometimes leaves one thin); a hard cap on rules (only five were tried); blocking a two-place video. Refines D662, D663. Originated: rework spec §7.
  - **D670 — A video is confirmed before it is read; a pin's own words are kept, unused.** Uploaded or brought in from a pin, the admin sees what the app got and presses Read this video. The pin's link and who posted it show under the cover clip; its title and description are stored and marked Not used, and are never given to the reading, ideas or a reel. Rejected: suggesting the product type from the title; passing the title to the reading (both risk the sample's brand reaching a reel; untested). Refines D667. Originated: rework spec §4.
  - **D671 — How the rework is stored.** The Calls list above: product answers keep their stored groups and convert on read; removed details' answers are kept; the pull is a background job; no Apify fallback; `left_out` is stored. Rejected: rewriting every product row in the migration. Refines D649, D660. Originated: this plan.

- [ ] **Step 7: Commit.** Add the five files by path → `feat(templates): migration 0121, the shot-sheet shapes (D669–D671)`

---

### Task 3: Reading and writing the new shapes

**Files:**
- Modify: `src/lib/db/templates.ts`, `src/lib/actions/templates.ts`
- Test: `src/lib/db/templates.test.ts`, `src/lib/actions/templates.test.ts`

**Interfaces:**
- Consumes: Task 1's `CategoryForm`, `ConceptForm`, `CATEGORY_COLUMNS`, `CONCEPT_COLUMNS`.
- Produces: unchanged function names. `STARTER_FIELD` is `{ key: "what_it_is", name: "What it is", hint: "One line: the product", changes: false }`; a new category has `rules: []`.

- [ ] **Step 1: Write the failing tests.**

```ts
// templates.test.ts (db)
it("saves a category's rules beside its details", async () => { /* update() was called with { rules: skinRules, fields: [...with changes] } */ });
it("saves a concept's shot sheet, About paragraphs, what was left out and its source; never a variables column", async () => {
  /* insert() got camera_story, feel, left_out, source, beats; and `"variables" in values` is false */ });
// templates.test.ts (actions)
it("refuses to switch a category on while it has no concept", async () => {
  getTemplateCategory.mockResolvedValue({ category: skin, concepts: [] });
  expect(await saveTemplateCategoryAction({ ...skinForm, active: true }))
    .toEqual({ error: "Add a concept before switching Skin on. Each concept comes from a video." });
  expect(saveTemplateCategory).not.toHaveBeenCalled();
});
it("saves a switched-off category with no concepts", async () => { /* active: false → {} */ });
it("no longer refuses a detail being unticked or removed", async () => { /* fields without "who" → {} */ });
it("refuses a concept whose source link is not a Pinterest pin", async () => {
  expect(await saveTemplateConceptAction({ ...conceptForm, source: { url: "https://example.com/x", by: "", title: "", description: "" } }))
    .toEqual({ error: "Add the video again." });
});
```

Delete the tests of the variable refusals.

- [ ] **Step 2: Run them.** `npx vitest run src/lib/db/templates.test.ts src/lib/actions/templates.test.ts` → FAIL.

- [ ] **Step 3: Implement.** `saveTemplateCategory` writes `rules`. `saveTemplateConcept` writes `camera_story`, `feel`, `left_out`, `source` and no `variables`. In `saveTemplateCategoryAction`: keep `typesStillInUse`; drop the variable check; add the switch-on check (on when `parsed.data.active && found.concepts.length === 0`). In `saveTemplateConceptAction`: drop `conceptVariableError`; a `source` is accepted only when `parsePinUrl(source.url)` (Task 7) is not null. Until Task 7 lands, put `parsePinUrl` in `src/lib/templates/pull/pin.ts` now with its tests from Task 7 Step 1, so this task stands alone.

- [ ] **Step 4: Run them.** → PASS.

- [ ] **Step 5: Commit.** → `feat(templates): save rules and shot sheets; a category needs a concept to go on`

---

### Task 4: The category page

**Files:**
- Create: `src/components/admin/templates/product-details-editor.tsx`, `src/components/admin/templates/category-rules-editor.tsx`
- Delete: `src/components/admin/templates/scaffold-fields-editor.tsx`
- Modify: `category-editor.tsx`, `concept-card.tsx`, `concepts-section.tsx`, `templates-list.tsx` (if it prints the summary), `src/lib/admin/templates-page.ts`, `src/app/admin/templates/[id]/page.tsx`
- Test: `src/lib/admin/__tests__/templates-page.test.ts`, `src/components/admin/__tests__/product-details-editor.test.tsx`, `category-rules-editor.test.tsx`, `concept-card.test.tsx`, `concepts-section.test.tsx`

**Interfaces — Produces:**

```ts
// templates-page.ts
export function detailsSummary(fields: readonly ScaffoldField[]): string; // "9 details · 3 change between ideas"
export function rulesSummary(rules: readonly string[]): string;           // "5 rules", "1 rule", "no rules yet"
export function categorySummary(c: { fields; rules; conceptCount; clipCount }): string; // details · rules · concepts
export const RULES_NOTE = "A long list makes each rule count for less. Keep the ones that matter most.";
// conceptChanges and fieldsSummary are removed.
export function ProductDetailsEditor(p: { fields: CategoryForm["fields"]; onChange: (next) => void }): JSX.Element;
export function CategoryRulesEditor(p: { categoryName: string; rules: string[]; onChange: (next: string[]) => void }): JSX.Element;
// CategoryEditor gains `conceptCount: number`.
```

- [ ] **Step 1: Write the failing tests.**

```ts
// templates-page.test.ts
expect(detailsSummary(skinFields)).toBe("9 details · 3 change between ideas");
expect(detailsSummary([skinFields[0]])).toBe("1 detail · none change between ideas");
expect(rulesSummary(skinRules)).toBe("5 rules");
expect(rulesSummary([])).toBe("no rules yet");
// product-details-editor.test.tsx
it("shows each detail's tick with its words", () => { /* "Changes between ideas" ×3, "Same in every idea" ×6; no "Fixed", no "Variable" */ });
it("ticking a detail reports changes: true", () => { /* click the Concern checkbox off → onChange with concern.changes === false */ });
it("a ticked detail can't be removed, and says why", () => {
  /* the Remove button of Who is disabled; "Untick Who before removing it. Ideas are told apart by it." is in the document */ });
// category-rules-editor.test.tsx
it("names the category and counts the rules", () => { /* heading "Rules for every Skin reel"; "5 rules" */ });
it("shows the note only past eight rules", () => { /* 8 rules: RULES_NOTE absent; 9: present */ });
it("adds, edits, moves and removes a rule", () => { /* each reports the new list through onChange */ });
// concepts-section.test.tsx
it("always offers Add a concept, and says where concepts come from when there are none", () => {
  /* link to /concepts/new present with no concepts; text "No concepts yet. Each one is added from a video." */ });
// concept-card.test.tsx: the card no longer prints "Changes:".
```

- [ ] **Step 2: Run them.** `npx vitest run src/lib/admin/__tests__/templates-page.test.ts src/components/admin/__tests__` → FAIL.

- [ ] **Step 3: Implement.**
  - `ProductDetailsEditor`: the old editor's rows with the `ToggleGroup` replaced by a `Checkbox` and its label; three column headings "Detail", "Hint for the app", "In ideas"; `detailsSummary` above; the paragraph reads "A ticked detail changes from one idea to the next. Together the ticked ones are an idea's angle."; the chip reads "Add a detail" and adds `{ name: "", hint: "", changes: false }`. A ticked row's Remove is disabled and wrapped in `Tooltip` with the sentence in the test; the same sentence is the button's `aria-label`.
  - `CategoryRulesEditor`: one `Input` per rule (max `LIMITS.rule`), the same move up, move down and remove buttons as the details list, `AddChip` "Add a rule" (adds `""`), `rulesSummary` beside the heading, and `RULES_NOTE` in `text-muted-foreground` when `rules.length > LIMITS.rulesNoteAfter`.
  - `CategoryEditor`: section heading "Product details"; a third card holding `CategoryRulesEditor`; `toForm` carries `rules`. The switch is disabled while `conceptCount === 0 && !form.active`, and its label then reads "Off: add a concept first".
  - `ConceptsSection`: no `canAdd`; the add tile reads "Add a concept from a video" / "Upload one video or paste a Pinterest pin. The app drafts the concept for you to check."
  - `page.tsx` passes `conceptCount={concepts.length}`.

- [ ] **Step 4: Run them.** → PASS.

- [ ] **Step 5: Commit.** → `feat(templates): Product details with a tick, and rules for every reel`

---

### Task 5: The reading writes a shot sheet

**Files:**
- Modify: `src/prompts/template-concept-draft.ts`, `src/lib/templates/draft/clean.ts`, `src/lib/templates/draft/view.ts`, `src/lib/templates/draft/types.ts`, `src/lib/templates/draft/run.ts`, `src/lib/templates/draft/status.ts`, `src/lib/templates/draft/start.ts`, `src/app/api/admin/templates/drafts/route.ts`
- Test: `src/prompts/__tests__/template-concept-draft.test.ts`, `src/lib/templates/draft/__tests__/clean.test.ts`, `view.test.ts`, `run.test.ts`, `start-status.test.ts`, `src/app/api/admin/templates/drafts/route.test.ts`

**Interfaces — Produces:**

```ts
// prompts: rawConceptDraftSchema =
//   { name, idea, cameraStory, feel, lengthSeconds, onScreen, sound,
//     beats: { label, startSeconds, job, begins, camera, light, framing, movement, product, sample }[],
//     leftOut: string[], places: string[] }
export function buildConceptDraftUser(category: Pick<TemplateCategory, "name" | "productTypes">, measured: VideoMeasure | null): string;
export const conceptDraftPrompt = { id: "template-concept-draft", version: "2.0.0", model, system };
// clean.ts
export type ConceptDraft = Pick<ConceptForm, "name" | "idea" | "cameraStory" | "feel" | "lengthSeconds" | "onScreen" | "sound" | "beats" | "leftOut">
  & { places: string[]; measured: { lengthSeconds: number; shots: number } | null };
export function cleanConceptDraft(raw: RawConceptDraft, measured: VideoMeasure | null): ConceptDraft; // no category argument any more
// types.ts
export type DraftJobInput = { categoryId: string; clipUrl: string; source: ConceptSource | null };
export type DraftStatus = { status; phase; error; draft: ConceptDraft | null; clipUrl: string | null; source: ConceptSource | null };
// view.ts
export function shotTime(beats: readonly ConceptBeat[], i: number, lengthSeconds: number): string; // "0:00–0:03"; "" when at is null
export function placesWarning(places: readonly string[]): string | null;
export function conceptSaveProblem(form: ConceptForm): string | null; // the first ConceptFormSchema message, or null
```

- [ ] **Step 1: Write the failing tests.**

```ts
// template-concept-draft.test.ts
it("asks for every cell of the shot sheet and both About paragraphs", () => {
  for (const word of ["cameraStory", "feel", "job", "begins", "camera", "light", "framing", "movement", "product", "sample", "leftOut", "places"])
    expect(CONCEPT_DRAFT_SYSTEM).toContain(word);
});
it("keeps the sample's own product out of the kept and filmed-again cells", () => {
  expect(CONCEPT_DRAFT_SYSTEM).toContain("Never name this video's product, brand, price or the words on its pack");
});
it("the user message has the measured cuts and no list of variables", () => {
  const u = buildConceptDraftUser(skin, { lengthSeconds: 20, cuts: [3, 6] });
  expect(u).toContain("The picture cuts at these seconds: 3, 6. So the reel has 3 shots.");
  expect(u).not.toMatch(/variable/i);
});
// clean.test.ts
it("puts every beat on a measured cut, one per shot, with all its cells trimmed and capped", () => { /* 3 raw beats at 0.2, 3.1, 3.3 with cuts [3] → 2 beats at 0 and 3; a 400-char camera is cut to 300 */ });
it("keeps what was left out and the places, without repeats or blanks", () => {
  /* leftOut ["Glow jar", "glow jar ", ""] → ["Glow jar"]; places ["bathroom", "Bathroom", "bedroom"] → ["bathroom", "bedroom"] */ });
it("never fills product types", () => expect("productTypes" in draft).toBe(false));
// view.test.ts
expect(shotTime(beats, 0, 20)).toBe("0:00–0:03");   // beats at 0, 3, 17
expect(shotTime(beats, 2, 20)).toBe("0:17–0:20");
expect(shotTime([{ ...beats[0], at: null }], 0, 20)).toBe("");
expect(placesWarning(["bathroom"])).toBeNull();
expect(placesWarning(["bathroom", "bedroom"])).toBe("This video uses 2 places: bathroom, bedroom. A reel uses one, so check the shots still make sense in one place.");
expect(conceptSaveProblem({ ...form, beats: [{ ...form.beats[0], camera: "" }] })).toBe("Shot 1 needs how it begins, its camera and its light.");
expect(conceptSaveProblem(form)).toBeNull();
it("applyDraft fills About, the shot sheet and what was left out; leaves the video, its source, product types and the switch", () => { /* ... */ });
// run.test.ts / start-status.test.ts / route.test.ts: the job's input carries `source`, and the status gives it back.
```

- [ ] **Step 2: Run them.** `npx vitest run src/prompts/__tests__/template-concept-draft.test.ts src/lib/templates/draft src/app/api/admin/templates/drafts` → FAIL.

- [ ] **Step 3: Write the system prompt.** Exact text (the label list stays interpolated from `BEAT_LABELS`):

```
You are watching one short product reel to write down how it is filmed, so that reels for other products can be filmed the same way. Write the way it is shot, not what it sells. Never name this video's product, brand, price or the words on its pack in any field except sample and leftOut.

What to return:
- name: a short name for this way of filming, two to four words.
- idea: one line saying what the reel does.
- cameraStory: how the camera tells the whole reel, in three to five sentences: where it starts, how it moves from shot to shot, when the product is first shown, how it ends.
- feel: the pace and look, in two or three sentences: how fast it cuts, the light, the colour mood, handheld or steady.
- lengthSeconds: the reel's length. When the user message gives a measured length, use it.
- beats: one per shot, in order.
  - label: from this list only: ${BEAT_LABELS.join(", ")}. A label may repeat.
  - startSeconds: 0 or one of the cut times in the user message. Every cut starts a new shot. Never invent a shot where there is no cut.
  - job: what this shot is for in the reel, in one line a different product could also follow.
  - begins: how the shot starts: on what, and how it arrives from the shot before (a cut, a match cut, a move).
  - camera: the angle, the distance and how the camera moves.
  - light: where the light comes from and how it looks.
  - framing: what is in the frame and where.
  - movement: what moves in the shot, and how.
  - product: where a product sits in the frame and how much of it is seen. Say "a product", never this one's name. Write "not in frame" when there is none.
  - sample: one plain line of what this video actually shows in this shot, product and all.
  Write every one of these for every shot. Never leave one empty.
- leftOut: each thing you kept out because it belongs to this video's own product: its name, its brand, a price, an offer, words on the pack. A few words each.
- places: each different place the reel is filmed in, a word or two each. One entry when the whole reel is in one place.
- onScreen: "person" when any person is visible in the reel, even from behind, far away or with the face hidden; "hands" when only hands or arms are ever visible; "none" when no part of a person appears.
- sound: "voice" when someone speaks or narrates; "music" otherwise.
```

- [ ] **Step 4: Implement the rest.** `cleanConceptDraft` keeps its cut-snapping and one-beat-per-shot rule and drops everything about variables. `emptyConceptForm` returns the new empty form (`cameraStory: ""`, `feel: ""`, `leftOut: []`, `source: null`, no `variables`). `measuredLine` stays. `startConceptDraft` and the drafts route accept an optional `source` (the route's body: `source: ConceptSourceSchema.nullable().default(null)`, refused with "Add the video again." unless `parsePinUrl(source.url)`); `getConceptDraftStatus` returns `job.input.source ?? null`. `run.ts` calls `buildConceptDraftUser(found.category, measured)` and `cleanConceptDraft(raw, measured)`.

- [ ] **Step 5: Run them.** → PASS.

- [ ] **Step 6: Commit.** → `feat(templates): the reading writes a shot sheet (prompt 2.0.0)`

---

### Task 6: The concept page shows the shot sheet

**Files:**
- Create: `src/components/admin/templates/concept-shot-sheet.tsx`, `src/components/admin/templates/concept-shot-card.tsx`
- Delete: `concept-beats-editor.tsx`, `concept-variables-editor.tsx`, and their tests
- Modify: `concept-editor.tsx`, `concept-about-fields.tsx`, `concept-draft-notes.tsx`, `src/lib/admin/templates-page.ts` (`conceptSummary` unchanged in output)
- Test: `src/components/admin/__tests__/concept-shot-sheet.test.tsx`, `concept-about-fields.test.tsx`, `concept-draft-notes.test.tsx`

**Interfaces:**
- Consumes: `shotTime`, `placesWarning`, `conceptSaveProblem`, `measuredLine` (Task 5); `KEPT_CELLS`, `FILMED_CELLS`, `emptyBeat` (Task 1).
- Produces:

```ts
export const CELL_LABELS: Record<ShotCell, string> = { begins: "How it begins", camera: "Camera", light: "Light",
  framing: "Framing", movement: "Movement", product: "Product in frame" }; // in templates-page.ts
export function ConceptShotSheet(p: { beats: ConceptBeat[]; lengthSeconds: number; onChange: (next: ConceptBeat[]) => void }): JSX.Element;
export function ConceptShotCard(p: { beat: ConceptBeat; index: number; time: string; onChange: (patch: Partial<ConceptBeat>) => void; onRemove: () => void }): JSX.Element;
// ConceptDraftNotes: { places: string[]; busy: boolean; onDraftAgain: () => void } (no category, no notCovered)
```

- [ ] **Step 1: Write the failing tests.**

```ts
// concept-shot-sheet.test.tsx
it("shows a card per shot with its time, label, job and two rows of three", () => {
  /* "0:00–0:03"; "Kept in every reel"; "Filmed again for each product"; the six CELL_LABELS; no "Draws on", no "Kind of shot" */ });
it("marks what the sample showed as replaced", () => { /* "In the sample (replaced in every reel)" beside beat.sample */ });
it("editing a cell reports only that cell", () => { /* commit "Low angle" into Camera of shot 1 → onChange([{...b0, camera: "Low angle"}, b1]) */ });
it("an empty kept cell says it is needed; an empty filmed-again cell does not", () => { /* placeholder "Needed" vs "Optional" */ });
it("adds a beat with no time, and removes one", () => { /* AddChip "Add a beat" → emptyBeat() appended */ });
// concept-about-fields.test.tsx
it("has the two paragraphs and says product types are the admin's to set", () => {
  /* labels "How the camera tells it", "Pace and look"; "You set this. The app can't tell from the video. None ticked means it suits every type." */ });
// concept-draft-notes.test.tsx
it("warns when the video uses more than one place, and not otherwise", () => { /* placesWarning text present / absent */ });
```

- [ ] **Step 2: Run them.** `npx vitest run src/components/admin/__tests__` → FAIL.

- [ ] **Step 3: Implement.**
  - `ConceptShotCard`: a bordered card. Top line: the time as text, the label `Select` (as the old editor's), then "Its job" with an `EditableField`. Two rows, each a small heading and a three-column grid (one column on narrow screens) of label over `EditableField`; the kept row first. Below, in `text-muted-foreground`: "In the sample (replaced in every reel)" and an `EditableField` for `sample`. A remove button with `aria-label={`Remove shot ${index + 1}`}`. No `Input` boxes around cells.
  - `ConceptShotSheet`: the cards, the line "A beat's label is picked from a list: …. A label can repeat.", and `AddChip` "Add a beat" (disabled at `LIMITS.beats`). The paragraph above the cards: "Everything the app read from each shot. Every reel made from this concept keeps the first row as written, and films the second row again with its own product. Click any text to change it."
  - `ConceptAboutFields`: two `Textarea`s after the one-line idea (`cameraStory`, 4 rows; `feel`, 3 rows) with their limits; the product-types hint as in the test.
  - `ConceptDraftNotes`: keeps "Drafted from the video…" and Draft again; under it, when `placesWarning(places)` is not null, a second line with Lucide `TriangleAlert` in `text-warning-text`. The link to add a field is gone.
  - `ConceptEditor`: `toForm` carries the new fields; the "Beats" section becomes "Shot sheet" with `measuredLine`; the variables section and `setVariables` go; under the shot sheet, when `form.leftOut.length > 0`: "Left out of the concept: a, b, c." in muted text; the header paragraph reads "A concept made from one video. Every reel keeps its shots, camera and light, and films them again with its own product."; Save concept is disabled while `conceptSaveProblem({ ...form, clipUrl })` is not null, and that sentence shows in muted text under the buttons.

- [ ] **Step 4: Run them, then the whole suite and types.** `npx vitest run src/components/admin src/lib/templates src/prompts` → PASS. `npx tsc --noEmit` → clean except files Task 9 owns (`src/lib/products/*`, `src/prompts/product-read.ts`, `src/components/template-reels/*`).

- [ ] **Step 5: Commit.** → `feat(templates): the concept page is a shot sheet`

---

### Task 7: The pull — a video is fetched or taken, stored and measured

**Files:**
- Create: `src/lib/templates/pull/pin.ts`, `pull/types.ts`, `pull/run.ts`, `pull/start.ts`, `pull/status.ts`, `pull/view.ts`, `trigger/template-clip-pull.ts`, `src/app/api/admin/templates/pulls/route.ts`, `src/app/api/admin/templates/pulls/[jobId]/route.ts`, `src/services/template-pulls.service.ts`, `src/hooks/queries/template-pulls.ts`
- Modify: `src/lib/templates/constants.ts`, `src/lib/storage/index.ts` (one function), `src/lib/media/ffmpeg.ts` (two functions)
- Test: `src/lib/templates/pull/__tests__/pin.test.ts`, `run.test.ts`, `view.test.ts`, `src/app/api/admin/templates/pulls/route.test.ts`, `[jobId]/route.test.ts`, `src/hooks/queries/__tests__/template-pulls.test.ts`

**Interfaces — Produces:**

```ts
// constants.ts
export const TEMPLATE_PULL_JOB_KIND = "template-clip-pull";
export const PULL_STEPS = [
  { now: "Opening the pin…", done: "Opened the pin" },
  { now: "Getting the video…", done: "Got the video from the pin" },
  { now: "Measuring the cuts…", done: "Measured the cuts" },
] as const;
export const PULL_NOT_A_PIN = "Paste a link to a Pinterest pin.";
export const PULL_UNREACHABLE = "Couldn't open that pin. It may be private or removed. Upload the video instead.";
export const PULL_NO_VIDEO = "That pin has no video we can get. Upload the video instead.";
export const PULL_TOO_BIG = `That pin's video is over ${TEMPLATE_CLIP_MAX_LABEL}. Upload a shorter one.`;
export const PULL_FAILED = "Couldn't get the video. Try again, or upload it.";
// pull/pin.ts (pure)
export function parsePinUrl(input: string): URL | null;
export function pinVideoLinks(html: string): { mp4: string | null; stream: string | null };
export function pinSource(html: string, url: string): ConceptSource;
// pull/types.ts
export type PullJobInput = { pinUrl: string } | { clipUrl: string };
export type PulledClip = { clipUrl: string; source: ConceptSource | null; measured: VideoMeasure | null };
export type PullStatus = { status: JobStatus; phase: string | null; error: string | null; pulled: PulledClip | null };
// pull/run.ts, start.ts, status.ts
export async function runClipPull(jobId: string, deps?: { fetchImpl?; measure?; hasAudio?; saveStream?; store? }): Promise<PulledClip | null>;
export async function startClipPull(args: { input: PullJobInput; orgId: string; userId: string }): Promise<{ jobId: string }>;
export async function getClipPullStatus(jobId: string): Promise<PullStatus | null>;
// pull/view.ts (pure)
export function pullLines(status: PullStatus | undefined, fromPin: boolean): StatusLine[];
export function pulledFacts(pulled: PulledClip): Array<{ label: string; value: string; unused?: true }>;
// storage, ffmpeg
export async function uploadTemplateClip(args: { id: string; ext: string; body: Buffer; contentType: string }): Promise<string>; // the public URL
export async function hasAudioStream(video: Buffer, ext: string): Promise<boolean>;
export async function saveStream(url: string): Promise<Buffer>; // ffmpeg -i <url> -c copy, one mp4
// service + hooks
templatePullsService.start(input: PullJobInput): Promise<{ jobId: string }>; templatePullsService.status(jobId): Promise<PullStatus>;
export const templatePullKeys = { status: (jobId: string) => ["template-pull", jobId] as const };
export function useStartClipPull(); export function useClipPullStatus(jobId: string | null);
```

- [ ] **Step 1: Write the failing tests for `pin.ts`.** (`parsePinUrl` and its test already exist from Task 3; add the other two here.)

```ts
it("accepts public pin links only", () => {
  for (const ok of ["https://www.pinterest.com/pin/1085156472747837666/", "https://in.pinterest.com/pin/1085156472747837666/", "https://pinterest.co.uk/pin/123/", "https://pin.it/4AbCdEf"])
    expect(parsePinUrl(ok)).not.toBeNull();
  for (const bad of ["", "not a link", "http://www.pinterest.com/pin/1/", "https://www.pinterest.com/someone/board/", "https://pinterest.com.evil.example/pin/1/",
    "https://example.com/pin/1/", "https://localhost/pin/1/", "https://169.254.169.254/pin/1/", "https://user:pw@www.pinterest.com/pin/1/"])
    expect(parsePinUrl(bad)).toBeNull();
});
it("finds the pin's own video: its 720p file and its stream, never a related pin's", () => {
  const html = `"url":"https:\\u002F\\u002Fv1.pinimg.com\\u002Fvideos\\u002Fmc\\u002Fhls\\u002Fab\\u002Fcd\\u002Fabc123.m3u8" ... "https:\\/\\/v1.pinimg.com\\/videos\\/mc\\/720p\\/ab\\/cd\\/abc123.mp4" ... "https://v1.pinimg.com/videos/mc/720p/zz/zz/other999.mp4"`;
  expect(pinVideoLinks(html)).toEqual({ mp4: "https://v1.pinimg.com/videos/mc/720p/ab/cd/abc123.mp4", stream: "https://v1.pinimg.com/videos/mc/hls/ab/cd/abc123.m3u8" });
  expect(pinVideoLinks("<html>no video</html>")).toEqual({ mp4: null, stream: null });
  expect(pinVideoLinks(`"https://evil.example/videos/x.mp4"`)).toEqual({ mp4: null, stream: null });
});
it("reads the pin's words from the page, decoded and capped", () => {
  const html = `<meta property="og:title" content="Ghan Magic Face Wash &amp; more"><meta property="og:description" content="Saffron"><meta name="pinterestapp:pinner" content="RMS_Studiozz">`;
  expect(pinSource(html, "https://in.pinterest.com/pin/1/")).toEqual({ url: "https://in.pinterest.com/pin/1/", by: "RMS_Studiozz", title: "Ghan Magic Face Wash & more", description: "Saffron" });
});
```

`parsePinUrl` rules: `https:` only; no username or password; host is `pin.it`, or `pinterest.<tld>` / `<sub>.pinterest.<tld>` where `<tld>` is one or two labels of letters; for a Pinterest host the path starts `/pin/<letters, digits, - or _>`. `pinVideoLinks`: undo `/` and `\/`, collect `https://v1.pinimg.com/videos/….mp4|m3u8`, take the file id of the first one found, keep only addresses with that id; `mp4` is the one containing `/720p/`, else an `.mp4` without `hevc`; `stream` is the one containing `/hls/`. `pinSource`: title from `og:title`, else `<title>`; description from `og:description`, else `description`; by from `pinterestapp:pinner`, else `og:site_name`; HTML entities decoded; each cut to its `LIMITS`.

- [ ] **Step 2: Write the failing tests for `run.ts`** (every outside call stubbed; follow `draft/__tests__/run.test.ts` for the job mocks):

```ts
it("a pin: opens the page, downloads the 720p file, stores it, measures it", async () => {
  /* result { clipUrl: STORED, source: {url, by, title, description}, measured: { lengthSeconds: 20, cuts: [3, 6] } }; succeedJob called;
     phases in PULL_STEPS order; store got contentType "video/mp4" */ });
it("an uploaded video: no request to Pinterest, measured only, no source", async () => {
  /* input { clipUrl: STORED } → { clipUrl: STORED, source: null, measured }; fetchImpl called once, with STORED */ });
it("uses the stream when the 720p file has no sound", async () => { /* hasAudio → false, saveStream called with the .m3u8 */ });
it("still succeeds when the video can't be measured", async () => { /* measure throws → measured: null */ });
it.each([
  ["a link that is not a pin", { pinUrl: "https://example.com/pin/1/" }, PULL_NOT_A_PIN, 0],
  ["a page that answers 404", /* page res.ok false */, PULL_UNREACHABLE, 1],
  ["a page that redirected off Pinterest", /* res.url "https://evil.example/" */, PULL_UNREACHABLE, 1],
  ["a pin with no video", /* html without links */, PULL_NO_VIDEO, 1],
  ["a video over 20 MB", /* 21 MB body */, PULL_TOO_BIG, 2],
  ["an uploaded address that is not this app's", { clipUrl: "https://example.com/a.mp4" }, PULL_FAILED, 0],
])("%s ends as a sentence and stores nothing", async (_n, input, sentence, fetches) => {
  /* failJob(jobId, sentence); store not called; fetchImpl called `fetches` times; returns null */ });
```

- [ ] **Step 3: Run them.** `npx vitest run src/lib/templates/pull` → FAIL.

- [ ] **Step 4: Implement** `pin.ts`, then `run.ts` in the shape of `draft/run.ts` (settles the job itself, never throws for a bad video; the page request sends a browser `User-Agent` and `redirect: "follow"`, then checks `parsePinUrl(res.url)`; the video is fetched only from an address `pinVideoLinks` returned; the stored file's id is `randomUUID()`), `start.ts` and `status.ts` as copies in shape of the draft's (same org rule, kind `TEMPLATE_PULL_JOB_KIND`), `uploadTemplateClip` beside `signTemplateClip` (through `_upload(pathForTemplateClip(...))`), and the two ffmpeg helpers beside `measureVideo` (`hasAudioStream` looks for `Stream #…Audio:` in the `-i` output).

- [ ] **Step 5: Run them.** → PASS.

- [ ] **Step 6: The task.** `trigger/template-clip-pull.ts`, a copy in shape of `trigger/template-concept-draft.ts`: id `template-clip-pull`, `maxDuration: 300`, `retry: { maxAttempts: 1 }`, `onFailure` settles a live job with `PULL_FAILED`.

- [ ] **Step 7: Routes, service, hooks — tests first.**

```ts
// pulls/route.test.ts
it("starts a pull for a pin link", /* POST { pinUrl: "https://in.pinterest.com/pin/1/" } → 202 { jobId } */);
it("starts a pull for an uploaded video of this app's", /* POST { clipUrl: STORED } → 202 */);
it("refuses anything else before a job exists", /* { pinUrl: "https://example.com" } → 400 PULL_NOT_A_PIN; { clipUrl: "https://x/a.mp4" } → 400 "Upload the video again."; {} → 400; startClipPull not called */);
it("is for super admins only", /* requireSuperAdmin rejects → rejects */);
// [jobId]/route.test.ts: 200 with the status; 404 "Not found" for a missing job, another kind of job, or an id that is not a uuid.
// view.test.ts
expect(pullLines(undefined, true)).toEqual([{ text: "Starting…", state: "running" }]);
expect(pullLines({ status: "running", phase: "Getting the video…", error: null, pulled: null }, true))
  .toEqual([{ text: "Opened the pin", state: "done" }, { text: "Getting the video…", state: "running" }]);
expect(pullLines({ status: "running", phase: "Measuring the cuts…", error: null, pulled: null }, false))
  .toEqual([{ text: "Measuring the cuts…", state: "running" }]); // an upload has no pin steps
expect(pulledFacts(pinPulled)).toEqual([
  { label: "Title", value: "Ghan Magic Face Wash", unused: true }, { label: "Description", value: "Saffron", unused: true },
  { label: "Posted by", value: "RMS_Studiozz" }, { label: "From", value: "https://in.pinterest.com/pin/1/" },
  { label: "Length", value: "20 s" }, { label: "Shots", value: "3, cutting at 3 and 6 s" }]);
expect(pulledFacts({ clipUrl, source: null, measured: null })).toEqual([{ label: "Length", value: "Couldn't measure this video" }]);
expect(pulledFacts({ clipUrl, source: null, measured: { lengthSeconds: 12, cuts: [] } }))
  .toEqual([{ label: "Length", value: "12 s" }, { label: "Shots", value: "1, with no cuts" }]);
// template-pulls.test.ts: the status query polls while the job is live and stops when it ends or is lost (reuse pollWhileLive).
```

Then implement, mirroring the drafts' route, service and hook files. The hook file imports `pollWhileLive`, `isDraftLost` and `retryDraftStatus` from `template-drafts.ts`; it does not redefine them.

- [ ] **Step 8: Run everything in this task.** `npx vitest run src/lib/templates/pull src/app/api/admin/templates/pulls src/hooks/queries/__tests__/template-pulls.test.ts` → PASS.

- [ ] **Step 9: Commit.** → `feat(templates): pull a concept's video from a pin or an upload, and measure it`

---

### Task 8: Adding a concept — link or upload, check, then read

**Files:**
- Create: `src/components/admin/templates/concept-pin-input.tsx`, `concept-clip-check.tsx`, `concept-source-note.tsx`, `use-clip-pull.ts`
- Modify: `concept-video-panel.tsx`, `concept-editor.tsx`, `use-concept-draft.ts`
- Test: `src/components/admin/__tests__/concept-clip-check.test.tsx`, `concept-source-note.test.tsx`, `concept-pin-input.test.tsx`, `src/lib/templates/draft/__tests__/arrival.test.ts`

**Interfaces:**
- Consumes: Task 7's hooks, `pullLines`, `pulledFacts`, `parsePinUrl`; Task 5's `DraftStatus.source`.
- Produces:

```ts
export function useClipPull(): { pullPin: (url: string) => void; pullUpload: (clipUrl: string) => void; lines: StatusLine[];
  pulling: boolean; failed: boolean; pulled: PulledClip | null; clear: () => void }; // the job id lives in `?pull=`
export function ConceptPinInput(p: { busy: boolean; onLink: (url: string) => void }): JSX.Element;
export function ConceptClipCheck(p: { pulled: PulledClip; busy: boolean; onRead: () => void; onAnother: () => void }): JSX.Element;
export function ConceptSourceNote(p: { source: ConceptSource }): JSX.Element;
// useConceptDraft.draftFrom(clipUrl: string, source: ConceptSource | null)
```

- [ ] **Step 1: Write the failing tests.**

```ts
// concept-pin-input.test.tsx
it("sends a pin link, and says so when the text is not one", () => {
  /* type "https://in.pinterest.com/pin/1/" + press "Get the video" → onLink(that); type "hello" → PULL_NOT_A_PIN shown, onLink not called */ });
// concept-clip-check.test.tsx
it("asks whether this is the right video and lists what the app got", () => {
  /* heading "Is this the right video?"; every pulledFacts row; "Not used" beside Title and Description;
     "The app reads only the video, so the concept never takes the sample's brand or claims." */ });
it("reads only when asked", () => { /* "Read this video" → onRead; "Use another video" → onAnother */ });
it("an uploaded video has no title, description or poster rows", () => { /* source: null */ });
// concept-source-note.test.tsx
it("shows where the clip is from, and the pin's own words marked Not used", () => {
  /* link to source.url; "Posted by RMS_Studiozz"; "The pin's own words" + Badge "Not used"; title; description;
     "Kept with the concept for reference. The app does not read them and no reel uses them." */ });
it("leaves out a line the pin did not have", () => { /* by: "" → no "Posted by" */ });
```

- [ ] **Step 2: Run them.** → FAIL.

- [ ] **Step 3: Implement the parts.**
  - `ConceptPinInput`: an `InputGroup` with a Lucide `Link` addon, placeholder "Paste a Pinterest pin link", and an `InputGroupButton` "Get the video". It checks with `parsePinUrl` before calling `onLink`.
  - `ConceptVideoPanel`: under the drop zone, a muted "or" and `ConceptPinInput` (new prop `onLink`); with a video, an optional `source` prop renders `ConceptSourceNote` between the video and Replace video. The drop zone's sub-line gains "The video becomes the concept's cover clip."
  - `ConceptClipCheck`: a card with the heading, "Play it on the left. This is what the app got. Nothing has been read yet.", a two-column list of `pulledFacts` (a `Badge variant="outline"` "Not used" on rows with `unused`), the sentence in the test, then `Button` "Read this video" and outline `Button` "Use another video".
  - `useClipPull`: as `useConceptDraft` does for `?job=`, with `?pull=`; `clear()` removes the parameter.
- [ ] **Step 4: Wire `ConceptEditor`.** The order on the page for a new concept: (1) no video → drop zone and pin input, no "Fill it in by hand"; (2) a file is uploaded, then `pullUpload(url)`; a link calls `pullPin(url)`; the pull's lines show in the "Drafting the concept" card under the heading "Getting the video"; (3) when `pulled` arrives: `patch({ clipUrl: pulled.clipUrl, source: pulled.source })`, the video shows on the left and `ConceptClipCheck` on the right, with "Fill it in by hand" under it; (4) Read this video → `startDraft(pulled.clipUrl, pulled.source)` and `pull.clear()`; Use another video → `patch({ clipUrl: null, source: null })`, `pull.clear()`; (5) from here the page behaves as today. A failed pull shows its sentence with the drop zone and pin input still on the page. On a saved concept, Replace video runs the same pull and check; the existing "Draft the concept again from this video?" dialog still guards unsaved work, opened by Read this video when the form is dirty. A draft that lands restores `source` from the reading's status the way it restores `clipUrl`.
- [ ] **Step 5: Extend `arrival.test.ts`** for `draftLandsAtOnce`: the form compared `sansVideo` must also ignore `source` (a pulled video sets both before the reading starts), so a new concept's first draft still lands at once. Add: `expect(draftLandsAtOnce({ form: { ...empty, clipUrl: U, source: S }, startedFrom: { ...empty, clipUrl: U, source: S }, baseline: empty, isNew: true })).toBe(true)` and the same with `startedFrom: null` after a reload.

- [ ] **Step 6: Run the task's tests, the whole templates suite and types.** `npx vitest run src/components/admin src/lib/templates src/hooks/queries` → PASS.

- [ ] **Step 7: Commit.** → `feat(templates): add a concept from a pin or an upload, checked before it is read`

---

### Task 9: Add product follows the category's ticks

**Files:**
- Modify: `src/lib/products/answers.ts`, `src/lib/products/prepare.ts`, `src/lib/products/read/clean.ts`, `src/prompts/product-read.ts`, `src/app/api/clients/[id]/products/[productId]/route.ts`, `src/lib/products/__tests__/fixtures.ts`
- Test: `src/lib/products/__tests__/answers.test.ts`, `src/lib/products/read/__tests__/clean.test.ts`, `src/prompts/__tests__/product-read.test.ts` (or where its tests live), `src/app/api/clients/[id]/products/[productId]/route.test.ts`, `src/components/template-reels/__tests__/add-product.test.tsx`

**Interfaces — Produces:**

```ts
// answers.ts
export function answerAsLine(d: ProductDetails, key: string): FixedAnswer;      // the stored line, else the stored list joined ", "
export function answerAsList(d: ProductDetails, key: string): VariableAnswer;   // the stored list, else the stored line as one value
export function detailsForFields(d, fields): { fixed: [...]; variable: [...] }; // split by field.changes, using the two above
export function detailsForCategory(details: ProductDetails, fields: readonly ScaffoldField[], stored?: ProductDetails): ProductDetails;
// prepare.ts
export function prepareProductForm(form: ProductForm, category: TemplateCategory, stored?: ProductDetails): Prepared;
```

A comment at the top of `answers.ts` says once: "fixed" is a detail with one line, "variable" is a detail with a list; the names are the stored ones from 0120 and are never shown.

- [ ] **Step 1: Write the failing tests.**

```ts
// answers.test.ts
const old = { fixed: { routine_step: { value: "Night, last", source: "you", found: "" } },
  variable: { visible_on_camera: { values: [{ value: "Rich cream", source: "pictures" }, { value: "Dewy finish", source: "you" }], removed: ["Shine"] },
              skin_type: { values: [{ value: "Dry", source: "pictures" }], removed: [] } },
  own: { name: false, productType: false } };
it("a list answer to a detail that now takes one line opens as one line, nothing lost", () => {
  expect(answerAsLine(old, "visible_on_camera")).toEqual({ value: "Rich cream, Dewy finish", source: "you", found: "" });
  const { fixed, variable } = detailsForFields(old, skinFields);
  expect(fixed.find((r) => r.field.key === "visible_on_camera")?.answer.value).toBe("Rich cream, Dewy finish");
  expect(variable.map((r) => r.field.key)).toEqual(["concern", "moment_of_use", "who"]);
});
it("keeps the source when every joined value shares it", () => {
  expect(answerAsLine({ ...old, variable: { x: { values: [{ value: "a", source: "pictures" }, { value: "b", source: "pictures" }], removed: [] } } }, "x").source).toBe("pictures");
});
it("a stored line always wins over a stored list for the same detail", () => { /* fixed.x.value "L" + variable.x → "L" */ });
it("a one-line answer to a detail that now takes a list opens as one value", () => {
  expect(answerAsList({ ...old, fixed: { who: { value: "New mothers", source: "brand_kb", found: "New mothers" } } }, "who"))
    .toEqual({ values: [{ value: "New mothers", source: "brand_kb" }], removed: [] });
});
it("does not show the two removed details", () => {
  const keys = [...detailsForFields(old, skinFields).fixed, ...detailsForFields(old, skinFields).variable].map((r) => r.field.key);
  expect(keys).not.toContain("skin_type"); expect(keys).not.toContain("routine_step");
});
it("on save, writes each answer to its detail's own group and carries removed details over from what is stored", () => {
  const saved = detailsForCategory(old, skinFields, old);
  expect(saved.fixed.visible_on_camera.value).toBe("Rich cream, Dewy finish");
  expect(saved.variable.visible_on_camera).toBeUndefined();
  expect(saved.variable.skin_type).toEqual(old.variable.skin_type);   // kept, never shown
  expect(saved.fixed.routine_step).toEqual(old.fixed.routine_step);
});
it("never takes a removed detail's answer from the browser", () => {
  const sent = { ...emptyDetails(), variable: { skin_type: { values: [{ value: "Injected", source: "you" as const }], removed: [] } } };
  expect(detailsForCategory(sent, skinFields, emptyDetails()).variable.skin_type).toBeUndefined();
});
// read/clean.test.ts
it("takes one answer for an unticked detail and several for a ticked one", () => { /* visible_on_camera sent under variable is dropped; under fixed is kept */ });
// product-read test
it("asks for one answer or several by the tick, and never for the removed details", () => {
  const u = buildDetailsUser(skin, "Night cream", "");
  expect(u).toContain("- visible_on_camera — Visible on camera (one answer)");
  expect(u).toContain("- who — Who (several)");
  expect(u).not.toContain("skin_type"); expect(u).not.toContain("routine_step");
});
// [productId]/route.test.ts
it("saving a product keeps its answers to details the category no longer asks", async () => {
  /* stored product has details = old; PATCH with a form lacking skin_type → saveClientProduct got details.variable.skin_type equal to old's */ });
// add-product.test.tsx: a Skin product shows "Visible on camera" among Details (one line), and three rows under "For the reels".
```

- [ ] **Step 2: Run them.** `npx vitest run src/lib/products src/prompts src/app/api/clients/\[id\]/products src/components/template-reels` → FAIL.

- [ ] **Step 3: Implement.** `answerAsLine`: the stored fixed answer when it has a `value` or a `found`; otherwise the stored list's values joined with ", " and cut to `LIMITS.fixed`, `source` the values' shared source or `"you"` when they differ, `found: ""`; with neither, the empty answer. `answerAsList` mirrors it (the line as one value cut to `LIMITS.value`, `source ?? "you"`). `detailsForCategory`: for each of the category's details, clean the converted answer into its own group and leave the key out of the other; then, for every key in `stored` that is not one of the category's details, copy the stored answer over unchanged. The PATCH route passes `stored.details`; the POST route passes nothing. `cleanProductRead` and `buildDetailsUser` read `f.changes` where they read `f.kind`. No component under `src/components/template-reels/` changes its words.

- [ ] **Step 4: Run them, then everything.** Same command → PASS. Then `npx vitest run` and `npx tsc --noEmit` and `npx eslint src trigger` → all clean (re-run once for the known cold-cache timeout).

- [ ] **Step 5: Commit.** → `feat(products): details follow the category's ticks; old answers are kept`

---

### Task 10: Hand over

**Files:**
- Modify: `docs/superpowers/specs/2026-12-16-template-reels-handoff.md`, `docs/superpowers/plans/MIGRATIONS-PENDING.md` (only if it lists template migrations; otherwise leave it)

- [ ] **Step 1:** In the handoff, mark row "1b" as built, list what Cyril must do in order (apply `0121` to staging before running this branch; deploy the Trigger tasks, which now include `template-clip-pull`; add Skin's first concept from a pin of his choosing), what was not tried by the builder (no real pin was fetched, no real reading was run), and the next free ADR and migration numbers.
- [ ] **Step 2:** List for Cyril the click-through this slice owes, each as one line: category page (tick, rules, note past eight, switch blocked with no concept); a pin with a video; a pin without one; an upload; Read this video; the two-places warning; Save blocked by an empty kept cell; a product saved before the change opens with Visible on camera as one line and saves.
- [ ] **Step 3: Commit.** → `docs(templates): handoff after the shot-sheet rework`
