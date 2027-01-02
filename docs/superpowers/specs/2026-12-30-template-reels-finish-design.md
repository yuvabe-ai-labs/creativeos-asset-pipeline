# Reels from a template: finishing the clip — design

*2026-12-30 · status: APPROVED by Cyril, 2026-12-30. Decisions recorded as D723 to D729. No plan and
no app code yet. Slice 5 of [Script from a template](2026-12-09-template-reels-design.md). It
builds on slice 4, [Make it](2026-12-22-template-reels-make-it-design.md), which says a finished
clip is exactly what the video model returns and that captions, on-screen text and a logo are "a
later piece of its own" (D707). This is that piece. Everything in the earlier slices that this
page does not mention still holds.*

## 1. Why

A reel's clip today is the video model's output: the shots, natural sound and a voice. It has no
captions, its cuts are bare, and it ends on the last frame with no brand or call to action. A team
member who wants any of those takes the clip into another tool.

When this is done, a made clip gets captions, transitions on its cuts and an end card inside the
app, without the person placing or timing anything, and the app checks its own work before it
shows the result.

A test outside the app (30 December 2026, on three real clips from staging) showed every step
below working on a laptop. Nothing in it has run on a server.

## 2. Who uses it

A team member making reels for a client. The client's own people never see it.

## 3. What the person does

Screen: the Design canvas, board
[3b](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bCaptions), the reel's board
once its clip is made. The choices sit on the reel's board, in its Make it section, beside the
clip (D716). They were first drawn at step 2 and moved, because at step 2 there is no reel and no
script yet (Cyril, 2026-12-30: "let's not force fit the caption in step 2").

**Where this is heading** (Cyril, 2026-12-30): "over a period of time I just enter the link, set
the settings and the video is generated." So the choices are settings the app sets first, never a
step a reel waits at. A person who sets nothing still gets a finished reel. The one exception is
a brand with no logo, where the end card waits (see End card).

**Three choices. The app makes the first pick of caption style and end card itself, from the
reel's story, so a person who touches nothing still gets a finished reel that suits it:**

