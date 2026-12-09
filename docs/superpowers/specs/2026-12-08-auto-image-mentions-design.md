# The multishot writer links each attached picture it names — design

**Date:** 2026-12-08 · **Decision:** D619 (refines D233, D232), D620 (§10), D621 (§11), D622 (§12) · **Status:** built (PR #173)

## Goal

When the multishot writer writes a plan, every person, product and place a beat names gets the chip of
the attached picture it means, in the stored `@[Label](id)` form an operator's own `@`-mention uses.
Today (D233) the writer names things in prose and the operator attaches every chip by hand.

The writer never writes a token or a number into the text. It says which words mean which picture; code
checks that, places the chip and numbers it for the video model when the request is sent.

Nobody has to name a picture for this to work. Every picture carries a short card (kind, name, one line)
that is written once, when the picture is uploaded or generated.

## Scope

- In: picture cards for uploads and generated pictures; the multishot writer for Gemini Omni, Kling 3.0
  Omni and Seedance 2.5, on a whole-sequence write and on a one-shot refine.
- Out: the single-take motion prompt (`video-prompt`), which still writes its own tokens for Omni and
  Seedance. It moves to this mechanism in a later change, reading the same cards.
- Out: which pictures are sent (`selectReferences`, D308). Unchanged.

## 1. Picture cards

A card is `{ kind, name, about }`:

- `kind`: person, product, place, storyboard, logo, style or scene.
- `name`: 2 to 5 words. A person is "unnamed person" unless the operator's generation instruction names them (§10).
- `about`: at most 15 words on what tells the picture apart (colour, model, outfit, framing, setting).

### Where a picture's label comes from, strongest first

1. **A name the operator typed** on the node. Never required.
2. **What the canvas knows:** an avatar's front or sheet, a script product or one of its angles, a script
   location, a storyboard panel or still. These never get a card: an automatic description must not
   override them (one called a person's profile sheet "a product").
3. **The card,** for everything else: uploads, Composite and Image Gen outputs, Draw nodes.

### When a card is written

| Picture | When | From |
|---|---|---|
| Image Gen fed by a Prompt node | With the prompt | The prompt writer returns `name` and `about` in the same call |
| Storyboard panel (script page) | With the panel prompt | The panel prompt writer returns them in the same call |
| Composite, or Image Gen from an operator's own text | After generation, in the background | One card call with the picture, the generation instruction and the names of the pictures it was made from |
| Upload | After the upload, in the background | One card call with the picture and its file name |
| Any picture with no card when a prompt is written | At that write, in parallel, then saved | The same card call |

The last row means older canvases fill in on first use; there is no backfill job.

A card is tied to the picture's URL. When a node's picture changes (a new version of a Composite, a
replaced upload), its card is written again. Where a card is stored (node data for uploads, the version
for generated pictures) is decided with the `database-schema` skill before building.

A card call is one vision call at low detail with structured output. Measured on real production
pictures: 2.6 s median, 2.8 s average, 4.4 s at most. It is off the prompt's path except in the
first-use row. Its model is registered and priced in the same change (D618); its cost is recorded, never charged in credits.

### On the node

The node shows the card's name as its title, as inline-editable text. Editing it makes it the operator's
name (row 1 above). An uploaded person's title reads "Unnamed person"; typing a name there is the only way
an uploaded photo becomes a named person.

## 2. What the writer is shown

The roster is `refEntriesOf(resolved.upstream)`, in the order the pictures are attached, as today. The
label in front of each picture changes from `Reference image N:` to:

```
Reference image 4 · ref: buta-8-bottle · product · Buta-8 bottle
Reference image 2 · ref: toyota-camry-sedan · product · Toyota Camry Sedan (auto: silver-grey sedan shown from four angles)
Reference image 6 · ref: unnamed-person · person · unnamed (auto: close-up of cream applied to a cheek)
```

- **Handle.** A slug of the picture's label name: lower case, runs of other characters become `-`, the
  image file extension dropped, at most 32 characters. A second picture with the same slug gets `-2`,
  `-3`. An avatar's sheet is `<name>-sheet`; a product's other angle is `<name>-angle`.
- **Canvas labels:**

  | Row | Label |
  |---|---|
  | Avatar front | `person · <name> (avatar)` |
  | Avatar sheet | `person · <name> (avatar profile sheet: the same person as <name>)` |
  | Script product, main picture | `product · <name>` |
  | Script product, another angle | `product · <name> (another angle of the same product)` |
  | Script location | `location · <name>` |
  | Storyboard panel | `storyboard sketch · <panel>` |
  | Storyboard made real | `approved still of a shot · <panel>` |

- **Card labels:** `<kind> · <name> (auto: <about>)`, and for a person `person · unnamed (auto: <about>)`.
  "auto" tells the writer this is a hint written from the picture, not a fact.

The handle-to-id map lives only in the route. Ids never reach the writer.

## 3. What the writer returns

`referenceIdentificationBlock`'s "DO NOT WRITE REFERENCE TOKENS" section is replaced by two sections.

**MENTIONS**

- The beat's text names things in plain words; it never holds a token, a handle or "reference image N".
- Each beat returns `mentions: [{ ref, phrase }]`. `ref` is a handle; the schema makes it an `enum` of the
  attached handles, so a picture that is not attached cannot be named. `phrase` is copied from that
  beat's text.
- The phrase is a name or a noun, never a pronoun. For a place, it names the place ("the living room"),
  never an object in it.
- A product or person is listed in every beat it is in, and only there. A person who is not in the shot is
  never mentioned. A place is listed only when the beat names it. A storyboard, a style picture and a
  logo are never listed.
- An "unnamed" person has no known name: it is never linked to the name of a person in the shot unless
  something else ties that name to it.
- Text marked "auto" is a hint, not a fact; canvas labels are facts.
- When the writer cannot tell which picture a shot means, it lists none and says so in `notes`.

**SEVERAL PICTURES OF ONE THING**

When several attached pictures show the same product, person or place (its angles, a profile sheet,
generated shots of it), the beat lists the one that best fits it: its angle, framing and setting (a
top-down shot gets the overhead picture, a shot of the back label gets the back). Different beats may
list different pictures of the same thing. A beat is never left without a mention only because there are
several pictures of it.

`MULTISHOT_PLAN_SCHEMA` and `MULTISHOT_BEAT_SCHEMA` add `mentions` after `text` (strict output generates
in schema order, so the phrase is copied from text already written). `planSchemaForCuts` adds the handle
`enum` per request, next to the cutId `enum`. `MULTISHOT_PROMPT_ID` is bumped.

## 4. Code checks every mention

In this order:

1. The phrase is found in the beat's text: exactly, then ignoring case.
2. The phrase is not a pronoun (she, he, her, him, his, they, them, their, it, its, this, that, these,
   those).
3. The picture is not an unnamed person linked to a personal name. A personal name is a phrase of
   capitalised words that does not start with "the", "a", "an", "her", "his", "their", "our", "this" or
   "that" ("Priya", "Alya 2"; not "the Skincare Model's hand").
4. The picture is not a storyboard panel or a sketch.

A failed check is a problem for that beat. Problems are sent back once, in one retry of the same
conversation: "Fix only these, keep everything else as it is, and return the whole plan again", each
problem naming the shot, the handle and what is wrong. A problem never names the picture by its label:
the writer pasted a label into the text when it did.

What still fails after the retry is dropped: never bound, never guessed. Code adds a line to the plan's
writer notes for each one ("Shot 3: 'the tote' could not be linked to a picture"), so nothing disappears
without the operator seeing it.

## 5. Code places the chip

For each surviving mention, `@[<Type>: <name>](<id>)` is inserted right after the phrase's first match
in that beat, the same stored form an operator's `@`-mention produces. From there everything already
works: `renderRefs` numbers it in the target model's dialect over the pictures actually sent (D308), the
beat editor shows it as a chip, the roles line (D443) is unchanged.

- One chip per thing per beat. An avatar's front and sheet are one thing (`avatarSheetId`); a product's
  angles are one thing (`scriptAssetRowId`). The first listed wins.
- Two mentions whose phrases overlap: the second is dropped.
- This replaces `storePlanRefs`'s conversion for the writer's beats. Positional tokens the writer carries
  through a refine are still converted by `toStoredRefs`, as today.

## 6. A refine

A one-shot refine of a beat returns `{ references, text, mentions }`. Its chips are placed in that beat
only; chips in every other beat are untouched. The beat being rewritten loses the chips it had, the way
its text is replaced. The previous plan is shown to the writer with each chip written as its phrase
alone, so the writer never sees or copies a token.

## 7. What the operator sees

The beats arrive with chips, exactly as if the operator had placed them. They can remove or move any
chip; a save keeps their edit. The reference strip's "Not cited" marker keeps its meaning: no beat cites
this picture. A dropped mention and a "could not tell" both reach the operator through the writer's
notes.

## 8. Latency and cost

Measured on 20 real production prompts, the writer call alone, each run back to back with the prompt as
written now:

| | Average | Median | Slowest 10% | Output tokens (avg) |
|---|---|---|---|---|
| No @mentions | 14.5 s | 15.4 s | 20.8 s | 1,960 |
| With @mentions (canvas labels) | 16.3 s | 16.8 s | 26.0 s | 2,213 |

About 2 s more per write, mostly the mention lists. A retry is a second full write (about 15 s); it ran
in 1 of 86 real writes across all the tests. A picture with no card at write time adds one card call (about 3 s, in parallel)
the first time.

## 9. Traces and provenance

`inputsUsed.request` records the labels as sent (the attachments list gains each picture's label line),
so a version can say what the writer was told. `paramsUsed.promptId` records the new prompt id. The
retry, when one happens, is part of the same version and its token usage is added to the version's. A
card call records its own cost.

## 10. Composites: a shot's look and its moments (D620)

A Composite is rarely one thing. In production, operators link it as the look of the whole shot, as one
moment in the action, as a person or product as seen in that scene, now and then as a character with no
avatar, and three times as a sheet of several frames. Each mention therefore says what it is.

### Roles

Each mention is `{ ref, role, phrase }`:

| Role | What it is | `phrase` | Where the chip goes |
|---|---|---|---|
| `thing` | A person, product or place the beat names | The name or noun | After the phrase (§5) |
| `moment` | A picture of one moment of this shot: its people, product and setting together | The beat's words for that moment, at most 12 | After the phrase |
| `shot` | A picture of the whole shot, not tied to one moment | `""` | The beat opens with `Using @[…] as the exact visual reference: ` |

A shot passing through several moment pictures lists each, in the order they happen; the order follows
the words. A moment's words may contain a thing's name ("opens the GIVA Gift Box"): both chips stay, the
thing's first. One chip per picture per beat; at most one `shot` per beat; things keep one chip per
thing per beat.

### What the writer is told about each Composite

The label of a generated picture gains what code reads from the operator's own words, after the card:

```
Reference image 2 · ref: kiran-picks-buta-pack · scene · Kiran Picks Buta Pack (auto: man reaching for a pack on a wooden shelf) · made from: Kiran (avatar), Buta-8 pack (product), Clean kitchen counter (location) · asked for: "close up of kiran picks the buta 8 pack from the wooden colored shelf"
```

- **made from:** the chips in its instructions: a storyboard panel (`storyboard S3 · PAYOFF`), avatars,
  products, locations, other pictures.
- **asked for:** its first instruction that names a picture, then its last two edits ("Then edited:
  recolor the background"). The latest instruction alone often says nothing about what the picture
  shows. Read with one query for all the write's generated pictures.
- A picture of one person made from exactly one avatar is that avatar's person (`person · Rina (made from
  the avatar Rina)`). A card names a person only when the instruction names them; never from a face.
- Card kinds: `person` is one person on their own or from several angles, with no action or setting
  that matters; `scene` is people doing something somewhere.

### Rules added to MENTIONS

- What a picture was made from and asked for are the operator's words: facts.
- A picture made from a shot's storyboard panel, or whose people, setting and action match a shot,
  belongs to that shot, as `shot` or `moment`. Several beats may list one picture when they share the
  place and look. A scene picture that fits no beat is left out and noted.
- A styled product, or a person placed in a setting, is a picture of a shot: listed as `shot` or
  `moment`, and the plain product or person picture is still listed as the `thing`.
- "The reference", "the exact scene", "as in the reference" or "cut to the scene" in a shot's text,
  with no picture named, means the attached scene picture that fits it.
- A sheet of several frames is listed, as `shot`, only where the shot's text asks to follow a storyboard
  or sequence. A storyboard sketch, a style picture and a brand mark are never listed.

### Checks

`thing` mentions keep §4's checks. `moment`: the phrase is in the beat, is not a pronoun and has at most
14 words; the picture is not a canvas storyboard panel or sketch, nor a card of kind storyboard, style or
logo. `shot`: the picture is not a canvas storyboard panel or sketch, nor a style or logo card; a second
`shot` in one beat is a problem. Problems go back in the one retry, then are dropped and noted.

### What the operator sees

A picture nobody named is called by its card's name everywhere the canvas names it: its chips, the `@`
picker, the reference strip, the connected inputs and its own node's title placeholder. A typed title
always wins. A card person reads "Unnamed person"; a person the operator's prompt named reads by that
name. A picture with no card yet keeps its type name ("Composite") until its first prompt write.

An image upload (a file dropped on the canvas or attached in a File node, a saved sketch) is named at
once: after the upload, the browser makes one request (`POST /api/nodes/:id/picture-card`) that
writes the card (cost recorded, never charged) and answers with the name. Only the node's own upload
can be named there (the URL must be under its upload folder, the check the upload's finalize makes).
When the node's title is empty or still the one made from the file name, the card's name becomes its
title; a typed title is never touched, and an unnamed person keeps an empty title. A failed call leaves
the upload as it was. Composites and Image Gen outputs are still named at their first prompt write:
an edit chain makes a new picture per edit, mostly drafts.

Requests: the canvas loads its names once (`GET /api/canvases/:cid/picture-names`: its picture nodes'
URL fields, then their cards; two queries whatever the canvas size), cached with TanStack Query and
read by every node from the cache. A multishot write returns the names it used (`pictureNames`) and
they are merged into the cache; nothing is refetched or polled.

### A refine

The previous plan is shown without chips; a beat's opening `Using @[…] as the exact visual reference: `
is removed with its chip.

### Measured

30 production multishot nodes, 11 brands, where operators had linked Composites by hand (57 links), sent
exactly as the app sends them. The operators' chips are only in the beats they edited, never in the shot
text.

| Rules | Links found | Time |
|---|---|---|
| §1–§9 only | 22 of 57 | 19.9 s |
| Roles | 37 of 57 | 22.2 s |
| Roles, history, avatar names, styled shots, "the reference" (this section) | 44 of 57; 39 of 54 on a second run | 20.3 s |
| The same, with a styled product carded as a scene | 40 of 57, twice | 21.0 s |

No link named the wrong person or product. Links the operator did not make were sibling pictures of the
same scene or product, or a replaced Composite at the same moment. Still missed: near-identical
Composites (six styled shots of one jar), a scene reused for a close-up of one detail, a scene showing
someone the shot does not have (left out, with a note).

## 11. Who a shot follows (D621)

A shot lifted out of a script often names its person only in an earlier shot: on an ICICI reel, S2
reads "one vegetable stall, one vendor. He holds the phone…", with Papa named in S1 and S3. Given S2
alone, the writer took "he" for the vendor and linked the vendor as the one paying.

The saved script already knows: its cast marks the lead, and each shot lists who is on screen (S2:
Papa, Vendor). That was lost on the way to the canvas, which prints the script and parses it again.

- **What the writer is told.** When a Multishot node came from a script (`seededFrom`), its user turn
  gains, right before the shots, the reel's purpose and the two script shots before its first one, as
  context to read, never to write. Under each shot whose saved script lists its people: `On screen
  (from the script): Papa (the lead), Vendor`.
- **Where it comes from.** Two reads per write: the canvas Script node's parsed shots and its
  `assets.scriptId` (the node must belong to the asking node's client: the id comes from node data
  the browser writes), then the saved script's cast and on-screen lists only. A canvas script pasted
  straight onto the canvas has no saved script: it gets the purpose and the shots before, not the
  on-screen list. A failed read leaves the writer without the story; the write goes on.
- **The rule.** When a shot says who is on screen, those are the people in it: named and linked, no
  one else. An unnamed he, she or they is the person the story follows there: one of the people on
  screen (the lead unless the text says otherwise), else the one the context names; never a person the
  shot names only by a role, never someone not in the shot. When the story does not tell, the writer
  links no one and says so in its notes.
- **The printed script.** The canvas copy's Character line printed each description alone, so "A
  retired man has always paid in cash." lost "Papa". A description that names neither the person nor
  their role now follows the name ("Papa: A retired man…").

Measured before building, on staging and production shots with an unnamed he/she and two or more
people attached: the writer linked the right person in 8 of 11 staging shots where a judge reading the
whole script could tell who was meant, and 5 of 15 staging shots linked someone not in the shot. On the
ICICI shot, the story context and rule alone linked Papa as the payer and the vendor as the vendor. The
full comparison was stopped to save cost.

## 12. Every connected picture is used where it fits (D622)

§10 left a picture of several frames out unless the shot's text asked to follow a storyboard. On the
ICICI reel that dropped a realistic four-panel Composite made from S2's own storyboard with Papa and
the Vendor: its card said "storyboard", and the writer was never told the shot was S2, so the "made
from: storyboard S2" fact could not be matched. Nothing said it had been left out.

- **Default.** Every picture connected to the node was connected on purpose: the writer lists each in
  every beat it fits, and leaves one out only when it fits no beat, naming it in its notes. Only a
  storyboard sketch, a style picture and a brand mark are never listed.
- **Frame sheets.** A generated picture whose card says "storyboard" is labelled `frame sheet`, never
  `storyboard`, and is listed as the `shot` of the beat whose shot it was made for (its "made from:
  storyboard S2" against the shot's `Script shot: S2`), or whose text asks to follow it. A moment is
  still never a frame sheet.
- **Script label.** A shot from a script carries `Script shot: S2` under its text.
- **Never silent.** After a whole write, code names every connected picture no beat uses, one note per
  thing ("“Papa Vendor Storyboard” is connected but not used in any shot."). Sketches, style pictures
  and brand marks are not reported.

## Testing

- `handlesOf`: slugs, duplicates, sheet and angle suffixes, a name that slugs to nothing.
- Labels: one case per canvas row; a card label; an unnamed person's label; the operator's name winning
  over a card; a canvas label winning over a card.
- Cards: a changed picture URL rewrites the card; a picture with no card gets one at write time and keeps
  it.
- The checks: phrase exact, phrase in a different case, phrase missing, each pronoun, an unnamed person
  linked to a name (refused) and to "the woman in the green jacket" (kept), a storyboard mention.
- Binding: chip after the phrase, two things in one beat, front and sheet in one beat (one chip),
  overlapping phrases, a phrase that appears twice (first match), a dropped mention noted in the writer
  notes.
- Rendering: a placed chip renders as `<IMAGE_REF_n>` (Omni, from 0), `@image_n` (Kling, from 1) and
  `@Image n` (Seedance, from 1), numbered over the pictures sent.
- The route: one retry on a failed check and none on a clean answer; the retry's usage recorded; a refine
  binds within its beat only.
- Prompt tests: MENTIONS and SEVERAL PICTURES OF ONE THING replace the old block in all three writers;
  the schema's `ref` enum equals the attached handles and `role` is `thing`, `moment` or `shot`.
- §10: a moment chip after its words; two moments in order; a moment containing a thing (both chips);
  a shot opening the beat; a second shot refused; a sheet or style picture as a moment refused; a
  label with made from and asked for; a person made from one avatar named as it; the history read
  from `inputs_used` for a Composite; a refine removing the opening shot chip.

## Decided

- No sure/unsure mark on a mention for now: every surviving mention is placed as a normal chip.
- A card call is recorded as cost only; it is not charged in credits.
- A picture with no card at write time gets a card from the card call, the same as any other card. The
  writer's own reading of each picture (`references`, D319) is not saved as a card: it is written in
  passing, during the plan, and every card should be made the same way.

## Later

- A Multishot cut built from a script shot could carry the shot's `onScreen`, `products` and `location`,
  so the writer is told who and what is in each shot and code checks the links against it. Not part of
  this change: whether cuts keep that list is not yet known, and the links held without it in every
  test.
