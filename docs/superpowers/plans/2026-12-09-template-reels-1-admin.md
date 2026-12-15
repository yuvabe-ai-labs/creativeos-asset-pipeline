# Template reels, slice 1: the Templates admin — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A super-admin "Templates" section in `/admin` where the platform team edits each category's card fields (fixed or variable), its product types, and its concepts with their example clips, with Skin seeded.

**Architecture:** Two platform-wide tables (`template_categories` with its fields as an ordered jsonb array, `template_concepts` with its beats as jsonb), seeded with Skin in the same migration. Admin pages are server components that read through `src/lib/db/templates.ts`; edits go through super-admin server actions (the Plans and prices pattern); clips go browser → GCS through a sign route and a finalize route (the File node pattern, `uploadViaSignedUrl`).

**Tech Stack:** Next.js App Router (read `node_modules/next/dist/docs/` before writing route or page code), Supabase (service-role client), zod 4, vitest (node env, `renderToStaticMarkup` for components), shadcn on Base UI (`render` prop), Lucide.

**Spec:** [docs/superpowers/specs/2026-12-09-template-reels-design.md](../specs/2026-12-09-template-reels-design.md) §9 (and §4, §5 for the seed). ADR D649. Mockup: Design canvas https://claude.ai/artifact/65cg8RQ1NgTFUCjgmgQ2dM, board "Admin · Templates (Skin)".

**Slices after this one** (separate plans): 2 the product card, 3 the guided flow, 4 Make it.

## Global Constraints

- Work only in `.claude/worktrees/template-reels` (branch `feat/template-reels`, from origin/staging). Run `npm install` there first; never junction `node_modules`.
- Never run SQL or apply a migration. The user applies `0113`.
- Every control is a shadcn primitive from `src/components/ui/*` (Button, Input, Textarea, Switch, ToggleGroup, Select, Checkbox, Dialog, Progress…); never a raw `<button>`, `<input>`, `<textarea>`, `<select>`. A video preview may use `<video>` (not a control).
- Lucide icons only, `strokeWidth={1.5}`. Colours only through the CSS variables in `globals.css`; purple only for the primary action. Card titles and field labels in sentence case; `.text-eyebrow` only for a real section label.
- "Add" actions are dashed-border primary chips (`border border-dashed border-primary/40 hover:bg-primary/5`).
- API routes: `apiError` / `apiOk`, `withTryCatch` around multi-step work; super admin via `requireSuperAdmin()` (404 for everyone else).
- Server actions: `requireSuperAdmin()` first, zod parse, `{ error?: string }` result, `revalidatePath` on success (as `src/lib/actions/billing-catalog.ts`).
- File bytes never pass through a route (performance rule 8): clips are PUT straight to GCS.
- Every page read is one query per table at most, independent reads in `Promise.all` (rules 1, 5); select only the columns used.
- Copy: user-facing text says "avatar", never "presenter".

## Review Focus

1. **Renaming a field keeps its key.** Product cards (slice 2) store answers by field key; a rename that changed the key would orphan every answer. → `withFieldKeys` test in Task 2.
2. **Two fields with the same name, or a new field whose name matches a removed one.** Keys must stay unique within a category. → `fieldKeyFor` tests in Task 2.
3. **Removing a product type that a concept still suits.** A save would leave a concept pointing at a type the category no longer covers. → action test in Task 4 refuses with a sentence naming the concept.
4. **A clip upload that isn't a video, is too large, or whose finalize names another concept's path.** → route tests in Task 5.
5. **Someone who isn't a super admin calling an action or a clip route.** → tests in Tasks 4 and 5.

---

### Task 1: Migration 0113 — the two tables and the Skin seed

**Files:**
- Create: `supabase/migrations/0113_reel_templates.sql`
- Create: `src/lib/templates/migration-0113.test.ts`
- Modify: `docs/database-schema.md` (bump "up to **0113**"; add `### template_categories` and `### template_concepts` under a new "Templates" heading, platform-wide)
- Modify: `docs/auth-production-migration.md` (new section "Migration 0113 — reel templates (D649, 2026-12-09)": apply after 0112, verify queries, rollback `drop table template_concepts, template_categories`)
- Modify: `docs/superpowers/specs/2026-05-30-creativeos-staging-roadmap.md` D649 (add a **Tables.** paragraph: why two new tables and fields as jsonb — below)

