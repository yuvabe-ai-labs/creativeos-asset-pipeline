# Template reels: a test bench for the writers' instructions

**Status: draft, set aside on 2026-12-27. Not approved. Nothing is built.**
Cyril asked for this to be written down and parked while he makes another change. The
strategy and setup below are proposals he has seen but not confirmed. The open questions at
the end are his to answer before a plan is written.

## 1. The problem

A template reel is written by a chain of instructions: one writes the ideas, one writes the
script for each shot, one builds the prompt for the clip. To find out whether a change to
any of them made reels better, today we change the code, push to staging, wait for the
deploy, press Write ideas, make a board, make a clip and watch it. One try takes most of an
hour and costs a clip. Only one change can be tried at a time, and there is no record of
what the reel looked like before the change.

Two more things make this slow way misleading:

- **Some aspects do not go together.** A rule that helps the story can hurt the pace, or
  fight the concept. Changed together, nobody can tell which one did what.
- **One try proves little.** The same instructions give a good idea one time and a weak one
  the next. One reel is not evidence.

In December 2026 four changes were made this way (D717 to D720). None of them has been
checked against the model on more than one reel.

## 2. What is wanted

A separate page where Cyril holds one concept and one product still, changes one aspect of
the instructions or one setting, and sees within seconds how the ideas and scripts change,
beside what they were before. When a result looks right, he makes a clip from it. The aim
is to keep adjusting the instructions until the combination is right, then make that
combination the one the app uses.

In his words: "i should see when i change levers - how do ideas change - and then a
generation - so that i can tune the system prompts", and "this is a separate interface that
enables fast iteration for the same concept".

## 3. Goals, and what this is not

**Goals**

- A try takes seconds, not an hour, and costs no clip until he asks for one.
- One aspect can be changed alone, so its effect can be seen alone.
- Every try is shown against the one before it and against today's standard.
- The page says what got better and what got worse; he does not have to read every line to
  find out.
- A winning combination can become the app's standard on purpose, in one step.

**Not goals**

- It is not part of the three-step flow that people use to make reels. Nothing on those
  screens changes.
- It does not judge whether a reel will perform with an audience.
- It does not replace his own judgement. The checks point; he decides.
- It is not for clients or for the wider team in this version.

**What would make it a failure even if it works**

- The checks pass reels he thinks are bad, or fail reels he thinks are good, and the page
  hides that.
- A lever changes the real app's behaviour for other people while he is experimenting.
- A "win" on one product and concept is made the standard and makes others worse.

## 4. How it works for him

1. He opens the bench and picks a product and a concept from a short fixed list (the test
   set, section 7).
2. The page shows today's standard result for that pair: the ideas, and for each idea the
   script shot by shot, with the checks beside them.
3. He changes one lever: switches an aspect off, rewords it, or changes a setting such as
   the model.
4. He presses once. New ideas and scripts are written in seconds and shown beside the
   previous result. A scorecard says, check by check, better, worse or the same.
5. He marks the ideas he likes and can leave a note. His marks are kept with the try.
6. From any result he can make a clip. The clip is kept with the try that made it, and is
   checked too (section 6).
7. When a combination wins across the test set, he makes it the standard. From then on the
   real flow uses it.

Every try is kept: which levers were set to what, what was written, what the checks said,
what he marked, and what it cost.

## 5. The levers

A lever is one named aspect of the writers' instructions, with its standard wording, that
can be switched off or reworded on its own. Settings sit beside them.

Aspects known today, from the December changes and the comparison with the designers' reel:

