# Reels from a template: bringing what's built in line with the shot sheet — design

*2026-12-18 · status: awaiting Cyril's approval · part of
[Script from a template](2026-12-09-template-reels-design.md) (§4, §5, §9), whose words and
decisions (D652–D676) hold here. This page says what changes in the two slices already built
(Templates admin, Add product) so they match D670, D671, D674 and D675. What the spike showed:
[2026-12-17-concept-to-reel-spike-findings.md](2026-12-17-concept-to-reel-spike-findings.md).
Screens: https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Set up 2", "Set up 3", "Set up 4"
and board 1c.*

## 1. Why

Slices 1 and 2 were built on a model the spike has since replaced. In the built app:

- a category marks each detail fixed or variable;
- a concept holds a short "kind of shot" per beat, and a list of the variables it uses;
- Skin asks for eleven details.

After the spike:

- a category has one list of details and ticks the few that change between ideas (D671, D674), and
  it holds rules for every reel (D671);
- a concept is a shot sheet: everything read from its video, shot by shot (D670);
- Skin asks for nine details (D674).

Slice 3 (concepts and ideas for the person making a reel) reads all of this. If it is built on the
old shape, it has to be built twice. So the built screens change first.

## 2. Who uses it

- A super admin, on the Templates pages in Admin.
- A team member, on the Add product page, where only the list of details changes.

## 3. What the person sees

**The category page (boards 2a, 2b, 4a).**

```
Skin                                                        [Off: being set up]  [Save]

Product types it covers    Night cream · Face cream · Serum · …  + Add a type

Product details                                             9 details · 3 change between ideas
  Detail            Hint for the app                         In ideas
  What it is        One line: the product and its strength   ☐ Same in every idea
  Concern           Each skin concern it answers             ☑ Changes between ideas
  …
  + Add a detail

Rules for every Skin reel                                    5 rules
  Show the steps in the order the product is truly used.
  …
  + Add a rule
```

1. The section is called **Product details**. Each detail has a name, a hint for the app, and one
   tick. Unticked reads "Same in every idea"; ticked reads "Changes between ideas". There is no
   Fixed or Variable.
2. A new section, **Rules for every [category] reel**: a short list of sentences the admin can
   add, edit and remove. Neither list can be reordered (Cyril, 2026-12-22).

**The concept page (board 3c).**

```
Night routine                                               [Cancel]  [Save concept]
  About: name, one-line idea, how the camera tells it, pace and look,
         length, on screen, sound, product types it suits

  Shot sheet                                   Measured: 20 s, 6 shots
  ┌ 0:00–0:03   HOOK ▾   Its job: show who this is and where, in one look
  │ Kept in every reel            How it begins · Camera · Light
  │ Filmed again for each product Framing · Movement · Product in frame
  │ In the sample (replaced in every reel): a woman holds a white jar at a mirror
  └
  … one card per shot …
  + Add a beat

  Left out of the concept: the sample's own product, its price line, the words on its pack.
```

3. The **Beats** section becomes the **Shot sheet**. Each beat is a card with its time in the
   video, its label, its job, and two rows of three: what every reel keeps (how it begins, camera,
   light) and what each reel films again (framing, movement, product in frame). Below them, what
   the sample showed, marked as replaced in every reel.
4. The section **Variables this concept uses** is gone, and so is "Draws on" beside each beat.
5. Text in the shot sheet is changed by clicking it; no boxes around each cell.
6. The note at the bottom says what was left out because it belongs to the sample's own product.

**Adding a concept (boards 3a, 3b).** Besides uploading a video, the admin can paste a link to a
Pinterest pin or an Instagram reel (D741, 2027-01-02); the app fetches its video. Before anything is read, the page shows what it
got: the video to play, the pin's title and description, who posted it, its length and how many shots it has. The
admin presses **Read this video**, or goes back for another. Either way the video is kept and
shown as the concept's cover clip (D675), with its source link and who posted it under the clip. The pin's title and description sit below
that, marked **Not used**.

**The Add product page (board 1c).** For a Skin product the page shows nine details, without Skin
type and Routine step. Visible on camera moves from the "For the reels" lists to a one-line detail.

## 4. What it must do

**The category**
- A detail has a name, a hint, and whether it changes between ideas. Nothing marks it fixed or
  variable.
- A category has a list of rules. A rule is one sentence. The list can be empty.
- Skin arrives with its nine details, three of them ticked (who, concern, moment of use), and its
  five rules (design spec §9).
- A ticked detail can't be removed while it is ticked; the page says why.
- Everything else on the page (product types, on and off, Save, what a change affects) stays as built.

**The concept**
- A concept holds a shot sheet. For each shot: where it falls in the video, its label (from the
  fixed list of seven), its job, how it begins, camera, light, framing, movement, product in frame,
  and what the sample showed.
- Reading a video fills every one of these for every shot. The reading still runs on the cuts the
  app measures (D661), still runs in the background, still shows what it is doing, and still leaves
  the form to fill in by hand if it fails.
- The reading never puts the sample's own product name, price or pack text into the kept or
  filmed-again rows; it lists them in the note instead.
- A concept can't be saved without a video. It can be saved only when every shot has its label,
  its job and its three kept cells.
  (Decided; see §7.)
