# Template reels, slice 2: Add product — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A team member presses From a template on a brand's Scripts page, uploads a product's pictures, presses Fill in details, checks what the app found, and saves the product to the brand's products, where it can be chosen and edited again.

**Architecture:** One new tenant table, `client_products`, holding a product's name, category, product type, pictures (jsonb list) and details (jsonb, each answer with its source and what the app first found). Pictures go browser → storage through a sign and a finalize route. Fill in details is a `background_jobs` row plus a Trigger.dev task that makes two Gemini calls on the pictures and the brand KB text (choose the category and name; fill that category's fields); the page polls the job with TanStack Query, with the job id in the address, exactly as slice 1's concept page does. Nothing is a product until Add product posts the form.

**Tech Stack:** Next.js App Router (read `node_modules/next/dist/docs/` before writing route or page code), Supabase (service-role client), Trigger.dev (`trigger/`), Gemini through `generateStructured` (`src/lib/image-analysis/gemini.ts`), `sharp`, zod 4, TanStack Query v5, vitest, shadcn on Base UI, Lucide.

**Spec:** [docs/superpowers/specs/2026-12-17-template-reels-add-product-design.md](../specs/2026-12-17-template-reels-add-product-design.md), part of [2026-12-09-template-reels-design.md](../specs/2026-12-09-template-reels-design.md) §4. Screens: boards 1a, 1b, 1c of https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX. Slice 1's plan, the model for this one: [2026-12-09-template-reels-1-admin.md](2026-12-09-template-reels-1-admin.md).

## Global Constraints

- Work only in `.claude/worktrees/template-reels` (branch `feat/template-reels`). Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"`.
- Never run SQL or apply a migration; Cyril applies `0120`. Run `git fetch origin staging` and check `supabase/migrations` there first: if `0120` is taken, use the next free number everywhere in this plan.
- Never `git commit -a` and never `git add .`: `.env.example` is modified and must stay uncommitted. Add files by path. Never copy from `spikes/`. Do not push.
- Load the `database-schema` skill before Task 1 and the `trigger-authoring-chat-agent` skill before Task 5.
- Every control is a shadcn primitive from `src/components/ui/*`; anything inside a field uses `InputGroup`. Lucide icons, `strokeWidth={1.5}`. Colours only through the CSS variables. "Add" actions are dashed-border primary chips.
- Routes live under `src/app/api/clients/[id]/products/` and every handler goes through `withClient` (`view` to read, `edit` to write, `generate` to start a reading), with `apiError` / `apiOk`. A `productId` or `jobId` from the address is always checked against the client.
- Browser reads and writes go service → query hook → component. Polling uses `refetchInterval`.
- File bytes never pass through a route.
- Inside `trigger/*.ts`, import `@/lib/*` only with `await import(...)`.
- Words on screen: product, details, Fill in details, Add product, "For the reels". Never card, scaffold, fixed, variable. "Avatar", never "presenter".
- The app never invents a detail: an empty answer is Not found.

**Calls made in this plan (flagged for Cyril):**
- **One new table, `client_products`.** Pictures and details are jsonb on the row, not tables of their own: they are loaded, ordered and saved together with the product, as a category's fields are (D649).
- **The reading is two model calls**, not one: the category has to be known before its fields can be asked for. Both use `gemini-3.8-flash`, one constant (`PRODUCT_READ_MODEL`).
- **Cost is recorded against the brand, and nothing is gated on credits.** The app's other readings (image analysis) record their provider cost and are not charged in credits or refused when credits run out; this does the same, and its cost shows under the existing `image_analysis` type. The spec's "the brand is out of credits" case therefore has nothing to do in this slice.
- **Limits:** 1 to 12 pictures, each up to 10 MB, jpg, jpeg, png or webp. Name up to 80 characters; a detail up to 300; a "for the reels" value up to 80, up to 12 per row.
- **Product type is one control.** Skin's field list contains a field with the key `product_type`. The form shows it as a pick-list bound to the product's own product type, and the model is not asked for it as a detail. This pick-list is the spec's Change control.
- **Pages:** `/clients/[slug]/scripts/template` (a new product; `?job=` carries the reading) and `/clients/[slug]/scripts/template/products/[productId]` (a saved one).
- **From a template is hidden**, not disabled, while New script is locked or no category is switched on. When no category is on and the address is opened directly, the page says so.
- A reading for a saved product never writes to the product; its result lands in the form and waits for Save changes.

## Review Focus

1. **Fill in details again after the person edited.** Their answers, added values and removed values must survive. → `mergeReading` tests (Task 2).
2. **A category field is added or removed after a product was saved.** The product must open, show the new field as Not found and not show the removed one. → `detailsForFields` test (Task 2).
3. **A `jobId`, `productId` or picture address from another brand.** → route tests (Tasks 4, 6).
4. **The model returns a category that is off, a product type not in the list, a field key the category doesn't have, or an empty value.** → `cleanProductRead` tests (Task 3).
5. **The reading dies without reporting, or the product isn't a supported kind.** The page must say which, keep the pictures, and offer Try again only for the first. → `runProductRead` and `readingLines` tests (Tasks 5, 7).
6. **Two products with the same name in one brand, in different capitals.** → Task 6.
7. **An old `?job=` address opened on top of answers the person typed.** → `readingLandsAtOnce` test (Task 7).

---

### Task 1: Migration 0120 — the brand's products

**Files:**
- Create: `supabase/migrations/0120_client_products.sql`, `src/lib/products/migration-0120.test.ts`
- Modify: `docs/database-schema.md` (bump to **0120**; add `### client_products`), `docs/auth-production-migration.md` (section "Migration 0120 — the brand's products (D660)": apply after 0119, verify queries, rollback `drop table client_products`), `docs/superpowers/specs/2026-12-16-template-reels-database-schema.md` (a "Slice 2" section: the table, the two jsonb shapes, why they are not tables), roadmap §7 (D660, D661 below)