- **Caption style**: None, Highlight, Karaoke, Slam or Editorial.
- **Transitions**: the ones the app may use. Flash, Light leak, Zoom and Dip to dark start
  selected; Whip starts off. The person can add or remove one. The app decides which cut each
  goes on (Cyril, 2026-12-30: "the user can at best change the default to decide which
  transitions — the app decides where to use it anyways").
- **End card**: None, On the last shot, Card after the clip, or Full page after the clip. Until
  the app's first pick is built, every reel starts on "On the last shot" (Cyril, 2027-01-01).

**Nothing about the finish is on the board until the reel has a clip.** Then the app picks the
caption style and end card, writes the end card's words, and finishes the reel in one go.

**Finishing starts by itself** as soon as a reel's newest clip is made, with the reel's choices. The
person presses nothing.

**A preview** plays the reel's own clip with the choices on it and changes at once when a choice
changes. Nothing is made or paid for to see it.

**The person never places, times or sizes a caption, and never picks a transition for a cut.**

**While the app works, a line says what it is doing now**, one step at a time, each with its
result once done:

```
✓ Listening to the clip                        48 words heard
✓ Fixing names from the script                 3 fixed: kojic, arbutin, Purplle
✓ Choosing words to stress                     7 chosen
✓ Fitting lines to the frame                   Every line fits
✓ Keeping captions off the product and faces   Moved in 4 of 6 shots
◌ Checking the reel
```

**The finished reel** plays where the clip plays. The clip as the video model made it is kept and
can still be watched.

## 4. What it must do

### The input

- Always one made clip (Cyril, 2026-12-30: "always remember that the input is a rendered clip").
  Never the shots as separate files, never the sketches.
- Only an upright (9:16) clip is finished. Shape is chosen for each clip, so this is a rule about
  a clip, not a reel: a wide (16:9) clip is left as the video model made it, and beside it the
  board says in one line that captions and an end card are for upright clips for now. A reel
  whose newest clip is wide is Done once that clip is ready, as in slice 4.
- The clip is not changed. Everything is laid over it, except an end card that comes after it,
  which adds about 3 seconds.

### Captions

- The words and their timing come from listening to the clip's own voice.
- **Names are fixed from the script the clip was made from.** A heard word takes the script's spelling where
  the two line up; the timing stays as heard. A word that matches nothing in the script is left
  as heard.
- **The script that counts is the one the clip was made from.** A clip is made from the board as
  it reads when Make it is pressed, and its captions follow those words for as long as that clip
  exists. A line changed or a shot added on the board afterwards does not reach a clip that is
  already made; it takes effect when the clip is made again.
- **Stressed words.** The app chooses the words a viewer must remember (the concern, a key
  ingredient, the result, the product or brand, where to buy). At most one in any caption line,
  and at most one word in five over the whole reel. Never a small joining word.
- **Every line fits the frame.** A word too wide for the frame is made smaller until it fits, and
  a line of more than two rows is made smaller until it is two. Never below 55% of the style's
  size.
- **Captions stay off faces and the product's label.** The app finds where they are in the clip
  and moves the captions of a shot to the nearest clear place inside the safe area. Captions move
  only on a cut, never within a shot. The rest of the product counts too, after faces and the
  label. A caption never sits on the end card.
- **Readable on any footage.** Every style keeps its text readable on a bright frame without
  dimming the picture.
- A clip with no voice gets no captions, and the screen says so. Transitions and the end card
  still apply.
- Finding the product and faces in a clip is done once for that clip. Changing the caption style
  or the end card afterwards does not look again; the captions are placed again from what was
  found.

### Transitions

- A transition is laid over a cut that is already in the clip. No cut is added or moved.
- **A model suggests, code decides** (Cyril, 2027-01-01). The model reads the script the clip was
  made from and, for each cut, says which transitions suit it, best first. It is asked once per
  clip and its answer is kept. Code then gives each cut the first suggestion that is allowed, and
  never a transition the model did not suggest for a cut it was asked about.
- Code's rules overrule the model. A cut where the voice is in the middle of a sentence stays
  plain. The same transition never plays on two cuts in a row. At most half of a reel's cuts get
  one, rounded up: three cuts allow two, and one cut allows one.
- **When more than half could take one, the cuts that matter most to the story keep theirs**
  (Cyril, 2027-01-01). In the same answer the model also puts the cuts in order of importance,
  and code keeps the transitions of the most important ones, up to the limit. So the reveal of
  the product or the closing shot is not the cut that loses its transition.
- **Changing which transitions are allowed asks the model nothing.** Code decides again from the
  kept suggestions, so the preview changes at once and the same choice always gives the same reel.
- **Transitions go on the cuts that are really in the clip** (Cyril, 2027-01-02; this replaces
  "every cut stays plain when the cuts do not match the script's shots"). The clip's cuts are
  taken as they are. The model is told that the first cut is from shot 1 to shot 2, the second
  from shot 2 to shot 3, and so on, for as many cuts as the script has shot changes. A cut past
  those is not put to the model: it may take any allowed transition, and it counts as less
  important than the cuts the model ranked. A clip kept without its shots, or whose script has one shot, is not
  put to the model at all. Where the clip drifted from its script, a transition may suit the plan more than the
  picture; working out which shots a cut really sits between is for later.
- **A finished reel whose transitions were never chosen offers Finish again** (Cyril, 2027-01-02),
  though none of its settings changed. That is a reel finished while the old rule left its cuts
  plain, and a reel whose request for transitions failed. Under its clip it says "This reel's
  transitions are not chosen yet." with the Finish again button; one press, nothing charged. It
  is offered only while a transition tile is on.
- With none allowed, every cut is plain.
- **The voice is heard even when captions are off** (Cyril, 2027-01-01), so the mid-sentence rule
  holds for every reel that may get a transition.
- **A caption stays readable through every transition, and is never moved, resized or hidden by
  one** (Cyril, 2027-01-01). Captions are drawn over the transition. A white flash under a white
  caption is the case to check, in each of the four styles. Checked on a local render
  (2027-01-01): at the flash's peak (0.9 white) every word was readable in Highlight, Karaoke,
  Slam and Editorial, so the peak stays 0.9.
- The light leak is a warm glow that slides across the frame. On the local render the glow as
  first drawn was still lit at its own left edge, which showed as a hard line as it slid. On the
  local render the glow was then centred, to take that line away. This look still waits for
  Cyril to see it: the frames before and after are in
  `C:\tmp\reel-finish-part5\leak-highlight\sheet_c5.9.png` and
  `C:\tmp\reel-finish-part5\leak2-highlight\sheet_c5.9.png`.
- Whip slides the picture sideways. The picture is enlarged while it slides, so no blank edge
  shows. If that does not hold on a real render, Whip is left out until it does. Checked on a
  local render (2027-01-01): a quarter bigger covered the slide, but the sideways blur still faded
  the picture's trailing edge into a pale band at the cut. At 1.42 times (the slide still 12% of
  the width) no edge shows in any frame, so Whip stays. This is a stronger push-in than a quarter
  bigger, and it still waits for Cyril to see it.
- In the preview the clip's own play bar moves with the picture during a Zoom or a Whip. Accepted
  for now (Cyril, 2027-01-01); the finished reel has no play bar.
- If the model cannot be asked, every cut is plain, the reel is still finished, and it is asked
  again the next time the clip is finished.
- A reel finished before this keeps its file as it is. It gets transitions the next time it is
  finished, and is not offered Finish again only because it has none.

### End card

*Built on 2027-01-02 (D742), on branch `feat/reel-finish-end-card`; not on staging yet.*

- It shows the brand's logo, one line, a button's words and where to buy.
- "On the last shot" sits over the clip's last shot and adds no length. The other two come after
  the clip.
- **The three looks are the ones in the test and on board 3b.** "On the last shot" is a small pill
  near the top of the frame with the logo and the button, and nothing else: no line and no where
  to buy, so the shot stays in view. "Card, after the clip" is a white card over a dimmed frame.
  "Full page, after the clip" is a clean light page with a soft yellow glow. Both of those show all
  four things. They play in silence for about 2.6 seconds, as in the test, so the finished reel is
  that much longer than its clip.
- **"On the last shot" shows for the last 3 seconds of the clip**, whatever its cuts are. A long
  last shot, or a clip with no cuts, would otherwise keep it on screen for many seconds.
- **The logo is shown alone, without the brand's name beside it** (Cyril, 2027-01-01). Most logos
  already hold the name. The name appears only after a skip, in place of the logo. On board 3b the
  mark and the word together stand in for a logo picture.
