# Reels from a template: handoff (updated 2026-12-17)

Short reels at scale: a product becomes up to 3 reels of about 20 s, from a template instead of a script.

## To start a new conversation

> Read `.claude/worktrees/template-reels/docs/superpowers/specs/2026-12-16-template-reels-handoff.md`
> and continue: write the design spec for slice 3, show it to me, then the plan, then build it. Then
> the same for slice 4. One slice at a time.

## Where it stands

| Slice | State |
|---|---|
| 1 · Templates admin | **Built**, reviewed. Migration `0119` applied on staging. Not clicked through yet |
| 2 · Add product | **Built**, reviewed. Migration `0120` **not applied yet**; Skin must be switched on in Admin › Templates. Not clicked through yet |
| 3 · Concept, ideas, assets, rough boards, the Reels list | No design spec, no plan, not built |
| 4 · Make it: the clip, Send for client review, Make it again, clip versions | No design spec, no plan, not built. Hold its spec until the clip-quality test |

Branch `feat/template-reels` in `.claude/worktrees/template-reels`. **Not pushed; ask before pushing.**

## Read these

| What | Where |
|---|---|
| Design spec | `docs/superpowers/specs/2026-12-09-template-reels-design.md` (§4 slice 2, §5–§7 slice 3, §8 slice 4) |
| Decisions | D644–D661, roadmap §7. Next free: **D662** |
| Screens | https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Make a reel 1" to "5" and "Reels in progress" |
| Slice 1 plan (the model for the next plans) | `docs/superpowers/plans/2026-12-09-template-reels-1-admin.md` |
| Slice 1 database | `docs/superpowers/specs/2026-12-16-template-reels-database-schema.md` |
| Slice 2 design spec and plan | `docs/superpowers/specs/2026-12-17-template-reels-add-product-design.md`, `docs/superpowers/plans/2026-12-17-template-reels-2-add-product.md` |
| Slice 2 code | `src/lib/products/`, `src/lib/db/products.ts`, `src/prompts/product-read.ts`, `trigger/product-read.ts`, `src/app/api/clients/[id]/products/`, `src/hooks/queries/products.ts`, `src/components/template-reels/`, pages under `src/app/clients/[id]/scripts/template/` |
| Slice 1 code | `src/lib/templates/`, `src/lib/db/templates.ts`, `src/components/admin/templates/`, `trigger/template-concept-draft.ts` |

## Decided today, easy to get wrong

- **No canvas and no Review step** in this flow (D657). Make it only makes the clip.
- A made reel has **Send for client review** (the existing review link) and **Make it again**, which
  opens the board to redraw one shot or the whole board (D658).
- **Every clip made is kept as a version**, like on the canvas, for evals. The review link shows the
  latest. Boards are not versioned (D659).

## Rules for building

- Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"`
  (a lower-case `c:` folder breaks every vitest file).
- Cyril applies migrations; never run SQL. Next number is `0121`; check origin/staging first.
- Never commit `.env.example` or `.env.local`. Never copy from `spikes/`.
- Run locally from the worktree with `npm run dev` (app + Trigger.dev worker); `.env.local` points at staging.
- The canvas is public: read its live version right before publishing. Patch
  `C:\tmp\template-steps\project\*.dc.html` and preview with `render_only.py`; never run `go.py`.

## Open

- **Clip quality is untested and there is no fallback.** Test before planning slice 3: DermDoc's 20 s
  Night routine as one Seedance generation and as two joined. Costs credits; only works on hosted staging.
- What "finished" means: captions, on-screen text, music, logo.
- **Charging credits for every LLM call** (Cyril, 2026-12-17): wanted, app-wide, as a larger plan of
  its own. On the canvas's To do board. Fill in details takes no credits today (cost is recorded).
- The rest: spec §12 and §13.

## Slice 2, as built (2026-12-17)

- Each slice goes design spec, Cyril's approval, plan, approval, build.
- Upload only. A disabled "Product page link" field marks where pictures from a link will go (to do).
- Fill in details runs in the background (Trigger.dev task `product-read`: **needs a deploy**), reads
  the uploaded pictures and the brand KB, and never overwrites an answer a person gave.
- Category is never editable; product type always is. Products are found again only through
  "Choose an existing product"; there is no Products tab and no delete.
- Calls: the Scripts page adds one query; a new product's page reads categories and the brand's
  products once; a reading's status is asked for every 1.5 s while live and not otherwise; the
  product list loads only when the dialog opens.
- Checked: `tsc` clean, lint clean on the 71 files touched, the whole vitest suite passes except the
  four old failures below (many route tests time out when the suite runs in parallel on this
  machine; they pass when run one file at a time).
- **Not done: the click-through** (plan Task 9, step 4). It needs `0120` applied and Skin switched on.
- Calls made while building, for Cyril to confirm: a saved product whose category was later switched
  off still shows its details; wording nobody specified ("Saved", "Keep what's here" / "Replace",
  "Couldn't upload"); the picture grid is shared with the script page, so the first picture is marked
  "Main".
- Open: what a person does when the app picks the wrong category (matters once a second category is on).
- The whole-branch review said "ready with fixes"; its two real faults and four small ones are fixed
  (a run only pays while its job is still waiting; Choose an existing product asks before dropping
  unsaved answers).
- Questions for Cyril from that review: after "isn't supported yet" there is no way to try again on
  the same screen; a detail a new reading doesn't find keeps its older answer; a saved product whose
  type was removed from the category can't be saved until another type is picked; whether a dense
  back label reads correctly at the picture size sent (check on a real pack).
- Small review findings, not fixed: no server guard against starting two readings at once (the page
  blocks it); the breadcrumb and app navigation don't warn about unsaved answers; details read in but
  not yet saved don't count as unsaved; a 13th value on a row is dropped silently; a saved product
  can't be opened when every category is off; pictures land in upload order, not the order chosen;
  the list of removed values has no limit; `useProduct` has no reader yet; the "Leave without saving?"
  prompt and the hook's wiring are not rendered in any test (the repo has no browser test setup).

## Left over from slice 1

- A click-through, and reading one real reel (plan Task 12, step 5).
- Small review findings, not fixed: a video over 60 s drafts something Save refuses; re-running 0119
  after renaming a seeded concept adds it again; a database error right after a reading is queued can
  pay twice; the task does not re-check job kind or file size; ffmpeg has no timeout; clearing the
  length field shows a raw message; Replace video is briefly clickable as a reading starts.
- Four tests fail in files this branch never touched: `with-team.test.ts` (2), `model-page.test.tsx`,
  `video-edit/route.test.ts`.
- The branch is 3 commits behind origin/staging, whose own D644–D649 clash with ours: renumber on merge.
