# Handoff: build the clip prompt rewrite

Written 2 January 2027, for a new session with no memory of the one that wrote the plan.

## The job

Build the plan, task by task, in this worktree. Cyril approved the design and said: "build the
plan first, then test the storyboard".

- **Plan:** `docs/superpowers/plans/2027-01-02-template-reels-clip-prompt-rewrite.md` (nine tasks)
- **Spec:** `docs/superpowers/specs/2027-01-02-template-reels-clip-prompt-rewrite-design.md`
- **Worktree:** `.claude/worktrees/clip-prompt-seedance`, branch `feat/clip-prompt-seedance`
- **How:** the `superpowers:executing-plans` skill, in one session. The tasks lean on each other's
  types, so do them in order.

## What it is, in four lines

When a reel's clip is made with Seedance, GPT-6.3 Astra rewrites the builder's prompt by following
Seedance's own prompt skill (`sd25-pe`). Plain code checks the rewrite (spoken lines word for word,
shot times, pictures, length) and sends the builder's prompt instead when it does not pass. Each
rewrite's cost is recorded. The board shows each step as a line while the clip is made.

## Where the worktree stands

- It is level with `origin/staging` at `a5b266a7` (fast-forwarded on 2 January). `npm install` is
  done; `node_modules` is real, not a link.
- **Nothing is committed.** Uncommitted work already in it:
  - D743, the builder's Seedance wording (built and tested earlier): `src/lib/reels/clip/prompt.ts`,
    `prompt-parts.ts`, `src/components/template-reels/make/clip-prompt-pictures.tsx`, four test
    files, and D743 appended to the roadmap. Leave it as it is: the rewrite is given this prompt
    and falls back to it.
  - The spec, the plan and this file.
- The tests passed before the move to `a5b266a7`. Run
  `npx vitest run src/lib/reels src/components/template-reels` once before starting, to know the
  baseline.

## Rules that hold for the whole build

- **Commit or push nothing until Cyril asks.** The plan's tasks end on green tests, not commits.
- **Never run SQL or apply a migration.** Task 1 writes 0136 and 0137; Cyril applies them.
- **No clip is made without Cyril's word.** A clip costs about $3.71. The plan's only paid step is
  one text-only rewrite in Task 9, about $0.37, which is approved as part of the build.
- Run vitest from the upper-case path: `cd "/c/Users/cyril varghese/code/canvas-apps/asset-pipleline/.claude/worktrees/clip-prompt-seedance"`.
- Files use CRLF line endings. Keep them when a script edits a file.
- Load the `trigger-authoring-chat-agent` skill before writing `trigger/*.ts` (CLAUDE.md).
- Never print a key from an env file. The keys are in the main checkout's `.env.staging`.
- Plain words on screen; the person on screen is the "avatar".
- Next ADR number: **D744**. Next migrations: **0136**, **0137**.

## Things outside the repository the plan uses

- **The skill's file:** `.agents/skills/sd25-pe/SKILL.md` in the main checkout (untracked). Task 2
  copies it. It updates itself: check it still says `skill_version: 0.1.1` before copying. If the
  version has changed, stop and tell Cyril, because the test was run on 0.1.1.
- **The real prompt pair for the fixtures (Task 3):** `C:\tmp\reel-quality-path\refs\prompt-new-builder.txt`
  and `prompt-skill-gpt-6.3-astra.txt`. They name a client's brand and product: replace both names
  before saving them as fixtures, as the plan says.
- **The pictures for the live rewrite (Task 9):** `C:\tmp\reel-quality-path\refs\clip-refs.json`.
- **The workflow page (Task 9):** generator `C:\tmp\reel-flow\gen.mjs`, artifact slug
  `89fbb4f6-8739-4270-a65b-03a19a3ee366`. The page is **public**: a save needs
  `shared_live: "public"` and `artifact_title: "From a product link to a finished reel"`, and
  nothing that names a client goes on it. Step 13 there is the rewrite, now marked not built.

## Facts from the test that the build relies on

- One GPT-6.3 Astra rewrite: 36,814 tokens in, 1,897 out, 35 seconds, about $0.37.
- Astra writes shot times with a dash (`0–2s:`); the builder writes a hyphen (`0-2s:`). In a second
  run the same day it headed each shot `Shot 1 | 0–2s` with the words on the next line. The check
  and the By shot reader must take both (the plan says how).
- With the self-update section left in the skill, every OpenAI 6.x answer opened with the line
  "This run could not automatically update sd25-pe…". The build leaves that section out and also
  strips the line if it comes back.
- The clip from Astra's prompt held the robe and the close framing in every shot. Cyril judged the
  skill's clip (as Claude wrote it) the best of the set. The app has no Claude key, which is why
  Astra is the writer.
- The test, with every prompt and clip: the private page "Path to batch reels",
  `https://claude.ai/artifact/BiPbKdPpFEeY8iUeounS6c`.

## When the build is done

Tell Cyril what was built and what was run, and what is owed from him:

- Apply migrations 0136 and 0137.
- Say when to commit, and when to merge to staging.
- Make one real clip on staging: a background clip never completes on localhost, so the first
  rewritten clip through the app can only be checked there.

## After the build: the storyboard test

Cyril wants to know whether the board's sketches can be passed to Seedance. Today they are not:
only the product's pictures and the avatar go.

- Seedance's skill has a section for it ("Storyboard Grids and Storyboards"): one grid picture of
  at most 15 panels that gives shot order and rough composition, with the prompt naming the reading
  order and saying not to copy the sketch style, notes or placeholder people.
- The test: join the lotion reel's nine sketches into one grid, send it as one more picture with
  a line for it in the prompt, and make one clip to set beside the six on "Path to batch reels".
- Check first how many pictures the app lets Seedance take (`maxRefs` in
  `src/lib/video-gen/providers/seedance.ts`); the lotion reel already sends nine.
- The clip costs about $3.71. Cyril asked for this test on 2 January; confirm with him once before
  spending, then make one clip only.
- Tools for making a clip outside the app are in `C:\tmp\reel-quality-path\tools\` (`make-clips.mjs`).
