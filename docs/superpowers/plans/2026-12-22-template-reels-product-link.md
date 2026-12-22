# Product page link, and details without the brand KB: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On Add product, a pasted product page brings in its pictures (gallery first, ticked) and its words; Fill in details reads the page and the pictures only, suggests scene details, and fills "What a reel may say about it".

**Architecture:** A second background job, `product-page-read`, sits beside the existing `product-read`. It reads one page through Apify, copies up to 20 pictures into storage and keeps the page's words on its own result. The reading job takes that job's id, reads the words from it, and its cleaner checks every page answer against them. The form gains `page` and `details.maySay`; everything else reuses slice 2's job, polling and merge code.

**Tech Stack:** Next.js (read `node_modules/next/dist/docs/` before touching a page or route), Trigger.dev tasks, TanStack Query v5, zod, sharp, Gemini through `generateStructured`, Apify through `runApifyActor`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-22-template-reels-product-link-design.md` (decisions D681–D685 in the roadmap §7). Read it with `docs/superpowers/specs/2026-12-17-template-reels-add-product-design.md`, which it changes.

## Global Constraints

- Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"` (a lower-case `c:` folder breaks every vitest file).
- Never copy from `spikes/`. Never commit `.env.example` or `.env.local`: commit with explicit paths, never `git commit -a`.
- Never run SQL or apply a migration. Never call Apify, Gemini or any outside address from a test: every outside call is a parameter with a stand-in (`fetchImpl`, `generate`, `lookup`).
- Ask Cyril before every push.
- Limits, verbatim from the spec: a product holds **12** pictures; a page offers **20** at most, gallery first; suggestions top a detail up to **3** values, **1** for a single-line detail and only when empty; nothing in "What a reel may say about it" is suggested.
- Source labels, exactly: `Product page`, `Pictures`, `Suggested`, `You`, and `Brand KB` for old answers only.
- Screen words: say "details", "pictures", "product page"; never card, scaffold, fixed, variable, job, crawl, scrape.
- Controls are shadcn primitives from `src/components/ui/*`; a button inside a field uses `InputGroup` / `InputGroupButton`. Lucide icons, 1.5 stroke. Colours only through the CSS variables.
- API routes use `apiError` / `apiOk`, `withClient`, `withTryCatch`. Browser data goes service → `src/hooks/queries/products.ts` → components.
- Each new file has one responsibility and stays under about 200 lines; split `use-add-product-form.ts` (182 lines today) rather than grow it.
- Checks that must be clean before a task is called done: `npx tsc --noEmit`, `npx eslint <files touched>`, and the task's own vitest files run one file at a time. Four old failures are not yours: `with-team.test.ts` (2), `model-page.test.tsx`, `video-edit/route.test.ts`.

## Review Focus

1. **A page answer whose words differ only in case, punctuation or spacing from the page** (curly quotes, `2 %` against `2%`, line breaks inside the quote) must pass the check; a quote that is not on the page must fail. → Task 3 tests.
2. **A picture address, or a redirect from one, that points inside the network** (`http://`, `localhost`, `10.x`, `169.254.169.254`, an IPv6 loopback) is never requested. → Task 5 tests.
3. **A page with more gallery pictures than the room left under 12** (a product with 4 uploads and a 10-picture gallery) ticks only what fits, in gallery order, and never removes an upload. → Task 9 tests.
4. **A product saved before this change** (answers with source `brand_kb`, no `maySay`, no `page`) opens, shows `Brand KB` on those answers, and saves without losing them. → Task 1 tests.
5. **A page that is read but offers no pictures** still gives its words to Fill in details, and the screen says so. → Task 6 and Task 9 tests.

## What the crawler returns (checked 2026-12-22, one Purplle page, 10 s)

Input sent: `{ startUrls: [{ url }], maxCrawlPages: 1, maxCrawlDepth: 0, crawlerType: "playwright:adaptive", saveMarkdown: true, saveHtml: true, htmlTransformer: "none", removeCookieWarnings: true }` to actor `apify~website-content-crawler`.

One dataset item came back with: `url`, `metadata.title`, `metadata.openGraph` (a list of `{ property, content }`, including `og:image`), `metadata.jsonLd` (a list; one entry had `"@type": "Product"` with `image`), `text` (4 k chars), `markdown` (9 k), `html` (73 k, no `<script>` tags, 17 `<img>`), `htmlUrl: null`.

That `html` named **one** gallery picture. A plain GET of the same page (438 KB) named all ten. So Task 6 reads both. Apify's page marks `saveHtml` deprecated in favour of `saveHtmlAsFile`; it still returned `html` on this date, so treat a missing `html` as an empty string, never as a failure.

## File map

| File | What it holds |
|---|---|
| `src/lib/products/schema.ts`, `constants.ts`, `rows.ts`, `answers.ts`, `prepare.ts` | Modify: the new sources, `maySay`, `page`, the merge rules |
| `src/lib/templates/schema.ts`, `rows.ts`, `fields.ts` | Modify: a detail's `suggest` tick |
| `src/prompts/product-read.ts` | Modify: version 2.0.0, page and pictures, suggestions, claims |
| `src/lib/products/read/clean.ts`, `run.ts`, `start.ts`, `status.ts`, `types.ts`, `view.ts` | Modify: no KB, the page's words, the quote check |
| `src/lib/products/page/link.ts` | Create: is this a web address |
| `src/lib/products/page/pictures.ts` | Create: pure, the picture addresses a page names, gallery first |
| `src/lib/products/page/public-fetch.ts` | Create: a GET that only ever reaches public https addresses |
| `src/lib/products/page/run.ts`, `start.ts`, `status.ts`, `types.ts`, `view.ts` | Create: the page read, mirroring `read/` |
| `trigger/product-page-read.ts` | Create: the task |
| `src/app/api/clients/[id]/products/pages/route.ts`, `pages/[jobId]/route.ts` | Create: start and poll a page read |
| `src/components/template-reels/product-link-field.tsx`, `page-pictures-grid.tsx`, `product-claims.tsx`, `use-product-page.ts` | Create |
| `src/components/template-reels/product-link-placeholder.tsx` | Delete |
| `supabase/migrations/0126_product_page_link.sql` | Create |

---

### Task 1: The product's new shape

**Files:**
- Modify: `src/lib/products/schema.ts`, `src/lib/products/rows.ts`, `src/lib/products/constants.ts`
- Test: `src/lib/products/__tests__/schema.test.ts`, `src/lib/products/__tests__/rows.test.ts`

**Interfaces — Produces:**
```ts
export type AnswerSource = "page" | "pictures" | "suggested" | "you" | "brand_kb"; // brand_kb: old answers only
export type ReadSource = "page" | "pictures" | "suggested";
export type ProductPage = { url: string; jobId: string };
export type ProductDetails = { fixed; variable; own; maySay: VariableAnswer }; // fixed, variable, own unchanged
export type ClientProduct = { ...as today; page: ProductPage | null };
export type ProductRead =
  | { supported: true; categoryId: string; name: string; productType: string;
      fixed: Record<string, { value: string; source: ReadSource }>;
      variable: Record<string, Array<{ value: string; source: ReadSource }>>;
      maySay: Array<{ value: string; source: "page" | "pictures" }> }
  | { supported: false; categories: string[] };
export const LIMITS = { name: 80, fixed: 300, value: 80, values: 12, claim: 160, claims: 12, suggestTo: 3 } as const;
export const SOURCE_LABEL: Record<AnswerSource, string>; // page "Product page", suggested "Suggested"
// ProductForm (zod) gains: page: { url: z.url(), jobId: z.uuid() } | null, default null;
//                          details.maySay: { values, removed }, default { values: [], removed: [] }
// rows.ts: PRODUCT_COLUMNS gains "page_url, page_job_id"; toProduct sets page only when both are strings.
```

