# A copilot never leaves a person watching a line that doesn't move

**Date:** 2026-12-04
**Builds on:** [2026-11-17-copilot-streaming-design.md](2026-11-17-copilot-streaming-design.md) (D514: a copilot shows its work as it happens).
**Status:** the five questions in section 8 were answered by Cyril on 2026-12-04. Nothing here is built.

## 1. The problem

On 4 December Cyril asked the market research copilot to draft signals. The panel said
"Drafting signals from 11 posts…" and kept saying it. Nothing else changed until six cards appeared
together. Earlier the same day "Research the market" showed "Searching the web…" for so long that it
looked stuck, and nothing in the server log said whether it was slow, failing or timing out.

Both are honest lines. Neither tells a person the three things they want to know while they wait:

- **Is it still working, or is it stuck?**
- **How far along is it?**
- **Can I start on what's done so far?**

D514 made the copilot's own turn show its work: words appear as they are written, and each save shows
when it happens. It left out the long work: "work that runs for minutes in the background … already
reports its progress through the live status lines." Those lines exist, but most of them are written
once and never change. That is the gap this spec closes.

## 2. The rule

**While a person waits on a copilot, what they see changes at least every ten seconds, and each change
is true.**

How much is shown depends on how long the step takes:

| The step takes | The person sees |
|---|---|
| Under a second | Nothing extra. A line that flashes is noise. |
| A few seconds | One line naming the step ("Saving the website…"). This is D514, unchanged. |
| More than ten seconds | A line that **moves**: a count that goes up ("Reading post 4 of 11…") or the name of the part it is on now. |
| More than thirty seconds, and the work makes separate results | **Each result as soon as it is ready**, so the person can start on the first while the rest come in. |

Five things hold for every step, whatever its length:

1. **Only real progress.** A count of things done, or the name of the current part. Never a percentage
   or a bar that code made up to look busy.
2. **Waiting on something else is said as waiting**, with what it is waiting for and how many are left
   ("Waiting for 3 videos to finish saving…").
3. **Every wait has an end.** A step that can run long has a time limit, and running out of time gives
   a plain sentence with what to do next. No wait ends by being cut off with nothing said.
4. **Work that never started says so.** If the background work has not begun after a short while, the
   line says it is waiting to start, not that it is working.
5. **Every long step leaves a trail for the team:** when it started, how long it took, what it
   produced, and why it failed. A person watching a spinner should never be the only evidence.

## 3. The worked example: drafting signals

This is the step the rule is written against. It has four parts today.

| Part | What happens | What the person sees today |
|---|---|---|
| Waiting for videos | Posts just brought in are still saving their videos. The copilot waits up to ten minutes for them, so it can read the video and not only the thumbnail. | "Waiting for the posts' videos to finish saving…" It does not say how many, or how long it will wait. |
| Reading the posts | Each post is read once: its hook, format, pacing, on-screen text and setting. Posts are read one after another. A post read on an earlier run is not read again. | "Reading 11 posts…" The number never changes. |
| Finding the signals | All the readings are looked at together to find patterns that at least two posts share. This is one long piece of thinking. | "Drafting signals from 11 posts…" Nothing else, for the longest stretch of the wait. |
| Showing them | Up to six draft signals are put in the chat. | All the cards at once, at the very end. |

With the rule applied:

- **Waiting for videos** says how many are left: "Waiting for 3 videos to finish saving…" The number
  goes down. If the wait runs out, the copilot says it is going ahead with thumbnails for those posts.
- **Reading the posts** counts: "Reading post 4 of 11…" Several posts are read at the same time, so
  the count moves faster and the step is shorter. The number of reads, and their cost, is the same.
- **Finding the signals** shows each draft as it is found. The first card appears while the copilot is
  still working on the others, and the line reads "Drafting signals… 2 found so far". The person can
  keep, edit or drop the first card straight away.
- **The end** is the same sentence as now: "Here are 4 signals from 11 posts. Keep, edit or drop each
  one."

If it fails partway, the cards already shown stay, and one line says it could not finish and how many
it found (decided, 8.1).

## 4. Every step a person waits on

What each copilot does that takes long enough to matter, what it shows today, and what the rule asks
for. "In the turn" means the person's message is still being answered. "In the background" means the
reply has come back and the work goes on.

### Brand KB copilot

**What "the build's lines" means.** Building a brand KB starts when a person presses "Start the build".
Several jobs then run at the same time, and the panel shows one line for each job while it runs:

- reading the brand's website;
- reading the documents the person attached;
- collecting images and video from the website and Instagram;
- studying the images, once they are in.

Each line stays while its job runs and turns into a done line when the job ends. When all are done,
the copilot says what it found and asks its first review question. These lines already say *which*
jobs are running and when each ends. What they do not do is move *inside* a job: "collecting images
and video" does not count up, and "reading documents" does not say which file it is on. That is the
gap the rule would close here, and why it is the smallest one (8.5).

| Step | Today | With the rule |
|---|---|---|
| Answering a message (in the turn) | Words appear as written; each save shows as it happens. | No change. This is D514. |
| The build (background) | A line for each thing running: reading the website, reading documents, collecting images and video. Each turns into a done line. | *Second pass (8.5).* Each line moves. Collecting says how many are in so far. Reading documents says which one it is on. |
| Collecting images from Instagram or the website (background) | "Collecting…", then "Adding n…". | A count that goes up while it collects. |
| Studying the images (background) | "Starting", "Reading n images", "Writing". | "Reading image 7 of 20…" |
| Reading a new document (background) | "Reading {file}…" | Enough for one file. With several files, which file it is on. |