- the story rules for an idea (one person in one moment, a want and something in the way,
  the product as the answer, a change that can be seen, an ending in the person's life)
- the one-sentence story each idea carries
- who speaks, and whether the spoken lines are one person's voice telling that story or a
  line per shot
- the pace of spoken lines
- one promise per reel
- the concept comes before a category's rules
- how a category's rules are followed and reported
- the avatar's default description

Settings: the model that writes ideas, the model that writes scripts, the model that makes
the clip, how many ideas are written.

**One lever at a time.** The page is built around changing one thing. It also offers "try
each lever alone": every lever is switched in turn against the standard, and the result is
one grid of levers against checks. That grid is how aspects that do not go together are
found.

## 6. How a result is judged

Three kinds of evidence, shown together and never merged into one number.

**Counted checks.** Worked out from the text, the same way every time:

- words a second, for each shot and for the whole reel
- how many shots carry a spoken line
- lines that open with "It" or the product's name
- linking words between lines (but, so, then, because)
- whether the voice is first person
- how many separate claims about the product
- lines that only repeat what their picture shows
- an action repeated across shots

**Judged checks.** Read by a model, each answer shown with the line it is based on:

- is there a person who wants something, and something in the way
- is the product the answer, and not the opening
- is there a change that can be seen
- does it end in the person's life
- could the lines be put in another order without anyone noticing

A judged check is trusted only after it has been shown to pass the target reels and fail
the known weak ones (section 7).

**His own marks.** Which ideas he liked, and his notes. Where his marks and the checks
disagree, the page says so plainly. His marks are the final word; a check that keeps
disagreeing with him is a check to fix or drop.

**Against luck.** A try writes several ideas, and a check's score is how many of them pass,
not whether one did. Before a combination is made the standard it is tried on the other
pairs in the test set.

**Clips.** A clip is made only for results he picks. A made clip is watched by a video
reader and compared with its board: was each line said, at what speed, does each shot show
what the board asked for, is the product recognisable. This is the "clip check" that has
been owed since the pace problem was found.

## 7. What must be in place first

These are decided with Cyril before anything is built on top.

- **A fixed test set.** Three or four product and concept pairs, chosen to be different
  from each other. The sunscreen with "Sunlit Glow Routine" is the first.
- **Targets.** A few reels he considers good, written down as idea and spoken script. The
  DermDoc night cream reel made by the designers is the first.
- **A baseline.** Today's standard, tried on the whole test set and checked, before any
  lever is moved.
- **Checks that can tell good from bad.** Each check, with its pass mark, is tried against
  the targets and against the known weak reels. A check that cannot tell them apart is not
  used.
- **The instructions in named parts.** Today each writer's instructions are one block of
  text. They have to be cut into the aspects in section 5 before anything can be switched.
  The standard result must read exactly the same after the cut as before it.

Suggested order: test set and targets, then the baseline, then prove the checks, then the
page with its levers.

## 8. Approaches considered

- **A page inside the app, on staging.** Uses the real writers, the real products and
  concepts, and the real clip making, so a result on the bench is a result in the app.
  **Chosen by Cyril.**
- **A script run from a terminal that writes a report.** Fastest to make, but he cannot
  pull a lever himself and every try goes through a developer.
- **A spreadsheet of results.** Easy to compare, but nothing in it can make a clip, and the
  instructions would be copied out of the app and drift from it.

## 9. Constraints

- Only super admins can open the bench.
- A try on the bench never changes what anyone else's reels are written with. Only the
  deliberate "make this the standard" step does.
- Every model call on the bench is recorded with its cost, as the writers' calls already
  are. The page shows what a try cost.
- A clip is paid for. It is never made without him pressing for it.
- The words on the page follow the template reels screens: avatar, clip, reel, board,
  version.
- The bench shows the same idea rows, shot rows and clip player the real screens use. It
  does not get its own look for the same things.

## 10. Open questions for Cyril

1. Which two or three more reels count as good, to stand beside the DermDoc one as targets?
2. Which product and concept pairs make up the test set?
3. Is the list of levers in section 5 the right one to start with? Which aspect does he
   most want to vary first?
4. What is the pass mark for each counted check (for example, how many words a second is
   too fast, how many claims is too many)?
5. When a combination wins, should "make this the standard" take effect straight away from
   the page, or go through a code change that is reviewed first?
6. Should anyone besides him be able to open the bench and mark ideas?
7. Does a try need to be kept for good, or only until a standard is chosen?

## 11. Left to the builder

How a try is stored, how the instructions are cut into parts, how the reader model is
asked, and how the page is laid out are for the plan, once sections 2 to 9 are approved.
