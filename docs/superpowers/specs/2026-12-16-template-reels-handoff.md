# Reels from a template: handoff (updated 2026-12-22, after slice 4)

Short reels at scale: a product becomes up to 3 reels of about 20 s, from a template instead of a script.

## To start a new conversation

> Read `.claude/worktrees/template-reels/docs/superpowers/specs/2026-12-16-template-reels-handoff.md`
> and continue from "Slice 4: where it stands". Slices 3 and 4 are on `origin/staging` and
> migration `0128` is applied. Ask me how the staging click-through went, and for my answers to
> the calls under "Slice 4, as built".

## Slice 4: where it stands (2026-12-23, after the merge)

**Slices 3 and 4 are pushed and merged into `origin/staging`** (Cyril's yes, 2026-12-23). Branch
`feat/template-reels`, worktree `.claude/worktrees/template-reels`. Cyril applied `0128` on
2026-12-23. **Ask before every further push or merge.** Next migration **0130**. It has not been
clicked through: video only finishes on staging.

**The decisions were renumbered at the merge.** `origin/staging` had taken D687–D695 for the
multi-character dialogue work, so this branch's D687–D702 became **D696–D711** (each up by nine),
everywhere but the comments of the applied migrations `0127` and `0128`, which still say D691,
D692 and D702. Next ADR **D723** (check `origin/staging` first). Next migration **0130**.

**Since the merge (2026-12-25 and 26), on Cyril's staging click-through:**
- Make it no longer disappears on press: the section stays, locked, its button reading "Making the
  clip…"; the newest failed clip's reason shows there. Every step of a press and of the result
  coming back logs a `[reel-clip]` line (`src/lib/reels/clip/log.ts`), read in Vercel's runtime logs.
- Seedance refuses avif ("invalid image format … mov,mp4"): a product picture in avif is sent as a
  jpg copy (`src/lib/reels/clip/sendable.ts`). The first clip was made on staging after this.
- The board shows the clip: the choices on the left, the clip on the right with Make it under it
  (`make/clip-player.tsx`, shared with the clips page), and a link to the concept's own clip to
  compare. The header keeps a "See the clip" link once a clip exists.
- **The reel's avatar is one more picture of the reel, made before its board (D715).** See the ADR.
  `src/lib/reels/clip/avatar.ts` (`makeReelPerson`), `Reel.person`, `reelPersons` in
  `src/lib/db/generations.ts`, the step in `src/lib/reels/board/run.ts`, the reference in
  `board/draw.ts` and `board/sketch-prompt.ts`, and the costs in `src/lib/reels/cost.ts`. No
  migration. `Reel.madeAvatarIds` and creating a brand avatar from a reel are gone. The pictures
  group has two tabs, Product pictures and Main character.
- **Three steps, no clips page (D716).** `TEMPLATE_REEL_STEPS` is Product, Concept and ideas, Boards
  and clips. `make/making-reels.tsx`, `make/clip-card.tsx` and `makePath` are gone; the `/make`
  address redirects to the boards; the board header has no link; the Reels list opens the board.
- **A rule-breaking idea can be ticked and made (D717).** Its row keeps the "Breaks a rule: …"
  line; `canTick` only counts to three; the start route no longer refuses it. The script writer still gets the rules.
- **The concept comes before a rule (D718).** Every idea for a sunscreen was marked as breaking
  "Show the steps in the order the product is truly used", because the concept itself is out of
  use order and an idea must keep its shots. `src/prompts/reel-ideas.ts` and `reel-script.ts`
  (both now 1.1.0) say the concept's order is never a broken rule. Ideas already written keep
  their mark until Write ideas is pressed again. Not tried against the model.
- **Spoken lines keep a pace (D719).** A clip's voice ran at 2x: 98 words in 20 s. `src/lib/reels/pace.ts`
  holds the rule (2.5 words a second); `src/prompts/reel-script.ts` (1.2.0) gives it to the writer;
  `writeScript` counts and asks once more; `board/shot-row.tsx` marks a long line. Boards already
  written keep their lines, now marked. Not tried against the model. Asked for next: a check that
  watches a made clip and reports against its board (needs a spec).
- **An idea is a small story (D720).** `src/prompts/reel-ideas.ts` (1.2.0) asks for one person, a want and
  what is in the way, and one sentence built on "but" and "so": `ReelIdea.premise`, kept in the
  reel's `idea` JSON (`Reel.premise`), shown in `ideas/idea-row.tsx`, and given to the script
  writer (`reel-script.ts` 1.3.0). Came from comparing a template reel with a designers' canvas
  reel. Not tried against the model. Open: the concept reader does not record how a reel's voice
  works; the script is still written per shot.
- **A board's shots can be added, removed and moved (D721).** Migration `0129` adds
  `set_template_reel_shots(uuid, uuid[], uuid)`, which sets a reel's shots to the ids given, in order,
  deletes only the one shot it is told to, and refuses a change that does not name every other shot. `src/lib/db/reels.ts` has `setReelShots`, `insertReelShot` and
  `saveShotsChanges`; `canEditShots` in `rules.ts` says when it is allowed (ready, no clip being
  made). The rewrite to flow is a button, never automatic. Not applied; `0129` is owed.
- Not seen in a browser by Claude; `npm run build` not run (Cyril's dev server was in the folder).

**Owed, all Cyril's decisions:**

- **A Trigger.dev deploy for staging**, if merging does not do it: the staging Trigger project
  needs `template-reel-ideas` and `template-reel-board`. `video-generate` is already deployed and
  is not changed.
- **The click-through on staging**, listed under "Slice 4, as built".
- **Confirm or correct the calls** under "Slice 4, as built", above all the new Create avatar sentence.
- **The final whole-branch review** is done; its result and what is still open are under "Final
  review" below.

**What Cyril decided (do not ask again):**

- Models: Seedance 2.5, HappyWan, HappyWan Prime. One generation each, no joining.
- Shape: upright 9:16 by default, wide 16:9 as a choice, per reel.
- The clip is made from the shots' words, the product's pictures and the avatar. The sketches are
  only for seeing the shots, and the board says so. Each model gets the script in its own form.
- With Seedance the person unticks the product pictures that show a person. The app does not
  detect them.
- Avatar: Seedance uses Create avatar (Seedream, from the reel's "Who", kept in the brand's
  avatars). HappyWan and Prime show the product's pictures and Upload. Every model also offers the
  brand's existing avatars. No consent tick. Nothing is preset.
- A finished clip is what the model returns: no captions, on-screen text, music or logo.
- **Client review is not part of this slice.** One link per reel is decided for later (D709).
- A reel has one board and keeps every clip made as a version. Screens say "clip".
- Use the canvas's generation and version framework wherever it can take a reel.
- **D711 holds: a reel's clips are versions in the canvas's versions table, the reel as a second
  owner** (`node_id` optional, a `reel_id` column, a check that each version has exactly one). No
  hidden canvas per reel.

**Also open, not blocking:** a made reel opened from the Reels list opens the page with its
sibling reels (assumed); the voice is left to the model; HappyWan's own guide warns about
lip-sync and many cuts; an uploaded photo is offered only on the reel it was uploaded to.

**Traps:** video never completes on localhost, so slice 4 is clicked through on staging.
`npm run build` is the only check that catches a screen importing a server-only module (it passed
on the second run; see the checks under "Slice 4, as built").

The section "Next: slice 4, Make it" below is the earlier plan, kept for its reasoning.

## Next: slice 4, Make it (written 2026-12-22, late)

**Where things are.** Branch `feat/template-reels`, worktree `.claude/worktrees/template-reels`,
head `6133f03e`: 18 local commits on top of `1f46d7f5` (what `origin/staging` and
`origin/feat/template-reels` hold). **Nothing of slice 3 is pushed.** Cyril has not yet chosen
between merging into staging locally, pushing, or leaving the branch; ask before doing any of them.
Next ADR **D704**. Next migration **0128** (check `origin/staging` first).

Cyril ran slice 3 locally against the staging database on 2026-12-22 (`0126` and `0127` applied by
him; the two tasks ran through `npm run dev`): add a product, ideas, boards, redraw with a note.
"It works now." He did not report the click-through list item by item. The staging Trigger project
does not have `template-reel-ideas` and `template-reel-board` until the branch reaches `staging`.

**What slice 4 is.** From a rough board, make the clip: choose the video model, set the person on
screen, press Make it, get an about 20 s clip, then Send for client review or Make it again. It has
no design spec, no plan and no code. Start with the design conversation.

**Already decided (do not ask again):**

- No canvas and no Review step in this flow; Make it only makes the clip (D665).
- A made reel has Send for client review (the existing review link) and Make it again, which opens
  the board to redraw a shot or the whole board (D666).
- Every clip made is kept as a version, for evals; the review link shows the latest; boards are not
  versioned (D667).
- The person chooses the video model on screen, at Make it, for each reel on its own, beside the
  cost (D699).
- The person on screen follows the model (D698). Seedance: Create avatar only, made with Seedream,
  no upload (Seedance refuses a real face). Any other model: upload a photo, or choose one of the
  product's pictures.
- Everything is charged, and the cost line that runs through the flow gains the avatar and the clip
  (D700, D702). `ReelCostLine` and `sketchCredits` are where slice 3 does this.
- One Make it row under each board, no confirm, no "Not yet", cost on the button (Cyril, on the mock).
- Screens say "avatar", never "presenter"; never job, batch, generation, scaffold, fixed, variable.

**The boards:** Make it is board 4a,
https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-59ef20438841 ; the Make it row sits on
the rough boards, board 3a, https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-87905d457ee6 .
The three models drawn there are examples. Keep checking the boards against what is decided; they
may need rework before the spec.

**For Cyril to settle in the spec (not decided; do not assume):**

- **Which video models are offered**, and how each makes about 20 s: one generation, or several
  joined. The spike made real clips with Seedance and HappyWan outside the app; the side-by-side
  quality test under "Open" was never finished.
- **What the clip is made from**: the shots' words alone, or the rough sketches as pictures too,
  and the product's pictures.
- **The avatar**: where a created avatar is kept (the brand's existing avatars, or only this reel),
  whether one avatar serves all three reels of a page, and what changing the model does to an
  avatar already set (drawn as "clears it"; my call, not confirmed).
- **A concept with nobody on screen, or hands only**: what the avatar step shows.
- **What "finished" means**: captions, on-screen text, music, logo. Open since the first spec.
- **Make it again**: what it costs, and whether the earlier clip stays the one the client sees
  until the new one is ready.
- **Failure and refunds** for a clip that fails part-way when it is several generations.
- **The Reels list's Done group** (empty until now) and what a made reel's row offers.

**What it builds on (slice 3, in this branch):**

- `template_reels` and `template_reel_shots` (`0127`): a reel's status is writing, drawing, ready
  or failed; `run_token` lets only the latest start of a reel draw or charge. A clip will need its
  own state; do not overload the board's.
- `src/lib/reels/`: `board/` (script, sketches, start, run, redraw with a note), `ideas/`, `cost.ts`,
  `rules.ts`, `constants.ts`. `src/lib/db/reels.ts`. Routes under
  `src/app/api/clients/[id]/reels/`. Queries in `src/hooks/queries/reels.ts`. Screens in
  `src/components/template-reels/` (`ideas/`, `board/`, `reels-list/`).
- One background task per reel (`trigger/template-reel-board.ts`), one attempt, the page polls every
  4 s while anything is live. A paid task never retries after the provider answered.
- The billed image run (`runBilledImageGeneration`) charges a sketch to its reel (`generations.reel_id`).
  The canvas already has the billed video path, clip versions and the review link; find and reuse
  them before designing anything new (UI consistency rule).

**Traps:**

- **Video never completes on localhost.** Async video generation needs a public callback; it only
  finishes on a deployed environment. Slice 4 can't be clicked through locally the way slice 3 was.
  Plan the testing around staging.
- A screen file must not import from a server-only module, even for one sentence. Tests, type
  check and lint do not catch it; only the real build does (it broke the product screen once here).
- A concept is offered only when the product's type is on the concept's own "Suits" list, not the
  category's list of types.
- The Seedream to Seedance route for a person on screen was verified on 2026-09-18; model ids come
  from the provider's models list, not from docs. Kling and BytePlus pricing pages can't be fetched.

**Open from slice 3, for Cyril to pick from (none loses money or work):**

- The thirteen small review findings under "After the whole-branch review".
- The calls under "Calls made while building".
- A face wash inherits a cream concept's action when ideas are written (cleanser pumped onto the
  face). Redraw with a note fixes one shot; nothing fixes it where ideas are written.
- A note that can't be followed changes nothing and says why: built as proposed, never confirmed.
- No note on Redraw board, only on a shot.
- The mockup boards 2a, 3a, Wa and Wb carry the cost line but were published without being looked
  at, and do not show the note box, the required details or the "Suits" chips.

## State on 2026-12-22 (end of day, before slice 3 was built)

**Everything built so far is on staging.** `origin/staging` and `origin/feat/template-reels` are both
at `1f46d7f5` (check with `git ls-remote origin staging`; this file's own last commit may be later and
local). The four Trigger tasks deploy by themselves on a push to `staging` (GitHub workflow "Deploy
staging"); nobody has confirmed from here that the last run went green (`gh` is not installed on this
machine). Migrations `0119`, `0125`, `0124` and `0126` are applied to the staging database.

Cyril has used on staging: adding a concept from a pin, and Add a product with a page link (Get
pictures brought the page's pictures in and Fill in details ran). The full click-through list under
"The product page link, as built" has not been reported back item by item.

Next ADR **D700**. Next migration **0127** (check `git ls-tree --name-only origin/staging
supabase/migrations/ | tail -3` first: numbers have moved under this branch twice).

What changed on 2026-12-22, after the whole-branch review:

- **Staging was merged in.** This work's decisions moved from D644–D672 to **D652–D680** (+8), and
  `0120_client_products.sql` became `0125_client_products.sql`, because staging had taken D644–D651
  and `0120`–`0123`. Commit messages before the merge still carry the old numbers.
- **The pages follow their boards.** Add a product, the category page, the templates list, the
  add-category dialog and the three concept pages were restyled from the canvas
  (https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX). Cyril wants an exact replica of the boards.
  Kept on purpose where the board differs: the app's shared status lines while a video is read, the
  app's own segmented switch for On screen and Sound, the × that removes a shot, a concept's own
  On/Off switch, and the "about 20 s" line. He has not yet said whether those may stay.
- **Details and rules are not reordered** (Cyril: "don't add stuff not part of the spec"). The
  buttons are gone from the code, the rework spec and board 2b.
- **A product picture can be an avif.**
- **The draft route logs why it refuses a video** (`[api] refused a concept draft`), with the
  server's bucket beside the video's address.

### What staging taught us

- The staging site is the Vercel project behind `creativeos-yuvabe-stg.vercel.app`. Its
  **Production** environment is built from the `staging` branch. Its `GCS_BUCKET` there was
  `creativeos-assets` (production's) while the staging Trigger project saved to
  `creativeos-assets-staging`, so the app refused every pulled video with "Upload the video again."
  Cyril fixed the variable on 2026-12-22. Whether that environment's other values (storage key,
  Supabase, Trigger keys) are staging's was not confirmed here.
- Vercel's Logs show nothing for a 400 unless the route prints something. When a refusal has two
  possible causes, the route should log which one.
- "Upload the video again." is the wrong sentence when the cause is a setting. Not changed.

## Next, in order (as written before slice 3; slice 3 is done, see the top)

1. **Slice 3: pick a concept, tick ideas, rough boards, the Reels list.** Design spec →
   approval → plan → approval → build. **The design conversation started on 2026-12-22; see
   "Slice 3, decided so far" right below this list before asking anything again.** It starts where Add product ends: today Add product saves the
   product and stays on its page; there is no next step to go to yet.

   Read first: the design spec §5–§7 and §9, "Decided 2026-12-18, after the spike" below, the spike
   findings, and the boards "Make a reel 2" to "5" and "Reels in progress" on the canvas.

   **What it starts from (built, on staging):**
   - A category (`template_categories`): its details (`fields`, each with `changes` and `suggest`),
     its `rules`, its product types.
   - A concept (`template_concepts`): a shot sheet (`beats`), `camera_story`, `feel`, on screen,
     sound, the example clip.
   - A product (`client_products`): pictures, and `details` with one answer per detail (`fixed`),
     lists for the details that change between ideas (`variable`: for Skin, Who, Concern, Moment of
     use), and `maySay` (what a reel may say about it). Every answer carries its source: Product
     page, Pictures, Suggested or You. `src/lib/products/answers.ts` holds the rules;
     `detailsForFields` gives a category's details in order with their answers.

   **For Cyril to settle in the spec (not decided; do not assume):**
   - **Which video model.** It decides whether a reel needs an avatar or works from the product's
     pictures alone, and so what the assets step asks for.
   - **What a product with few answers shows** at Ideas (a detail that changes between ideas with one
     value, or none).
   - **Does anything in slice 3 read the brand KB?** Add product does not (D681), because one client
     may hold several brands' products. The older design spec has ideas and spoken lines drawing on
     the brand's voice. The Scripts page and From a template open without a brand KB "for now".
   - **May an idea use a value marked Suggested** the same as one found on the page, or is it shown
     differently, or must a person confirm it first?
   - **Spoken lines and claims.** `maySay` is described on the screen as "Only what the page or the
     pack says. Reels claim nothing else." Is that the whole rule for what a reel says, and what does
     a product with no lines there do?
   - Where a half-made reel lives and how it is found again: the Reels list is decided (D664), but
     not what a reel's states are or when one is first saved.
2. **Slice 4**, after the clip-quality question under "Open" is answered.
3. **The product page link's click-through**, if not finished: the list under "The product page
   link, as built". Two items have never been tried by anyone: a page that refuses to be read, and
   New script on a client with no brand KB.

### Slice 3, decided so far (2026-12-22, with Cyril)

- **No assets step, for now (D696).** Four steps: Product, Concept and ideas, Rough boards, Make
  it. The place is a line of text on each idea; the person is only words until Make it. The
  sketches stay. So "which video model" no longer blocks slice 3: it is slice 4's question.
- **The avatar is still needed, at Make it (D698).** Seedance: Create avatar only (made with
  Seedream), no upload. Any other model: upload a photo, or choose one of the product's pictures. This is slice 4; its open
  points are in the ADR. On the mock the Make it row is laid out like a shot row, the avatar in the sketch's
  place with its actions on it; for a model that takes a photo the product's pictures are shown in the row
  straight away, with Upload as the only button (reel 2 shows it). Changing the model clears the avatar there: my call, not confirmed.
- **The person chooses the video model, on screen, at Make it, per reel (D699).** Slice 4.
  Board 3a's Make it panel shows it, with the avatar step under it; the three models there are
  examples.
- **The rough board has one Make it row under every board and no extra actions** (Cyril, on the
  mock): no confirm step, no "Not yet", no "Make another" for the avatar. Make it spends on one
  press, with the cost on the button. Removing a reel is a trash icon in the board's header (it
  was a "Drop" button): a reel that is never made stays in the Reels list until it is removed.
- **No Add a concept on the reel page, for now (D697).** Admin › Templates only, super admins.
- **Ideas are written when the person asks**, by one call, never stored ahead (as the spike did).
- The canvas was updated the same day: four steps everywhere, the assets boards moved under
  "Removed for now · Assets" below the Make a reel section, the Add a concept tile gone from 2a.
  The rough boards are now "Make a reel 3" (board 3a, file `R4aBoards`) and Make it is
  "Make a reel 4" (board 4a, file `R5aMaking`). File names, and so board links, did not change.
- **Sketches are charged and their model is fixed (D700).** Only the video model is chosen on
  screen, and only for the final clip.
- **Slice 3 design spec approved by Cyril 2026-12-22** ("yes to all, write the plan"; D701), with
  the cost shown all along the journey added the same day (D702):
  `docs/superpowers/specs/2026-12-22-template-reels-ideas-boards-design.md`. Its §7 lists what
  is decided, what is proposed and not confirmed, my calls, and four open questions.
- **Mockup controls copy the app's real controls** (sizes and variants from `src/components/ui/`),
  redrawn 2026-12-22 on the Make a reel and Reels list boards; the Admin boards were not redone.
- **Board 2a still differs from the spike** in ways shown to Cyril but not yet confirmed, so not
  drawn: the story box should take several lines; ideas appear only after Write ideas; an opened
  idea should show every shot in full; an idea that breaks a rule is shown and can't be ticked;
  the states for a product with few answers, no concept for the product type, and a failure.
- **Proposed, not confirmed:** ideas read the concept, the product's details, its "may say"
  lines and the category's rules, and never the brand KB.
- **Asked, not answered:** may an idea use an answer marked Suggested as it is; when a reel
  starts to exist (the spec says as soon as an idea is ticked and the person moves on).
- **Still open from the list above:** a product with few answers; spoken lines and claims; a
  reel's states now that "Check the assets" is gone.

Also owed: production needs `0119`, `0125`, `0124` and `0126`, a working `APIFY_TOKEN`, and its own
check of the same settings before this reaches `main`; the plan workspace
`.superpowers/sdd/2026-12-18-template-reels-1b-rework/` is kept (the product link's was removed).

## Where it stands

| Slice | State |
|---|---|
| 1 · Templates admin | **Built**, reviewed. On staging. Its concept page and category page were reworked by 1b. Clicked through by Cyril (2026-12-22) |
| 2 · Add product | **Built**, reviewed. Migration `0125` (written as `0120`, renamed on the merge with staging) **applied to staging** (Cyril, 2026-12-22); Skin must be switched on in Admin › Templates. 1b changed its details rows (see 1b). On staging; Cyril saved a product locally |
| 1b · Slice 1 rework (2026-12-18) | **Built**, reviewed task by task (17 commits on the branch, `b097fc2c` to `97ef99ec`). Concept page is a shot sheet read from a video, with a pin link or an upload (D670, D675, D677 to D680). Category page has one details list with angle ticks and rules (D671, D674). Migration `0124_reel_templates_shot_sheet.sql` **not applied**: it deletes every concept and switches every category off. A whole-branch review ran on 2026-12-20; its two must-fix findings are fixed. Not clicked through yet |
| Product page link on Add product (2026-12-22) | **Built**, one whole-branch review, its six important findings fixed. **On staging** at `1f46d7f5`; migration `0126` applied (Cyril). Add product no longer reads the brand KB (D681–D685); unticked page pictures are not kept once the product is stored (D686). Used by Cyril on staging; the full click-through list is not reported back |
| 3 · Concept, ideas, rough boards, the Reels list | **Built** 2026-12-22 (D696–D703), one whole-branch review, its five important findings fixed. **On staging** since 2026-12-23. Migration `0127` applied to staging (Cyril). Run locally by Cyril: ideas, boards, redraw with a note. See "Slice 3, as built" |
| 4 · Make it: the clip, Send for client review, Make it again, clip versions | **Built** 2026-12-22 (D704–D711), nine tasks, each reviewed; whole-branch review done and its findings fixed. **On staging** since 2026-12-23; migration `0128` applied (Cyril). Send for client review is not in this slice (D709). Not clicked through. See "Slice 4, as built" |

Branch `feat/template-reels` in `.claude/worktrees/template-reels`. Pushed, and merged into `staging`, on 2026-12-23 with slices 3 and 4. **Ask before every further push.** `.env.example` is changed and uncommitted in the worktree on purpose: never commit it, and add files by path, never `git commit -a`.

## Read these

| What | Where |
|---|---|
| Design spec | `docs/superpowers/specs/2026-12-09-template-reels-design.md` (§4 slice 2, §5–§7 slice 3, §8 slice 4) |
| Decisions | D652–D702, roadmap §7. Next free: **D703** (D652–D680 were renumbered +8 from D644–D672 on 2026-12-22; staging holds D644–D651) |
| What the spike found (2026-12-18) | `docs/superpowers/specs/2026-12-17-concept-to-reel-spike-findings.md`; as a page: https://claude.ai/artifact/W8HVm1qyLb5Vkcws5HinNU |
| Screens | https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Make a reel 1" to "4" and "Reels in progress" (the assets boards sit under "Removed for now") |
| Slice 1b design spec and plan (approved 2026-12-18) | `docs/superpowers/specs/2026-12-18-template-reels-rework-design.md`, `docs/superpowers/plans/2026-12-18-template-reels-1b-rework.md` |
| Slice 1b code: pulling a video | `src/lib/templates/pull/` (`pin.ts`, `fetch.ts`, `run.ts`, `start.ts`, `status.ts`, `view.ts`, `types.ts`), `trigger/template-clip-pull.ts`, `src/app/api/admin/templates/pulls/`, `src/services/template-pulls.service.ts`, `src/hooks/queries/template-pulls.ts` |
| Slice 1b code: concept page | `concept-shot-sheet.tsx`, `concept-shot-card.tsx`, `concept-pin-input.tsx`, `concept-clip-check.tsx`, `concept-source-note.tsx`, `use-clip-pull.ts`, `use-concept-video-flow.ts`, all in `src/components/admin/templates/` |
| Slice 1b code: category page | `product-details-editor.tsx`, `category-rules-editor.tsx`, `list-row-actions.tsx`, same folder |
| Slice 1 plan (the model for the next plans) | `docs/superpowers/plans/2026-12-09-template-reels-1-admin.md` |
| Slice 1 database | `docs/superpowers/specs/2026-12-16-template-reels-database-schema.md`; `0124` reshaped both tables since, and `docs/database-schema.md` is current |
| Slice 2 design spec and plan | `docs/superpowers/specs/2026-12-17-template-reels-add-product-design.md`, `docs/superpowers/plans/2026-12-17-template-reels-2-add-product.md` |
| Slice 2 code | `src/lib/products/`, `src/lib/db/products.ts`, `src/prompts/product-read.ts`, `trigger/product-read.ts`, `src/app/api/clients/[id]/products/`, `src/hooks/queries/products.ts`, `src/components/template-reels/`, pages under `src/app/clients/[id]/scripts/template/` |
| Product page link: design spec and plan | `docs/superpowers/specs/2026-12-22-template-reels-product-link-design.md`, `docs/superpowers/plans/2026-12-22-template-reels-product-link.md` (the newest model for a plan: Global Constraints, Review Focus, tasks with Interfaces) |
| Product page link: code | `src/lib/products/page/` (`link.ts`, `public-fetch.ts`, `pictures.ts`, `run.ts`, `start.ts`, `status.ts`, `view.ts`, `choose.ts`, `prune.ts`), `trigger/product-page-read.ts`, `src/app/api/clients/[id]/products/pages/`, `use-product-page.ts`, `product-link-field.tsx`, `page-pictures-grid.tsx`, `product-claims.tsx` in `src/components/template-reels/` |
| Slice 1 code | `src/lib/templates/`, `src/lib/db/templates.ts`, `src/components/admin/templates/`, `trigger/template-concept-draft.ts` |

## Decided 2026-12-18, after the spike

- **A concept is a shot sheet**, everything read from its video. It lists no variables (D670).
- **Ideas differ by angle**: who, concern, moment of use, ticked on the category. The category also
  holds rules for every reel (D671).
- **A typed story at the ideas step is optional.** No saved list of stories (D672).
- **The rough board shows each shot's sketch with its full details**, edited in place (D673).
  Text from the concept can be changed there too, for that reel only.
- **A category's details are one list** ("Product details"): no fixed or variable, only a tick for
  what changes between ideas. Skin drops Skin type and Routine step: nine details (D674). Migration
  `0124` does this to the seeded Skin category, and Add product shows Visible on camera as one line and
  three rows under "For the reels".
- **A team member can add a concept while making a reel**, and a video from a pin link is stored as
  the concept's cover clip (D675). Changes D659.
- **No concept is seeded** (D676): the six seeded Skin concepts are removed; every concept comes
  from a video. Skin can't be switched on until it has one.
- The spec's §5, §7, §9 and §12 are revised for these. Cyril approved the rework spec on 2026-12-18.
- The mockups are redrawn: boards 2a, 2b, 3a, 3c (set up) and 2a, 4a (make a reel), and the To do board.
- The spike lives in `spikes/concept-to-reel/` (gitignored). Never copy from it; the findings doc
  is the record.

## Execution plan from here

**Superseded on 2026-12-22 by "Next, in order" at the top.** Steps 1 to 5 below are done.

Cyril does, in order:

1. `0119`, `0125` and `0124` are applied to staging (Cyril, 2026-12-22). Production still needs all three.
   `0124` deletes every concept and switches every category off; that is decided (D676) and cannot
   be rolled back. Verify queries are in `docs/auth-production-migration.md`, section "Migration 0124"
   (Skin: `false, 9, 5`; 0 concepts).
2. Deploy the Trigger.dev tasks: `template-clip-pull` (new), `template-concept-draft` and `product-read`.
3. Add Skin's first concept from a pin he chooses (Admin › Templates › Skin › Add a concept from a
   video), then switch Skin on. Add product needs Skin on, so it takes no new Skin product until then.
4. Do the click-through listed under "Slice 1b, as built", and answer its three questions.
5. Renumber ADRs and migrations on merge (see "Rules for building"). The whole-branch review ran on 2026-12-20.

Then, one slice at a time:

6. Slice 3: design spec → approval → plan → approval → build. Settle first: which video model
   (it decides avatar or product-page picture), and what a product with few answers shows.
7. Slice 4, after the clip-quality question below is answered for the chosen model.

## Decided 2026-12-16, easy to get wrong

- **No canvas and no Review step** in this flow (D665). Make it only makes the clip.
- A made reel has **Send for client review** (the existing review link) and **Make it again**, which
  opens the board to redraw one shot or the whole board (D666).
- **Every clip made is kept as a version**, like on the canvas, for evals. The review link shows the
  latest. Boards are not versioned (D667).

## Rules for building

- Start every shell command with `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/template-reels"`
  (a lower-case `c:` folder breaks every vitest file).
- Cyril applies migrations; never run SQL. Next free migration number is `0126`; check origin/staging
  first. `0125_client_products.sql` was `0120` until the 2026-12-22 merge with staging, which had taken
  `0120` to `0123`. The same merge moved this work's decisions from D644–D672 to D652–D680 (+8),
  because staging had taken D644–D651; commit messages before it still use the old numbers. Next ADR D681.
- Never commit `.env.example` or `.env.local`. Never copy from `spikes/`.
- Run locally from the worktree with `npm run dev` (app + Trigger.dev worker); `.env.local` points at staging.
- The canvas is public: read its live version right before publishing. Patch
  `C:\tmp\template-steps\project\*.dc.html` and preview with `render_only.py`; never run `go.py`.

## Open

- **Clip quality: partly tested.** The spike made real 20 s clips outside the app (Seedance,
  HappyWan), and Cyril judged the flow good so far. Not yet done: the same script on each model side by
  side, DermDoc's approved Night routine as one generation and as two joined, and anything inside
  the app. There is still no fallback.
- The spike's open questions: spec §12, "Open (from the concept-to-reel spike)".
- What "finished" means: captions, on-screen text, music, logo.
- **Charging credits for every LLM call** (Cyril, 2026-12-17): wanted, app-wide, as a larger plan of
  its own. On the canvas's To do board. Fill in details takes no credits today (cost is recorded).
- The rest: spec §12 and §13.

## Slice 4, as built (2026-12-22)

Spec: `2026-12-22-template-reels-make-it-design.md`. Plan:
`docs/superpowers/plans/2026-12-22-template-reels-4-make-it.md`. Decisions D704–D711. Built on
`feat/template-reels` in nine tasks (a fresh agent each, each reviewed), commits `8a37e4a9..HEAD`,
local only, nothing pushed. Not clicked through in a browser: video only finishes on staging.

**Migration `0128_reel_clip_versions.sql` must be applied before this branch runs anywhere, local
included.** From the first task on, the reels pages read `node_versions.reel_id` and the function
`template_reel_latest_video`, so they error on a database without it. (A failed read is never
treated as "empty", so there is no fallback.) It changes two tables the canvas uses, `node_versions`
and `generations`.

What a person can now do: on a ready board, under the shots, choose the video model, the shape and
the avatar, see the cost, and press Make it. They can leave; the clip is made in the background.
The reel shows under "The app is working", then under Done. On the clips page they play the clip,
step through earlier versions, Make it again (back to the board) or Try again after a failure.

- **Make it row** (board 3a), under every ready board: Video model (Seedance 2.5, HappyWan,
  HappyWan Prime), Shape (9:16 default, 16:9), the avatar tile, and the cost. On Seedance: Create
  avatar (Seedream, from the reel's "Who"; its cost shows beside it) and ticks on the product's
  pictures. On the other two: the product's pictures to choose from, and Upload. Every model also
  offers the brand's existing avatars. A reel with hands only, or nobody, has no avatar part.
- **Clips page** (board 4a), `/clients/<slug>/scripts/template/reels/<page id>/make`: one card per
  reel with a clip: status line, the video, "Version n of m" arrows, Make it again, Try again with
  its cost. While a clip is made, the board's words are locked and its header links to this page.
- **Reels list**: the row says what the clip is doing; a row with a ready or making clip opens the
  clips page, any other opens the board. The Done group now has reels.
- **Refusals**, all before anything is recorded or charged: a board whose seconds don't fit the
  model (31 s on Seedance), a Seedance clip with every picture unticked, a photo sent to Seedance,
  a picture or avatar that is not this reel's or this brand's, credits that don't cover it.
- **Press twice, or in two tabs:** one clip, one charge (a unique index on the reel's running video).
- **A failed clip is refunded**, and a clip is never paid for twice (one attempt per run).
- **A canvas never sees a reel's version:** not in a version list, the approval queue, or the
  browser. Canvas videos and versions are unchanged (their tests pass unchanged).

Routes (all `withClient`, `need: "generate"` where they spend):

- `POST /api/clients/[id]/reels/[reelId]/clip`: start a clip (`modelId`, `shape`, `skipped`
  pictures, the avatar, `mock`). Answers 202 with the clip's id.
- `POST /api/clients/[id]/reels/[reelId]/avatar`: Create avatar. 201 with the avatar.
- The draw, shot-text and DELETE routes now answer 409 while a clip is being made.
- The finished video arrives through the existing video webhook, which settles a reel's clip
  through `src/lib/reels/clip/complete.ts`.

Files, by place:

- Migration and docs: `supabase/migrations/0128_reel_clip_versions.sql`,
  `docs/auth-production-migration.md`, `docs/database-schema.md`.
- Data: `src/lib/db/versions.ts`, `generations.ts`, `reels.ts`, `types.ts`; `src/lib/reels/rows.ts`,
  `constants.ts`, `rules.ts`, `schema.ts`; `src/lib/generations/complete.ts` (settling a finished
  video is now one shared function); `src/lib/image-gen/billed-run.ts`, `src/lib/avatars/generate.ts`.
- The clip, in `src/lib/reels/clip/`: `models.ts`, `prompt.ts`, `cost.ts`, `price.ts`, `request.ts`,
  `rows.ts`, `refused.ts`, `start.ts`, `complete.ts`, `avatar.ts`.
- Screens: `src/components/template-reels/make/` (`make-it-row`, `avatar-tile`, `picture-choices`,
  `clip-card`, `making-reels`, `use-make-it`, `use-clip-view`), the board and reels-list components,
  and the clips page. Query layer: `src/services/reels.service.ts`, `src/hooks/queries/reels.ts`.
- What a clip was sent (D735): `readClipSent` in `clip/rows.ts` reads the prompt and the pictures
  kept with each clip (`ReelClip.sent`); `make/clip-prompt.tsx` shows them, from Prompt in the clip's three dots
  and "See what was sent" beside a clip that failed. As kept, never rebuilt from the board.
- The clip's resolution (D737): `clipResolution` and `CLIP_DEFAULT_RESOLUTION` in `clip/models.ts`
  settle it for both the server (`clip/price.ts`) and the browser (`useClipCredits`); the choice is
  `make/resolution-choice.tsx`, under Shape; what was made is kept in the clip's record (`ClipRecord.resolution`).
- How it is read (D736): `make/clip-prompt.tsx` is the wide drawer; it shows the prompt word for
  word, one paragraph per line, with a toggle to `make/clip-prompt-text.tsx`, which lays the same
  words out shot by shot from `clip/prompt-parts.ts` (it shares `SHOT_LABELS` with `clip/prompt.ts`). `make/clip-prompt-pictures.tsx` is the folding block of pictures sent, set in after
  the lines that name them. `make/clip-card-tools.tsx` has the version toggles and the three
  dots beside the clip's title; `clipChoices` in `make/use-clip-view.ts` says what the three dots hold.

### What Cyril must do before it works on staging

1. Apply `0128_reel_clip_versions.sql` (steps in `docs/auth-production-migration.md`). It changes
   `node_versions` and `generations`, tables the canvas uses: apply it at a quiet moment and run
   its verify queries.
2. Decide on pushing `feat/template-reels` and merging it into `staging`: slices 3 and 4 both ride
   on it, and the staging Trigger project gets `template-reel-ideas` and `template-reel-board` only
   then. `video-generate` is already deployed and is not changed.

### Click-through owed on staging

- Make it on Seedance with Create avatar: the avatar's cost, then the clip's, both land in "credits
  so far"; the avatar appears in the brand's avatars.
- Make it on HappyWan with a product picture, and on HappyWan Prime with an upload, in both shapes.
- Seedance with a picture of a person left ticked: the plain sentence, nothing charged; untick it
  and try again.
- Make it pressed twice quickly, and in two tabs: one clip.
- After a reel's clip is made: open a canvas of the same brand; its video versions, the approval
  queue and its counts are as before.
- Leave while a clip is made; find the reel under "The app is working", then under Done.
- Make it again after rewording a shot: version 2 appears, version 1 still plays with the arrows.
- A board edited to 31 s on Seedance: Make it is off and says why.
- A member without Generate: Make it, Create avatar and Try again are off, with the reason.
- A concept with hands only, and one with nobody on screen: no avatar part.
- HappyWan: do the lips follow the spoken lines, and do six shots hold? (The model's own guide warns
  about both.)

### Calls made while building, that the spec did not pin (for Cyril to confirm or correct)

- **Create avatar's new sentence is kept as written (Cyril, 2026-12-23):** "The avatar's
  picture was made and charged, but could not be set. Open it in Avatars to use it." It shows when
  the paid picture was made but saving it on the avatar failed; the avatar is kept. A credit-limit
  refusal shows its own message, not "could not make the avatar".
- **An avatar created from a reel is counted in the reel's credits only (Cyril, 2026-12-23, D713).**
  Its run is left out of the Avatars page's brand total and out of the avatar's own figure. Built
  after the merge; see "Slice 4: where it stands" for whether it is pushed.
- **Create again (Cyril, 2026-12-25, D714).** The first avatar came back as a man with no shirt: the
  request was only the reel's "Who" answer. The avatar now gets a short avatar description, as the
  Avatars studio's are: Indian unless who the reel is for names another ethnicity, a woman or a man
  read from the reel's words, an age, a plain look and clothes, and always dressed
  (`src/lib/reels/clip/avatar-description.ts`; no model call, so the box is filled at once). Under the avatar a box holds that description
  and the button creates the avatar, or creates it again on the same avatar when this reel made it
  (`Reel.madeAvatarIds`, one more read per page of reels). The Make it section is now three titled
  groups (`make/choice-group.tsx`), the same on every video model: product pictures can be unticked
  on every model, and every model has Create avatar (both were Seedance's only). Board 3a on the
  canvas does not show this yet.
  Not seen in a browser by me: Cyril is checking it locally.
- **A clip whose run is still running after 70 minutes reads as failed**, with "This clip stopped.
  Nothing was charged. Try again." This covers a run that died before it reserved anything, which
  the stuck-video sweep can't see; without it the reel would stay locked. (The provider's own limit
  is 40 minutes, so a genuine clip can't be caught by it.) The plan's rewrite had dropped this rule;
  the build restored it.
- **On the clips page, when a failed clip follows a made one,** the card's head shows the made
  clip's model and shape, while Try again sends the failed clip's choices. Not decided; a product
  note.
- An avatar sent for a reel with hands only or nobody on screen is checked but not used or recorded.
- A failed clip's error text is kept on the run; a clip with no price or no estimate is refused 409
  as the canvas does.
- Sketches are never sent to the model; the board says so.

### Known small gaps (not fixed)

- Try again's disabled reason ignores the "make" reason (a member without Generate sees it off, but
  with the cost-pending reason only); "Version N of M" mixes the stored number with a count; a
  finished clip is not announced to a screen reader; some arbitrary sizes (`rounded-[10px]`) instead
  of tokens; no test presses Try again and checks what is sent; no tests for `useClipCredits` and
  `useAvatarCredits`, the place fallback in the avatar prompt, a model refusal answering 400, or
  `generationToImage` returning nothing.
- The browser's reading of a model's duration limits and shape options repeats `price.ts` and could
  drift from it (the final review checks the shown cost equals the reserved one).
- Make it checks then writes: the shot-text, draw and DELETE locks are check-then-write, so a
  removal pressed in the same instant as Make it can slip through.
- If settling a finished video throws after its version is written, a redelivered webhook could
  write a second version (the canvas path has the same gap).
- `generations/complete.ts` and `reels/clip/complete.ts` import each other (used only at call time;
  the build passed).

### Checks run at the end (2026-12-22)

- `npx tsc --noEmit`: clean.
- `npx vitest run`: 10355 passed, 4 failed, 6 skipped. The four are the old ones: `with-team.test.ts`
  ×2, `model-page.test.tsx`, `video-edit/route.test.ts`.
- `npx eslint src trigger`: 66 errors, none in a file slice 4 touched.
- `npm run build`: the first run failed fetching a Google font (`noto_sans_tamil`, not slice 4's
  code); the second succeeded and lists the new clips page.

### Final review

The whole-slice review found no way to pay twice for a clip or to leak a reel's clip onto a canvas,
and nothing a customer who only uses the canvas could notice. It found two things a person would
have hit, both fixed in `583e2712`:

- **Running out of credits read as a failed clip.** Pressing Make it with too few credits recorded
  the clip, was then refused, and left the reel saying "Could not make this clip…"; a Done reel
  left Done. Make it now checks the credits left first and refuses with nothing recorded or
  charged. The check at reservation stays, for two spends racing.
- **A failed clip's reason and Try again could not be reached.** After a reel's first clip failed,
  the Reels list offered only Open board, and the board said nothing about the failure. A reel
  with any clip, failed included, now opens on its clip (Open reel), and a failed clip's card has
  Open board beside Try again, so "Untick that picture on the board" can be followed.

Smaller fixes in the same commit: Try again explains itself while its cost is being worked out; a
test presses Try again and checks it resends the failed clip's model, shape, avatar and unticked
pictures; a clip's params come from the model's defaults the same way as in the browser; a reel's
pictures are read once; only a reel's video run is handed to the clip on completion; a voice reel's
prompt now ends "Natural sound and the spoken lines only. No music."; a dead helper was removed.

**Before this code runs anywhere:** migration 0127 must be applied, and 0128 before any brand with
reels loads them.

**Open for Cyril:**

- (a) The new sentence "The avatar's picture was made and charged, but could not be set. Open it in
  Avatars to use it." Confirm or reword.
- (b) When a clip finishes while the person is on the board, the board says nothing about it.
- (c) Try again after Seedance refuses a person's picture resends the same pictures.
- (d) The prompt's last line for a voice reel was changed to allow the spoken lines. Check it on the
  first staging clips.
- (e) If starting the background task fails after it was in fact queued, the person is refunded
  but the provider may still be paid. Canvas videos have the same gap.
- (f) Small gaps left as they are: a clip delivered and then refunded if settling fails after the
  version is written (same as canvas videos); a reel removed in the instant a clip starts; an
  uploaded photo is offered only on the reel it was uploaded to; the clips page is empty when no
  reel has a clip.

## Slice 3, as built (2026-12-22)

Spec: `2026-12-22-template-reels-ideas-boards-design.md`. Plan:
`docs/superpowers/plans/2026-12-22-template-reels-3-ideas-boards.md`. Decisions D696–D702. Built on
`feat/template-reels`, local only, nothing pushed. Not clicked through in a browser.

What a person can now do: after Add product, pick a concept, press Write ideas, tick up to three,
see what the boards will cost, press Next, and get one rough board per ticked idea (a script and a
sketch for every shot). On a board they can change any word, redraw a shot or the whole board, and
remove the reel. Reels show in a Reels tab on the brand's Scripts page and on the home page.

- **Step 2**, `/clients/<slug>/scripts/template/products/<id>/ideas`: concepts that suit the
  product, the story box, ideas, the cost line, Next. Step 1 now goes on to it.
- **Step 3**, `/clients/<slug>/scripts/template/reels/<page id>`: the boards. Each reel draws in its
  own background task; the page checks every 4 seconds while anything is being written or drawn.
- **Reels list**: `?tab=reels` on the Scripts page; a Reels tab on the home page. Both only when a
  template category is switched on.
- **Cost**: a sketch is priced as a storyboard panel, on the storyboard's model. Next is refused,
  with nothing created, when the credits don't cover every board. Ideas and scripts are not charged.
- **Trash**: disabled while a reel is being written or drawn. A reel not updated for 15 minutes
  reads as stopped and can be tried again or removed.

### What Cyril must do before it works on staging

1. Apply migration `0127_template_reels.sql` (steps and checks in `docs/auth-production-migration.md`).
2. Deploy the Trigger.dev tasks `template-reel-ideas` and `template-reel-board`.

### Click-through owed (after `0127` and the deploy)

- Add product goes on to step 2; a saved product shows Next: concept and ideas.
- A product with one answer per detail: fewer than five ideas, and the line that says why.
- Write ideas twice with one idea ticked: the ticked one stays, the rest change.
- A typed story gets its own idea, which shows the story.
- An idea that breaks a rule shows the rule and can't be ticked. A fourth idea can't be ticked.
- Next with 1, 2 and 3 ideas: the cost before pressing matches what is charged after.
- Next without enough credits: the sentence that says how many boards are covered, nothing created.
- Leave while boards draw; find them in both Reels lists; open one from a row.
- Change a shot's words, then Redraw it. Redraw board. Try again on a failed board.
- The trash while a reel draws (disabled), and after (removes it).
- A member without Generate: Next and every redraw are off, with the reason.
- A music-only concept: no spoken line on its board.

### Calls made while building, that the spec did not pin (for Cyril to confirm or correct)

- A shot's label and its job can't be changed on a board; every other word can. A word is capped at
  600 characters.
- The angle on an idea reads in the category's own order of details (Concern, Moment of use, Who).
- The trash removes on one press, with no "are you sure" (your rule), though a removed reel can't
  be brought back.
- A reload on step 2 loses the ideas and ticks (the spec says leaving loses them).
- After the first ideas the button reads More ideas. The story box is labelled "Stories to build an
  idea around, one on each line (optional)". An idea built on a story says "From your story: …".
- A board's header shows the shots' seconds added up, not a fixed 20 s.
- A redraw refused for credits uses the app's usual credit sentence, not the boards one.
- Redraws are charged to whoever presses.
- The Done group of the Reels list is empty until Make it exists (slice 4).
- Still my calls from the spec: writing ideas and scripts is not charged; the five "no pick" items
  in spec §7.

### After the whole-branch review (2026-12-22)

One fresh reviewer read the whole branch: nothing critical, five important findings, all fixed
with a test that failed first. `0127` changed in this pass (it had not been applied anywhere): it
gained `template_reels.run_token` and the function `template_reel_credits`.

- **A reel could be drawn and charged twice.** A run that sat in the queue past the 15-minute
  limit could start after the reel was tried again. Now every start writes a new token on the reel,
  a run draws only while it holds the current one, and a queued run expires after 14 minutes.
- **Next pressed twice made the same boards twice.** Next is off once pressed, and the server
  refuses ideas that already have a reel ("These ideas already have their boards.").
- **Words typed while the script was being written were lost.** A board's words can't be changed
  until its script is in; the script, when it lands, writes only seconds, sound, line and speaker.
- **An idea that broke a reworded rule could be ticked.** An idea that names a rule the category
  doesn't have is dropped; "none" and "n/a" mean no rule; a rule cut short still counts.
- **A reel's cost could come up short** on an agency with many sketches. It is now summed in the
  database, one row per reel.

Left as they are, for Cyril to pick from (none loses money or work):

- A sketch that was drawn and charged shows as failed if saving its picture fails.
- A failed reel whose sketches all drew has Try again off.
- A failed word change puts back the whole page as it was a moment earlier.
- Two people pressing Next at the same instant can both get past the credit and page-full checks.
- A page can hold reels of two products, if a second Next is sent to it for another product.
- The three-tick limit doesn't count reels already on the page.
- More ideas can come back with fewer ideas than before, or none.
- The cost sits beside Next, not on the button.
- A redraw refused for credits uses the usual credit sentence.
- The Reels tab's count lags after a removal; a redraw doesn't refresh the lists until their next check.
- A shot whose "what happens" comes back empty has no fallback text.
- `listConceptsOfCategory` lives in `db/reels.ts`, not with the other template reads.
- The home page's Reels list stops at 200 reels.

### Added after the first click-through (2026-12-22, D703)

- **Redraw with a note.** Beside a shot's Redraw: "What should change? (optional)". A note rewrites
  only the words of that shot it touches, marks them "Changed by your note", then redraws. Same
  cost as a redraw. A note that can't be followed changes and charges nothing and says why.
- **A product needs its idea details.** Add product and Save changes are off until every detail
  that changes between ideas has an answer (Skin: Concern, Moment of use, Who); the screen names
  what is missing.
- **A concept card leads with the types it suits**, as chips under its name. A concept is offered
  only for a product whose type is on that list (or when the list is empty).
- Owed click-through: a note that changes the action; a note that breaks a rule; an empty note.

### Known gaps

- No browser tests exist in this repo, so the two hooks that wire the screens to the requests
  (`use-ideas.ts`, and the query hooks) are checked by reading and by the click-through only.
- The full test run has four old failures in files this branch never touched (`with-team.test.ts`
  ×2, `model-page.test.tsx`, `video-edit/route.test.ts`). A handful of other route tests time out
  when the whole suite runs at once and pass on their own.
- The mockup boards 2a, 3a, Wa and Wb now carry the cost line, published without being looked at.
- Whether a run that hits its time limit reports its reel as failed straight away, or only after
  the 15 minutes, is not tested (it needs a deployed task).

## The product page link, as built (2026-12-22)

Spec `2026-12-22-template-reels-product-link-design.md`, plan
`docs/superpowers/plans/2026-12-22-template-reels-product-link.md`, decisions **D681–D685**.

**What a person gets.** On Add a product: paste the product's page, press Get pictures, watch three
lines (Opening the page, Reading the page, Bringing in the pictures). Up to 20 of the page's
pictures appear, the product's own gallery first and already ticked; tick and untick, upload more,
12 at most. Fill in details then reads the page's words and the chosen pictures, **never the brand
KB**. Who, Moment of use and Visible on camera may show values marked Suggested when neither the
page nor the pictures say. A new section, "What a reel may say about it", holds lines found on the
page or the pack, each from the page checked against the page's own words. Can't claim is gone
from Skin. The Scripts page, and From a template, open without a brand KB and without market
research; New script still needs the brand KB.

**How it runs.** Get pictures is a second background job (`product-page-read`,
`trigger/product-page-read.ts`): Apify's `apify~website-content-crawler` on the one page for its
words, and a plain request for the page beside it, because only that copy names every gallery
picture. Each picture is checked (jpg, png, webp or avif, both sides at least 200 px) and copied
into the app's storage during the read. The read's id is in the address as `?page=`, beside
`?job=`. A product keeps `page_url` and `page_job_id`; the page's words stay on the job's row and
never go to the browser. Pictures and pages are only ever fetched from public https addresses.

**After Cyril first used it on staging (2026-12-22, D686):** the page's pictures that are not
ticked are not kept once the product is added or saved. They leave the page's list and storage; the
product opens again with only its own pictures, and Get pictures brings the rest back. Next ADR
**D696**. `0126` is applied to staging and the branch is on `staging`.

### What was owed for staging, and where it stands

- `0126_product_page_link.sql`: **applied to staging** (Cyril, 2026-12-22). Production still needs it.
- The push: **done**, with Cyril's yes each time.
- A working `APIFY_TOKEN` for the staging Trigger project: it must be there, since Get pictures
  brought pictures in on staging. The one in this worktree's `.env.local` is dead (401), so Get
  pictures fails locally until it is replaced; the one in the main repo's `.env.staging` answered
  200 on 2026-12-22.

### Click-through owed (after `0126` and the deploy), on each page

- Paste the link, Get pictures: the three lines move; the gallery arrives first and ticked; 20 at most.
- Untick one, tick a non-gallery one, upload one: the count is right; a 13th is refused.
- Fill in details: no "Reading the brand KB" line; Where to buy comes from the page; Who, Moment of
  use and Visible on camera show values marked Suggested; "What a reel may say about it" is filled;
  no Can't claim row.
- Remove a suggestion, press Fill in details again: no new suggestion in that row.
- Add product, open it again: the link and the pictures are there; Get pictures works again.
- A page that refuses to be read: one sentence, upload still works.
- A client with no brand KB: Scripts opens, From a template works, New script says "Set up the
  Brand KB first." **This one was not tried by hand at all.**
- In Admin › Templates › Skin: 8 details, a "When not found" column, three ticked.

### Calls made while building, that the spec did not pin (for Cyril to confirm or correct)

- **Pressing Get pictures again on the same link ticks nothing new.** Each read stores fresh
  copies, so ticking the gallery again would add the same photos twice. The pictures chosen before
  stay under Your pictures; the fresh grid shows 0 chosen.
- **A new read replaces the old one's pictures at once.** The old page's unticked pictures go when
  the new read starts, not when it succeeds. The product keeps the page it had until the new one
  arrives, so a read that fails costs it nothing (the field then shows the link that failed, with
  the sentence under it, while Fill in details still uses the last page that was read).
- **When a page lists the product's own pictures** (two or more, in its product data), only those
  are ticked. Otherwise the pictures filed beside the main one are. On the Purplle page this was
  built on, pictures the list leaves out would then arrive unticked: check it in the click-through.
- **A picture address with no size in it is taken to be the original** and beats its resized copies.
- **Bringing pictures in stops after 90 seconds** with the ones it has; one picture is waited on
  for 8 seconds.
- **A single answer saved from the brand KB goes at the next Fill in details**, found again or not.
- **"2 %" matches "2%"**, and a link inside the page's words does not break a quote.
- **A page's first guess does not count as unsaved work.** Leaving right after Get pictures gives
  no warning; changing a tick afterwards does.
- **A link that starts with http is accepted**, but only https pictures are fetched, so such a shop
  gives words and few or no pictures.
- **A page whose words can't be found when Fill in details runs** is skipped: the pictures are read
  alone, and the paid reading is not thrown away.
- **Migration `0126` changes Skin only while Skin still has Can't claim.** A second run never puts
  a tick back that someone changed in Admin.
- **Opening a saved product that has a page makes one small request** for its pictures to tick.
- **Not defended against:** a shop's host that answers with a public address when checked and a
  private one a moment later (DNS rebinding). See the review notes below.
- `use-add-product-form.ts` is 213 lines, a little over the 200-line guide.

### Whole-branch review (2026-12-22): fixed, and not fixed

One fresh review of the whole branch. No critical finding. Six important ones, all fixed with a
test that failed first: a thumbnail beating its original; other products' pictures ticked on shops
that keep everything in one folder; a saved product showing a new link while using the old page; a
failed Get pictures dropping the product's link; old brand KB answers surviving Fill in details; no
time limit on bringing pictures in. Two smaller ones about the quote check were fixed with them.

Not fixed, small:

- A one-word quote ("cream") passes the check for any answer.
- The picture finder's address pattern is slow on a page built to abuse it (seconds at 400 KB); such
  a read would time out and fail with the one sentence.
- Shopify addresses written `//cdn.shopify.com/…` inside scripts are not found in the plain copy;
  `a.png.webp` is cut to `a.png`.
- A few unusual IPv6 forms count as public (`64:ff9b::/96`, `2002::/16`, `::7f00:1`); any port is
  allowed. DNS rebinding: judged low risk (https with certificate checks, and the answer is kept
  only if it is a picture).
- Ticking a picture in the same instant an upload lands can lose the upload.
- Save changes is not held while a page is being read.
- "Filled in from the product page and N pictures" shows once a page is there, even if Fill in
  details ran before it. Nothing says "press Fill in details again" after a new page arrives.
- Chips say only You or Suggested; a line from the pack is not marked Pictures.
- "Reading the product page…" is written and replaced at once, so it is never seen.
- Checking a product's page on save loads the whole page read, words included, to read one address.
- Opening a saved product flashes "Starting…" under the link for a moment.
- After the same link is read again, the earlier chosen photos show again unticked in the grid.
- Every read stores fresh copies, and a read whose product is never stored keeps its pictures. A
  page can't be taken off a product.
- The two hooks have no test that renders them.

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
- **Not done: the click-through** (plan Task 9, step 4). It needs `0125` applied and Skin switched on.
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

## Slice 1b, as built (2026-12-18)

- Built and reviewed task by task: commits `b097fc2c` to `97ef99ec` (17), on top of the docs commit
  `0173b7fb`. Not pushed. A whole-branch review ran on 2026-12-20; its fixes are commit `e71f6373`
  (code) and the docs commit after it.
- The migration is `0124_reel_templates_shot_sheet.sql` (not `0121`: staging took `0121` to `0123`).
  **Not applied.** ADRs added: D677 to D680.
- New Trigger.dev task `template-clip-pull` (needs a deploy, with `template-concept-draft` and
  `product-read`). New job kind `template-clip-pull` (no migration needed for it). The reading's prompt
  is now `template-concept-draft` version 2.0.0.
- Checked: `tsc --noEmit` clean. The whole vitest suite passes except the four old failures in files
  this branch never touched (`with-team.test.ts` ×2, `model-page.test.tsx`, `video-edit/route.test.ts`).
  Lint is clean on the files this slice touched (`eslint src trigger` reports 66 errors repo-wide,
  none in them). Tests use stand-ins only.
- **Not tried by the builder:** no real pin was fetched, no real reading was run, ffmpeg was never run
  against an address, no SQL was run.
- The branch is 14 commits behind origin/staging (2026-12-18).

### Click-through owed

- Category page: tick and untick a detail; a ticked detail can't be removed and says why; the last detail can't be removed and says why.
- Category page: add, edit, move, remove a rule; the note appears past eight rules.
- Category page: the switch is blocked with no concept ("Off: add a concept first").
- A pin with a video: paste the link, watch "Getting the video", see the check (title and description marked Not used, posted by, link, length, shots).
- A pin without a video, and a private or removed pin: one plain sentence, upload still open.
- An upload: the same check, without title, description or poster.
- Read this video: the reading starts only then; the draft lands as a shot sheet with About's two paragraphs and "Left out of the concept".
- Use another video, on a new concept and on a saved one: the form keeps what it had.
- A video filmed in two places: the two-places warning shows, nothing is blocked.
- Save concept is blocked by an empty kept cell, and the page names the shot.
- A saved concept reopened shows the source link, who posted it, and the pin's own words marked Not used.
- A pin whose 720p file has no sound (the stream path): the video still arrives with sound. This path depends on the installed ffmpeg version and was never run.
- Add product for Skin: nine details; Visible on camera is one line; three rows under "For the reels".
- Only if a product row saved before `0124` exists: it opens with Visible on camera as one line and saves.

### Changed from the plan while building (for Cyril to confirm or correct)

- A pin link's host must be on an explicit list of Pinterest's own domains (19 country domains plus
  `pin.it`; `PINTEREST_DOMAINS` in `src/lib/templates/pull/pin.ts`), not a pattern: the plan's pattern
  let `pinterest.evil.com` through. A pin on a country domain missing from the list is refused with
  "Paste a link to a Pinterest pin." until the list gains it.
- Redirects are followed by hand, each hop checked against that list, at most 5; the video is only
  requested from `v1.pinimg.com`.
- The 20 MB limit holds on the stream path too; a pin page is read up to 2 MB; requests have time
  limits (30 s pages, 120 s videos).
- Before ffmpeg reads a pin's stream, the app fetches the stream's playlists itself and refuses unless
  they are plainly well-formed, finished (`#EXT-X-ENDLIST`) and name only `v1.pinimg.com` addresses. An unusual but honest stream is
  refused ("Couldn't get the video. Try again, or upload it.").
- A pin's stored link drops its query string.
- A pulled video enters the concept's form only with the draft read from it, or by the admin's own
  choice (Fill it in by hand under the check, or Read this video on a concept with no video yet), not
  when it arrives as the plan said: otherwise Use another video, a failed second pull or a failed
  reading could save a concept whose video does not match its shot sheet (D680). While a reading runs
  the page shows the video being read; Try again reads that video again.
- A product's answers are converted once when the product opens (and again on save), not at every
  read: otherwise clearing or editing a converted answer misbehaved.
- The move up, move down and remove buttons of the details list and the rules list are one shared
  component (`list-row-actions.tsx`).
- The last remaining detail's Remove says why it is disabled: "A category needs at least one detail."
- Wording nobody specified: "Add at least one shot." (a concept with no shots); "Getting the video."
  (page header while uploading or pulling); "Video ready" (last pull line).
- Files changed outside the plan's lists: `src/lib/jobs/types.ts` and `src/lib/jobs/reconcile.ts` (the
  new job kind), `src/lib/permissions/route-coverage.test.ts` (the two pull routes registered as
  super-admin routes).

### Questions for Cyril: answered 2026-12-22

1. **Converted answers lose nothing** (Cyril: yes). When an admin changes a detail's tick, a full
   list joins into one whole line (up to 982 characters) and a full line becomes one whole list
   value (up to 300). What a person types is still held to 300 and 80. Built and tested.
2. **Replace video stays a file only** on a saved concept, until someone asks for more.
3. **The pin's stream path stays**, with its accepted risk (D680): the address is checked to be
   Pinterest's own.

### Small review findings, not fixed

A whole-branch review was run on 2026-12-20. Its two must-fix findings are fixed: a failed reading
left the new video on the old shot sheet, and the schema map and the 0124 comment said shots name
product details. A few small items were fixed with them. A re-review of the fixes found nothing
that blocks a merge. What is still not fixed:

- Concept page, after the fixes: when a drafted reading is offered and the admin presses Keep the
  form, the notes and the measured line above the shot sheet still describe the other video; when a
  reading lands, the left panel can show the old video for a moment before the new one.

- Pull: the check's safety against `../` links relies on ffmpeg 4.4 or newer, and `trigger.config.ts`
  installs ffmpeg unpinned (5.1 today); a stream whose top playlist names an encryption key is refused; a
  dead pull swept by the reconciler shows the general "stopped" message; the stored file is orphaned if
  settling the job fails after storing; an upload over 20 MB ends with the general failure sentence.
- Concept page: a shot cell longer than its limit is cut when the edit ends, with no sign while typing
  (`EditableField` has no max length); while a cell is edited its text box has no label for screen
  readers (`EditableField`); shot cards are keyed by position; while a check shows on a drafted concept
  "Draft again" is clickable and drops the check; after a reload, an upload's pull shows the pin steps.
- Reading: `places` is not capped in count.
- Add product: a list's removed values and each value's source are dropped when it becomes one line; a
  converted old product shows as unchanged, so the conversion is written on the next real edit and save.
- Tests: the repo has no browser test setup, so hooks and page wiring (reload, Replace video, dialogs)
  are checked by reading only; `element-tree.ts` (new test helper under
  `src/components/admin/__tests__/`) only works for components without hooks; the migration test
  checks strings, not placement.

## Left over from slice 1

- A click-through, and reading one real reel (plan Task 12, step 5).
- Small review findings, not fixed: a video over 60 s drafts something Save refuses; a database error right after a reading is queued can
  pay twice; the task does not re-check job kind or file size; ffmpeg has no timeout; clearing the
  length field shows a raw message; Replace video is briefly clickable as a reading starts.
- Four tests fail in files this branch never touched: `with-team.test.ts` (2), `model-page.test.tsx`,
  `video-edit/route.test.ts`.
- origin/staging was merged in on 2026-12-22 (decisions renumbered to D652–D680, client products renamed `0125`) and pushed.