**Interfaces:**
- Produces: tables `template_categories(id uuid, key text unique, name, active bool default false, product_types text[], fields jsonb array, sort int, updated_by → auth.users set null, created_at, updated_at)` and `template_concepts(id uuid, category_id → template_categories cascade, name, idea, clip_url text null, product_types text[], on_screen check person/hands/none, length_seconds int check 5–60, beats jsonb array, active bool default true, sort int, updated_by, created_at, updated_at, unique (category_id, name))`; indexes `template_categories (sort)`, `template_concepts (category_id, sort)`. RLS on, no policies.

D649 **Tables.** text to add: "A category is a new platform-wide entity with its own lifecycle (on, off), like `ai_models`, so it is a table with no `org_id`. Its fields are an ordered list edited and saved together with no lifecycle of their own, so they are one jsonb array on the category; each has a stable `key` that product cards store answers under. Concepts are rows of their own: each is turned on and off, gets a clip, and is edited on its own."

- [ ] **Step 0: Install dependencies in the worktree**

Run: `npm install` (in the worktree). Expected: completes; `npx vitest run src/lib/db/schema-map.test.ts` passes before any change.

- [ ] **Step 1: Write the failing migration test**

```ts
// src/lib/templates/migration-0113.test.ts
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0113_reel_templates.sql"), "utf8");
describe("migration 0113", () => {
  it("adds the two platform-wide tables, re-runnable, service role only", () => {
    expect(SQL).toContain("create table if not exists template_categories");
    expect(SQL).toContain("create table if not exists template_concepts");
    expect(SQL).toContain("references template_categories(id) on delete cascade");
    expect(SQL).toContain("alter table template_categories enable row level security;");
    expect(SQL).toContain("alter table template_concepts enable row level security;");
    expect(SQL).not.toMatch(/create policy/i);
    expect(SQL).toContain("check (on_screen in ('person', 'hands', 'none'))");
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
  });
});
```

- [ ] **Step 2: Run it** — `npx vitest run src/lib/templates/migration-0113.test.ts` → FAIL (file not found).

- [ ] **Step 3: Write `0113_reel_templates.sql`**

Tables and indexes as in Interfaces; `fields` and `beats` `jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array')`; `key` checked `~ '^[a-z][a-z0-9_]{0,39}$'`. Seed exactly this (insert Skin with `active = false`, `sort = 0`; concepts via `insert … select id from template_categories where key = 'skin'`):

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

Skin concepts (name · idea · on_screen · length · product_types (empty = all) · beats as `label: shot`):
- Night routine · The last step before bed, at the mirror. · person · 20 · Night cream, Face cream, Moisturiser, Serum · HOOK: close-up, the avatar at the mirror with the product · INTRO: close crop of the concern on skin · STORY: product hero on the vanity · STEP: fingertip scoop, macro · BODY: hand blends it in · PAYOFF: face close-up, calm finish · OUTRO: product and logo lockup
- Texture close-up · Macro on the cream, the scoop, the blend. · hands · 20 · (all) · HOOK: macro, the lid opens · STEP: scoop on a fingertip · BODY: extreme macro of the texture · STEP: blend on the back of the hand · PAYOFF: skin finish, close · OUTRO: product and logo lockup
- Mirror talk · To camera: the concern, the product, the feel. · person · 25 · (all) · HOOK: avatar to camera, the concern · INTRO: close-up of the concern · STORY: product held to camera · STEP: applies while talking · PAYOFF: to camera, how it feels · OUTRO: product, logo and where to buy
- Ingredient spotlight · The key ingredient named and shown. · hands · 20 · (all) · HOOK: ingredient name over a macro · INTRO: the ingredient shown · STORY: product hero · STEP: texture macro · BODY: hand applies · OUTRO: product and logo lockup
- Morning routine · Getting ready, the step, out the door. · person · 20 · Sunscreen, Moisturiser, Face wash, Serum · HOOK: getting ready at the mirror · STEP: applies · BODY: the finish in daylight · PAYOFF: heading out the door · OUTRO: product and logo lockup
- Product hero, no voice · Clean macro shots and a logo lockup. · hands · 15 · (all) · HOOK: macro of the pack · INTRO: a dollop on the back of a hand · STORY: product centred, clean negative space · STEP: hand blends it · BODY: extreme macro of the surface · PAYOFF: moisturised skin, close · OUTRO: logo lockup