- A saved concept can be opened and corrected, as now.
- A concept's About section keeps name, one-line idea, length, on screen, sound and product types,
  and gains two paragraphs the reading writes and the admin can edit: **how the camera tells it**
  (the whole reel: where the camera starts, how it moves between shots, when the product is first
  shown, how it ends) and **pace and look** (how fast it cuts, the light, the colour mood, handheld
  or steady). Ideas are written from these and the shot sheet together.
- Product types it suits is set by the admin; the reading does not fill it. Empty means every type.

**A video by link**
- A public Pinterest pin link brings in the pin's video. The page says what it is doing while it
  fetches, and says plainly when the pin has no video or can't be fetched; the form stays open for
  an upload.
- A public Instagram reel link does the same (D741, Cyril 2027-01-02). The page says when the reel
  can't be opened or the post has no video; the form stays open for an upload. Unlike a pin, each
  reel fetched is a small paid call to the provider the market archive uses. The reel's caption and
  the account that posted it are kept the way a pin's words are: marked as not used.
- A fetched video is treated exactly like an uploaded one from then on.
- The reading starts only when the admin confirms the video. An uploaded video shows the same
  check, without a title or poster.
- The pin's title and description are kept with the concept and marked as not used (Cyril,
  2026-12-18). They are never given to the reading, to ideas or to a reel, so a concept never takes
  the sample's brand or claims. The concept also keeps the pin's link and who posted it.

**Add product**
- The page shows the details of the product's category as they are now: for Skin, nine.
- A detail ticked "Changes between ideas" takes a list of answers, under "For the reels"; every
  other detail takes one line. A saved product's several answers to a detail that now takes one
  line are joined into that line, so nothing is lost.
- A product saved before this change keeps its answers for the two removed details; they are not
  shown and not used. Nothing a person typed is deleted.
- Fill in details stops looking for the two removed details.

**What already exists**
- The six seeded Skin concepts are removed (D676). Skin starts with no concepts; each is added
  from a video. A category can be switched on only once it has at least one concept, and the page
  says so.
- Every concept saved before this change is removed, seeded or drafted from a video: none has a
  shot sheet. Concepts are added again from videos or pins.

## 5. Goals, non-goals, anti-goals

**Goals**
- The admin pages and the Add product page say what the spike's model says, in the same words as
  the mockups.
- Slice 3 can read a category's ticked details, its rules and a concept's shot sheet without any
  further change to these pages.

**Non-goals (later slices)**
- Ideas, the story box, the rough board, Make it.
- A team member adding a concept while making a reel (D675): slice 3 offers it, using the same
  adding steps this slice builds.
- The later phase that proposes a category's details from sample reels (D660).

**Anti-goals**
- No new step for the admin. Adding a concept is still: add a video, check the draft, save.
- No second look for the same thing: slice 3's Add a concept reuses these screens' parts.

## 6. Approaches considered

- **Keep variables beside the shot sheet.** Rejected by D670: two things to set up where one decides
  anything.
- **Keep Fixed and Variable and add the tick.** Rejected by D674.
- **A wide table for the shot sheet, one column per cell.** The spike page did this and it needed
  sideways scrolling. A card per shot with two rows of three fits the page and shows the split
  between what is kept and what is filmed again, which is the idea the admin has to understand.
- **Leave the built screens and convert when slice 3 reads them.** Rejected: the admin would be
  checking a concept that is not what the reel is made from.

## 7. Decided, my calls, and open

**Decided (Cyril, 2026-12-18)**
- D670, D671, D674, D675, D676, and Skin's nine details and five rules.
- The seeded Skin concepts are removed; every concept comes from a video (D676).
- A ticked detail takes a list of answers on the Add product page; every other detail takes one
  line. For Skin, Visible on camera becomes one line.
- Concepts drafted under the old shape are deleted along with the seeded ones, not converted.
- The admin checks what was pulled before the reading starts; the concept keeps its source link and
  poster; About gains "how the camera tells it" and "pace and look" (all three as in the spike).
- The section is called Product details; the tick reads "Same in every idea" or "Changes between
  ideas".
- The pin's title and description are kept with the concept, marked as not used.
- A concept can be saved only when every shot has its label, its job, and the kept row (how it
  begins, camera, light). The filmed-again row (framing, movement, product in frame) may be empty.
- A category may have any number of rules. Past eight, the page shows a note that a long list makes
  each rule count for less. Nothing is blocked. (Only five were tried in the spike.)
- When the reading finds more than one place in the video, the draft shows a warning that a reel
  uses one place. The admin can edit the shots or save as is; nothing is blocked. (Not tried in the
  spike.) More than one place per reel is left for a later slice.

**My calls (correct any)**
- The Pinterest link is built in this slice, not slice 3, because this slice owns the adding steps.
- A removed detail's old answers are kept and hidden, not deleted.
- A rule is free text with no fixed list; the admin writes it.
- A concept's About section still says who is on screen and voice or music, set by the admin after
  the reading, as now.

**Open, for Cyril**
None. All questions answered 2026-12-18.

## 8. Left to the builder (the plan)

- How the shot sheet, the tick and the rules are stored, and how saved categories, concepts and
  products move to the new shape. It needs a migration; Cyril applies it.
- The wording the reading is given, and its checks.
- How a pin's video is fetched.
- Which built parts are changed in place and which are replaced, and their tests.
