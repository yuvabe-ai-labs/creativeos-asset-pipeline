# A product being added shows in the Reels list — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A product whose page or details are being read is listed with the reels, so the work can be found again after leaving the Add product screen.

**Design (approved by Cyril, 2026-12-30: "yes go ahead and build it").** The reading of a product is two background jobs (`product-page-read`, then `product-read`) that only the Add product screen's address points at; the product is saved only on a press. The Reels list, inside a brand and across brands, now also reads those jobs:
- While a job runs: a row under "The app is working" with the pasted link and the job's own line.
- Read finished, product not saved: under "Needs you", "Finish adding the product".
- Failed, or live for over 10 minutes: under "Needs you", with the screen's own failure words.
- Gone once a product of the brand has that page read or that link, or after 24 hours.
- The row opens the Add product screen at that read (`?page=…&job=…`).

**Approaches.** (1) Put the rows in the reels list's own answer: one request, but the list's type changes in every reader. (2) A resource of its own (chosen): one more request per list, nothing existing changes shape, it polls only while a product is being read. (3) Save a draft product row as soon as a link is pasted: a real "product in progress", but a schema change and a different Add product flow.

**Tech Stack:** TypeScript, Vitest, Supabase (no migration: `background_jobs` has `(client_id, kind, created_at desc)`), TanStack Query.

## Global Constraints

- A fixed number of queries whatever the number of rows; nothing per row (rule 1). The page's words (`result`) are never selected (rule 8).
- A failed read of the jobs fails the request; it is never "no products" shown as fact over a list that had some (rule 13: the query keeps its last data).
- The row is the reel row's look: one shared shell, not a second design. shadcn controls only.
- Not included, and said so: a reading from pictures alone (no link, so nothing ties it to a saved product); ideas being written at step 2; a mock on the canvas (the row reuses the reel row as drawn).

## Review Focus

- The same link read twice: one row, the newest.
- A re-read of a product that is already saved (same link): no row.
- A page read that succeeded and a details read that failed: "Needs you" with the details' failure words.
- A person on two brands: the home list shows only their brands' rows.
- A list with products being added and no reels: the rows show, not "No reels yet".

---

### Task 1: What is in progress (pure)
**Files:** create `src/lib/products/progress.ts`, `src/lib/products/__tests__/progress.test.ts`.
**Produces:** `ProductInProgress = { id; clientId; clientName; clientSlug; title; group: "working" | "needs_you"; label; failed; startedBy; href; createdAt }`; `productsInProgress({ jobs, saved, brands, names, now }): ProductInProgress[]`; `linkTitle(url)`; `PRODUCT_PROGRESS_WINDOW_MS` (24 h), `PRODUCT_PROGRESS_STUCK_MS` (10 min), `PRODUCT_READY_LABEL = "Finish adding the product"`; `productsPollMs(rows)`.
- [ ] Failing tests for every line of the design and of Review Focus 1–3 → implement → pass → commit.

### Task 2: The read, the two routes, the query layer
**Files:** create `src/lib/db/products-progress.ts` (+ test), `src/app/api/clients/[id]/products/in-progress/route.ts` (+ test), `src/app/api/products/in-progress/route.ts` (+ test); modify `src/services/products.service.ts`, `src/hooks/queries/products.ts`.
**Produces:** `listProductsInProgress({ clientIds, orgId }): Promise<ProductInProgress[]>` (jobs, then in parallel the brands' products' `page_url, page_job_id`, the brands, the names); `productsService.inProgress(clientId)` / `.allInProgress()`; `productKeys.inProgress(clientId)` / `.allInProgress()`; `useProductsInProgress(clientId)`, `useAllProductsInProgress()` polling by `productsPollMs`; `useAddProduct` also invalidates the brand's in-progress key.
- [ ] Failing tests (query count fixed; `result` never selected; empty `clientIds` asks nothing; routes 200 with the list and never a raw error) → implement → pass → commit.

### Task 3: The list shows them
**Files:** create `reels-list/list-row-shell.tsx`, `reels-list/product-progress-row.tsx`; modify `reel-list-row.tsx` (uses the shell), `reels-list.tsx`, `use-reels-view.ts`, `brand-reels.tsx`, `home-reels.tsx`, their tests.
- [ ] Failing tests (a working row under "The app is working" with its line and link; a ready one under "Needs you"; the group counts include them; products alone are not "No reels yet"; the reel rows' markup unchanged) → implement → pass.
- [ ] Whole suite, `tsc`, lint on touched files → commit. Then stop and ask Cyril before merging to `staging`.

## After the review (2026-12-30)

A fresh reviewer found four cases where a row showed when it should not. What changed:

- **Get pictures pressed again.** The new read's job keeps the id of the read it replaced (`replaces`). The list drops the replaced read, whatever the two links are.
- **A read started from a saved product's screen.** Its job keeps that product's id (`productId`). It is never listed: that product is not being added.
- **A read that failed.** It is dropped once the brand has added a product after it. My call: a failed read is saved with nothing, so nothing ties it to the product added from pictures instead. If two people add products for one brand at once, one person's failed row can go early.
- **The whole agency's list.** The jobs are always asked for by brand, which the existing index covers. For an owner the agency's brands are read first. Still no migration.
- Fill in details and saving a product now refresh both lists.

Left as they are: the Reels tab count does not count product rows; the list calls a read stopped after 10 minutes while the Add product screen can wait longer; a viewer sees a row they cannot finish; a failed load of the product rows shows nothing; at most 200 jobs a day are read.