Each field in the jsonb as `{"key": …, "name": …, "hint": …, "kind": …}` (spacing as in the test); each beat as `{"label": …, "shot": …}`. End with `notify pgrst, 'reload schema';`.

- [ ] **Step 4: Update the three docs** as listed in Files.

- [ ] **Step 5: Run** `npx vitest run src/lib/templates/migration-0113.test.ts src/lib/db/schema-map.test.ts` → PASS.

- [ ] **Step 6: Commit** — `feat(templates): migration 0113 — template categories and concepts, Skin seeded (D649)`

---

### Task 2: Template types, form schemas and field helpers

**Files:**
- Create: `src/lib/templates/schema.ts`, `src/lib/templates/fields.ts`, `src/lib/templates/rows.ts`, `src/lib/templates/constants.ts`
- Test: `src/lib/templates/__tests__/fields.test.ts`, `src/lib/templates/__tests__/schema.test.ts`, `src/lib/templates/__tests__/rows.test.ts`

**Interfaces:**
- Produces (`schema.ts`):
  - `FIELD_KINDS = ["fixed", "variable"] as const`, `type FieldKind`; `ON_SCREEN = ["person", "hands", "none"] as const`, `type OnScreen`
  - `type ScaffoldField = { key: string; name: string; hint: string; kind: FieldKind }`
  - `type ConceptBeat = { label: string; shot: string }`
  - `type TemplateCategory = { id: string; key: string; name: string; active: boolean; productTypes: string[]; fields: ScaffoldField[]; sort: number }`
  - `type TemplateConcept = { id: string; categoryId: string; name: string; idea: string; clipUrl: string | null; productTypes: string[]; onScreen: OnScreen; lengthSeconds: number; beats: ConceptBeat[]; active: boolean; sort: number }`
  - `CategoryFormSchema` → `type CategoryForm = { id: string; name: string; active: boolean; productTypes: string[]; fields: Array<{ key?: string; name: string; hint: string; kind: FieldKind }> }`
  - `ConceptFormSchema` → `type ConceptForm = { id: string | null; categoryId: string; name: string; idea: string; productTypes: string[]; onScreen: OnScreen; lengthSeconds: number; beats: ConceptBeat[]; active: boolean }`
  - `NewCategorySchema` → `{ name: string }`
- Produces (`fields.ts`): `fieldKeyFor(name: string, taken: readonly string[]): string`; `withFieldKeys(fields: CategoryForm["fields"]): ScaffoldField[]`; `moveItem<T>(list: readonly T[], from: number, to: number): T[]`; `typesStillInUse(removed: readonly string[], concepts: ReadonlyArray<Pick<TemplateConcept, "name" | "productTypes">>): string | null` (a sentence or null)
- Produces (`rows.ts`): `CATEGORY_COLUMNS`, `CONCEPT_COLUMNS` (select strings); `toCategory(row): TemplateCategory`; `toConcept(row): TemplateConcept`
- Produces (`constants.ts`): `TEMPLATES_PAGE = "/admin/templates"`, `TEMPLATE_CLIP_EXTENSIONS = ["mp4", "mov", "webm"] as const`, `TEMPLATE_CLIP_MAX_SIZE = 100 * 1024 * 1024`, `TEMPLATE_CLIP_MAX_LABEL = "100 MB"`

- [ ] **Step 1: Write the failing tests**