**Interfaces — Produces:**
- `client_products(id uuid pk default gen_random_uuid(), org_id uuid not null, client_id uuid not null, category_id uuid not null → template_categories(id) on delete restrict, name text not null, product_type text not null, pictures jsonb not null default '[]' check array, details jsonb not null default '{}' check object, created_by → auth.users on delete set null, updated_by → auth.users on delete set null, created_at, updated_at, foreign key (client_id, org_id) references clients (id, org_id) on delete cascade)`
- `create unique index if not exists client_products_client_name_idx on client_products (client_id, lower(name))`; `create index if not exists client_products_category_idx on client_products (category_id)`. RLS on, no policies.
- jsonb shapes: `pictures` is `[{ "url": string }]` in display order. `details` is `{ "fixed": { [fieldKey]: { "value", "source", "found" } }, "variable": { [fieldKey]: { "values": [{ "value", "source" }], "removed": [string] } }, "own": { "name": bool, "productType": bool } }`, where `source` is `"pictures" | "brand_kb" | "you" | null`.

**ADRs to append (Decision / Why / Rejected / Refines / Originated):**
- **D660 — A brand's products are a table of their own, `client_products`.** Why: a product is a new entity with its own lifecycle, reused by every reel; the brand kit's Products section is loose pictures and a script's products live in that script (D446), and neither holds details. Its pictures and details are jsonb on the row because they are loaded and saved whole. Rejected: columns on `brand_kit`; a picture table and an answer table; reusing a script's products. Refines D645.
- **D661 — Fill in details reads the uploaded pictures and the brand KB in the background; a person's answer is never overwritten; the category is never editable.** Record with it: upload only (the product page link is a placeholder), no website search, each answer keeps its source and what the app first found, the product type can be changed and the category can't. Rejected: pictures pulled from a link (put off), a request the page waits on, an editable category. Refines D645.

- [ ] **Step 1: Write the failing test**

```ts
// src/lib/products/migration-0120.test.ts
const SQL = readFileSync(join(process.cwd(), "supabase/migrations/0120_client_products.sql"), "utf8");
it("adds the brand's products, re-runnable, tenant-safe and service role only", () => {
  expect(SQL).toContain("create table if not exists client_products");
  expect(SQL).toContain("foreign key (client_id, org_id) references clients (id, org_id) on delete cascade");
  expect(SQL).toContain("references template_categories(id) on delete restrict");
  expect(SQL).toContain("create unique index if not exists client_products_client_name_idx on client_products (client_id, lower(name))");
  expect(SQL).toContain("create index if not exists client_products_category_idx on client_products (category_id)");
  expect(SQL).toContain("check (jsonb_typeof(pictures) = 'array')");
  expect(SQL).toContain("check (jsonb_typeof(details) = 'object')");
  expect(SQL).toContain("alter table client_products enable row level security;");
  expect(SQL).not.toMatch(/create policy/i);
  expect(SQL.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/products/migration-0120.test.ts` → FAIL (file not found).
- [ ] **Step 3: Write the migration**, header comment in the style of `0119_reel_templates.sql`.
- [ ] **Step 4:** Update the four docs listed in Files.
- [ ] **Step 5: Run** `npx vitest run src/lib/products/migration-0120.test.ts src/lib/db/schema-map.test.ts` → PASS.
- [ ] **Step 6: Commit** — `feat(products): migration 0120 — the brand's products (D660)`

---

### Task 2: Product types, form schema and the rules for answers

**Files:**
- Create: `src/lib/products/schema.ts`, `constants.ts`, `answers.ts`
- Test: `src/lib/products/__tests__/answers.test.ts`, `schema.test.ts`

**Interfaces — Produces:**
- `constants.ts`: `PRODUCT_PICTURE_EXTENSIONS = ["jpg","jpeg","png","webp"] as const`; `PRODUCT_PICTURE_MAX_SIZE = 10 * 1024 * 1024`; `PRODUCT_PICTURE_MAX_LABEL = "10 MB"`; `PRODUCT_PICTURES_MAX = 12`; `PRODUCT_READ_MODEL = "gemini-3.8-flash"`; `PRODUCT_READ_JOB_KIND = "product-read"`; `PRODUCT_TYPE_FIELD_KEY = "product_type"`; `READ_STEPS = [{ now: "Looking at the pictures…", done: "Looked at the pictures" }, { now: "Reading the brand KB…", done: "Read the brand KB" }, { now: "Working out the category…", done: "Worked out the category" }, { now: "Filling in the details…", done: "Filled in the details" }] as const`; `READ_FAILED = "Couldn't fill in the details. Your pictures are still here. Try again."`; `templatePath(slug: string, productId?: string): string`
- `schema.ts`:
  - `type AnswerSource = "pictures" | "brand_kb" | "you"`
  - `type FixedAnswer = { value: string; source: AnswerSource | null; found: string }`
  - `type VariableAnswer = { values: Array<{ value: string; source: AnswerSource }>; removed: string[] }`
  - `type ProductDetails = { fixed: Record<string, FixedAnswer>; variable: Record<string, VariableAnswer>; own: { name: boolean; productType: boolean } }`
  - `type ProductPicture = { url: string }`
  - `type ClientProduct = { id: string; clientId: string; categoryId: string; name: string; productType: string; pictures: ProductPicture[]; details: ProductDetails }`
  - `type ProductSummary = { id: string; name: string; categoryName: string; productType: string; pictureUrl: string | null }`
  - `type ProductRead = { supported: true; categoryId: string; name: string; productType: string; fixed: Record<string, { value: string; source: "pictures" | "brand_kb" }>; variable: Record<string, Array<{ value: string; source: "pictures" | "brand_kb" }>> } | { supported: false; categories: string[] }`
  - `LIMITS = { name: 80, fixed: 300, value: 80, values: 12 }`
  - `ProductFormSchema` → `ProductForm = { categoryId: string; name: string; productType: string; pictures: ProductPicture[]; details: ProductDetails }` (name 1–80 trimmed, "Give the product a name."; pictures 1–12, "Add at least one picture."; productType non-empty, "Pick the product type.")
  - `SOURCE_LABEL: Record<AnswerSource, string> = { pictures: "Pictures", brand_kb: "Brand KB", you: "You" }`; `NOT_FOUND = "Not found"`