- [ ] **Step 1: Write the failing tests**

```ts
// rows.test.ts
it("opens a product saved before the page link", () => {
  const p = toProduct({ id: "p1", client_id: "c1", category_id: "k1", name: "N", product_type: "Night cream",
    pictures: [{ url: "u" }], details: { fixed: { cant_claim: { value: "No cures", source: "brand_kb", found: "No cures" } }, variable: {}, own: {} } });
  expect(p.page).toBeNull();
  expect(p.details.maySay).toEqual({ values: [], removed: [] });
  expect(p.details.fixed.cant_claim.source).toBe("brand_kb");
});
it("reads the page and the new sources", () => {
  const p = toProduct({ ...row, page_url: "https://shop.example/p", page_job_id: JOB,
    details: { fixed: {}, variable: { who: { values: [{ value: "A student", source: "suggested" }, { value: "Dull skin", source: "page" }], removed: [] } }, own: {},
      maySay: { values: [{ value: "Helps target dark spots", source: "page" }], removed: [] } } });
  expect(p.page).toEqual({ url: "https://shop.example/p", jobId: JOB });
  expect(p.details.variable.who.values.map((v) => v.source)).toEqual(["suggested", "page"]);
  expect(p.details.maySay.values).toHaveLength(1);
});
it("drops half a page", () => expect(toProduct({ ...row, page_url: "https://shop.example/p", page_job_id: null }).page).toBeNull());
// schema.test.ts
it("accepts a form with no page and no maySay", () => expect(ProductFormSchema.parse(oldForm).page).toBeNull());
it("refuses a page whose link is not a web address", () =>
  expect(ProductFormSchema.safeParse({ ...oldForm, page: { url: "notalink", jobId: JOB } }).success).toBe(false));
expect(SOURCE_LABEL).toEqual({ page: "Product page", pictures: "Pictures", suggested: "Suggested", you: "You", brand_kb: "Brand KB" });
```

- [ ] **Step 2: Run them, expect FAIL** — `npx vitest run src/lib/products/__tests__/rows.test.ts src/lib/products/__tests__/schema.test.ts`
- [ ] **Step 3: Implement the types, the zod defaults and the row reading above.** `emptyDetails()` in `answers.ts` returns `maySay: { values: [], removed: [] }`; fix every compile error this causes by passing `maySay` and `page` through unchanged (the rules come in Task 2).
- [ ] **Step 4: Run them, expect PASS; `npx tsc --noEmit` clean.**
- [ ] **Step 5: Commit** — `feat(products): a product can carry its page, its claims and suggested answers`

### Task 2: The answer rules

**Files:**
- Modify: `src/lib/products/answers.ts`
- Test: `src/lib/products/__tests__/answers.test.ts`

**Interfaces — Produces:**
```ts
/** A person has added, changed or removed something in this list. */
export function touched(row: VariableAnswer): boolean; // any value with source "you", or removed.length > 0
export function addClaim(d: ProductDetails, value: string): ProductDetails;    // source "you", cut to LIMITS.claim, at most LIMITS.claims
export function removeClaim(d: ProductDetails, value: string): ProductDetails; // same rule as removeValue
// detailsFromRead, mergeReading and detailsForCategory now carry maySay.
```

Rules for `mergeReading`, per list detail (and for `maySay`, which never takes a suggestion):
1. `found` = the reading's `page` and `pictures` values, minus removed ones and ones the person already has.
2. `kept` = the row's current `suggested` values. They always stay.
3. `own` = the row's `you` values.
4. Result = `found`, then `kept`, then `own`, without repeats.
5. Only when `touched(row)` is false: append the reading's `suggested` values, skipping repeats, while the result has fewer than `LIMITS.suggestTo`.
6. Cut to `LIMITS.values` (`LIMITS.claims` for `maySay`).

A single-line detail is unchanged: a person's answer keeps its value and takes `found`; any other answer is replaced by the reading's.

- [ ] **Step 1: Write the failing tests**

```ts
const row = (values: Values, removed: string[] = []) => ({ ...emptyDetails(), variable: { who: { values, removed } } });
const reading = (who: Array<{ value: string; source: ReadSource }>) => ({ ...baseRead, variable: { who }, maySay: [] });

it("tops an untouched detail up to three", () => {
  const d = mergeReading(row([{ value: "A student", source: "suggested" }]),
    reading([{ value: "Dull skin", source: "page" }, { value: "A new mum", source: "suggested" }, { value: "A runner", source: "suggested" }]));
  expect(d.variable.who.values.map((v) => v.value)).toEqual(["Dull skin", "A student", "A new mum"]);
});
it("adds no suggestion to a detail the person removed from", () => {
  const d = mergeReading(row([], ["Busy mums"]), reading([{ value: "Working mothers", source: "suggested" }]));
  expect(d.variable.who.values).toEqual([]);
});
it("adds no suggestion to a detail the person added to, and still adds what the page says", () => {
  const d = mergeReading(row([{ value: "Night-shift nurses", source: "you" }]),
    reading([{ value: "Dull skin", source: "page" }, { value: "A runner", source: "suggested" }]));
  expect(d.variable.who.values.map((v) => v.value)).toEqual(["Dull skin", "Night-shift nurses"]);
});
it("never suggests past three when the page gives three", () => { /* three page values + one suggested → three */ });
it("merges claims like a list and never takes a suggestion", () => { /* removed claim stays removed; own claim kept */ });
it("addClaim cuts to 160 and stops at 12", () => { /* ... */ });
it("keeps maySay through detailsForCategory", () => { /* fields without it still return it trimmed */ });
```

- [ ] **Step 2: Run, expect FAIL** — `npx vitest run src/lib/products/__tests__/answers.test.ts`
- [ ] **Step 3: Implement.** Extract one private `mergeList(row, incoming, max, suggest: boolean)` used by both the detail loop and `maySay`.
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Commit** — `feat(products): suggestions top a detail up to three and stop once a person has touched it`

### Task 3: The reading: no KB, the page's words, the check

**Files:**
- Modify: `src/prompts/product-read.ts`, `src/lib/products/read/clean.ts`, `src/lib/templates/schema.ts`, `src/lib/templates/rows.ts`, `src/lib/templates/fields.ts`
- Test: `src/prompts/__tests__/product-read.test.ts`, `src/lib/products/read/__tests__/clean.test.ts`, `src/lib/templates/__tests__/fields.test.ts`

