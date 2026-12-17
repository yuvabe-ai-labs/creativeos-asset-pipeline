# Reels from a template: handoff (updated 2026-12-16, night)

Short reels at scale: a product becomes up to 3 reels of about 20 s, from a template instead of a script.

## To start a new conversation

> Read `.claude/worktrees/template-reels/docs/superpowers/specs/2026-12-16-template-reels-handoff.md`
> and continue: write the plan for slice 2 (Add product), show it to me, then build it. Then the same
> for slices 3 and 4.

## Where it stands

| Slice | State |
|---|---|
| 1 · Templates admin | **Built**, reviewed. Migration `0119` applied on staging. Not clicked through yet |
| 2 · Add product | No plan, not built |
| 3 · Concept, ideas, assets, rough boards, the Reels list | No plan, not built |
| 4 · Make it: the clip, Send for client review, Make it again, clip versions | No plan, not built |

Branch `feat/template-reels` in `.claude/worktrees/template-reels`. **Not pushed; ask before pushing.**

## Read these

| What | Where |
|---|---|
| Design spec | `docs/superpowers/specs/2026-12-09-template-reels-design.md` (§4 slice 2, §5–§7 slice 3, §8 slice 4) |
| Decisions | D644–D659, roadmap §7. Next free: **D660** |
| Screens | https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Make a reel 1" to "5" and "Reels in progress" |
| Slice 1 plan (the model for the next plans) | `docs/superpowers/plans/2026-12-09-template-reels-1-admin.md` |
| Slice 1 database | `docs/superpowers/specs/2026-12-16-template-reels-database-schema.md` |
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
- Cyril applies migrations; never run SQL. Next number is `0120`; check origin/staging first.
- Never commit `.env.example` or `.env.local`. Never copy from `spikes/`.
- Run locally from the worktree with `npm run dev` (app + Trigger.dev worker); `.env.local` points at staging.
- The canvas is public: read its live version right before publishing. Patch
  `C:\tmp\template-steps\project\*.dc.html` and preview with `render_only.py`; never run `go.py`.

## Open

- **Clip quality is untested and there is no fallback.** Test before planning slice 3: DermDoc's 20 s
  Night routine as one Seedance generation and as two joined. Costs credits; only works on hosted staging.
- What "finished" means: captions, on-screen text, music, logo.
- Slice 2: when a product detail is changed, is the app's first answer kept? (Suggested: yes.)
- **Charging credits for every LLM call** (Cyril, 2026-12-17): wanted, app-wide, as a larger plan of
  its own. Not on the canvas's To do board yet.
- The rest: spec §12 and §13.

## Left over from slice 1

- A click-through, and reading one real reel (plan Task 12, step 5).
- Small review findings, not fixed: a video over 60 s drafts something Save refuses; re-running 0119
  after renaming a seeded concept adds it again; a database error right after a reading is queued can
  pay twice; the task does not re-check job kind or file size; ffmpeg has no timeout; clearing the
  length field shows a raw message; Replace video is briefly clickable as a reading starts.
- Four tests fail in files this branch never touched: `with-team.test.ts` (2), `model-page.test.tsx`,
  `video-edit/route.test.ts`.
- The branch is 3 commits behind origin/staging, whose own D644–D649 clash with ours: renumber on merge.
