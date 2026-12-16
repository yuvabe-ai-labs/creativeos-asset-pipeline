# Reels from a template: handoff for building (2026-12-16)

Read this first, then the spec, then the plan for slice 1. **No product code exists yet.** The design
and the mockups are done; the next job is to bring the slice 1 plan up to date and build it.

## Where it stands (2026-12-16, evening)

**Slice 1, the Templates admin, is built** on `feat/template-reels` (not pushed). The plan was
brought up to date first; the two sections below ("First: update the slice 1 plan" and "Then: build
slice 1") are done and kept for the record.

Owed before it can be used:

1. Cyril applies `supabase/migrations/0119_reel_templates.sql` (steps and checks are in
   `docs/auth-production-migration.md`).
2. A Trigger.dev deploy on staging, for the `template-concept-draft` task. Locally, a dev worker.
3. A click-through in the browser. Nothing has been opened in a browser yet: the tables did not exist.
4. Plan Task 12, step 5: read one real reel and write down what the draft got right and wrong.

Written in with the suggested values, still Cyril's to confirm: Night routine has 6 beats, and every
seeded concept is 20 s. Changing either is a few seed lines and three test strings, as long as 0119
has not been applied anywhere.

Leave Skin off until slice 3: "From a template" does not exist yet. Slices 2 to 4 each need a plan.

## To start a new conversation

> Read `.claude/worktrees/template-reels/docs/superpowers/specs/2026-12-16-template-reels-handoff.md`
> and continue: update the slice 1 plan, show me the changes, then build it.

## Where things are

| What | Where |
|---|---|
| Worktree and branch | `.claude/worktrees/template-reels`, `feat/template-reels`. Not pushed |
| Design spec (up to date) | `docs/superpowers/specs/2026-12-09-template-reels-design.md` |
| Plan for slice 1 (**out of date, see below**) | `docs/superpowers/plans/2026-12-09-template-reels-1-admin.md`, 12 tasks |
| Database (slice 1) | `2026-12-16-template-reels-database-schema.md`: the two tables, their JSON, and why |
| Decisions | D644–D659 in §7 of `2026-05-30-creativeos-staging-roadmap.md`. Next free: D660 |
| Screens, flows and to-do list | https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX (public) |
| Source of those boards | `C:\tmp\template-steps\` (scratch, may be cleared; the live canvas is the real copy) |

**Uncommitted in the worktree:** the spec (D654–D656, the numbered steps, §13), the decision log
(D654–D656) and this file. Commit them before building, once Cyril says so. Leave out `.env.example`
(Cyril's own `TWELVE_LABS_API_KEY=` line) and `spikes/`.

## What we are building

A team member turns a product into up to 3 reels of about 20 seconds. Physical products only, Skin first.

- **Set up, one time, by a super admin in `/admin`:** create a category → choose what it asks about a
  product → add concepts, each from one video → switch it on.
- **Make a reel, every time, by the team:** product → concept and ideas → assets → rough boards → make
  it.
- **Reels list:** every ticked idea is a saved reel, shown in its brand and on the home page.

### Decisions that shape the code

- **D650** One video makes one concept. The app drafts it, a person checks and saves. Every variable a
  concept uses can change to make ideas.
- **D651** Only super admins set up categories and concepts. The team picks; the brand sees none of it.
- **D652** Suggesting a category's list from sample reels comes later (phase 2).
- **D653** Gemini reads the video. The app measures length and cuts itself with ffmpeg, and beats sit on
  those cuts. Beat labels are a fixed list: HOOK, INTRO, STORY, STEP, BODY, PAYOFF, OUTRO. A person seen
  from behind counts as a person.
- **D657** Make it makes the clip, and that is the end. No canvas ending, no Review step. Replaces D654.
- **D658** A made reel has Send for client review (the brand's review link) and Make it again, which
  opens the board to redraw one shot or the whole board first.
- **D659** Every clip made is kept as a version of its reel, like versions on the canvas, for evals.
  Boards are not versioned for now.
- **D655** Every reel is about 20 s. An example clip keeps its own length.
- **D656** The Reels list: a tab beside Scripts in a brand and a tab beside Recent on home. One component.

## Build order

1. **Templates admin**, Skin seeded, concepts drafted from a video. Has a plan.
2. **Add product**: pictures, details, check, save.
3. **Guided flow**: concept, ideas, assets, rough boards, and the Reels list in both places.
4. **Make it:** the app makes the clip (D657).

Slices 2–4 need their own plans. Test the clip quality before planning slice 3 (see "Still open").

## First: update the slice 1 plan

Cyril said the plan would be updated after the spec. Reading the two together shows:

**Needs Cyril's answer**
1. **How many beats Night routine has.** The plan seeds 7 (with BODY). The spec's example, the concept
   draft (3c) and the reels on the canvas have 6, but the category screens (2b, 4a) say 7. Suggested: 6.
   The tests in Tasks 9 and 10 also say 7.
2. **Seeded lengths.** The plan seeds Mirror talk at 25 s and Product hero at 15 s. Since D655 a
   concept's length is only its clip's length, and a seeded concept has no clip. Suggested: 20 s for all
   until a video sets it. The canvas cards show 25 s and 15 s, so they would change too.

**Just do**
3. **Link the new canvas.** The plan names boards on the old one. Use rows "Set up 1" to "Set up 4":
   1a, 1b, 2a, 2b, 3a, 3b, 3c, 4a, 4b.
4. **Words.** The fields card is now "What it asks about a product" (the plan says "Fields"). The line
   under a concept's title is "Ideas keep its beats and shots, and change its variables."
5. **Empty states.** Add the empty Templates list (1a) and the empty concepts area on a new category
   (2a: "No concepts yet. Finish the list above first.").
6. **First field of a new category.** The plan creates a "What it is" field; 2a shows one empty row.
   Keep the plan's version unless Cyril prefers the empty row.
7. **The blocked remove.** The plan refuses to remove a variable that a concept uses and names the
   concept. That message isn't drawn yet.
8. **Later slices.** The plan's "After this plan" line should list slices 2–5 as above.

The rest of the plan (tables, upload, background reading, cleaning the draft) still matches the spec.

## Then: build slice 1

1. Ask Cyril how to run the plan: in this session, or with a subagent per task.
2. **Install first.** `node_modules` in the worktree is half-installed (no `.bin`). Remove it and run
   `npm install` there. Never link it to the main checkout's folder.
3. Load the `database-schema` skill before Task 1 and `trigger-authoring-chat-agent` before Task 7.
   Read the guides in `node_modules/next/dist/docs/` before writing routes or pages.
4. Follow the plan's "Global Constraints" and the repo's `AGENTS.md`.
5. **Cyril applies the migration.** Never run SQL. `0119` was still free on origin/staging on
   2026-12-16; check again first.
6. Staging needs a Trigger.dev deploy for the new background task.

## Still open

The full list is the "To do" board on the canvas. These matter most:

- **Clip quality is not tested.** Make DermDoc's approved 20 s reel once as one generation (Seedance 2.5
  can make up to 30 s) and once as two joined parts. Check the jar, label, face and room. If it fails,
  the flow has no ending (D657 removed the canvas). This does not block slices 1 and 2.
- **What "finished" means:** captions, on-screen text, music, logo?
- **Can a video added by link be stored as an example clip?** Until this is answered, slice 1 takes
  uploads only.
- **Slice 2:** when someone changes a product detail, is the app's first answer kept? (Suggested: yes.)

Fine for now, don't raise again: used ideas are not remembered, the brand sees the reel late, claims are
checked by eye, nobody records why a concept works, and speed and cost are measured later.

## Watch out for

- **Decision numbers clash.** origin/staging has its own D644–D649. When staging is merged in, renumber
  ours past staging's last one in the log, the spec, the plan and this file.
- **The branch is 3 commits behind origin/staging** (2026-12-16).
- **`spikes/video-read/`** is the throwaway test of video readers (`node server.mjs`, port 4477). Never
  commit it or copy its code. It is still useful for phase 2: read about 10 skin reels and run "Propose
  variables" before planning that. `spikes/` is not in `.gitignore`.
- **Videos uploaded in that test are still stored at Twelve Labs.** Cyril hasn't said whether to remove them.
- **The evidence for D653 is small:** two videos, one of them a skin reel. Task 12 of the plan says what
  to record from real reels. Not tested: someone talking to camera, voice against music, the same video
  read twice.
- **Changing the canvas:** it is public, so check its live version first and keep other people's edits.