**Interfaces — Produces:**
```ts
// templates/schema.ts
export type ScaffoldField = { key: string; name: string; hint: string; changes: boolean; suggest: boolean };
// FieldSchema gains suggest: z.boolean().default(false). rows.ts toField: suggest: r.suggest === true. fields.ts carries it.

// prompts/product-read.ts — version "2.0.0"
const readSource = z.enum(["page", "pictures", "suggested"]);
export const rawDetailsSchema = z.object({
  fixed: z.array(z.object({ key: z.string(), value: z.string(), source: readSource, quote: z.string() })),
  variable: z.array(z.object({ key: z.string(), values: z.array(z.object({ value: z.string(), source: readSource, quote: z.string() })) })),
  maySay: z.array(z.object({ claim: z.string(), source: z.enum(["page", "pictures"]), quote: z.string() })),
});
export function buildCategoryUser(categories, pageText: string | null): string;
export function buildDetailsUser(category, productType: string, pageText: string | null): string;
// a detail's line ends "(one answer)" or "(several)", then "[may be suggested]" when field.suggest

// read/clean.ts
export function quoteOnPage(quote: string, pageText: string | null): boolean;
export function cleanProductRead(category, picked, raw: RawDetails, pageText: string | null): Extract<ProductRead, { supported: true }>;
```

`PRODUCT_DETAILS_SYSTEM`, exact copy:

```
These are pictures of one product, and when there is one, the text of its page on a shop or the brand's site. Fill in each listed detail.

- Use only what the page says and what the pictures show or print. Where both say something, use the page.
- source is page when the page says it, pictures when a pack or a picture shows it.
- For source page, quote is the words from the page that support the answer, copied exactly, at most 15 words. For any other source, quote is empty.
- A detail that describes the product or what it does must come from a source. If no source says it, leave it out. Never guess.
- Put each detail marked "one answer" in the list named fixed, and each marked "several" in the list named variable. You may give one answer per source for a "one answer" detail.
- A "one answer" detail gets one short line. A "several" detail gets every separate value the sources support, each a phrase of a few words.
- Only a detail marked "may be suggested" can be suggested: it sets a scene and promises nothing about the product. For each of these, after what the sources give, add up to three values that fit this product and the people it is for, each with source suggested. A suggested "who" is a kind of person, never a skin or body concern. A suggested shot shows only what a camera can film: the pack, the texture, the product being used. Never a result on the skin or body.
- maySay: every separate thing the page or the pack claims the product does or is, each one short plain line, with its source and, for the page, its quote. Never suggest one.
- Ignore offers, prices, delivery, reviews, other products and the shop's menus.
```

`PRODUCT_CATEGORY_SYSTEM` gains one sentence: "When the page's text is given, take the name from it, without the size and without the shop's selling phrases."

`quoteOnPage`: lower-case both, turn every run of characters that is not a letter, a digit or `%` into one space, trim, then `includes`. An empty quote, or a null page, is false. Use `\p{L}\p{N}` with the `u` flag so a page in another script still matches.

`cleanProductRead` rules, on top of today's (category's own details only, limits, repeats):
- A `page` answer is kept only when `quoteOnPage` holds.
- A `suggested` answer is kept only when the detail's `suggest` is true.
- Single-line detail: the first surviving answer in the order page, pictures, suggested.
- List detail: surviving page values, then pictures values, then suggested values only while the list has fewer than `LIMITS.suggestTo`.
- `maySay`: surviving page claims then pictures claims, no repeats, each cut to `LIMITS.claim`, at most `LIMITS.claims`.

- [ ] **Step 1: Write the failing tests**

```ts
// clean.test.ts
const PAGE = "DERMDOC 2% Kojic Acid Night Cream.\nHelps target “dark spots” and\nhyperpigmentation. Sold by Purplle.";
it.each([
  ["helps target dark spots", true], ["Helps target \"dark spots\" and hyperpigmentation", true],
  ["2 % kojic acid", false], ["2% Kojic Acid", true], ["cures acne", false], ["", false],
])("quoteOnPage(%s) is %s", (q, want) => expect(quoteOnPage(q, PAGE)).toBe(want));
it("is false with no page", () => expect(quoteOnPage("anything", null)).toBe(false));

it("drops a page answer whose words are not on the page and falls back to the pictures", () => {
  const read = cleanProductRead(skin, picked, { fixed: [
    { key: "what_it_is", value: "A miracle cream", source: "page", quote: "miracle cream" },
    { key: "what_it_is", value: "Night cream", source: "pictures", quote: "" }], variable: [], maySay: [] }, PAGE);
  expect(read.fixed.what_it_is).toEqual({ value: "Night cream", source: "pictures" });
});
it("shows Not found when neither source survives", () => { /* only the failing page answer → key absent */ });
it("suggests only for a detail with the tick", () => {
  // skin fixture: who.suggest true, concern.suggest false
  const read = cleanProductRead(skin, picked, { fixed: [], maySay: [], variable: [
    { key: "who", values: [s("A student"), s("A new mum"), s("A runner"), s("A nurse")] },
    { key: "concern", values: [s("Acne")] }] }, PAGE);
  expect(read.variable.who.map((v) => v.value)).toEqual(["A student", "A new mum", "A runner"]);
  expect(read.variable.concern).toBeUndefined();
});
it("tops up to three after what the page gives", () => { /* one checked page value + three suggested → page value + two */ });
it("keeps a checked page claim and a pack claim, drops an unchecked one", () => { /* maySay */ });
// product-read.test.ts
expect(productReadPrompt.version).toBe("2.0.0");
expect(PRODUCT_DETAILS_SYSTEM).not.toMatch(/knowledge base/i);
expect(buildDetailsUser(skin, "Night cream", null)).not.toMatch(/The page:/);
expect(buildDetailsUser(skin, "Night cream", "PAGE TEXT")).toContain("The page:\nPAGE TEXT");
expect(buildDetailsUser(skin, "Night cream", null)).toMatch(/who — Who \(several\) \[may be suggested\]/);
```

- [ ] **Step 2: Run, expect FAIL.** Add `suggest` to the Skin fixture in `src/lib/templates/__tests__/fixtures.ts` (true for `who`, `moment_of_use`, `visible_on_camera`) and remove its `cant_claim` row.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, expect PASS; `npx tsc --noEmit` clean** (the admin editor compiles because `suggest` defaults to false; its tick comes in Task 8).
- [ ] **Step 5: Commit** — `feat(products): the reading takes the page's words, checks them, and may suggest scene details`

### Task 4: The reading job without the brand KB

**Files:**
- Modify: `src/lib/products/read/run.ts`, `start.ts`, `status.ts`, `types.ts`, `view.ts`, `src/lib/products/constants.ts`, `src/app/api/clients/[id]/products/readings/route.ts`, `src/services/products.service.ts`, `src/hooks/queries/products.ts`
- Test: `src/lib/products/read/__tests__/run.test.ts`, `start.test.ts`, `view.test.ts`, `src/app/api/clients/[id]/products/readings/route.test.ts`

**Interfaces:**
- Consumes (Task 6, declared here so this task compiles alone): `getProductPageWords(jobId: string, clientId: string): Promise<string | null>` from `src/lib/products/page/status.ts`. Create that file in this task with only this function and its job kind check; Task 6 fills in the rest.
- Produces:
```ts
export type ReadJobInput = { clientId: string; pictures: string[]; pageJobId: string | null };
export type ReadStatus = { ...as today; hasPage: boolean };
export function readSteps(hasPage: boolean): ReadonlyArray<{ now: string; done: string }>;
// with a page: Looking at the pictures… / Reading the product page… / Working out the category… / Filling in the details…
// done forms: Looked at the pictures / Read the product page / Worked out the category / Filled in the details
// without a page: the same list minus the second line. READ_STEPS is removed.
export function readingLines(status: ReadStatus | undefined, starting: boolean): StatusLine[]; // uses readSteps(status.hasPage)
export const mayStartReading: (a: { starting: boolean; live: boolean; pictures: number; uploading: boolean; pageLive: boolean }) => boolean;
productsService.startReading(clientId, body: { pictures: string[]; pageJobId: string | null }): Promise<{ jobId: string }>;
useStartProductReading(clientId) // mutate({ pictures, pageJobId })
export const PAGE_AGAIN = "Press Get pictures again.";
export const PAGE_TEXT_MAX = 40_000; // in constants.ts; Task 6 uses it too
```