```ts
// fields.test.ts
it("makes a key from the name, unique among the taken ones", () => {
  expect(fieldKeyFor("Can't claim", [])).toBe("cant_claim");
  expect(fieldKeyFor("Visible on camera", [])).toBe("visible_on_camera");
  expect(fieldKeyFor("Concern", ["concern"])).toBe("concern_2");
  expect(fieldKeyFor("Concern", ["concern", "concern_2"])).toBe("concern_3");
  expect(fieldKeyFor("—", [])).toBe("field");
});
it("keeps an existing field's key when it is renamed, and keys new ones without clashing", () => {
  const out = withFieldKeys([
    { key: "concern", name: "Skin concern", hint: "", kind: "variable" },
    { name: "Concern", hint: "", kind: "variable" },
  ]);
  expect(out.map((f) => f.key)).toEqual(["concern", "concern_2"]);
});
it("moves an item and leaves the list alone when the move is out of range", () => {
  expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
});
it("names the concept that still suits a removed type", () => {
  expect(typesStillInUse(["Serum"], [{ name: "Night routine", productTypes: ["Night cream", "Serum"] }]))
    .toBe("Night routine still suits Serum. Take Serum off the concept first.");
  expect(typesStillInUse(["Toner"], [{ name: "Night routine", productTypes: ["Serum"] }, { name: "Mirror talk", productTypes: [] }])).toBeNull();
});
// schema.test.ts
it("refuses a category with no fields or two fields of the same name", () => {
  const base = { id: crypto.randomUUID(), name: "Skin", active: false, productTypes: [] };
  expect(CategoryFormSchema.safeParse({ ...base, fields: [] }).error?.issues[0].message).toBe("A category needs at least one field.");
  const twice = { ...base, fields: [{ name: "Concern", hint: "", kind: "fixed" }, { name: "concern", hint: "", kind: "variable" }] };
  expect(CategoryFormSchema.safeParse(twice).error?.issues[0].message).toBe("Two fields are called Concern. Give each its own name.");
});
it("refuses a concept with no beats or a length outside 5–60 s", () => {
  const c = { id: null, categoryId: crypto.randomUUID(), name: "Night routine", idea: "Bedtime.", productTypes: [], onScreen: "person", lengthSeconds: 20, beats: [{ label: "HOOK", shot: "Close-up" }], active: true };
  expect(ConceptFormSchema.safeParse(c).success).toBe(true);
  expect(ConceptFormSchema.safeParse({ ...c, beats: [] }).error?.issues[0].message).toBe("Add at least one beat.");
  expect(ConceptFormSchema.safeParse({ ...c, lengthSeconds: 90 }).error?.issues[0].message).toBe("A concept runs 5 to 60 seconds.");
});
// rows.test.ts
it("maps a database row to a category and treats a non-array fields value as no fields", () => {
  expect(toCategory({ id: "c1", key: "skin", name: "Skin", active: false, product_types: ["Serum"], fields: [{ key: "concern", name: "Concern", hint: "h", kind: "variable" }], sort: 0 }))
    .toEqual({ id: "c1", key: "skin", name: "Skin", active: false, productTypes: ["Serum"], fields: [{ key: "concern", name: "Concern", hint: "h", kind: "variable" }], sort: 0 });
  expect(toCategory({ id: "c1", key: "skin", name: "Skin", active: true, product_types: null, fields: null, sort: 0 }).fields).toEqual([]);
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/templates` → FAIL (modules missing).

- [ ] **Step 3: Implement** the four files. Limits in the schemas: category name 1–60, product type 1–40 (max 40 types), field name 1–40, hint 0–160, max 30 fields; concept name 1–60, idea 1–200, beat label 1–20, shot 1–200, 1–12 beats. Messages exactly as the tests. `fieldKeyFor`: lower-case, apostrophes dropped, every other run of non `[a-z0-9]` → `_`, trimmed of `_`, must start with a letter (else `field`), cut to 40; suffix `_2`, `_3`… while taken. `withFieldKeys` keeps each given key, then keys the new ones against all keys so far.

- [ ] **Step 4: Run** `npx vitest run src/lib/templates` → PASS.

- [ ] **Step 5: Commit** — `feat(templates): template types, form schemas and field keys`

---

### Task 3: Database access for templates

**Files:**
- Create: `src/lib/db/templates.ts` (`import "server-only"`, `createServerSupabase`)
- Test: `src/lib/db/templates.test.ts`