- `answers.ts` (all pure):
  - `emptyDetails(): ProductDetails`
  - `detailsFromRead(read: Extract<ProductRead, { supported: true }>): ProductDetails`
  - `mergeReading(current: ProductDetails, read: Extract<ProductRead, { supported: true }>): ProductDetails`
  - `setFixed(d: ProductDetails, key: string, value: string): ProductDetails`
  - `addValue(d: ProductDetails, key: string, value: string): ProductDetails`
  - `removeValue(d: ProductDetails, key: string, value: string): ProductDetails`
  - `detailsForFields(d: ProductDetails, fields: readonly ScaffoldField[]): { fixed: Array<{ field: ScaffoldField; answer: FixedAnswer }>; variable: Array<{ field: ScaffoldField; answer: VariableAnswer }> }` (in the category's order, skipping `PRODUCT_TYPE_FIELD_KEY`)
  - `sourceLabel(source: AnswerSource | null, value: string): string`

- [ ] **Step 1: Write the failing tests**

```ts
// answers.test.ts
const read = (over = {}) => ({ supported: true as const, categoryId: "c1", name: "Kojic Night Cream", productType: "Night cream",
  fixed: { what_it_is: { value: "2% kojic acid night cream", source: "pictures" as const } },
  variable: { concern: [{ value: "Pigmentation", source: "pictures" as const }, { value: "Dullness", source: "brand_kb" as const }] }, ...over });

it("turns a first reading into details, with what was found kept beside each answer", () => {
  const d = detailsFromRead(read());
  expect(d.fixed.what_it_is).toEqual({ value: "2% kojic acid night cream", source: "pictures", found: "2% kojic acid night cream" });
  expect(d.variable.concern.values.map((v) => v.value)).toEqual(["Pigmentation", "Dullness"]);
  expect(d.own).toEqual({ name: false, productType: false });
});
it("marks an answer the person typed as theirs and keeps what the app found", () => {
  const d = setFixed(detailsFromRead(read()), "what_it_is", "Night cream with kojic acid");
  expect(d.fixed.what_it_is).toEqual({ value: "Night cream with kojic acid", source: "you", found: "2% kojic acid night cream" });
  expect(setFixed(d, "where_to_buy", "  Purplle ").fixed.where_to_buy).toEqual({ value: "Purplle", source: "you", found: "" });
});
it("a new reading never changes a person's answer, and refreshes the rest", () => {
  let d = setFixed(detailsFromRead(read()), "what_it_is", "Mine");
  d = mergeReading(d, read({ fixed: { what_it_is: { value: "New", source: "pictures" }, key_ingredient: { value: "Kojic acid", source: "pictures" } } }));
  expect(d.fixed.what_it_is).toEqual({ value: "Mine", source: "you", found: "New" });
  expect(d.fixed.key_ingredient.value).toBe("Kojic acid");
});
it("a new reading keeps added values, never brings back removed ones, and adds no repeats", () => {
  let d = detailsFromRead(read());
  d = removeValue(d, "concern", "Dullness");
  d = addValue(d, "concern", "Dark spots");
  expect(d.variable.concern.removed).toEqual(["Dullness"]);
  d = mergeReading(d, read({ variable: { concern: [{ value: "dullness", source: "pictures" }, { value: "pigmentation", source: "pictures" }, { value: "Uneven tone", source: "pictures" }] } }));
  expect(d.variable.concern.values).toEqual([
    { value: "pigmentation", source: "pictures" }, { value: "Uneven tone", source: "pictures" }, { value: "Dark spots", source: "you" },
  ]);
});
it("removing a value the person added leaves nothing behind; adding a repeat or a 13th does nothing", () => {
  let d = addValue(emptyDetails(), "who", "New mum");
  expect(removeValue(d, "who", "New mum").variable.who).toEqual({ values: [], removed: [] });
  expect(addValue(d, "who", " new mum ").variable.who.values).toHaveLength(1);
  for (let i = 0; i < 20; i++) d = addValue(d, "who", `v${i}`);
  expect(d.variable.who.values).toHaveLength(12);
});
it("lays details out by the category's fields as they are now", () => {
  const fields = [
    { key: "product_type", name: "Product type", hint: "", kind: "fixed" as const },
    { key: "what_it_is", name: "What it is", hint: "", kind: "fixed" as const },
    { key: "new_field", name: "Shelf life", hint: "", kind: "fixed" as const },
    { key: "concern", name: "Concern", hint: "", kind: "variable" as const },
  ];
  const d = { ...detailsFromRead(read()), fixed: { ...detailsFromRead(read()).fixed, gone: { value: "x", source: "you" as const, found: "" } } };
  const laid = detailsForFields(d, fields);
  expect(laid.fixed.map((r) => r.field.key)).toEqual(["what_it_is", "new_field"]);
  expect(laid.fixed[1].answer).toEqual({ value: "", source: null, found: "" });
  expect(laid.variable.map((r) => r.field.key)).toEqual(["concern"]);
});
it("says where an answer came from", () => {
  expect(sourceLabel("brand_kb", "x")).toBe("Brand KB");
  expect(sourceLabel("you", "x")).toBe("You");
  expect(sourceLabel(null, "")).toBe("Not found");
  expect(sourceLabel("pictures", "")).toBe("Not found");
});
// schema.test.ts
it("refuses a product with no name, no picture or no product type", () => {
  const ok = { categoryId: crypto.randomUUID(), name: " Kojic Night Cream ", productType: "Night cream", pictures: [{ url: "https://x/y.jpg" }], details: emptyDetails() };
  expect(ProductFormSchema.parse(ok).name).toBe("Kojic Night Cream");
  expect(ProductFormSchema.safeParse({ ...ok, name: " " }).error?.issues[0].message).toBe("Give the product a name.");
  expect(ProductFormSchema.safeParse({ ...ok, pictures: [] }).error?.issues[0].message).toBe("Add at least one picture.");
  expect(ProductFormSchema.safeParse({ ...ok, productType: "" }).error?.issues[0].message).toBe("Pick the product type.");
});
```

- [ ] **Step 2: Run** `npx vitest run src/lib/products` → FAIL.
- [ ] **Step 3: Implement.** Values are compared trimmed and case-insensitively. In `mergeReading`, a variable row's order is: the reading's values that are not removed, then the person's own values not already among them. `removeValue` on a value whose source is not `you` adds it to `removed`. `setFixed` with the same trimmed value as before changes nothing. `mergeReading` leaves `own` as it is.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(products): product types, form schema and the rules for answers`

---

### Task 3: What the model is asked, and how its answers are cleaned

**Files:**
- Create: `src/prompts/product-read.ts` (pure, no `server-only`; pattern of `src/prompts/template-concept-draft.ts`), `src/lib/products/read/clean.ts`
- Test: `src/prompts/__tests__/product-read.test.ts`, `src/lib/products/read/__tests__/clean.test.ts`

**Interfaces:**
- Consumes: Task 2 types; `TemplateCategory`, `ScaffoldField` from `@/lib/templates/schema`
- Produces (prompt file):
  - `PRODUCT_CATEGORY_SYSTEM`, `PRODUCT_DETAILS_SYSTEM: string`
  - `rawCategorySchema` → `{ categoryKey: string; productType: string; name: string }` (`categoryKey` is a category's key or `"none"`)
  - `rawDetailsSchema` → `{ fixed: Array<{ key: string; value: string; source: "pictures" | "brand_kb" }>; variable: Array<{ key: string; values: Array<{ value: string; source: "pictures" | "brand_kb" }> }> }`
  - `buildCategoryUser(categories: ReadonlyArray<Pick<TemplateCategory,"key"|"name"|"productTypes">>): string`
  - `buildDetailsUser(category: Pick<TemplateCategory,"name"|"fields">, productType: string, kbText: string): string`
  - `productReadPrompt = { id: "product-read", version: "1.0.0", model: PRODUCT_READ_MODEL } as const`
- Produces (`clean.ts`):
  - `cleanCategory(raw, categories: readonly TemplateCategory[]): { category: TemplateCategory; productType: string; name: string } | null`
  - `cleanProductRead(category: TemplateCategory, picked: { productType: string; name: string }, raw): Extract<ProductRead, { supported: true }>`

The category system text must say, in plain sentences: these are pictures of one physical product; choose which of the listed categories it belongs to, by key, or answer `none` when it belongs to none of them; choose the product type from that category's list, the nearest one; give the product's name as printed on the pack, without the brand name repeated twice and without size.

The details system text must say: these are pictures of one product, followed by what the brand's knowledge base says; fill in each listed detail; use only what the pictures show or print and what the knowledge base says; if neither says it, leave the value empty and never guess; `source` is `pictures` when the pack or picture shows it and `brand_kb` when it comes from the knowledge base; a detail marked "one answer" gets one short line; a detail marked "several" gets every separate value the sources support, each a phrase of a few words, each of which could carry a different reel; claims the knowledge base forbids go under the detail about what can't be claimed, never into the others.

- [ ] **Step 1: Write the failing tests**

```ts
// product-read.test.ts
it("lists each category with its product types, and offers none", () => {
  const user = buildCategoryUser([{ key: "skin", name: "Skin", productTypes: ["Night cream", "Serum"] }]);
  expect(user).toContain("skin — Skin: Night cream, Serum");
  expect(user).toContain("none");
});
it("lists every detail but the product type, saying which take several values", () => {
  const user = buildDetailsUser({ name: "Skin", fields: skinFields }, "Night cream", "DermDoc never says 'removes'.");
  expect(user).toContain("what_it_is — What it is (one answer): One line: the product and its strength");
  expect(user).toContain("concern — Concern (several): Each skin concern it answers");
  expect(user).not.toContain("product_type —");
  expect(user).toContain("Product type: Night cream");
  expect(user).toContain("DermDoc never says 'removes'.");
});
it("says so when the brand has no KB text", () => {
  expect(buildDetailsUser({ name: "Skin", fields: skinFields }, "Serum", "")).toContain("The brand has no knowledge base yet.");
});
// clean.test.ts
const skin = { ...skinCategory, active: true };
it("accepts only a category that is switched on, and snaps the product type to its list", () => {
  expect(cleanCategory({ categoryKey: "skin", productType: "night creams", name: " Kojic Night Cream " }, [skin]))
    .toEqual({ category: skin, productType: "Night cream", name: "Kojic Night Cream" });
  expect(cleanCategory({ categoryKey: "skin", productType: "Lip balm", name: "X" }, [skin])?.productType).toBe(skin.productTypes[0]);
  expect(cleanCategory({ categoryKey: "none", productType: "", name: "X" }, [skin])).toBeNull();
  expect(cleanCategory({ categoryKey: "food", productType: "", name: "X" }, [skin])).toBeNull();
});
it("keeps only the category's own details, the right kind each, without empties or repeats", () => {
  const out = cleanProductRead(skin, { productType: "Night cream", name: "Kojic Night Cream" }, {
    fixed: [{ key: "what_it_is", value: " 2% kojic acid night cream ", source: "pictures" }, { key: "where_to_buy", value: " ", source: "pictures" },
      { key: "price", value: "₹499", source: "pictures" }, { key: "concern", value: "Dullness", source: "pictures" }, { key: "product_type", value: "Serum", source: "pictures" }],
    variable: [{ key: "concern", values: [{ value: "Pigmentation", source: "pictures" }, { value: "pigmentation ", source: "brand_kb" }, { value: "", source: "pictures" }] },
      { key: "what_it_is", values: [{ value: "x", source: "pictures" }] }],
  });
  expect(out.fixed).toEqual({ what_it_is: { value: "2% kojic acid night cream", source: "pictures" } });
  expect(out.variable).toEqual({ concern: [{ value: "Pigmentation", source: "pictures" }] });
  expect(out).toMatchObject({ supported: true, categoryId: skin.id, productType: "Night cream", name: "Kojic Night Cream" });
});
it("holds values to their limits", () => {
  const long = "x".repeat(500);
  const out = cleanProductRead(skin, { productType: "Serum", name: long }, { fixed: [{ key: "what_it_is", value: long, source: "pictures" }],
    variable: [{ key: "who", values: Array.from({ length: 20 }, (_, i) => ({ value: `${long}${i}`, source: "pictures" as const })) }] });
  expect(out.name).toHaveLength(80);
  expect(out.fixed.what_it_is.value).toHaveLength(300);
  expect(out.variable.who).toHaveLength(12);
  expect(out.variable.who[0].value).toHaveLength(80);
});
```

Put `skinFields` and `skinCategory` in `src/lib/products/__tests__/fixtures.ts`, built from the eleven Skin fields in the slice 1 plan (Task 1).

- [ ] **Step 2: Run** `npx vitest run src/prompts/__tests__/product-read.test.ts src/lib/products/read` → FAIL.
- [ ] **Step 3: Implement.** The product type snaps to the list entry it equals ignoring case, else the one it contains or is contained by, else the first in the list.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `feat(products): what Fill in details asks the model, and how its answers are cleaned`

---

### Task 4: Pictures go straight to storage

**Files:**
- Modify: `src/lib/storage/paths.ts` (`pathForProductPicture`, `isProductPicturePath`), `src/lib/storage/index.ts` (`signProductPicture`, `isProductPictureUrl`)
- Create: `src/app/api/clients/[id]/products/pictures/sign/route.ts`, `src/app/api/clients/[id]/products/pictures/route.ts`
- Test: a `route.test.ts` beside each; add to `src/lib/storage/paths` tests where slice 1's template-clip path tests live

**Interfaces — Produces:**
- `pathForProductPicture(args: { clientId: string; id: string; ext: string }): string` → `clients/<clientId>/products/<id>.<ext>` (follow the prefix other client paths in `paths.ts` use)
- `isProductPicturePath(path: string, clientId: string): boolean`; `isProductPictureUrl(url: string, clientId: string): boolean`
- `signProductPicture(args: { clientId: string; id: string; ext: string; contentType: string }): Promise<SignedUploadResult>`
- `POST …/pictures/sign { filename, contentType, size }` → `{ signedUrl, path, url }` (`edit`)
- `POST …/pictures { path }` → `{ url }` (`edit`)

Model both routes on `src/app/api/admin/templates/clips/sign/route.ts` and `clips/route.ts`, with `withClient` in place of `requireSuperAdmin`.

- [ ] **Step 1: Write the failing tests**

```ts
it("signs a picture for this brand, with an id made on the server", …)       // 200; signProductPicture called with clientId and a uuid
it("refuses a file that is not a picture, or is over 10 MB", …)               // 400 "Use a jpg, png or webp picture." / "Pictures can be up to 10 MB."
it("finalises only a path under this brand's products", …)                    // another client's path, a template clip path, "../" → 400 "Upload the picture again."
it("tells a product picture path from anything else", () => {
  expect(isProductPicturePath(pathForProductPicture({ clientId: "c1", id: "p", ext: "jpg" }), "c1")).toBe(true);
  expect(isProductPicturePath(pathForProductPicture({ clientId: "c2", id: "p", ext: "jpg" }), "c1")).toBe(false);
  expect(isProductPicturePath("clients/c1/products/../../x.jpg", "c1")).toBe(false);
});
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** the new tests and `npx vitest run src/lib/permissions/route-coverage.test.ts` → PASS.
- [ ] **Step 5: Commit** — `feat(products): upload a product's pictures straight to storage`

---

### Task 5: Fill in details, in the background

**Files:**
- Modify: `src/lib/jobs/types.ts` (add `"product-read"` to `JobKind`, with a comment), `src/lib/jobs/reconcile.ts` (list the kind wherever `template-concept-draft` is listed), `src/lib/image-analysis/read-image.ts` (export its `prepare` as `imageAsJpegBase64(url: string, fetchImpl?: typeof fetch): Promise<string>`), `src/lib/db/templates.ts` (`listActiveTemplateCategories(): Promise<TemplateCategory[]>`, one query, `active = true`, ordered by `sort`)
- Create: `src/lib/products/read/types.ts`, `start.ts`, `run.ts`, `status.ts`, `trigger/product-read.ts`
- Create: `src/app/api/clients/[id]/products/readings/route.ts`, `readings/[jobId]/route.ts`
- Test: `src/lib/products/read/__tests__/run.test.ts`, `start.test.ts`, a `route.test.ts` beside each route; extend `src/lib/db/templates.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4; `generateStructured`, `renderKbText` (`src/lib/scripts/copilot/prompt-context.ts`), `getActiveKBVersion`, the job helpers in `src/lib/jobs/db.ts`
- Produces:
  - `type ReadJobInput = { clientId: string; pictures: string[] }`
  - `type ReadStatus = { status: JobStatus; phase: string | null; error: string | null; read: ProductRead | null; pictures: string[] }`
  - `startProductRead(args: { clientId: string; orgId: string; userId: string; pictures: string[] }): Promise<{ jobId: string }>`; `COULD_NOT_START = "Couldn't start filling in the details. Try again."`
  - `runProductRead(jobId: string, deps?: { fetchImpl?; generate?; prepare? }): Promise<ProductRead | null>`
  - `getProductReadStatus(jobId: string, clientId: string): Promise<ReadStatus | null>` (null when missing, another kind, or another client's)
  - `POST …/readings { pictures: string[] }` → 202 `{ jobId }` (`generate`); `GET …/readings/[jobId]` → `ReadStatus` or 404 (`view`)
  - task id `"product-read"`, `maxDuration: 300`, `retry: { maxAttempts: 1 }`, with the same `onFailure` as `trigger/template-concept-draft.ts`

`runProductRead`, in order, with the job's line set from `READ_STEPS` before each: prepare every picture with `imageAsJpegBase64`; load the active KB version and render it with `renderKbText` (empty text when there is none), together with `listActiveTemplateCategories()`; call the model with `rawCategorySchema`, then `cleanCategory`; if null, `succeedJob` with `{ supported: false, categories: <names of the active categories> }`; otherwise call the model with `rawDetailsSchema` and `buildDetailsUser`, then `cleanProductRead`, and `succeedJob` with it. Both calls pass `recordFor: { orgId: job.org_id, clientId, userId: job.created_by }`. Any throw → `failJob(jobId, READ_FAILED)` and return null. The job is inserted with the client's id and no lock key.

- [ ] **Step 1: Write the failing tests**

```ts
// run.test.ts — getJob, the job helpers, getActiveKBVersion and listActiveTemplateCategories mocked
it("chooses the category, fills its details and stores the reading on the job", …)
  // generate called twice; second call's text contains the KB text; succeedJob(jobId, { supported: true, categoryId, … })
it("records both calls against the brand", …)                       // each generate call has recordFor { orgId, clientId, userId }
it("says the product isn't supported, naming the categories, without asking for details", …)
  // first answer categoryKey "none" → generate called once; succeedJob(jobId, { supported: false, categories: ["Skin"] })
it("does the same when no category is switched on, without calling the model", …)   // generate not called
it("fails the job with one sentence when a picture can't be fetched or the model throws", …)  // failJob(jobId, READ_FAILED); returns null
it("moves the job's line through the four steps", …)                // setJobPhase/startJob called with READ_STEPS[n].now in order
// start.test.ts
it("queues the job for the brand and fails it if the run can't be queued", …)
// readings route tests
it("refuses pictures that are not this brand's uploads, none, or more than 12", …)   // 400 "Add the pictures again."
it("starts a reading and answers 202 with its id", …)
it("answers 404 for a reading that belongs to another brand or is another kind of job", …)
// templates.test.ts
it("lists only the categories that are switched on, in order", …)
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** the new tests, `npx vitest run src/lib/image-analysis src/lib/jobs` and the route-coverage test → PASS.
- [ ] **Step 5: Commit** — `feat(products): Fill in details reads the pictures and the brand KB in the background (D661)`

---

### Task 6: Read and write the brand's products

**Files:**
- Create: `src/lib/products/rows.ts`, `src/lib/db/products.ts`, `src/app/api/clients/[id]/products/route.ts`, `src/app/api/clients/[id]/products/[productId]/route.ts`
- Test: `src/lib/products/__tests__/rows.test.ts`, `src/lib/db/products.test.ts`, a `route.test.ts` beside each route

**Interfaces — Produces:**
- `rows.ts`: `PRODUCT_COLUMNS`; `toProduct(row): ClientProduct` (jsonb read loosely: a wrong shape becomes empty, as `src/lib/templates/rows.ts` does); `toSummary(row): ProductSummary`
- `db/products.ts`:
  - `listClientProducts(clientId: string): Promise<ProductSummary[]>` (one query, newest first, the category's name through an embedded select, only the columns a summary needs)
  - `getClientProduct(clientId: string, productId: string): Promise<ClientProduct | null>`
  - `addClientProduct(args: { orgId: string; clientId: string; userId: string; form: ProductForm }): Promise<string>`
  - `saveClientProduct(args: { clientId: string; productId: string; userId: string; form: ProductForm }): Promise<boolean>` (false when the product isn't this client's; never writes `category_id`)
  - `class ProductNameTakenError extends Error` (thrown by both on the unique index's error code `23505`)
- `GET …/products` → `{ products: ProductSummary[] }` (`view`); `POST …/products` body `ProductForm` → 201 `{ id }` (`edit`)
- `GET …/products/[productId]` → `{ product: ClientProduct }` or 404 (`view`); `PATCH …/products/[productId]` body `ProductForm` → `{ ok: true }` (`edit`)

Before writing, both write handlers check, in this order and with these sentences: the form parses (the schema's own message, 400); every picture is `isProductPictureUrl(url, clientId)` ("Add the pictures again.", 400); the category exists and is switched on ("That kind of product isn't supported yet.", 400; on PATCH the category is the stored one and only has to exist); `productType` is in the category's list ("Pick the product type.", 400); `details` is reduced to the category's own field keys, the right kind each, with every value trimmed and cut to its limit (never refused). A name already taken answers 409 "This brand already has a product with that name."

- [ ] **Step 1: Write the failing tests**

```ts
// rows.test.ts
it("reads a product and treats wrong-shaped jsonb as empty", …)        // pictures: null → []; details: [] → emptyDetails()
it("gives a summary the first picture, or none", …)
// products.test.ts (supabase mocked as in src/lib/db/templates.test.ts)
it("reads only this brand's products", …)                               // .eq("client_id", clientId) on list and get
it("never writes the category when saving changes", …)
it("turns the name index's error into ProductNameTakenError", …)
// route tests
it("adds a product and answers 201 with its id", …)
it("refuses a picture from another brand", …)
it("refuses a category that is switched off, and a product type the category doesn't list", …)
it("drops details the category doesn't ask for, without refusing", …)
it("answers 409 when the brand already has a product of that name", …)
it("answers 404 for a product of another brand, on GET and PATCH", …)
it("keeps the stored category on PATCH even when the body names another", …)
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** The category and the caller's checks that don't depend on each other run in `Promise.all`. **Step 4: Run** the new tests and the route-coverage test → PASS.
- [ ] **Step 5: Commit** — `feat(products): read and write a brand's products`

---

### Task 7: The service, the query hooks and what the page shows of a reading

**Files:**
- Create: `src/services/products.service.ts`, `src/hooks/queries/products.ts`, `src/lib/products/read/view.ts`
- Test: `src/hooks/queries/__tests__/products.test.ts`, `src/lib/products/read/__tests__/view.test.ts`

**Interfaces — Produces:**
- `productsService`: `list(clientId)`, `get(clientId, productId)`, `add(clientId, form)`, `save(clientId, productId, form)`, `uploadPicture(clientId, file, onProgress?)`, `startReading(clientId, pictures)`, `readingStatus(clientId, jobId)`. One route each, through `readJson`.
- `productKeys = { list: (clientId) => […], detail: (clientId, productId) => […], reading: (clientId, jobId) => […] }`
- `useProducts(clientId, { enabled })`, `useProduct(clientId, productId, initialData?)`, `useAddProduct(clientId)`, `useSaveProduct(clientId, productId)` (both invalidate `list`; save also sets `detail`), `useUploadProductPicture(clientId)`, `useStartProductReading(clientId)`, `useProductReadingStatus(clientId, jobId | null)` (polled every 1500 ms while live; reuse the stop and retry rules of `src/hooks/queries/template-drafts.ts` by exporting them from there, not copying)
- `view.ts` (pure):
  - `readingLines(status: ReadStatus | undefined, starting: boolean): StatusLine[]`
  - `isReadingLive(status: ReadStatus | undefined): boolean`
  - `pictureProblem(file: { name: string; size: number }, have: number): string | null`
  - `type ProductFormState = ProductForm & { categoryName: string }`
  - `applyReading(form: ProductFormState, read: Extract<ProductRead, { supported: true }>, category: { id: string; name: string }): ProductFormState`
  - `readingLandsAtOnce(args: { form: ProductFormState; startedFrom: ProductFormState | null; baseline: ProductFormState; isNew: boolean }): boolean`
  - `unsupportedLine(categories: string[]): string`

- [ ] **Step 1: Write the failing tests**

```ts
// view.test.ts
it("shows finished steps and the one that is running", () => {
  expect(readingLines({ status: "running", phase: "Working out the category…", error: null, read: null, pictures: [] }, false)).toEqual([
    { text: "Looked at the pictures", state: "done" }, { text: "Read the brand KB", state: "done" }, { text: "Working out the category…", state: "running" }]);
  expect(readingLines(undefined, true)).toEqual([{ text: "Starting…", state: "running" }]);
});
it("shows one sentence for a failure, and none of the steps", …)       // [{ text: READ_FAILED, state: "failed" }]
it("refuses a file that isn't a picture, is over 10 MB, or would be a 13th", () => {
  expect(pictureProblem({ name: "a.pdf", size: 1 }, 0)).toBe("Use a jpg, png or webp picture.");
  expect(pictureProblem({ name: "a.jpg", size: 11 * 1024 * 1024 }, 0)).toBe("Pictures can be up to 10 MB.");
  expect(pictureProblem({ name: "a.jpg", size: 1 }, 12)).toBe("A product can have up to 12 pictures.");
});
it("a first reading sets the name, category, product type and details", …)
it("a later reading keeps a name or product type the person changed, and merges the details", …)
  // form.details.own = { name: true, productType: false } → name kept, productType replaced, details through mergeReading
it("a reading never changes the category of a product that has one", …)   // form.categoryId set and read.categoryId differs → form unchanged except nothing; returns the same form
it("lands at once only where no typing is lost", …)                    // same four cases as draftLandsAtOnce in src/lib/templates/draft/view.ts
it("names the categories that are supported", () => {
  expect(unsupportedLine(["Skin"])).toBe("This kind of product isn't supported yet. Right now: Skin.");
});
// products.test.ts
it("keeps checking while a reading is live and stops when it is lost", …)
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS, and `npx vitest run src/hooks/queries/__tests__/template-drafts.test.ts` still passes.
- [ ] **Step 5: Commit** — `feat(products): product hooks and what the page shows of a reading`

---

### Task 8: The Add a product screen

**Files:**
- Create, in `src/components/template-reels/`: `template-steps.tsx`, `add-product.tsx`, `use-add-product.ts`, `product-pictures-panel.tsx`, `product-link-placeholder.tsx`, `product-details-panel.tsx`, `product-detail-rows.tsx`, `product-reel-rows.tsx`, `choose-product-dialog.tsx`, `from-template-button.tsx`
- Create: `src/app/clients/[id]/scripts/template/page.tsx`, `src/app/clients/[id]/scripts/template/products/[productId]/page.tsx`
- Modify: `src/components/scripts/scripts-library.tsx` (a `templates?: boolean` prop; when true and not `locked`, `FromTemplateButton` sits before `NewScriptButton` in both places `newScript` is used), `src/app/clients/[id]/scripts/(library)/page.tsx` (add `listActiveTemplateCategories()` to the existing `Promise.all`; pass `templates={categories.length > 0}`), `docs/component-structure.md` if it lists component folders
- Test: `src/components/template-reels/__tests__/add-product.test.tsx` (`renderToStaticMarkup`, as slice 1's component tests), `src/components/scripts/__tests__/scripts-library.test.tsx` (extend or create)

**Interfaces:**
- Consumes: Tasks 2, 6, 7
- Produces: `AddProduct({ clientId, clientSlug, clientName, categories, product }: { …; categories: TemplateCategory[]; product: ClientProduct | null })`; `useAddProduct(...)` returning the form state and its actions; `TemplateSteps({ current: 0 | 1 | 2 | 3 | 4 })`

Before building, find and reuse: the picture tiles and drop zone the script page uses for product pictures (D446, under `src/components/script*`), `ThreadStatusLines` for the reading's lines, `EditableField` (`src/components/nodes/editable-field.tsx`) for a detail's value, the chip markup used for values in `src/components/admin/templates/product-types-input.tsx`, and `EmptyState`. Extend them with an optional prop where one more thing is needed; do not copy their markup.

What the screen is (boards 1b and 1c; the left card about 340 px, the right taking the rest, stacking on narrow screens):
- **Top:** `TemplateSteps` with "1 · Product" current and the other four shown but not links; `h1` "Add a product"; one line: "Upload the product's pictures. We fill in the details; check them and add what's missing. Already added? Choose it instead."
- **Left card, "Product pictures":** a "Choose an existing product" outline button (only when the brand has products; it opens `ChooseProductDialog`); the link placeholder (a disabled `InputGroup` with a link icon, placeholder "Product page link", and a "Coming soon" badge; one line under it: "Soon you'll be able to paste the product's page and bring its pictures in."); the picture tiles, each with a remove button; a dashed "Add pictures" chip that opens the file picker and takes several files; "Always the client's real product. Products are never generated."
- **Right card, before a reading:** "Product details", "Not filled in yet"; one paragraph: "Fill in details looks at your pictures and the brand KB, sets the category and fills in what it can. You check everything before the product is added."; "Add the box and back label if you have them: that is where the ingredients and claims are."; the primary button "Fill in details", disabled until one picture is in and no picture is still uploading.
- **Right card, during a reading:** the lines from `readingLines`, and "You can leave this page; the details will be here when you come back."
- **Right card, after:** the name as an inline-editable heading; `Skin › Night cream` as plain text; "Details": a Product type `Select` of the category's product types first, then one row per fixed detail (name, value, source label; an empty one shows "Type it in" and "Not found" in the warning colour); "For the reels · add as many as fit": one row per variable detail with its values as removable chips and a dashed "Add" chip; an outline "Fill in details again" button; the primary button "Add product" with "Adds it to {clientName}'s products, so every reel of it can use it." On a saved product the primary button is "Save changes", disabled until something changed.
- **Unsupported:** in the right card, `unsupportedLine(...)`, the pictures kept, no form and no Try again.
- **Failed:** the failed line and a "Try again" button; the pictures kept.
- **After Add product:** `router.replace` to the saved product's page and a toast "Added to {clientName}'s products."
- **`ChooseProductDialog`:** `useProducts(clientId, { enabled: open })`; each row a picture, the name, and `Skin › Night cream`; picking one goes to its page.
- **Leaving with unsaved answers:** a `beforeunload` warning while the form differs from what was last saved or read.

`useAddProduct` owns: the form state; uploads (one `useUploadProductPicture` call per file, each tile showing its own percent and its own failure with a retry); `?job=` in the address exactly as `src/components/admin/templates/use-concept-draft.ts` does it; handing a finished reading to `applyReading` when `readingLandsAtOnce`, and otherwise offering it ("New details are ready. Replace what's here?"); every edit going through Task 2's `setFixed` / `addValue` / `removeValue`; a changed name or product type setting `details.own`.

Pages (server components): `loadClientPage(id, "view")`, `redirectUnlessKbReady(client)`, redirect to the Scripts page when `scriptsLocked(client)`; then `listActiveTemplateCategories()` (and `getClientProduct`, in the same `Promise.all`, on the product page; `notFound()` when it isn't this client's). With no active category, render `EmptyState` titled "Reels from a template aren't set up yet" with a link back to Scripts. Add both pages to the breadcrumb the way the script page is.

- [ ] **Step 1: Write the failing tests**

```tsx
it("before a reading: Fill in details is disabled with no pictures, and the link is a placeholder", …)
  // markup contains "Fill in details" with disabled, "Product page link", "Coming soon"; does not contain "Get pictures"
it("offers Choose an existing product only when the brand has one", …)
it("after a reading: every detail shows its source, and an empty one says Not found", …)
  // contains "Pictures", "Brand KB", "Not found", "For the reels · add as many as fit", "Add product"
it("shows the category as text and the product type as a pick-list", …)
it("never says card, scaffold, fixed or variable", …)                  // expect(markup).not.toMatch(/\b(card|scaffold|fixed|variable)\b/i)
it("a saved product says Save changes, not Add product", …)
it("an unsupported product names the categories and offers no form", …)
// scripts-library.test.tsx
it("shows From a template beside New script when templates are on and scripts aren't locked", …)
it("hides From a template while new scripts are locked, or when no category is on", …)
```

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**, one component per file, none over about 200 lines. **Step 4: Run** `npx vitest run src/components/template-reels src/components/scripts` → PASS.
- [ ] **Step 5: Commit** — `feat(products): Add a product, from the Scripts page`

---

### Task 9: Check the whole slice

- [ ] **Step 1:** `npx tsc --noEmit` → no new errors. `npm run lint` → no new errors in files this plan touched.
- [ ] **Step 2:** `npx vitest run` → everything passes except the four tests the handoff lists as failing before this slice (`with-team.test.ts` ×2, `model-page.test.tsx`, `video-edit/route.test.ts`). A timeout in the kling or upstream-images tests is a known flake: run that file again.
- [ ] **Step 3:** Count the calls (performance rules): the Scripts page adds one query; the Add a product page makes one request for the reading's status per 1.5 s while live and none otherwise; the product list loads only when the dialog opens. Write the three numbers in the commit message.
- [ ] **Step 4:** Tell Cyril that `0120` needs applying on staging and that Skin must be switched on in Admin › Templates before From a template appears. After he has done both, run `npm run dev` and click through: add a product from four pictures, change two answers, remove a value, press Fill in details again and confirm the three survive, Add product, find it under Choose an existing product, change its product type, Save changes. Then a non-skin product, for the "isn't supported yet" line. Report what happened, including anything not tried.
- [ ] **Step 5:** Update the handoff (`docs/superpowers/specs/2026-12-16-template-reels-handoff.md`): slice 2's state, the next migration number and the next free ADR number.
- [ ] **Step 6: Commit** — `docs(templates): handoff after slice 2`

## Not in this plan

- Pictures or text from a product page link (spec §8).
- Deleting a product; a Products tab; using a product anywhere but this flow.
- What a person does when the app picks the wrong category (open until a second category is on).
- Steps 2 to 5 (slices 3 and 4).