`runProductRead`: drop `getActiveKBVersion`, `renderKbText` and every KB import. Load the pictures, the categories and, when `pageJobId` is set, `getProductPageWords` in one `Promise.all`. Pass the words (or null) to both prompts and to `cleanProductRead`. Set the "Reading the product page…" line only when there is a page. Cut the words to `PAGE_TEXT_MAX = 40_000` before sending.

The readings route: body gains `pageJobId: z.uuid().nullable().default(null)`. When it is set and `getProductPageWords` returns null, answer `apiError(PAGE_AGAIN, 400)` and start nothing.

- [ ] **Step 1: Write the failing tests**

```ts
// run.test.ts (stand-ins for generate, prepare, fetchImpl, and vi.mock of the page status module)
it("never reads the brand KB", async () => { /* @/lib/db/kb is vi.mock'ed to throw on any call; the read succeeds */ });
it("gives the page's words to both calls and to the check", async () => {
  pageWords.mockResolvedValue("Helps target dark spots");
  generate.mockResolvedValueOnce(categoryAnswer).mockResolvedValueOnce({ fixed: [], variable: [],
    maySay: [{ claim: "Targets dark spots", source: "page", quote: "helps target dark spots" }, { claim: "Cures acne", source: "page", quote: "cures acne" }] });
  const read = await runProductRead(JOB, deps);
  expect(read).toMatchObject({ supported: true, maySay: [{ value: "Targets dark spots", source: "page" }] });
  expect(textOf(generate.mock.calls[1])).toContain("The page:\nHelps target dark spots");
});
it("reads the pictures alone when there is no page", async () => { /* pageJobId null → pageWords not called */ });
// view.test.ts
expect(readSteps(false).map((s) => s.now)).toEqual(["Looking at the pictures…", "Working out the category…", "Filling in the details…"]);
expect(readingLines({ ...running, hasPage: true, phase: "Working out the category…" }, false).map((l) => l.text))
  .toEqual(["Looked at the pictures", "Read the product page", "Working out the category…"]);
expect(mayStartReading({ starting: false, live: false, pictures: 2, uploading: false, pageLive: true })).toBe(false);
// readings/route.test.ts
it("refuses a page that is not this client's", async () => { /* getProductPageWords → null ⇒ 400 "Press Get pictures again." and startProductRead not called */ });
it("starts with no page", async () => { /* body { pictures } ⇒ startProductRead called with pageJobId null */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Update the job-kind comment in `src/lib/jobs/types.ts` for `product-read` ("a product's page and pictures read into its details").
- [ ] **Step 4: Run each test file alone, expect PASS.**
- [ ] **Step 5: Commit** — `feat(products): Fill in details reads the page and the pictures, never the brand KB`

### Task 5: A GET that only reaches public addresses, and the pictures a page names

**Files:**
- Create: `src/lib/products/page/public-fetch.ts`, `src/lib/products/page/pictures.ts`, `src/lib/products/page/link.ts`
- Test: `src/lib/products/page/__tests__/public-fetch.test.ts`, `pictures.test.ts`, `link.test.ts`

**Interfaces — Produces:**
```ts
// link.ts
export const LINK_PROBLEM = "Paste the link to the product's page.";
/** The link as it will be read (trimmed, fragment dropped), or null when it is not an http(s) address with a dotted host, or is over 2000 characters. */
export function cleanProductLink(raw: string): string | null;

// public-fetch.ts
export class NotPublicError extends Error {}
export type Lookup = (host: string) => Promise<string[]>; // every address the host resolves to
export function isPublicAddress(ip: string): boolean;
export async function fetchPublic(href: string, opts: {
  fetchImpl?: typeof fetch; lookup?: Lookup; maxBytes: number; timeoutMs: number; headers?: Record<string, string>;
}): Promise<{ bytes: Buffer; contentType: string; url: string }>;

// pictures.ts
export type Candidate = { url: string; gallery: boolean };
export const PAGE_CANDIDATES_MAX = 40;
export function candidatePictures(page: {
  pageUrl: string; html: string; plainHtml: string;
  openGraph: ReadonlyArray<{ property: string; content: string }>; jsonLd: readonly unknown[];
}): Candidate[]; // gallery first, at most PAGE_CANDIDATES_MAX
```

`fetchPublic`: `https:` only (anything else throws `NotPublicError`); resolve the host with `lookup` (default `dns.promises.lookup(host, { all: true })`) and throw unless **every** address passes `isPublicAddress`; request with `redirect: "manual"`; follow at most 3 redirects, checking each new address the same way; abort at `timeoutMs`; read with `readUpTo` from `src/lib/templates/pull/fetch.ts` and throw when over `maxBytes`. `isPublicAddress` is false for: IPv4 `0/8`, `10/8`, `100.64/10`, `127/8`, `169.254/16`, `172.16/12`, `192.168/16`, `224/4` and above; IPv6 `::`, `::1`, `fc00::/7`, `fe80::/10`, and an IPv4-mapped address whose IPv4 part fails.

`candidatePictures`, the algorithm (regex over the strings; no HTML parser):
1. **Main picture:** the first `image` of a `jsonLd` entry whose `@type` is `Product` (a string, a list, or an object with `url`), else the `og:image`.
2. **Every address:** all absolute or page-relative image addresses in `html` and `plainHtml`, from `src`, `data-src`, each `srcset` entry, and any quoted string ending in `.jpg`, `.jpeg`, `.png`, `.webp` or `.avif` (with an optional query). `plainHtml` is scanned as text, scripts included. Unescape `&amp;` and `\/`. Resolve against `pageUrl`. Keep `https:` only.
3. **Leave out:** `.svg`, `.gif`, `data:`; an `<img>` whose `width` or `height` attribute is under 200; an address whose path contains `icon`, `logo`, `sprite`, `favicon`, `badge`, `payment`, `placeholder`, `avatar` or `flag` as a whole word.
4. **Same picture, other size:** two addresses are one picture when host (ignoring a leading label that ends in digits, such as `media6.`) and path match after dropping path segments that contain `:`, `,` or `=` and a trailing `-123x456` or `_123x` before the extension. Keep the one with the largest number read from an `h-`, `w-`, `width=` or `-NNNx` hint; with no hint, the first seen.
5. **Gallery:** a picture is the product's own when it is the main picture, or is named in the `Product` entry's `image`, or shares the main picture's folder (the same host-and-path key without its last segment). With no main picture, nothing is gallery.
6. **Order:** gallery pictures first. Within the gallery, a file name carrying a position (`_2_`, `-2.`, `_02`) sorts by it; otherwise the order first seen. Then the rest in the order first seen. Cut to `PAGE_CANDIDATES_MAX`.

- [ ] **Step 1: Write the failing tests**

```ts
// public-fetch.test.ts
it.each(["http://shop.example/a.jpg", "ftp://shop.example/a.jpg"])("refuses %s", async (u) =>
  await expect(fetchPublic(u, opts)).rejects.toBeInstanceOf(NotPublicError));