**Interfaces:**
- Consumes: `toCategory`, `toConcept`, `CATEGORY_COLUMNS`, `CONCEPT_COLUMNS`, `fieldKeyFor`, `withFieldKeys` (Task 2)
- Produces:
  - `listTemplateCategories(): Promise<Array<TemplateCategory & { conceptCount: number; clipCount: number }>>` — one query with embedded `template_concepts(id, clip_url)`, ordered by `sort`, then `name`
  - `getTemplateCategory(id: string): Promise<{ category: TemplateCategory; concepts: TemplateConcept[] } | null>` — one query, concepts embedded and sorted by `sort`, then `name`
  - `addTemplateCategory(name: string, userId: string): Promise<string>` — key from `fieldKeyFor(name, existing keys)`, `active: false`, one starter field `{ key: "what_it_is", name: "What it is", hint: "One line: the product", kind: "fixed" }`; returns the id
  - `saveTemplateCategory(form: CategoryForm, userId: string): Promise<void>` — writes name, active, product_types, `withFieldKeys(form.fields)`, `updated_by`, `updated_at`
  - `saveTemplateConcept(form: ConceptForm, userId: string): Promise<string>` — insert when `id` is null (sort = current max + 1), else update; returns the id
  - `setTemplateConceptClip(conceptId: string, clipUrl: string | null, userId: string): Promise<void>`
  - `getTemplateConceptCategoryId(conceptId: string): Promise<string | null>`

- [ ] **Step 1: Write the failing test** — mock `@/lib/supabase/server` with a chainable stub (as other `src/lib/db/*.test.ts` files do); assert: `getTemplateCategory("missing")` returns `null` when the row is absent; `saveTemplateCategory` sends `fields` with keys from `withFieldKeys` and `updated_by: "admin-1"`; `saveTemplateConcept({ id: null, … })` inserts with `sort` one above the highest existing; a Supabase error is thrown, never swallowed.
- [ ] **Step 2: Run** `npx vitest run src/lib/db/templates.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Select only the listed columns.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): read and write template categories and concepts`

---

### Task 4: Super-admin actions

**Files:**
- Create: `src/lib/actions/templates.ts` (`"use server"`)
- Test: `src/lib/actions/templates.test.ts` (mock style of `src/lib/actions/billing-catalog.test.ts`)

