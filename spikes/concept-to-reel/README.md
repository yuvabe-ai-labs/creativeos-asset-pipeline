# Concept to reel: a spike

A throwaway page that takes one product from its web link to a finished reel clip, one step at a
time, so you can read and judge the result of every step.

It was built to answer one question before the "reels from a template" feature is designed
further: **if we take a concept (a way of shooting a reel) and apply it to a product, do we get an
idea good enough to film, and does the filmed clip look like that product being used?**

This is not product code. It lives only on this `spike` branch, it is never merged, and nothing
from it is copied into `src/`. It has no login and no database: everything it makes is saved as
files in `out/` on your own computer.

## Read these first

| What | Where | Who can open it |
|---|---|---|
| What the spike showed, in full | [FINDINGS.md](FINDINGS.md) in this folder | Everyone |
| The whole flow on one board, with the steps for a developer | https://claude.ai/artifact/65cg8RQ1NgTFUCjgmgQ2dM#artboard-8eef399f90af | Anyone with the link |
| Each screen of the planned feature, step by step (Set up, then Make a reel) | https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX | Anyone with the link |

The product spec and the build plan that came out of this are on the `feat/template-reels`
branch (`docs/superpowers/specs/2026-12-09-template-reels-design.md` and
`2026-12-18-template-reels-rework-design.md`). That branch is not on this one.

## The idea in short

| Thing | What it is |
|---|---|
| Category | A kind of product (here: anything applied on skin), its product details and its rules for every reel |
| Concept | A way of shooting: a shot sheet read from one sample video. Per shot: its job, camera, framing, light, movement, how the product is shown |
| Product | The true details and pictures of one product, read from its page and corrected by a person |
| Idea | The concept made concrete for that one product. Ideas differ by angle: who it is for, the concern, the moment of use |
| Script | The idea as timed shots |
| Reel | The script filmed by a video model |

## Run it

You need Node 20.12 or newer.

The easiest way is a separate worktree, so your current branch and any unfinished work stay as
they are. From your normal checkout of the repo:

```
git fetch origin spike
git worktree add .claude/worktrees/spike origin/spike
cd .claude/worktrees/spike
npm install
node spikes/concept-to-reel/server.mjs
```

Then open http://localhost:4488. The Pinterest reference page is at http://localhost:4488/ref.
The server's log is printed in the terminal and also written to `out/server.log`.

**Keys.** The spike reads `.env.local` from its own top folder, and, when it sits in
`.claude/worktrees/<name>`, from your main checkout as well. So with the commands above, the
`.env.local` you already use for the app is found without copying it. Check it has the names in
the table below. If you put the worktree somewhere else, copy `.env.local` into it. That file is
ignored by git; never commit it.

**A new worktree has no installed packages**, which is why `npm install` is in the list. It
takes a few minutes the first time.

**If port 4488 is taken**, start it on another one: `PORT=4499 node spikes/concept-to-reel/server.mjs`
(in PowerShell: `$env:PORT = 4499; node spikes/concept-to-reel/server.mjs`).

**When you are done**, stop the server and, from your main checkout, run
`git worktree remove .claude/worktrees/spike`. This also deletes the runs you made. If Windows
refuses because of long file paths, delete the folder by hand and run `git worktree prune`.

**Without a worktree:** `git checkout spike`, `npm install`, then the same `node` command. Commit
or stash your own work first.

## Keys

| Name in `.env.local` | Used for | Costs money? |
|---|---|---|
| `GOOGLE_GENAI_API_KEY` | Reading the product, reading a sample video, writing ideas and scripts. Also clips made with Gemini Omni | Text steps cost very little. A clip is a paid generation |
| `APIFY_TOKEN` | Opening the product page, and a pin's page when a plain request finds no video | A little per page |
| `BYTEPLUS_API_KEY` | The avatar picture (Seedream) and clips made with Seedance | Yes, each one |
| `FAL_KEY` | Clips made with HappyWan | Yes, billed by the second |

With only the first two keys you can do everything up to the script and the video model's prompt.

## What costs money

**"Make the avatar" and "Make the clip" start a real, paid generation every time you press them.**
A 20 second clip is the expensive step. Everything before it (product, concept, ideas, script,
prompt) can be read and edited first, so check the script before you press.

The page listens on your own computer only (127.0.0.1). Do not put it on a public address: it has
no login, and anyone who can open it can press the paid buttons with your keys.

## The flow on the page

1. **Paste a product link.** The page is opened and its details and pictures are read. Fix any
   answer that is wrong before going on.
2. **Pick a concept**, or add one. Adding one opens a drawer: upload a sample video, or paste a
   Pinterest pin on the `/ref` page, and the video is read into a shot sheet.
3. **Get ideas.** Each idea is the concept for this product from a different angle. You can type
   one line of your own story and it gets its own idea.
4. **Write the script.** Timed shots, each with its full details. Click a cell to change it.
5. **Make the avatar** (paid). Seedance refuses pictures of real people, so the person on screen
   is made with Seedream first. The other models can use a person from the product's pictures.
6. **Make the clip** (paid). Choose the video model; the prompt is rewritten for that model.

Every run is saved under `out/products/<product>/runs/`, so the same product can be run again and
the clips compared.

## The files

| File | What it holds |
|---|---|
| `server.mjs` | The page and its routes |
| `lib.mjs` | Every step: ideas, script, the reading of a sample video, the prompts for each video model, the calls that make an avatar or a clip |
| `refs.mjs` | The `/ref` page: pull a Pinterest pin's video and read it |
| `product-from-link.mjs` | Read a product from its page |
| `inputs.mjs` | The Skin category and the starter concepts |
| `run.mjs`, `report.mjs`, `rerender.mjs` | The first, command-line version of the test (ideas and scripts scored by a second model). Needs `OPENAI_API_KEY` |

## Known limits

- One category only (Skin), typed into `inputs.mjs`.
- `inputs.mjs` still lists eleven product details; the decided list has nine.
- Saved runs from the original computer are not here (`out/` is not in git). You start empty.
- If the server stops while a clip is being made, a Seedance or HappyWan clip is picked up again
  on the next start, but a Gemini clip is lost and may still be billed. Check the log before
  stopping it.