it.each(["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "172.20.0.1", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"])(
  "%s is not public", (ip) => expect(isPublicAddress(ip)).toBe(false));
it.each(["8.8.8.8", "151.101.1.1", "2606:4700::1111"])("%s is public", (ip) => expect(isPublicAddress(ip)).toBe(true));
it("refuses a host with one private address among public ones", async () => { /* lookup → ["8.8.8.8", "10.0.0.1"]; fetchImpl never called */ });
it("checks a redirect's address before following it", async () => { /* 302 → https://inner.example; lookup(inner) → 10.0.0.1 ⇒ rejects, one fetch call */ });
it("stops after three redirects", async () => { /* ... */ });
it("refuses a body over the limit", async () => { /* ... */ });

// pictures.test.ts — fixtures are short strings written here, shaped like the checked page
const main = "https://media6.shop-cdn.example/tr:h-750,w-750/static/img/product/403722/night-cream_1_display_17.jpg";
it("puts the product's gallery first, in the page's order, one size each", () => {
  const got = candidatePictures({ pageUrl, html: htmlWithOneGalleryAndFiveReviewPictures, plainHtml: plainWithTenGalleryInThreeSizesOutOfOrder,
    openGraph: [{ property: "og:image", content: main }], jsonLd: [] });
  expect(got.filter((c) => c.gallery)).toHaveLength(10);
  expect(got.slice(0, 3).map((c) => c.url)).toEqual([expect.stringContaining("_1_display"), expect.stringContaining("_2_display"), expect.stringContaining("_3_display")]);
  expect(got[0].url).toContain("h-750"); // the largest of the three sizes
  expect(got.slice(10).every((c) => !c.gallery)).toBe(true);
});
it("leaves out icons, logos, svgs and small images", () => { /* none of them in the result */ });
it("ticks nothing when the page names no main picture", () => expect(candidatePictures({ ...page, openGraph: [], jsonLd: [] }).some((c) => c.gallery)).toBe(false));
it("takes the main picture from a Product entry's image list", () => { /* jsonLd image: [a, b] ⇒ both gallery */ });
it("never returns more than 40", () => { /* 60 distinct ⇒ 40, every gallery one kept */ });
it("drops addresses that are not https", () => { /* ... */ });
// link.test.ts
it.each([["  https://shop.example/p/1#reviews ", "https://shop.example/p/1"], ["shop.example/p", null], ["javascript:alert(1)", null], ["https://localhost/p", null], ["", null]])(
  "cleanProductLink(%s)", (raw, want) => expect(cleanProductLink(raw)).toBe(want));
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement the three files.**
- [ ] **Step 4: Run each test file alone, expect PASS.**
- [ ] **Step 5: Commit** — `feat(products): find a page's pictures, gallery first, and fetch only from public addresses`

### Task 6: The page read

**Files:**
- Create: `src/lib/products/page/types.ts`, `run.ts`, `start.ts`, `view.ts`; fill in `status.ts`; `trigger/product-page-read.ts`
- Modify: `src/lib/products/constants.ts`, `src/lib/storage/index.ts`, `src/lib/jobs/types.ts`, `src/lib/jobs/reconcile.ts`
- Test: `src/lib/products/page/__tests__/run.test.ts`, `start.test.ts`, `view.test.ts`

**Interfaces:**
- Consumes: `candidatePictures`, `fetchPublic`, `NotPublicError` (Task 5); `runApifyActor`, `readApifyDataset` from `src/lib/asset-import/apify.ts`; `insertJob`, `startJob`, `setJobPhase`, `succeedJob`, `failJob`, `getJob`, `setJobRunId` from `src/lib/jobs/db.ts`.
- Produces:
```ts
// constants.ts
export const PRODUCT_PAGE_JOB_KIND = "product-page-read";
export const PRODUCT_PAGE_ACTOR = "apify~website-content-crawler";
export const PAGE_READ_BUDGET_MS = 120_000;
// PAGE_TEXT_MAX already exists (Task 4)
export const PAGE_PICTURES_MAX = 20;
export const PAGE_PICTURE_MIN_SIDE = 200;
export const PAGE_PLAIN_MAX_BYTES = 3 * 1024 * 1024;
export const PAGE_STEPS = [
  { now: "Opening the page…", done: "Opened the page" },
  { now: "Reading the page…", done: "Read the page" },
  { now: "Bringing in the pictures…", done: "Brought in the pictures" },
] as const;
export const PAGE_FAILED = "Couldn't read that page. Add pictures instead.";
export const PAGE_NO_PICTURES = "No pictures found on that page. Its words will still be used.";
// page/types.ts
export type PageJobInput = { clientId: string; url: string };
export type PagePicture = { url: string; gallery: boolean };            // url is this app's stored copy
export type PageRead = { url: string; title: string; text: string; pictures: PagePicture[] };
export type PageStatus = { status: JobStatus; phase: string | null; error: string | null; url: string; pictures: PagePicture[] | null; hasWords: boolean };
// page/start.ts
export const PAGE_COULD_NOT_START = "Couldn't start reading the page. Try again.";
export async function startProductPageRead(args: { clientId: string; orgId: string; userId: string; url: string }): Promise<{ jobId: string }>;
// page/status.ts
export async function getProductPageStatus(jobId: string, clientId: string): Promise<PageStatus | null>; // never returns the words
export async function getProductPageWords(jobId: string, clientId: string): Promise<string | null>;   // null unless this client's, this kind, succeeded
// page/run.ts
export async function runProductPageRead(jobId: string, deps?: { fetchImpl?: typeof fetch; lookup?: Lookup; runActor?: typeof runApifyActor; readDataset?: typeof readApifyDataset; measure?: (bytes: Buffer) => Promise<{ width: number; height: number; format: string } | null> }): Promise<PageRead | null>;
// page/view.ts
export function pageLines(status: PageStatus | undefined, starting: boolean): StatusLine[];
export const isPageLive: (status: PageStatus | undefined) => boolean;
// storage/index.ts
export async function uploadProductPicture(args: { clientId: string; id: string; ext: string; body: Buffer; contentType: string }): Promise<string>; // _upload(pathForProductPicture(args), …).url
```

`runProductPageRead`, in order (only a `queued` job is read; any throw ends in `failJob(jobId, PAGE_FAILED)` and a `console.error("[product-page-read] …", { jobId, error })`):
1. `startJob(jobId, "Opening the page…")`. Token from `process.env.APIFY_TOKEN`; missing throws.
2. In one `Promise.all`: `runActor(PRODUCT_PAGE_ACTOR, <the input in "What the crawler returns">, { token, deadlineMs: PAGE_READ_BUDGET_MS, recordFor: { orgId, clientId, userId }, startError: (s) => \`Apify could not read the page (HTTP ${s}).\` })`, and the plain page: `fetchPublic(url, { maxBytes: PAGE_PLAIN_MAX_BYTES, timeoutMs: 15_000, headers: { "User-Agent": <a current desktop Chrome string> } })`, whose failure of any kind becomes an empty string.
3. `setJobPhase(jobId, "Reading the page…")`. Read the dataset; no item, or an item with neither `markdown` nor `text`, throws. `text` = `markdown ?? text`, cut to `PAGE_TEXT_MAX`. `title` = `metadata.title ?? ""`.
4. `setJobPhase(jobId, "Bringing in the pictures…")`. `candidatePictures(...)`. Download them 4 at a time with `fetchPublic(c.url, { maxBytes: PRODUCT_PICTURE_MAX_SIZE, timeoutMs: 20_000 })`, in candidate order, stopping once `PAGE_PICTURES_MAX` are kept. A picture is kept when `measure` (default: `sharp(bytes).metadata()`) says it is jpeg, png, webp or avif with both sides at least `PAGE_PICTURE_MIN_SIDE`; it is stored with `uploadProductPicture` under a new `randomUUID()` and the format's extension. Anything else, and any error, skips that picture.
5. `succeedJob(jobId, { url, title, text, pictures }, pictures.length ? "Pictures ready" : PAGE_NO_PICTURES)`.