**Interfaces:**
- Consumes: Task 2 schemas, `typesStillInUse`; Task 3 functions; `TEMPLATES_PAGE`
- Produces: `type TemplateActionResult = { error?: string; id?: string }`;
  `addTemplateCategoryAction(input: { name: string }): Promise<TemplateActionResult>`;
  `saveTemplateCategoryAction(form: CategoryForm): Promise<TemplateActionResult>`;
  `saveTemplateConceptAction(form: ConceptForm): Promise<TemplateActionResult>`.
  Each revalidates `TEMPLATES_PAGE` and `${TEMPLATES_PAGE}/${categoryId}` on success; a thrown write returns `{ error: "Could not save the change. Try again." }` and logs.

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
  m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream", "Serum"] }, concepts: [{ name: "Night routine", productTypes: ["Serum"] }] });
  await expect(saveTemplateCategoryAction({ ...category, productTypes: ["Night cream"] }))
    .resolves.toEqual({ error: "Night routine still suits Serum. Take Serum off the concept first." });
  expect(m.saveTemplateCategory).not.toHaveBeenCalled();
});
it("refuses a concept that suits a type its category doesn't cover", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: { ...cat, productTypes: ["Night cream"] }, concepts: [] });
  await expect(saveTemplateConceptAction({ ...concept, productTypes: ["Shampoo"] }))
    .resolves.toEqual({ error: "Skin doesn't cover Shampoo. Add it to the category's product types first." });
});
it("saves a concept, returns its id and refreshes both pages", async () => {
  m.getTemplateCategory.mockResolvedValue({ category: cat, concepts: [] });
  m.saveTemplateConcept.mockResolvedValue("k1");
  await expect(saveTemplateConceptAction(concept)).resolves.toEqual({ id: "k1" });
  expect(m.revalidatePath).toHaveBeenCalledWith("/admin/templates");
  expect(m.revalidatePath).toHaveBeenCalledWith(`/admin/templates/${cat.id}`);
});
it("returns the first form error without writing", async () => {
  await expect(saveTemplateConceptAction({ ...concept, beats: [] })).resolves.toEqual({ error: "Add at least one beat." });
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/actions/templates.test.ts` → FAIL.
- [ ] **Step 3: Implement.** A category id that doesn't exist returns `{ error: "That category no longer exists." }`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): super-admin actions for categories and concepts`

---

### Task 5: Concept clip upload — storage path, sign and finalize routes

**Files:**
- Modify: `src/lib/storage/paths.ts` (add `templateClipPrefix(conceptId: string): string` → `templates/concepts/${conceptId}/`, and `pathForTemplateClip(args: { conceptId: string; ext: string; now?: Date }): string` → prefix + `${timestampSuffix(now)}.${ext}`); test in `src/lib/storage/paths.test.ts`
- Modify: `src/lib/storage/index.ts` (add `signTemplateClip(args: { conceptId: string; ext: string; contentType: string }): Promise<SignedUploadResult>` using `_sign`)
- Create: `src/app/api/admin/templates/concepts/[id]/clip/sign/route.ts` (POST) + `route.test.ts`
- Create: `src/app/api/admin/templates/concepts/[id]/clip/route.ts` (POST = finalize, DELETE = remove the clip) + `route.test.ts`

**Interfaces:**
- Consumes: `requireSuperAdmin`, `getTemplateConceptCategoryId`, `setTemplateConceptClip` (Task 3), `TEMPLATE_CLIP_*` (Task 2), `publicUrlFor` (`src/lib/storage/gcs.ts`), `validateFileSize`, `apiError`, `apiOk`, `withTryCatch`
- Produces: sign `POST { filename, contentType, size }` → `{ signedUrl, path, url }`; finalize `POST { path }` → `{ clipUrl }` (URL built on the server from `path`, never taken from the body); `DELETE` → `{ clipUrl: null }`. Both revalidate the category page. The browser calls them through `uploadViaSignedUrl` (Task 7).

- [ ] **Step 1: Write the failing tests**

```ts
// sign route
it("is 404 for anyone but a super admin", …)               // requireSuperAdmin mocked to call notFound → expect a 404 / thrown NEXT_NOT_FOUND, sign never called
it("refuses a file that isn't mp4, mov or webm", async () => {
  const res = await POST(req({ filename: "clip.gif", contentType: "image/gif", size: 10 }), ctx(K));
  expect(res.status).toBe(400);
  expect((await res.json()).error).toBe("Upload a video: mp4, mov or webm.");
});
it("refuses a clip over 100 MB", …)                         // status 400
it("is 404 for a concept that doesn't exist", …)            // getTemplateConceptCategoryId → null
it("signs a PUT under the concept's own folder", async () => {
  const res = await POST(req({ filename: "Night Routine.MP4", contentType: "video/mp4", size: 5_000_000 }), ctx(K));
  expect(m.signTemplateClip).toHaveBeenCalledWith({ conceptId: K, ext: "mp4", contentType: "video/mp4" });
  expect(res.status).toBe(200);
});
// finalize route
it("refuses a path outside this concept's folder", async () => {
  const res = await POST(req({ path: `templates/concepts/${OTHER}/x.mp4` }), ctx(K));
  expect(res.status).toBe(400);
  expect(m.setTemplateConceptClip).not.toHaveBeenCalled();
});
it("saves the public URL it builds from the path", async () => {
  const path = `templates/concepts/${K}/2026-12-09T10-00-00-000Z.mp4`;
  const res = await POST(req({ path }), ctx(K));
  expect(m.setTemplateConceptClip).toHaveBeenCalledWith(K, `https://storage.example/${path}`, "admin-1");
  expect(await res.json()).toEqual({ clipUrl: `https://storage.example/${path}` });
});
it("removes the clip on DELETE", …)                         // setTemplateConceptClip(K, null, "admin-1")
```

- [ ] **Step 2: Run** `npx vitest run src/lib/storage/paths.test.ts src/app/api/admin/templates` → FAIL.
- [ ] **Step 3: Implement.** Validate the `[id]` param as a uuid (400 otherwise). The old object is left in storage on replace or remove (my call: clips are few and small; cleanup can come later).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(templates): upload a concept's example clip straight to storage`