### Market research copilot

| Step | Today | With the rule |
|---|---|---|
| Finding brands on the web (in the turn) | "Searching the web…", unchanged for the whole search. No time limit. | The line counts the searches as they run ("Searching the web… 3 searches so far"), then says it is putting the list together. A time limit set from real timings (8.3), and a plain "that took too long, ask me again" when it runs out. |
| Bringing in the brands' posts (background) | "Bringing in posts from n brands… m posts in so far." Posts appear on the page as they arrive. | Already close. It should also name the brand it is on ("…from @brand, 2 of 5"). |
| Drafting signals (background) | Section 3. | Section 3. |

### Script copilot

| Step | Today | With the rule |
|---|---|---|
| Writing the first draft (in the turn) | "Writing the first draft…" and the draft appears piece by piece: the header, the cast, each finished shot. | No change. This is the model the rest follows. |
| Proposing angles, building the confirmation card, proposing a change | Not surveyed for this spec. | To be checked against the rule before that piece is planned. |
| Drawing storyboard panels (background) | The card says "Drawing n panels…" and panels appear on the board as they finish. | The card counts: "Drawing panels… 3 of 8 done". |

### Canvas copilot

| Step | Today | With the rule |
|---|---|---|
| Answering a message (in the turn) | Words appear as written. Each change lands on the canvas as it is sent, and its card reads "Not confirmed" until the canvas reports back. | No change. |
| A reply sent back by the claim check (D611) | The words clear and the copilot answers again. Nothing says why. | A short line while it answers again ("Checking what was sent…"), so the cleared words do not look like a glitch. |
| After Clear chat | The chat is blank until the opening line reloads. If the reload fails it stays blank, with no message. | The opening line is there at once. A failed reload says so. |
| The guided image run | Each step writes its own line and says whose turn it is. | No change. |

## 5. What is not changing

- What any copilot produces: the brands, the signals, the scripts, the fields.
- Which model does which job, and what a run costs. Reading posts side by side is the same number of
  reads.
- How a teammate sees someone else's work. They still see it when their panel next checks.
- The words of a finished reply. Showing early never changes what is stored (D514).

## 6. What this is not

- **Not a faster model.** Some steps are slow because the model that does them is slow. A faster one
  would shorten the wait and might change the results, so it is a separate decision for each step.
- **Not estimates of time left.** "About 40 seconds left" is a guess. Counts are facts.
- **Not a progress bar.** A count and a name say more in less space.

## 7. How we will know it worked

- On every step in section 4, a person can answer "is it still working?" by watching for ten seconds.
- When drafting signals, the first card is on screen well before the last. The time to the first card
  is what we watch, not the total.
- No step ends without a sentence: it finished, it failed, or it ran out of time.
- When Cyril or QA reports "it just seems to be loading", the server log already says which step, how
  long, and what happened, without anyone adding logging first.

## 8. Decided by Cyril on 2026-12-04

1. **A person can act on a draft signal as soon as it appears,** while the rest are still coming. Keep,
   Edit and Drop work on an early card.
2. **If drafting fails partway, the cards already shown stay.** One line says it could not finish and
   how many it found. A card someone has kept is a saved signal and is never taken back. Asking again
   after a partial run does not repeat a signal already saved or a draft still waiting, as today.
3. **The web search gets a time limit, set from real timings.** The search now logs how long it takes.
   After a few runs, the limit is set a little above the normal slow case, so a healthy search is never
   cut off. When it runs out the copilot says: "The search took too long. Ask me again and I'll retry."
   No number is fixed until those timings are in.
4. **The order of work:** drafting signals first, then finding brands, then the rest (collecting
   images, studying images, storyboard panel counts, the canvas items).
5. **The brand KB build's lines are left for a second pass** (the lines shown while a brand KB is built;
   section 4 says what they are). They break the rule least. Section 4
   keeps their rows so the second pass has them.

## 9. Where each step lives today

Pointers for whoever plans this, as the code stood on 4 December 2026. They say where to look, not how
to build it.

- **The line a background step shows** is set when the step starts and when it moves to a new part
  (`startJob`, `setJobPhase`). The panel re-reads it every 3 seconds while something is running
  (`src/hooks/queries/copilot-thread.ts`), so a line that is updated more often shows up without any
  new channel.
- **Drafting signals:** `src/lib/journey/market-copilot/draft.ts`. The four parts of section 3 are in
  one function, in order.
- **Finding brands:** `src/lib/journey/market-copilot/brands.ts`. One call, inside the copilot's turn.
  It logs its start, time taken and failures (`[market-brands]`, added 4 December).
- **Bringing in posts:** `src/lib/journey/market-copilot/fetch.ts`.
- **Collecting images, studying images, reading a document:** `src/lib/asset-import/run.ts`,
  `src/lib/image-analysis/run.ts`, `src/lib/kb/changes/propose.ts`.
- **A line shown during the copilot's own turn** is the tool's `label` (`src/lib/journey/agent.ts`). It
  is sent once, when the tool starts. A tool has no way yet to change it while it runs, which finding
  brands needs.
- **The canvas copilot's turn:** `src/lib/canvas-copilot/turn.ts` and
  `src/components/canvas/copilot/`.

## 10. What is left to the plan

How each line is moved, how early cards are saved in order, the time limits' exact values, and which
steps can show partial results at all. Section 3's early cards depend on the signal-finding step being
able to hand over its results one at a time. If it cannot, that step gets a moving "still working"
line, and the rest of section 3 stands.
