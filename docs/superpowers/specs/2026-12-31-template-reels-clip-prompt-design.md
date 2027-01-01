# A reel's clip shows the prompt it was made from

**Status:** approved by Cyril, 31 December 2026. Decision: D735.
**Size:** a small change.

## The problem

A reel made from a template is one video request: the board's shots, the product's pictures and the
avatar, turned into one prompt. When a clip comes out wrong, nobody can see what the video model was
actually sent. The case that raised it: a reel on staging whose opening came out upside down, with no
way to tell whether a picture went in upside down or the first shot's words caused it.

Cyril, 31 December 2026: "i also need a way to view the final video prompt in the new reel template
flow", "once the reel is complete", "to see why a clip came out wrong and tune the prompts".

## What a person can do

Under a reel's clip on the board there is a **Prompt** button. It opens a dialog about the version
being viewed in the clip player:

- **The prompt**, word for word as it was sent. Read-only, in the same box the storyboard sheet uses
  for "the exact prompt sent to draw this frame", with Copy.
- **The pictures sent**, in the order sent, numbered as the prompt names them (Image 1, Image 2, …),
  the avatar's picture marked. Each opens at full size.
- **The model, the shape and the length.**

Stepping to another version in the player changes which prompt the button opens, so version 1 can be
read against version 2.

A clip that failed has the button too: its prompt was kept, and "why did this fail" is the same
question.

Anyone who can open the board can open the prompt.

## What it must hold to

- **As sent, never rebuilt.** The prompt and the pictures shown are the ones kept with that clip when
  it was made. The board may have changed since; the dialog does not follow it.
- **The pictures are the ones handed to the video step.** A product picture the app converted before
  sending is shown as the converted copy, because that step is one place a picture can change.
  Two limits, found in review (31 December 2026) and accepted for this piece: a picture a model
  needs resized is resized after this point and that copy is not kept; and a browser turns a photo
  by its orientation tag, so a photo that looks upright in the dialog can reach a model turned.
- **Opening the board costs nothing more.** No extra request and no extra query when the board loads,
  however many reels and versions it holds.
- **Nothing new is stored.** Every clip already keeps all of this.

## Not part of this

- Changing the prompt and making the clip again from the changed text. That is the test bench
  ([2026-12-27-template-reels-test-bench-design.md](2026-12-27-template-reels-test-bench-design.md)),
  set aside.
- The prompts of the earlier steps (the ideas, the shot text, the sketches).
- A clip still being made.
- Start frames for a reel's clip. Raised in the same conversation and being designed as its own piece.

## Approaches

1. **A button under the clip that opens a dialog (chosen).** Room for a long prompt and the pictures
   side by side; follows the version viewed; the clip card stays as it is.
2. **A fold-out inside the clip card.** The card is about 300px wide and a four-shot prompt runs past
   fifteen lines: it would push Make it far down, and the pictures would not fit beside the text.
3. **A separate tuning page.** The test bench. The real tool for tuning, but a project, and the
   dialog is the part of it needed first either way.

## Left to the builder

Where the button sits among what is already under the clip, the dialog's layout, and whether the
prompt travels with the board or is read when the dialog opens, as long as "opening the board costs
nothing more" holds.

## Changed 2027-01-01 (D736)

After the first version was used on staging, Cyril asked for the prompt to be much easier to read
and for the clip's card to be tidied. Drawn first on the template-reels canvas, boards 3b and 3c.

- **The prompt opens in a wide drawer from the right**, not a small dialog. The prompt gets most of
  the room in large type, word for word as sent, one paragraph for each of its lines. Nothing is
  relabelled or rearranged. A toggle, "Plain" or "By shot", switches to the same words set out
  shot by shot, each labelled part on its own row. It opens plain. Copy always gives the text as sent.
- **The clip as it was made stays beside the prompt** while it is read.
- **The pictures sent sit inside the prompt**, straight after the lines that name them, so "Image 3"
  can be checked against picture 3. The block is open to begin with and can be folded away.
- **On the clip's card, versions are small toggles beside the title.** The stepper is gone.
- **Three dots on the card hold** Prompt, the way between the finished reel and the clip as it was
  made, and the concept's own clip. They are no longer links under the video.
- **Finish again stays a button.** The finished file only follows a new caption style when it is pressed.

Not in this change: the board's sketches beside each shot (taken out for now; when they come back
they show the board as it is today), and marking a shot as matched or not.