---

### Task 6: The Templates list page and its nav tab

**Files:**
- Modify: `src/components/admin/admin-section-nav.tsx` (add `{ label: "Templates", href: "/admin/templates", active: (p) => p.startsWith("/admin/templates") }` after Payments)
- Create: `src/lib/admin/templates-page.ts` + `src/lib/admin/__tests__/templates-page.test.ts`
- Create: `src/app/admin/templates/page.tsx`, `src/app/admin/templates/loading.tsx`
- Create: `src/components/admin/templates/templates-list.tsx`, `src/components/admin/templates/add-category-dialog.tsx`
- Test: `src/components/admin/__tests__/templates-list.test.tsx`

**Interfaces:**
- Consumes: `listTemplateCategories` (Task 3), `addTemplateCategoryAction` (Task 4), `adminPageClass` (`src/components/admin/admin-page.ts`)
- Produces (`templates-page.ts`): `categorySummary(c: { fields: ScaffoldField[]; conceptCount: number; clipCount: number }): string` → e.g. `"11 fields · 6 fixed, 5 variable · 6 concepts · 4 with a clip"`; `conceptClipLabel(c: Pick<TemplateConcept, "clipUrl">): "Clip" | "No clip yet"`

- [ ] **Step 1: Write the failing tests**

```ts
expect(categorySummary({ fields: skinFields, conceptCount: 6, clipCount: 4 })).toBe("11 fields · 6 fixed, 5 variable · 6 concepts · 4 with a clip");
expect(categorySummary({ fields: [oneFixed], conceptCount: 1, clipCount: 0 })).toBe("1 field · 1 fixed, 0 variable · 1 concept · none with a clip");
// templates-list.test.tsx
const html = renderToStaticMarkup(<TemplatesList categories={[{ ...skin, conceptCount: 6, clipCount: 4 }]} />);
expect(html).toContain("Skin");
expect(html).toContain("Off");                       // the badge for active: false
expect(html).toContain('href="/admin/templates/');   // the card links to the category
expect(html).toContain("Add a category");
```

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Page: `requireSuperAdmin()`, `listTemplateCategories()`, title "Templates", one line under it: "What each category's product card asks, and the concepts it offers." Cards in the admin style (white, `shadow-card`), each with name, On/Off badge, `categorySummary`. "Add a category" is a dashed primary chip opening a Dialog with one name Input; on success `router.push` to the new category.
- [ ] **Step 4: Run** `npx vitest run src/lib/admin/__tests__/templates-page.test.ts src/components/admin/__tests__/templates-list.test.tsx` → PASS.
- [ ] **Step 5: Commit** — `feat(templates): Admin › Templates list and nav tab`

---

### Task 7: A category's page — product types, card fields, concepts, clips

**Files:**
- Create: `src/app/admin/templates/[id]/page.tsx` (`notFound()` when `getTemplateCategory` returns null), `src/app/admin/templates/[id]/loading.tsx`
- Create in `src/components/admin/templates/`: `category-editor.tsx` (client: header with name Input, on/off Switch, Save Button; holds the form state), `product-types-input.tsx`, `scaffold-fields-editor.tsx`, `concepts-section.tsx`, `concept-card.tsx`, `concept-dialog.tsx`, `concept-beats-editor.tsx`, `concept-clip-upload.tsx`
- Test: `src/components/admin/__tests__/scaffold-fields-editor.test.tsx`, `src/components/admin/__tests__/concept-card.test.tsx`