`trigger/product-page-read.ts` mirrors `trigger/product-read.ts` exactly (dynamic imports, `maxDuration: 300`, `retry: { maxAttempts: 1 }`, `onFailure` fails a still-live job with `PAGE_FAILED`). Add `"product-page-read"` to `JobKind` (comment: "Add product (D685): one product page read into its words and pictures. Belongs to the brand.") and to `RECONCILED_JOB_KINDS`.

- [ ] **Step 1: Write the failing tests**

```ts
// run.test.ts — every outside call is a stand-in; storage is vi.mock'ed
it("stores the words, and the pictures gallery first", async () => {
  const read = await runProductPageRead(JOB, depsFor({ item: purplleLikeItem, plain: plainWithTenGallery }));
  expect(read!.pictures).toHaveLength(15);                       // 10 gallery + 5 others in the fixture
  expect(read!.pictures.slice(0, 10).every((p) => p.gallery)).toBe(true);
  expect(read!.pictures.every((p) => p.url.startsWith(STORAGE))).toBe(true);
  expect(succeedJob).toHaveBeenCalledWith(JOB, expect.objectContaining({ text: expect.stringContaining("Kojic") }), "Pictures ready");
});
it("offers 20 at most and never drops a gallery picture for another", async () => { /* 12 gallery + 30 others ⇒ 20, first 12 gallery */ });
it("skips a picture that is too small, is not an image, or cannot be fetched", async () => { /* measure → 150x150 / null / fetchPublic rejects */ });
it("succeeds with no pictures and says so", async () => {
  await runProductPageRead(JOB, depsFor({ item: { ...purplleLikeItem, html: "", metadata: { title: "T", openGraph: [], jsonLd: [] } }, plain: "" }));
  expect(succeedJob).toHaveBeenCalledWith(JOB, expect.objectContaining({ pictures: [] }), PAGE_NO_PICTURES);
});
it("still reads the page when the plain request fails", async () => { /* fetchPublic(page url) rejects ⇒ succeeds from the crawler's html */ });
it("fails with one sentence when the page has no words", async () => expect(failJob).toHaveBeenCalledWith(JOB, PAGE_FAILED));
it("records the read's cost against the client", async () => expect(runActor.mock.calls[0][2].recordFor).toEqual({ orgId: ORG, clientId: CLIENT, userId: USER }));
it("reads only a queued job", async () => { /* status running ⇒ null, runActor not called */ });
// start.test.ts mirrors read/__tests__/start.test.ts: inserts kind "product-page-read", triggers "product-page-read", fails the job with PAGE_COULD_NOT_START when the trigger throws.
// status: getProductPageStatus never includes `text`; hasWords true only when succeeded with text; another client's job ⇒ null.
// view.test.ts: pageLines running at "Reading the page…" ⇒ ["Opened the page", "Reading the page…"]; succeeded with no pictures ⇒ [PAGE_NO_PICTURES as done]; failed ⇒ [error].
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run each test file alone, expect PASS; `npx tsc --noEmit` clean.**
- [ ] **Step 5: Commit** — `feat(products): read a product's page in the background into words and pictures`

### Task 7: Routes, service and query hooks for the page; saving the page with the product

**Files:**
- Create: `src/app/api/clients/[id]/products/pages/route.ts`, `pages/route.test.ts`, `pages/[jobId]/route.ts`, `pages/[jobId]/route.test.ts`
- Modify: `src/services/products.service.ts`, `src/hooks/queries/products.ts`, `src/lib/db/products.ts`, `src/app/api/clients/[id]/products/route.ts`, `src/app/api/clients/[id]/products/[productId]/route.ts`, `src/lib/permissions/route-coverage.test.ts`
- Test: the two new route tests, and the two existing product route tests

**Interfaces — Produces:**
```ts
// POST /api/clients/:id/products/pages { url } → 202 { jobId }   need: "generate"
//   cleanProductLink(url) null ⇒ 400 LINK_PROBLEM; a start that throws ⇒ 502 PAGE_COULD_NOT_START
// GET  /api/clients/:id/products/pages/:jobId → PageStatus       need: "view"; not a uuid or not this client's ⇒ 404
productsService.startPage(clientId, url): Promise<{ jobId: string }>;
productsService.pageStatus(clientId, jobId): Promise<PageStatus>;
productKeys.page(clientId, jobId) // ["products", clientId, "page", jobId]
useStartProductPage(clientId)      // mutation
useProductPageStatus(clientId, jobId: string | null) // polled with pollWhileLive(isPageLive(data), error), retry: retryDraftStatus
// db/products.ts: addClientProduct and saveClientProduct write page_url and page_job_id from form.page (both null when it is null)
```

Both product write routes: when `form.page` is set and `getProductPageStatus(form.page.jobId, clientId)` is null, answer `apiError(PAGE_AGAIN, 400)`. Run that check in the same `Promise.all` as the route's existing category read. The stored `page_url` is the job's own `url`, never the browser's.

- [ ] **Step 1: Write the failing tests** — for each route: the happy path, a bad link (400, nothing started), another client's job (404), a non-uuid job id (404, database not asked), a start that throws (502). For the product routes: a `page` whose job is another client's is refused with 400 and nothing is written; a valid one is written with the job's url; `page: null` writes two nulls.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Register both new routes in `route-coverage.test.ts` the way the readings routes are registered.
- [ ] **Step 4: Run each test file alone, expect PASS.**
- [ ] **Step 5: Commit** — `feat(products): routes and hooks for reading a page, and a product keeps its page`

### Task 8: The migration, the category's tick, the docs

Load the `database-schema` skill first.

**Files:**
- Create: `supabase/migrations/0126_product_page_link.sql`, `src/lib/products/migration-0126.test.ts`
- Modify: `src/components/admin/templates/product-details-editor.tsx`, `src/lib/admin/templates-page.ts` (only if `detailsSummary` needs the new key to compile), `docs/database-schema.md`, `docs/auth-production-migration.md`
- Test: `src/components/admin/__tests__/product-details-editor.test.tsx`, the migration test

Check `git ls-tree --name-only origin/staging supabase/migrations/ | tail -3` first; if `0126` is taken, use the next free number everywhere.