- **A logo too light to see on white gets a dark plate behind it** (Cyril, 2027-01-01). All three
  looks put the logo on white or near white, and a logo made for dark backgrounds would vanish.
  The app looks at the logo's colours and decides by itself. A reel never waits for this, and never
  ships a logo that cannot be seen.
- **"The brand has a logo" means the brand's own logo**, the one on the brand's page. A logo file
  that only sits among the brand's other pictures does not count.
- **Until the app's first pick is built, every reel starts on "On the last shot"** (Cyril,
  2027-01-01). It is the pick the app falls back to anyway, and it adds no length. The line above
  the tiles that says what the app picked and why is left off until then, since nothing is picked
  from the story yet.
- A reel's end card is part of the same page as its captions and transitions, so the preview shows
  it at once when a tile or a word changes, and the finished reel matches the preview.
- A reel finished before this keeps its file as it is. It gets its end card the next time it is
  finished, and is not offered Finish again only because it has none. A reel of a brand with no
  logo does not move under Needs you until then.
- The app writes the line and the button's words, from the reel's script and the product. Where
  to buy is looked up, not written (below). They are written when the reel's first clip is made,
  from the script that clip was made from, never before. The person corrects all three on the
  board, and a correction is kept for the reel: making the clip again does not overwrite it. A person
  who touches nothing still gets an end card, when the brand has a logo.
- The words are asked for once per reel and kept, like the stressed words and the transitions of a
  clip. Gemini 3.8 Flash writes them, from text only. The cost is part of making the reel: nothing
  is charged for it separately. Finish again, a new clip and a changed tile ask nothing.
- If the words cannot be written, the reel is still finished, without its end card, and the line
  under the clip says so. They are asked for again the next time the reel is finished. A finish
  never fails because of the end card.
- A changed word is a changed setting: the preview shows it at once, and the finished reel changes
  on Finish again.
- **Each of the three fields has a length the card can hold.** The model is asked to stay within
  it, and a person cannot type past it. Words from the model that are over it count as not
  written.
- **When the words could not be written, the fields are empty and a person can type them.** Finish
  again then makes the end card from what was typed and asks the model nothing. The model is asked
  again only when a finish starts and the line and the button's words are still empty.