**Interfaces:**
- Consumes: Task 2 types and `moveItem`; Task 4 actions; Task 5 routes via `uploadViaSignedUrl(file, { signEndpoint: \`/api/admin/templates/concepts/${id}/clip/sign\`, finalizeEndpoint: \`/api/admin/templates/concepts/${id}/clip\`, onProgress })` from `src/lib/uploads/client.ts`; `conceptClipLabel` (Task 6)
- Produces:
  - `ScaffoldFieldsEditor({ fields, onChange }: { fields: CategoryForm["fields"]; onChange: (next: CategoryForm["fields"]) => void })`
  - `ConceptCard({ concept, onEdit }: { concept: TemplateConcept; onEdit: () => void })`
  - `ConceptDialog({ categoryId, categoryTypes, concept, open, onOpenChange })` — `concept` null adds one
  - `ConceptClipUpload({ conceptId, clipUrl })`

Layout as the mockup board "Admin · Templates (Skin)": product types card; "Card fields" card with one row per field (name Input, hint Input, Fixed/Variable ToggleGroup, move up/down and remove as ghost icon Buttons with `aria-label`), a field count line, "Add a field" dashed chip; "Concepts" grid of `ConceptCard`s plus an "Add a concept" dashed tile. One Save for the category (name, on/off, types, fields); each concept saves from its own dialog. A failed save shows its error with `toast.error`; success `toast.success("Saved")`. Leaving with unsaved field edits is allowed (minimal admin; my call).

`ConceptDialog` fields: name Input, idea Textarea, who's on screen Select (Person / Hands only / Nobody), length Input (seconds), product types as Checkboxes over the category's types (none ticked = all), beats editor (rows of label Input + shot Input, add/remove, at most 12), on/off Switch, and — for a saved concept — `ConceptClipUpload`. The clip shows in a `<video controls muted>` preview; Replace and Remove Buttons; a Progress bar while uploading.

- [ ] **Step 1: Write the failing tests**

```ts
// scaffold-fields-editor.test.tsx
const html = renderToStaticMarkup(<ScaffoldFieldsEditor fields={[{ key: "concern", name: "Concern", hint: "Each skin concern it answers", kind: "variable" }]} onChange={() => {}} />);
expect(html).toContain('value="Concern"');
expect(html).toContain("Variable");
expect(html).toContain('aria-label="Move Concern up"');
expect(html).toContain('aria-label="Remove Concern"');
expect(html).toContain("Add a field");
expect(html).not.toMatch(/<button(?![^>]*data-slot)/);   // only shadcn Buttons (they carry data-slot)
// concept-card.test.tsx
expect(renderToStaticMarkup(<ConceptCard concept={{ ...nightRoutine, clipUrl: null }} onEdit={() => {}} />)).toContain("No clip yet");
expect(renderToStaticMarkup(<ConceptCard concept={nightRoutine} onEdit={() => {}} />)).toContain("20 s · person · 7 beats");
```

(Check how `src/components/ui/button.tsx` marks its element before relying on `data-slot`; use whatever attribute it renders.)

- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** the page and components. Keep each file under ~200 lines, one component per file, named exports (docs/component-structure.md).
- [ ] **Step 4: Run** the two tests → PASS.
- [ ] **Step 5: Commit** — `feat(templates): edit a category's fields and concepts, upload concept clips`

---

### Task 8: Verify the slice

- [ ] **Step 1:** `npx tsc --noEmit` → no errors.
- [ ] **Step 2:** `npm run lint` → no new errors in the files this plan touched.
- [ ] **Step 3:** `npx vitest run src/lib/templates src/lib/db/templates.test.ts src/lib/actions/templates.test.ts src/lib/storage src/app/api/admin/templates src/lib/admin src/components/admin src/lib/db/schema-map.test.ts` → all pass. (A 5 s timeout on a cold first run is the known flake; re-run before investigating.)
- [ ] **Step 4:** Tell the user migration 0113 is ready to apply (they apply it). Once applied, run the app (`/run` or `npm run dev`), sign in as a super admin, and check: the Templates tab; Skin listed Off with "11 fields · 6 fixed, 5 variable · 6 concepts · none with a clip"; switch a field to Variable and Save; add a concept; upload an mp4 and see it play; a non-super-admin gets a 404 on `/admin/templates`.
- [ ] **Step 5: Commit** any fixes — `fix(templates): …`
