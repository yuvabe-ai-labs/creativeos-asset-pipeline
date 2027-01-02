# A reel clip's prompt is rewritten the way Seedance's own skill writes it

**Status:** approved by Cyril, 2 January 2027. Decision: D744.
**Size:** a project, a small one: one new step between the press and the video model.

## The problem

A reel's clip is made from one prompt. Today code writes that prompt from the board (the builder).
The builder never sees the pictures it sends: it knows them only by number and order, so it cannot
say which picture shows the front label and which shows the texture of the lotion.

BytePlus publishes a skill for writing Seedance 2.5 prompts. On 2 January 2027 one reel (the body
lotion reel) was made into a clip from four prompts: the builder's, and the skill's prompt as three
different models wrote it. Cyril judged the skill's clip the best: "the output from the skill is
the best i want it to be added to the builder word for word".

The skill is instructions, so a model has to follow it. Thirteen models were given the same skill,
the same builder prompt and the same nine pictures. None wrote the same prompt. Of the models the
app can already call, GPT-6.3 Astra came nearest: a role for each of the nine pictures and shots as
full as the best one. Cyril: "use gpt 6.3 astra in the app - record each cost though", and "each
step should be shown by a message in the UI since it takes time".

The test, with every prompt and clip, is on the page "Path to batch reels".

## What happens

When a person presses Make it with Seedance chosen:

1. **The builder writes its prompt,** as today. The press answers at once, as today.
2. **GPT-6.3 Astra rewrites it,** in the background. It is given the skill's text as its
   instructions, the builder's prompt, and the same pictures Seedance will get. It returns one
   prompt in the skill's form.
3. **Code checks the rewrite** before it is used (the rules are below).
4. **Seedance is sent the rewrite** when it passes. When it does not pass, or the model does not
   answer, Seedance is sent the builder's prompt.
5. **The clip is made,** as today.

The rewrite takes about 35 seconds. The clip itself takes about five and a half minutes.

## What a person sees

**While the clip is being made,** lines appear under it one at a time, each with its result, the
same kind of lines a reel shows while it is finished:

- "Writing the prompt…", then "Prompt written · In Seedance's own form".
- Or, when the rewrite was not used: "Prompt written · The rewrite could not be used, so the
  app's own prompt was sent".
- Then "Making the clip…".

A clip made with Happy Wan has no rewrite, so it shows only "Making the clip…".

**In the clip's Prompt drawer,** the prompt shown is the one Seedance received. One line above it
says who wrote it: "Rewritten by GPT-6.3 Astra from the app's own prompt." or "The rewrite could
not be used, so the app's own prompt was sent." Plain and By shot both work for a rewritten prompt:
By shot puts each shot under its time with its sound and its spoken line.

A clip made before this change reads exactly as it does today.

## What it must hold to

- **A model suggests, code decides.** The rewrite is used only when all of these hold. Otherwise
  the builder's prompt is sent.
  - Every spoken line of the builder's prompt is in the rewrite, word for word, in the same order,
    and the rewrite has no spoken line of its own.
  - Every shot keeps its start and end time, and no shot is added or dropped.
  - It names no picture that was not sent.
  - It is not empty, and not longer than 12,000 characters.
- **The skill's text is used word for word,** except its section that tells the reader to update
  the skill by running a command. That section is left out: nothing can be run here, and with it
  in, models open their answer with a note about the update. If such a note still comes back, code
  removes it. The skill's version is kept with each clip, so a clip can be traced to the text
  that wrote its prompt.
- **A reel never stops for this.** A rewrite that fails, is refused by the check, or takes longer
  than two minutes costs the clip nothing: the builder's prompt is sent and the line says so.
- **Seedance is asked once for each press.** Nothing in this step can cause a second clip request.
- **The press is no slower.** The rewrite runs after the press has answered.
- **The prompt kept with the clip is the one Seedance received.** The builder's prompt is kept
  beside it, so the two can be compared later.
- **Every rewrite's cost is recorded,** with what it cost in tokens and in dollars, against the
  brand, also when its prompt was not used. It is recorded for us and charged to nobody: the
  clip's credits do not change.
- **Opening the board costs nothing more.** The lines ride on what the board already reads while
  a clip is being made: no new request and no new polling.
- **Seedance only.** Happy Wan gets the builder's prompt, unchanged from today.
- **A test clip (mock mode) is not rewritten.** Nothing is spent on it.

## Not part of this

- Choosing the rewriting model on screen, or a second model as a backup.
- Claude as the writer. It wrote the prompt Cyril liked best, but the app has no key for it.
- Changing the prompt by hand and making the clip again from the changed text.
- Judging the clip that comes out.
- Charging the brand for the rewrite.
- Keeping a rewrite to use again on Make it again.

## Approaches

1. **A step in the background, just before Seedance (chosen).** The press stays instant, and the
   rewrite sees exactly the pictures and the prompt that press chose.
2. **Inside the press.** The button would hang for about 35 seconds, and a long wait inside a
   browser's request is what the app's rules forbid.
3. **When the board is made.** The prompt depends on what is chosen at the press (the model, the
   pictures left in, the avatar), so it cannot be written earlier.
4. **Teach the builder the skill's form, with no model.** The builder cannot see the pictures,
   and the picture roles are most of what the skill's prompt adds.

## Decided by Claude, for Cyril to check

- **Every press rewrites again.** Make it again pays about $0.37 for a new rewrite, and the new
  clip may read differently from the last one.
- **Two minutes** is the longest a rewrite is waited for.
- **The wording of the lines** above.
- **12,000 characters** is the longest rewrite that is used. Seedance's own limit is not known to
  us; the longest prompt it has taken from us is 9,383 characters.
- **A quote mark or apostrophe drawn differently** (curly for straight) inside a spoken line still
  counts as word for word.

## Known risks

- **The skill's file carries no licence line.** This puts its text in the app's code.
- **The test behind this was one clip per prompt.** The same prompt has given one bad clip and one
  good clip before, so this is a direction, not proof.
- **Two runs of the same model do not write the same prompt.** The check guards the script's
  words, times and pictures. It does not judge how good the rewrite is.
- **GPT-6.3 Astra's price** is read from OpenAI's page on 2 January 2027: $8.00 a million tokens
  in, $0.40 for repeated input, $40.00 out. One rewrite in the test was 36,814 tokens in and 1,897
  out.

- **The check sees a spoken line only by its braces.** A line the rewrite adds in plain quotes is not
  caught. (Found in the build's review.)

## Left to the builder

Where the lines sit on the clip's card, how the steps are kept with the clip while it is being
made, and how the skill's text is held in the code, as long as every rule above holds.