- **A brand with no logo: the end card waits** (Cyril, 2026-12-30: "the end card should wait for
  the logo; a provision should exist to add or skip"). The reel is finished with its captions and
  transitions, sits under Needs you, and its board shows, where the end card would be, a way to
  add the logo or to skip.
  - **Add** saves the logo to the brand, so later reels for that brand do not wait.
  - **Skip** makes this reel's end card with the brand's name in text in place of the logo. It
    holds for that one reel; the next reel for the brand asks again until a logo exists.
  - Either one moves the reel on to Done. This does not apply when the end card is None.
  - **One press each** (Cyril, 2027-01-01). Add logo saves the logo and finishes the reel again by
    itself; there is no second press. Skip does the same with the brand's name.
  - **A skip is not final** (Cyril, 2027-01-01: "allow an option to add a logo and finish again").
    After a skip the board keeps a way to add the logo, beside a line that says the end card shows
    the brand's name. Pressing it saves the logo to the brand and finishes the reel again.
  - While the end card waits, the reel plays with its captions and transitions and no end card, the
    line under the clip says it is waiting for the logo, and the three words can still be
    corrected.
  - **When the brand gets a logo some other way, every reel of it that is waiting is finished again
    by itself** (Cyril, 2027-01-01). That covers a logo added on the brand's own page and one added
    from another reel's board. Nothing is charged, since no clip is made. A person opens none of
    them.
  - A logo that is replaced later does not offer Finish again on finished reels. A reel takes the
    new logo the next time it is finished.
  - The screen is the second frame of board 3b,
    [a brand with no logo](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-R2bNoLogo),
    with its words: "DermDoc has no logo yet", "Add logo", "Skip, use the brand's name", and after
    a skip "Add logo and finish again".
- **Where to buy** comes from the product's "where to buy" detail first, since that is what the
  voice says, then the site name from the product's page link. With neither, that line is left
  off. A missing place to buy never holds a reel. The detail is shown as the product has it, also
  when it reads like "Our own shop"; a person can correct it on the board.

### The check

> **Changed on 2026-12-30 (D732).** Nothing below that stops a reel is built that way. The reel is
> always finished and stays under Done. Under the clip the app says which caption words are not in
> the script, with one button, "Take them out of the captions", which makes the finished reel again
> without them. There is no "Needs you" state for a finished reel, no "keep it anyway", and
> captions off is the "None" style on board 3b (part 3). Wherever this spec still says the check
> stops a reel, a reel waits under Needs you, or names those two ways out, D732 is what holds. The
> other faults listed here belong to the parts that create them (styles, placement).
>
> **Changed again on 2026-12-31 (D733).** There is no button either. The words are left out of the
> captions by themselves; a line says so while the reel is finished and under it afterwards.

Run on every finished reel, before it is shown.

- **Stops the reel:** a caption word that is not in the script; a word still wider than the frame
  at its smallest size; a caption outside the safe area; a caption still on screen after the clip
  ends; text that can't be read against the footage; a caption over a face or the product's label;
  a file with no sound, the wrong shape or the wrong length.
- **Lets it through, and says so:** a caption on screen too briefly to read; a caption over a
  busy part of the picture; a shot with no clear place for a caption, whose captions are left off.
- **Lets it through, and says nothing (D738, 1 January 2027):** a caption over a smaller part of
  the label, under a quarter of it. This was "lets it through, and says so" until part 4 was built.
- A stopped reel is shown under Needs you with what is wrong, in plain words. The clip as the
  video model made it stays watchable.
- A stopped reel has three ways out, on its board. Two are free: **turn captions off** for this
  reel (transitions and the end card still apply, and it is checked again without captions), or
  **keep it anyway** (the reel is shown finished as it is, with what the check found still
  showing). The third is making the clip again, which is a new paid clip.

### When finishing itself fails

This is not the check stopping a reel. It is the work breaking: listening, a model request or
making the file fails or takes too long.

- The app tries again by itself, once.
- If it fails again, the reel goes under Needs you with a plain line saying it could not be
  finished, and a way to try again.
- The clip as the video model made it stays watchable throughout.

### Finishing again

- The person changes a choice on the reel's board. The preview shows it at once, and nothing is
  made. The finished file is made again only on a press (Cyril, 2026-12-30). So a person can try
  several looks in the preview and press once.
- Until the press, the finished reel is the one made last, and the board shows that the settings
  have changed since. The reel stays where it is in the Reels list.
- The press finishes the reel's newest clip. Older versions are read-only (below).
- On the press the reel goes under Working until it is finished again.
- Finishing again makes no new clip and is never charged as one.
- The first finish, when a clip is made, still starts by itself with no press.
- Making the clip again (slice 4) gives a new clip, which is finished with the reel's choices.

### Older versions, and reels made before this

- Only a reel's newest clip is finished, by itself when it is made and again on a press.
- **Older versions are read-only for now** (Cyril, 2026-12-30). An older version plays as it was
  left: finished, if it was finished while it was the newest, and otherwise as the video model
  made it. It is never finished on being opened, the settings cannot be changed on it, and there
  is no press. So an older version can show a look the reel's settings no longer have.
- A reel made before this existed: nothing is finished in bulk. Its newest clip is finished the
  first time someone opens the reel, and it stays under Done in the Reels list meanwhile. Its
  older versions stay as they were made.

### Everything set to None

- With the caption style on None, the end card on None and no transition allowed, nothing is laid
  over the clip. The reel is Done and plays the clip as the video model made it. Nothing is
  listened to, checked or made, and the link to the clip as it was made is not shown.
- With the caption style on None and a transition allowed, the clip is listened to and finished
  with transitions only. The same holds for a clip with no voice. If the rules then leave every
  cut plain, nothing is laid over the clip and it plays as it was made.
- The board still shows the settings, all on None. Changing any one finishes the reel in the
  usual way.
- This only happens by a person's choice: the app's first pick never chooses None.

### Versions and charging

- A finished reel is the finished form of a clip version, not a version of its own. "Version 2 of
  2" stays a count of clips made. Each plays finished, and a link plays it as the video model
  made it. Finishing again never adds a version.
- Finishing is not charged in the first version.

### Who decides what

Every decision made on the way to a finished reel: who makes it, and where in the app it is made. Three kinds of decider: the
**person**; a **model** (asked a question, its answer can differ from one run to the next); and
**code** (a fixed rule, the same answer every time).

The rule behind the table: **a model only finds or ranks; code decides and enforces.** Nothing a
model returns reaches the screen without code checking it against a limit. No model decides a
spelling, a size, a position, or whether a reel passes.

| Decision | Who decides | Where in the app, and when | From what | Limits, and what a person can change |
| --- | --- | --- | --- | --- |
| Caption style, first pick | Model picks, code limits | Background, once per reel, the first time one of its clips is finished | The reel's story: its premise, its shots and spoken lines, the product | Only one of the four styles, never None. An answer that is not one of them falls back to a fixed style. Never picked again for the reel, so making the clip again keeps the look. |
| Caption style, after that | Person | The reel's board, previewed on the reel's own clip | Five choices | The person's choice always replaces the app's pick. |
| Which transitions may be used | Person | The same screen | Five tiles | Four start selected, Whip off. |
| End card kind, first pick | Model picks, code limits. Until the first pick is built: code, always "On the last shot" | The same request as the caption style | The same | Only one of the three cards, never None, with the same fallback rule. |
| End card kind, after that | Person | The same screen | Four choices | The person's choice always replaces the app's pick. |
| The end card's line and button words | Model writes, person can correct | The reel's board | The reel's script and the product | Checked for fitting the card and being readable. Not checked against the script, since they are not spoken. |
| Where to buy, on the end card | Code, person can correct | The reel's board | The product's "where to buy" detail, then the site name from its page link | Left off when there is neither. |
| When finishing starts | Code | Background, as soon as a reel's newest clip is made; for a reel made before this, when it is first opened |  | No press. |
| What was said, and when each word starts and ends | A speech service | Background, once per clip | The clip's sound | A person cannot edit it. |
| How each word is spelt | Code | Background, once per clip | The script the clip was made from, lined up word by word against what was heard | A heard word with no match stays as heard, and the check then stops the reel. |
| Which words are stressed | Model ranks, code picks | Background, once per clip | The product, the spoken lines, the caption words | Code keeps at most one per line, drops small words, and caps the total at one word in five. |
| Where the cuts are | Code | Background, once per clip, for every clip | Measured from the clip |  |
| Where the product, its label and faces are | Model | Background, once per clip | A frame of the clip every half second | Code drops any box that is malformed. |
| Which transitions suit each cut, and which cuts matter most | Model ranks | Background, once per clip | The shots of the script the clip was made from, and which two shots each cut sits between. Text only | Asked about as many cuts as the script has shot changes. Code drops any answer that is not one of the five, and any cut named twice or not in the clip. |
| Whether the voice is mid-sentence at a cut | Code | In the reel's page, both times | The word timings |  |
| Which cut gets which transition | Code | In the reel's page: in the person's browser for the preview, and again when the file is made | The model's ranking, the allowed set, the word timings | Only from the allowed set, and only what the model ranked for a cut it was asked about (a cut it was not asked about may take any allowed one). A plain cut mid-sentence, never the same one twice in a row, one on at most half the cuts, rounded up, the most important cuts first. |
| Where one caption line ends and the next begins | Code | In the reel's page: in the person's browser for the preview, and again when the file is made | Sentence ends, pauses in the voice, and a line-length limit per style | Changes with the caption style. |
| How big each line is | Code | In the reel's page, both times | Measuring the line in its real font | Never below 55% of the style's size. |
| Where each shot's captions sit | Code | In the reel's page, both times | The boxes, the safe area, the end card | One position per shot. A face counts most, then the label, then the product. |
| Whether a finished reel passes | Code | Background, before the file is made and again on the file | The checks in "The check" | The limits are fixed numbers. The ones set so far are in §7 as my calls; the rest are set by the builder (§8). |
| Whether the file is made at all | Code | Background | The check | Only when nothing stops the reel. |

**Three places a decision is made.** *The screen*: the person's three choices. *The background*: everything worked out from the clip and the script, which does not depend on the caption style and so is done once per clip and kept. *The reel's page*: line breaks, sizes and positions, which do depend on the style. The page is the same in the preview and when the file is made, so both decide these the same way.

**What follows from that.** Changing the caption style needs no new listening, no new model request and no wait: only the page works again. Changing the allowed transitions needs none either: code decides again from the kept ranking. Changing the end card needs neither. Making the clip again starts everything over for the new clip.

**Where a model's answer can change the reel between two runs:** the first pick of caption style
and end card (asked once per reel and then kept, so it cannot change between two clips of the
same reel), the stressed words, the boxes around the product and faces, and the ranking of transitions for
each cut (asked once per clip and kept, so it cannot change between two finishes of the same
clip). In the test the transition choice came back the same three times in a row; the
stressed words and the boxes were each run once; the first pick was not tried.

### How the first pick is made

The app's first pick copies how a video editor would choose, so that reasoning is written down
here first and the model request is built from it (Cyril, 2026-12-30: "first think how a user
makes these decisions and then use a prompt to decide this"). The editor's reasoning below is
the builder's draft, not yet checked by an editor or tried on a real story.

**What an editor looks at before choosing:**

- **How much is said, and how fast.** Words per second, and whether the lines are short and
  punchy or full sentences.
- **The tone of the story.** Calm and sensory (texture, routine, night), or energetic and
  hook-led (a problem, a surprise, a before and after), or someone talking to the viewer.
- **What fills the frame.** A face in the middle for most of the reel, or hands and the product.
- **Hard words.** Ingredient names and long words a viewer must read correctly.
- **How the reel ends.** Whether the last shot is the story's payoff, whether the voice runs to
  the last second, and whether the voice already says where to buy.

**Caption style, the way an editor would choose it:**

| The story | Style | Why |
| --- | --- | --- |
| Few words, short punchy lines, an energetic hook, mostly hands and product | Slam | One big word at a time carries the beat. It sits mid-frame, so it is wrong where a face fills the middle, and long ingredient names shrink badly. |
| Someone talking to the viewer in full sentences, at speed | Karaoke | The viewer follows the voice word by word and never loses their place. |
| Calm, sensory, slower lines, a premium feel | Editorial | A quiet line with one word made larger suits the mood and does not shout over the picture. |
| Ingredient-led, or a mix that fits none of the above | Highlight | Reads clearly at any pace, keeps long words legible. The safe choice. |

**End card, the way an editor would choose it:**

| How the reel ends | End card | Why |
| --- | --- | --- |
| The last shot already closes the story with the product in view, and holds for a moment | On the last shot | The close is already there; the card only adds the brand and where to buy. No extra length. |
| The last shot is the payoff (a reaction, an action) or the voice runs to the last second | Card, after the clip | Nothing covers the payoff, and the viewer gets a beat to read where to buy. |
| A calm, premium story, or one that ends abruptly and needs a clean close | Full page, after the clip | A clean brand page closes it properly. |

**Transitions.** The same reading of tone goes into the request that already ranks the transitions
for each cut: a calm story gets dips and plain cuts, an energetic one gets flashes and zooms. No
separate pick is made, and the allowed set still starts as the four. That request asks only about
transitions until the first pick is built; the caption style and the end card are then asked in
the same request, not a second one (Cyril, 2027-01-01).

**How the request is built from this.** The model is given the reel's premise, its shots with
their spoken lines and seconds, who is on screen in each shot, and the product. It is asked the
editor's questions above, then to pick one caption style and one end card from the lists, each
with one sentence saying why. Code accepts only a pick that is on the list, and applies the one
rule that does not depend on taste: no Slam where a face fills the middle of most shots. The
reason is shown on the board beside the pick, so the person can see why and change it.

**What a person cannot decide**, by design: a caption's words, timing, size or position, and which
cut a transition goes on.

### What the page shows while it works (D514)

- The step lines above, each appearing when its step is done.
- The person can leave.

### The Reels list

This changes slice 4's rule that a reel with a ready clip is Done.

- **Working** (titled "The app is working" on the screen): while the clip is being made, and
  while the reel is being finished.
- **Needs you:** a reel the check stopped, one whose finish failed twice, or one whose end card
  is waiting for a logo (as well as slice 4's cases).
- **Done:** only once the reel is finished. That includes a reel kept anyway and one with captions
  turned off. Three reels are Done with nothing finished: one whose newest clip is wide, one with
  everything set to None, and one made before this existed until someone opens it.
- A reel's group follows its newest clip. An older version is read-only, so it can never move
  the reel.
- The row's line needs words for the new states (being finished, stopped by the check, could not
  be finished, waiting for a logo).

## 5. Goals, non-goals, anti-goals

**Goals**
- A made clip becomes a finished reel with no placing, timing or sizing by hand.
- The preview shows exactly what the finished reel will show.
- The app catches its own mistakes (a misspelt brand name, a caption over the product) before a
  person sees them.
- Changing the finish is quick and costs no new clip.

**Non-goals**
- Music.
- Editing a caption's words, timing or position by hand.
- A person choosing the transition for a cut.
- Languages other than English, until one has been tried.
- Wide (16:9) reels.
- Sending the reel to the client. Still later (D709).
- The canvas.
- The Rough Cut Editor's captions. It keeps its own four looks for now; making the two lists one
  is a later piece of its own, once a browser on the worker is proven.
- Charging for a finish.

**Anti-goals**
- A finished reel that replaces or loses the clip it was made from.
- A brand or ingredient name spelt wrongly on screen.
- A caption over the avatar's face or the product's label.
- A second charge for the clip.
- Captions that jump about within a shot.

## 6. Approaches considered

The app already has captions, in the Rough Cut Editor: four looks (Clean, Bold pop, Karaoke,
Boxed), listening by a speech service, and burning them into a video on the background worker. It
also already measures a clip's cuts, holds each brand's logo and each product's page link.

1. **A web-page template, photographed frame by frame (HyperFrames).** The reel's finish is one
   web page with the clip under it; the worker opens it in a browser and records it. This is what
   the test used. It gives the four moving caption styles, the transitions and the end card as
   tested, and the preview in the person's browser is the same page, so preview and result cannot
   differ. Its costs: the worker had never run a browser (proven since, 30 December; see "Proven since" below); and the app would have two
   caption looks, the Editor's and this one.
2. **Extend the Editor's captions.** No browser and one caption system. But its captions are plain
   subtitles: a word can change colour, and nothing else moves. Slam, Editorial's larger stressed
   word, the fit and the placing would each be built again without a browser to measure text, and
   transitions and the end card would be a second mechanism beside it.
3. **Leave it to another tool.** What happens today.

**The builder's pick is the first, reusing everything around it that the app already has**: its
listening, its cut measuring, the brand's logo, the product's link, and the way a reel's clips are
charged and kept. Its first step is to prove the browser runs on the worker; if it does not, this
page comes back to Cyril before anything else is built.

**Picked by Cyril (2026-12-30): the first.**

## 7. Decided, my calls, and open

**Decided by Cyril (2026-12-30)**
- The input is always one made clip.
- The passes run by themselves, with a line saying what is being done.
- A person can change which transitions may be used. The app decides where each goes, from the
  script. There is no "chosen for you" option and no single transition for the whole reel.
- Captions, transitions and an end card are the three things added.
- The approach is the web-page template (§6). A browser on the worker is proven first.
- Reels get their four caption styles and the Editor keeps its own four for now. The two become
  one list later, as its own piece. Until then the app knowingly has two caption looks.
- The choices do not sit at step 2. They are settings the app sets first, shown on the reel's board
  and previewed on the reel's own clip. The aim over time: enter the link, set the settings, and
  the video is made.
- A finished reel is the finished form of a clip version, not a new version.
- A reel the check stops goes under Needs you with what is wrong; the unfinished clip stays
  watchable.
- Finishing is not charged in the first version.
- The app writes the end card's words; the person can correct them.
- A reel is finished by itself as soon as its clip is made.
- The end card's words are corrected on the board.
- The settings come at the end. Nothing about them is asked while the reel is made. Once the clip
  is made the app finishes it by itself with its own first pick, and the person adjusts them
  on the reel's board, beside the clip. No separate last step.
- The app makes the first pick of caption style and end card from the reel's story, with one
  small model request (Cyril, 2026-12-30: "have a small prompt engine here to decide this based
  on the story"). The pick is one of the listed choices, checked by code, made once per reel and
  kept. The person can change it on the board. The allowed transitions still start as the four,
  with Whip off; which cut gets which was already the app's call from the script.
- A reel the check stops can have its captions turned off, or be kept anyway with the warning
  showing. Both are free. Making the clip again stays possible.
- A finish that fails for a technical reason is tried again once by itself, then goes under Needs
  you with a way to try again.
- In the Reels list a reel stays under Working until it is finished. Done means finished, not
  "the clip is ready".
- Only the newest clip is finished. Older versions are read-only for now: they play as they were
  left and are never finished or changed. A reel made before this has its newest clip finished
  when someone first opens it.
- A clip that is already made keeps using the words it was made from, until the clip is made
  again. Before the clip is made the board is the script, whatever is added or changed on it.
- The first version finishes upright reels only. A wide reel is left as it was made.
- With no brand logo the end card waits: the reel goes under Needs you with a way to add the
  logo (saved to the brand) or skip (an end card with the brand's name, for that reel only).
- A reel with everything set to None is Done and plays the clip as it was made.
- A changed setting shows in the preview at once; the finished file is made again only on a
  press.
- The finish settings and the end card's words appear on the board only once the reel has a clip.
  A person's correction of the words is kept when the clip is made again.
- The settings (caption style, allowed transitions, end card) belong to one reel. They are chosen
  for that reel's story, once, and every clip made for the reel follows them. Nothing is kept for
  the brand or the product (Cyril, 2026-12-30: "these need to be decided per reel story so they
  can be set once").

**Decided by Cyril (2027-01-01), for transitions**
- The model is asked once per clip and ranks the transitions for each cut; its answer is kept.
  Code picks from the ones allowed. A change to the allowed set asks nothing.
- Gemini 3.8 Flash ranks them. The cost is part of making the clip, like listening and the look:
  nothing is charged for it separately.
- Transitions go on the cuts really in the clip, also when their number differs from the script's (2027-01-02).
- At most half the cuts, rounded up. When more could take one, the model's order of the cuts by
  importance says which keep theirs.
- The transition tiles are built as board 3b draws them, under Caption style.
- Whip is fixed by enlarging the picture while it slides, checked on a real render, and left out
  only if the fix fails.
- The play bar moving in the preview during a Zoom or a Whip is accepted for now.
- How transitions look on the worker is checked by Cyril on staging after the merge.
- The voice is heard even when captions are off, when a transition is allowed.

**Decided by Cyril (2027-01-01), for the end card**
- Until the app's first pick is built, every reel starts on "On the last shot". He knows this puts
  every reel of a brand with no logo under Needs you from the day it ships.
- The end card is one more layer of the reel's page, not a second video joined on afterwards.
- The looks are the three from the test. The words are asked once per reel and kept, by Gemini 3.8
  Flash, and charged to nobody.
- A reel finished before this keeps its file and gets its end card at its next finish.
- The line saying what the app picked is left off until the first pick is built.
- The cards after the clip play in silence, about 2.6 seconds.
- With no logo: Add logo and Skip each take one press and finish the reel again by themselves.
  After a skip, the logo can still be added, which finishes the reel again.
- The no-logo screen is the second frame of board 3b, with the words drawn there.
- When a brand gets a logo, every reel of it that is waiting is finished again by itself.
- The logo is shown alone; the brand's name appears only after a skip.
- A logo too light to see on white gets a dark plate behind it.

**My calls for the end card, told to Cyril on 2027-01-01 and not objected to**
- "On the last shot" shows for the last 3 seconds of the clip.
- "The brand has a logo" means the brand's own logo, not a logo file among its other pictures.
- Each field has a length the card can hold; a person cannot type past it.
- If the words could not be written, the reel is finished without its end card and says so. A
  person can type the words; the model is asked again only while they are empty.
- A corrected word changes the preview at once and the finished reel on Finish again.
- Where to buy is shown as the product has it.
- A replaced logo does not offer Finish again; a reel takes it at its next finish.

**Shown to Cyril on the board or in the test and not corrected**
- The four caption styles and None; the four end card choices.
- One stressed word per caption line; the 55% floor.
- Captions move only on a cut.
- Whip starts off (it showed a blank strip at the frame's edge in the test).
- The list of what the check stops and what it lets through.

**My calls, never shown**
- The check's faults are of two kinds. A fault in what is laid over the clip (a caption's word,
  size, place or readability) stops the reel, and both free ways out apply: captions off, or keep
  anyway, which makes the file as it is. A fault in the file itself (no sound, the wrong shape or
  length) is a finish that failed: tried again once, then Needs you. It cannot be kept.
- A skip of the logo holds for every clip of that reel. If the brand gets a logo later, the reel
  takes it the next time it is finished.
- Adding a logo from the board needs whatever right changing the brand's logo needs today. A
  person without it is offered only skip.
- While a reel is being finished, the clip as it was made plays in its place, with the step lines
  beside it.
- While a reel is being finished the board can still be edited and a setting can still be
  changed in the preview; the change waits for the next press. Make it again can be pressed; the
  new clip is then the one that is finished.
- Anyone who can make a reel's clip can change its settings and finish it again.
- When a later piece sends a reel to the client or lets it be downloaded, it is the finished
  form that goes.
- A shot with no clear place for a caption: that shot's captions are left off and the reel is
  let through with a note. It does not stop the reel.
- A clip with no voice still gets transitions and an end card.
- A word that matches nothing in the script is left as heard, and the check then stops the reel.
- Never the same transition twice in a row.
- The line under the clip says what the reel got, and why when every cut is plain. The words are
  the builder's draft.
- English only for now.
- Where to buy: the product's "where to buy" detail, then the site name from its page link, else
  the line is left off. Proposed to Cyril on 2026-12-30 and not objected to.
- If the first-pick request fails or answers with something not on the list, the reel gets
  Highlight and "On the last shot", and finishing goes on. A failed pick never stops a reel.
- The first pick never chooses None, for captions or for the end card. None is a person's choice.
- The editor's reasoning in "How the first pick is made" (which story gets which style and end
  card) is my draft. It needs Cyril's or an editor's correction, and a try on real stories.
- The safe area: 220 px from the top, 420 from the bottom, 60 from each side, on a 1080 × 1920
  frame. Working numbers, to be checked against Instagram's and TikTok's own guides.
- A caption counts as over a face at a tenth of the face, and over the label at a quarter of it.
  Set on one clip.

**Open, for Cyril:** nothing.

## 8. Left to the builder (the plan)

- Proving a browser on the background worker, first, before anything else.
- How a finished reel and its choices are stored beside the clip it was made from.
- Which speech service listens. The app has one; the test used another.
- How the preview and the finished reel are kept the same page.
- How the product, its label and faces are found, and where that is kept per clip.
- The model requests and their limits enforced in code, as the test did.
- How "text that can't be read against the footage" is measured, and how "the wrong length" is
  measured (a video model rarely returns the exact seconds asked for).
- What transitions do when the cuts measured in a clip do not match the script's shot count.
  Answered on 2027-01-01, and changed on 2027-01-02: transitions go on the clip's real cuts (see
  Transitions, D740). Still open: which shots a cut really sits between.
- Tests that hold slice 4's clips as they are before anything shared changes.
- The test's files are a guide only (`C:\tmp\hyperframes-spike`, outside the repo). Nothing is
  copied from them unread; two faults were found and fixed there during the test (a caption
  outlasting the clip, a wrong mid-sentence test).

**Not proven by the test:** picking a caption style and end card from a
story (not tried at all); clips with music under the voice; any
language but English; a word that hits the 55% floor; a shot with no clear place for a caption;
transitions on more than one script; a real brand logo.

**Proven since (30 December 2026):** a browser on the worker. The test reel was rendered twice on a
Trigger.dev machine (medium-2x, Chrome 159, in a scratch project, not staging). Each run took about
54 seconds and gave an upright 20-second video with sound; its frames match the laptop's, captions
and end card included. Not settled by it: how much memory the render needs (it could not be read
on the worker, so only "it fits a medium-2x" is known); one file that failed to load on the worker
with no visible effect; and how the transitions look there, since the worker draws without a
graphics card and no sampled frame landed on a transition.

**Proven since (1 January 2027):** captions that stay off faces and the product's label (part 4,
D738). The test reel was rendered on a laptop in Highlight, with the boxes a model found in it
during the earlier test (a frame every half second, 40 frames, five cuts) and the placing now in
the app's own code. In the shot where the speaker holds the jar under her face the captions sit
above her head; in the shot of the jar on the counter they sit above its label; in the two shots
with nothing low in the frame they stay where they always sat. The worker's own count for the same
clip was "Moved in 3 of 6 shots", none left off. The file is upright, 20 seconds, with sound. Not
shown by it: no model request was made from the app (the first real look at a clip happens on
staging); the board's preview was not opened in a browser (it draws through the same function,
which tests pin); a shot with no clear place was reached only in tests; and a close-up where one
face fills the whole frame is not left off by the rule as built (a line covers too small a share
of so large a face), so its captions stay low, over the chin.

**Proven since (1 January 2027), transitions (part 5, D739):** the five transitions on a real
render. The test reel was rendered on a laptop eleven times, with the words the earlier test kept
and a transition put on every cut by hand, once per kind. Whip: at a quarter bigger a pale band
showed at the cut, so the picture is now enlarged to 1.42 and no edge or band shows; this is a
stronger push-in than first decided and waits for Cyril to see it. Flash: with a caption on screen
at the cut, every word was readable at the peak of the flash in Highlight, Karaoke, Slam and
Editorial, so the peak was not lowered. In every kind the caption at the cut kept its place and
its size. A transition on a cut in the first or last fraction of a second of the clip stayed
inside the clip. Each file came out 0.04 seconds off the length of the clip. The glow of the light
leak was centred to remove a hard line; that look also waits for Cyril. Not shown by it: no model
was asked, so the first real ranking of the cuts of a clip happens on staging; the worker draws
without a graphics card, so how Zoom and Whip look there and how long they take is not known; only
one script was tried; and the tiles and the preview were not opened inside the app in a browser (a
stand-in page showed that a tile change redraws at once, and tests pin the rest).

**Proven since (2 January 2027), the end card (part 6, D742):** built on branch
`feat/reel-finish-end-card`, not on staging yet. The test reel was rendered on a laptop with each of
the three looks (files in `C:\tmp\reel-finish-end`, no model asked). The pill sits over the last
seconds and adds no length; Card and Full page add 2.6 seconds, over the clip's last frame. A brand's
name stands where the logo would after a skip. The dark plate appears under a white logo and under no
other that was tried. The longest words (40, 24 and 32 characters) fit with nothing cut. No caption
was drawn on the pill, and with a face under it the captions moved clear. A logo file that is broken
ends in the brand's name. The preview was tried in a headless browser on a stand-in server.

Owed on staging, and not checked: migration 0135; the first words from the real model; a reel of a
brand with a logo in each look; a brand with no logo through Add logo and through Skip; a corrected
word; a logo added on the brand's page while two reels wait; the board inside the app; how Card's
blur looks and how long the render takes on the worker, which has no graphics card, also when a
second render is needed; and a very long brand name, never rendered. In the preview, Card and Full
page hide the clip's play controls while they are held.