The migration, idempotent, ending with `notify pgrst, 'reload schema';`:
- `alter table client_products add column if not exists page_url text, add column if not exists page_job_id uuid references background_jobs(id) on delete set null;`
- `create index if not exists client_products_page_job_idx on client_products (page_job_id) where page_job_id is not null;`
- One `update template_categories … where key = 'skin'` that rebuilds `fields`: every element except the one with `key` `cant_claim`, each given `suggest` = (`key` in `who`, `moment_of_use`, `visible_on_camera`), in the order they had. Written like `0124`'s rebuild (`jsonb_agg(… order by ord)` over `jsonb_array_elements(fields) with ordinality`).
- No other category is touched: a detail with no `suggest` key reads as false.

No new table: the link and its job are one value each per product (columns), and the claims live in the `details` jsonb that already holds every answer.

The editor: each row gains a second `Checkbox` with a `Label`, shown as "Suggest when not found" when on and "Only when found" when off, `aria-label` `` `Suggest ${called} when not found` ``. Add its column to `ROW` and a header cell "When not found". Add one sentence to the paragraph: "Tick Suggest when not found only for details that set a scene, such as who uses it or when: the app never suggests a fact." A new detail starts with `suggest: false`.

- [ ] **Step 1: Write the failing tests**

```ts
// migration-0126.test.ts — reads the file as text, like migration-0125.test.ts
expect(sql).toMatch(/add column if not exists page_url text/);
expect(sql).toMatch(/page_job_id uuid references background_jobs\(id\) on delete set null/);
expect(sql).toMatch(/create index if not exists client_products_page_job_idx/);
expect(sql).toMatch(/cant_claim/);
expect(sql).toMatch(/'who', 'moment_of_use', 'visible_on_camera'/);
expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true);
// product-details-editor.test.tsx
it("ticks Suggest when not found", () => { /* find byLabel("Suggest Who when not found"), fire onCheckedChange(true) ⇒ onChange with who.suggest true and every other field unchanged */ });
it("adds a detail that is not suggested", () => { /* Add a detail ⇒ last field { name: "", hint: "", changes: false, suggest: false } */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Write the migration and the editor change.**
- [ ] **Step 4: Update the docs.** `docs/database-schema.md`: bump "up to **0126**", add the two columns, the index, `details.maySay`, the sources `page` and `suggested`, the `suggest` key on a category's fields, and the job kind `product-page-read` whose `result` holds the page's words and pictures. `docs/auth-production-migration.md`: a "Migration 0126" section with apply order (after 0125), verify queries (Skin has 8 details, none keyed `cant_claim`, 3 with `suggest` true; `client_products` has both columns) and rollback (drop the index and the two columns; the Skin change is not rolled back).
- [ ] **Step 5: Run the tests and `npx vitest run src/lib/db/schema-map.test.ts`, expect PASS.**
- [ ] **Step 6: Commit** — `feat(templates): migration 0126, a detail can be suggested, Skin drops Can't claim`

### Task 9: The screen

**Files:**
- Create: `src/components/template-reels/use-product-page.ts`, `product-link-field.tsx`, `page-pictures-grid.tsx`, `product-claims.tsx`, `src/lib/products/page/choose.ts`
- Delete: `src/components/template-reels/product-link-placeholder.tsx`
- Modify: `use-add-product-form.ts`, `product-pictures-panel.tsx`, `product-details-panel.tsx`, `product-reel-rows.tsx`, `add-product.tsx`, `src/components/admin/templates/product-types-input.tsx`, `src/lib/products/read/view.ts`
- Test: `src/lib/products/page/__tests__/choose.test.ts`, `src/lib/products/read/__tests__/view.test.ts`, `src/components/template-reels/__tests__/add-product.test.tsx`

**Interfaces:**
- Consumes: `useStartProductPage`, `useProductPageStatus` (Task 7); `pageLines`, `isPageLive` (Task 6); `cleanProductLink`, `LINK_PROBLEM` (Task 5); `addClaim`, `removeClaim` (Task 2).
- Produces:
```ts
// page/choose.ts — pure
/** The offered pictures to tick when a page's pictures first arrive: gallery ones, in order, that fit under PRODUCT_PICTURES_MAX. Empty when the product already has one of the offered pictures. */
export function firstGuess(offered: readonly PagePicture[], have: readonly ProductPicture[]): ProductPicture[];
/** Ticking adds at the end; unticking removes. Null when a 13th is ticked. */
export function togglePicture(pictures: readonly ProductPicture[], url: string): ProductPicture[] | null;
export const PICTURES_FULL = `A product holds ${PRODUCT_PICTURES_MAX} pictures.`;
/** The product's pictures that the page did not offer: shown as "Your pictures". */
export function ownPictures(pictures: readonly ProductPicture[], offered: readonly PagePicture[]): ProductPicture[];

// use-product-page.ts
export function useProductPage(args: { clientId: string; saved: ProductPage | null; onArrived: (page: ProductPage, offered: PagePicture[]) => void }): {
  link: string; setLink: (v: string) => void; problem: string | null;
  get: () => void; canGet: boolean; lines: StatusLine[]; live: boolean;
  page: ProductPage | null; offered: PagePicture[]; needsGet: boolean; // a link typed that Get pictures has not read
};
// ProductTypesInput gains an optional prop: noteFor?: (value: string) => string | undefined — a small muted word inside that chip.
```

Behaviour to build:
- **The address.** The page read's id is `?page=<jobId>`, beside `?job=`. A saved product with no `?page=` uses `product.page.jobId`. Every `router.replace` that sets `job` keeps `page`, and the reverse; `addressAfterSave` drops both. Write one helper in `read/view.ts`, `addressWith(pathname, params: { job?: string | null; page?: string | null })`, and use it everywhere an address is built.
- **Get pictures.** Disabled while the link is empty, a page read is live, or a reading is live. A link that `cleanProductLink` rejects shows `LINK_PROBLEM` under the field and sends nothing. On success the address gains `?page=`. While live, `ThreadStatusLines` shows `pageLines` under the field and "You can leave this page; the pictures will be here when you come back."
- **When a page's pictures arrive** (`onArrived`, once per job id): set `form.page`, then add `firstGuess(offered, form.pictures)` to the form's pictures. A page this browser did not start (the page was opened again) does the same only when `firstGuess` is non-empty, so a reload before Fill in details shows the first guess again and a reload after it changes nothing. These go into `baseline` too, as a reopened reading's pictures do today.
- **The grid** (`page-pictures-grid.tsx`): header "From the page · {chosen} of {offered.length} chosen" and "12 at most". Each tile is the picture with a `Checkbox` (`aria-label` "Use picture N"); ticked means its url is in the form's pictures. A 13th tick is refused with `toast.error(PICTURES_FULL)`. With no offered pictures and a succeeded read, the line under the field already says `PAGE_NO_PICTURES`.
- **Your pictures.** The existing `PictureSlotGrid` shows `ownPictures(...)` and the uploads, under the label "Your pictures" when a page has offered any; with no page it is exactly as today. `room` counts every picture, from both.
- **A new link** on a product that already has a page: the old offered grid goes when the new read succeeds; pictures already in the form stay and show under Your pictures.
- **Fill in details.** `fill()` sends `{ pictures, pageJobId: page?.jobId ?? null }`. It is held while a page read is live (`pageLive`). When `needsGet`, a muted line by the button says "Press Get pictures to use this page."
- **The details panel.** Before a reading, "Fills in from" lists the product page (its host, note "Read" or "Not added") and the pictures; the brand KB row goes. After, the line under the name reads "Filled in from the product page and N pictures" or "Filled in from N pictures". Replace the intro sentence on `add-product.tsx` with "Paste the product's page or upload its pictures. We fill in the details; check them and add what's missing. Already added? Choose it instead."
- **Suggested values.** `ProductReelRows` passes `noteFor={(v) => (source of v is "suggested" ? "Suggested" : undefined)}`. Single-line rows already show their source through `sourceLabel`.
- **Claims** (`product-claims.tsx`): a section under "For the reels" with the label "What a reel may say about it" and the muted line "Only what the page or the pack says. Reels claim nothing else." It reuses `ProductTypesInput` with `maxLength={LIMITS.claim}`, `chipLabel="Add"`, `inputLabel="Add what a reel may say"`, `noteFor` giving "You" for a person's line. Add and remove go through `addClaim` / `removeClaim`.
- **Split the hook.** Everything about the page read lives in `use-product-page.ts`. If `use-add-product-form.ts` is still over about 200 lines, move the reading's follow-and-offer logic (the `onStatus` effect and its refs) to `use-product-reading.ts`.

- [ ] **Step 1: Write the failing tests**

```ts
// choose.test.ts
const offered = [g("a"), g("b"), g("c"), o("x"), o("y")]; // g: gallery, o: not
it("ticks the gallery, in order", () => expect(firstGuess(offered, [])).toEqual([{ url: "a" }, { url: "b" }, { url: "c" }]));
it("ticks only what fits under 12 and never touches uploads", () => {
  const ten = Array.from({ length: 10 }, (_, i) => ({ url: `up${i}` }));
  expect(firstGuess(offered, ten)).toEqual([{ url: "a" }, { url: "b" }]);
});
it("ticks nothing when the product already has one of them", () => expect(firstGuess(offered, [{ url: "b" }])).toEqual([]));
it("ticks nothing when the page names no gallery", () => expect(firstGuess([o("x")], [])).toEqual([]));
it("refuses a 13th", () => expect(togglePicture(twelve, "x")).toBeNull());
it("unticks", () => expect(togglePicture([{ url: "a" }, { url: "b" }], "a")).toEqual([{ url: "b" }]));
it("shows what the page did not offer as yours", () => expect(ownPictures([{ url: "a" }, { url: "up" }], offered)).toEqual([{ url: "up" }]));
// view.test.ts
expect(addressWith("/p", { job: "J", page: "P" })).toBe("/p?job=J&page=P");
expect(addressWith("/p", { job: null, page: "P" })).toBe("/p?page=P");
expect(addressWith("/p", {})).toBe("/p");
// add-product.test.tsx (the existing element-tree style; hooks are not rendered here)
it("shows a page's pictures with the gallery ticked and a count", () => { /* PagePicturesGrid({ offered, pictures: [a,b,c] }) ⇒ text "From the page · 3 of 5 chosen", three checked boxes */ });
it("marks a suggested value", () => { /* ProductReelRows with a suggested value ⇒ its chip carries "Suggested" */ });
it("shows no brand KB anywhere on the panel", () => { /* the rendered details panel's text has no "brand KB" */ });
it("says a page with no pictures still gives its words", () => { /* pageLines for a succeeded read with pictures [] */ });
```

- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Build it.** Before writing any markup, read `src/components/scripts/picture-slot-grid.tsx` and `src/components/admin/templates/product-types-input.tsx`: the tile and chip looks come from them and are extended with a prop, never copied.
- [ ] **Step 4: Run each test file alone, expect PASS; `npx tsc --noEmit` and eslint on the touched files clean.**
- [ ] **Step 5: Count the calls** and write the answer in the commit body: opening Add product makes no new request; a page read adds one start and one status poll every 1.5 s only while live; ticking a picture makes none.
- [ ] **Step 6: Commit** — `feat(products): paste a product's page, pick its pictures, see suggestions and claims`

### Task 10: The checks that go

**Files:**
- Modify: `src/app/clients/[id]/scripts/(library)/page.tsx`, `src/app/clients/[id]/scripts/template/page.tsx`, `src/app/clients/[id]/scripts/template/products/[productId]/page.tsx`, `src/components/scripts/scripts-library.tsx`
- Test: `src/lib/products/read/__tests__/page-rules.test.ts` (it pins these pages' rules today; read it first)

Changes:
- All three pages: remove `redirectUnlessKbReady(client)` and its import. Replace the D503 comment on the Scripts page with: "D681: the Scripts page opens without a brand KB, for now. Writing a script still needs it (the scripts route refuses)."
- The two template pages: remove the `scriptsLocked` redirect and its import.
- `scripts-library.tsx`: From a template shows whenever `templates` is true (drop `&& !locked`).
- Leave untouched: `src/app/api/clients/[id]/scripts/route.ts` (still refuses a new script with no KB), `scripts/[scriptId]/page.tsx`, the canvases and avatars pages.

- [ ] **Step 1: Update the failing tests** — `page-rules.test.ts` asserts: none of the three pages' source contains `redirectUnlessKbReady` or `scriptsLocked(` followed by a redirect; `scripts/[scriptId]/page.tsx` and the avatars pages still contain `redirectUnlessKbReady`. A `scripts-library` test: with `templates` true and `locked` true, From a template is rendered.
- [ ] **Step 2: Run, expect FAIL. Step 3: Make the changes. Step 4: Run, expect PASS.**
- [ ] **Step 5: By hand, on a client whose brand KB is not ready** (`npm run dev`): the Scripts page opens; From a template opens Add a product; New script says "Set up the Brand KB first." and creates nothing. If New script fails silently, make the existing error path show that sentence as a toast and say so in the commit.
- [ ] **Step 6: Commit** — `feat(scripts): the Scripts page and Add product open without a brand KB, for now`

### Task 11: Whole-flow checks and the handoff

- [ ] **Step 1:** `npx tsc --noEmit`; `npx eslint src trigger` shows nothing new in files this plan touched; the whole vitest suite, then any timed-out file again alone. Only the four old failures remain.
- [ ] **Step 2:** Grep the touched files for `brand KB`, `brand_kb`, `kbText`, `renderKbText`: the only hits left are the `brand_kb` source value, its `Brand KB` label and their tests.
- [ ] **Step 3: Update `docs/superpowers/specs/2026-12-16-template-reels-handoff.md`:** this slice as built; next ADR **D686**, next migration **0127**; owed by Cyril: apply `0126` to staging, deploy the new task (a push to `staging` does it), put a working `APIFY_TOKEN` where the staging app and its Trigger project read it, name the pages for the click-through; the click-through list below; every call made while building that the spec did not pin.
- [ ] **Step 4: Commit** — `docs(templates): handoff after the product page link`
- [ ] **Step 5: Tell Cyril it is ready for the click-through, and ask before pushing.**

**Click-through (Cyril, after `0126` and the deploy), on each page he names:**
- Paste the link, Get pictures: the three lines move; the gallery arrives first and ticked; 20 at most.
- Untick one, tick a non-gallery one, upload one: the count is right; a 13th is refused.
- Fill in details: no "Reading the brand KB" line; Where to buy comes from the page; Who, Moment of use and Visible on camera show values marked Suggested; "What a reel may say about it" is filled; no "Can't claim" row.
- Remove a suggestion, press Fill in details again: no new suggestion in that row.
- Add product, open it again: the link and the pictures are there; Get pictures works again.
- A page that refuses to be read: one sentence, upload still works.
- A client with no brand KB: Scripts opens, From a template works, New script says why not.
