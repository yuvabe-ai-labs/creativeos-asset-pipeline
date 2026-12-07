# The multishot writer links each attached picture it names — design

**Date:** 2026-12-08 · **Decision:** D619 (refines D233, D232) · **Status:** approved direction, not built

## Goal

When the multishot writer writes a plan, every person, product and place a beat names gets the chip of
the attached picture it means, in the stored `@[Label](id)` form an operator's own `@`-mention uses.
Today (D233) the writer names things in prose and the operator attaches every chip by hand.

The writer still never writes a token or a number into the text. It says which words mean which picture;
code checks that, places the chip and numbers it for the video model when the request is sent.

## Scope

- In: the multishot writer for Gemini Omni, Kling 3.0 Omni and Seedance 2.5, on a whole-sequence write
  and on a one-shot refine.
- Out: the single-take motion prompt (`video-prompt`), which still writes its own tokens for Omni and
  Seedance. It moves to this mechanism in a later change.
- Out: which pictures are sent (`selectReferences`, D308). Unchanged.
- Out: a stored description of each picture written at upload or generation time. Tested and rejected
  (see D619).

## How it works

### 1. Every picture arrives with a handle and what the canvas knows

The roster is `refEntriesOf(resolved.upstream)`, in the order the pictures are attached, as today. The
label in front of each picture changes from `Reference image N:` to:

```
Reference image 4 · ref: buta-8-bottle · product · Buta-8 bottle
```

- **Handle.** A slug of the picture's name: lower case, runs of other characters become `-`, the image
  file extension dropped, at most 32 characters. A second picture with the same slug gets `-2`, `-3`. An
  avatar's sheet is `<name>-sheet`; another angle of a product is `<name>-angle`. A picture with no name
  falls back to its kind (`composite`, `composite-2`).
- **Known label.** From the row the canvas already builds (`labelOf` in `resolve-inputs.ts`, the
  `scriptAsset` tag, the `presenter` mark):

  | Row | Label |
  |---|---|
  | Avatar front | `person · <name> (avatar)` |
  | Avatar sheet | `person · <name> (avatar profile sheet: the same person as <name>)` |
  | Script product, main picture | `product · <name>` |
  | Script product, another angle | `product · <name> (another angle of the same product)` |
  | Script location | `location · <name>` |
  | Storyboard panel | `storyboard sketch · <panel>` |
  | Storyboard made real | `approved still of a shot · <panel>` |
  | Composite or Image Gen | `generated picture · <node title>` |
  | Draw | `sketch · <title>` |
  | Upload | `upload · <filename> (nothing else is known about it)` |

The handle-to-id map lives only in the route. Ids never reach the writer.

### 2. The writer lists what each beat names

`referenceIdentificationBlock`'s "DO NOT WRITE REFERENCE TOKENS" section is replaced by a MENTIONS
section:

- The beat's text names things in plain words; it never holds a token, a handle or "reference image N".
- Each beat returns `mentions: [{ ref, phrase }]`. `ref` is a handle; the schema makes it an `enum` of the
  attached handles, so a picture that is not attached cannot be named. `phrase` is copied from that
  beat's text.
- The phrase is a name or a noun, never a pronoun. For a place, it names the place ("the living room"),
  never an object in it.
- A product or person is listed in every beat it is in, and only there. A person who is not in the shot is
  never mentioned. A place is listed only when the beat names it. A storyboard, a style picture, a logo,
  and a full-scene composite when a separate picture of that person or product is attached, are never
  listed.
- When the writer cannot tell which picture a shot means, it lists none and says so in `notes`
  (`MULTISHOT_NOTES`).
- The text next to each picture is trusted over the writer's own reading of the picture.

`MULTISHOT_PLAN_SCHEMA` and `MULTISHOT_BEAT_SCHEMA` add `mentions` after `text` (strict output generates
in schema order, so the phrase is copied from text already written). `planSchemaForCuts` adds the handle
`enum` per request, next to the cutId `enum`. `MULTISHOT_PROMPT_ID` is bumped.

### 3. Code checks every mention

For each mention, in this order:

1. The phrase is found in the beat's text: exactly, then ignoring case.
2. The phrase is not a pronoun (she, he, her, him, his, they, them, their, it, its, this, that, these,
   those).
3. The picture is not a storyboard panel or a sketch.

A failed check is a problem for that beat. Problems are sent back once, in one retry of the same
conversation: "Fix only these, keep everything else as it is, and return the whole plan again", each
problem naming the shot, the handle and what is wrong. A problem never names the picture by its label:
the writer pasted a label into the text when it did.

What still fails after the retry is dropped. It is never bound and never guessed. The beat keeps its
prose.

### 4. Code places the chip

For each surviving mention, `@[<Type>: <name>](<id>)` is inserted right after the phrase's first match
in that beat, the same stored form an operator's `@`-mention produces. From there everything already
works: `renderRefs` numbers it in the target model's dialect over the pictures actually sent (D308), the
beat editor shows it as a chip, the roles line (D443) is unchanged.

- One chip per thing per beat. An avatar's front and sheet are one thing (`avatarSheetId`); a product's
  angles are one thing (`scriptAssetRowId`). The first listed wins.
- Two mentions whose phrases overlap: the second is dropped.
- This replaces `storePlanRefs`'s conversion for the writer's beats. Positional tokens the writer
  carries through a refine are still converted by `toStoredRefs`, as today.

### 5. A refine

A one-shot refine of a beat returns `{ references, text, mentions }`. Its chips are placed in that beat
only; chips in every other beat are untouched. The beat being rewritten loses the chips it had, the way
its text is replaced. The previous plan is shown to the writer with each chip written as its phrase
alone, so the writer never sees or copies a token.

### 6. What the operator sees

No new screen. The beats arrive with chips, exactly as if the operator had placed them. They can remove
or move any chip; a save keeps their edit. The reference strip's "Not cited" marker keeps its meaning:
no beat cites this picture. A dropped mention and a "could not tell" both reach the operator through the
writer's notes.

### 7. Traces and provenance

`inputsUsed.request` records the labels as sent (the attachments list gains each picture's label line),
so a version can say what the writer was told. `paramsUsed.promptId` records the new prompt id. The
retry, when one happens, is part of the same version and its token usage is added to the version's.

## Testing

- `handlesOf`: slugs, duplicates, sheet and angle suffixes, a name that slugs to nothing.
- `knownLabel`: one case per row type in the table above.
- The checks: phrase exact, phrase in a different case, phrase missing, each pronoun, a storyboard
  mention.
- Binding: chip after the phrase, two things in one beat, front and sheet in one beat (one chip),
  overlapping phrases, a phrase that appears twice (first match), a mention dropped after the retry.
- Rendering: a placed chip renders as `<IMAGE_REF_n>` (Omni, from 0), `@image_n` (Kling, from 1) and
  `@Image n` (Seedance, from 1), numbered over the pictures sent.
- The route: one retry on a failed check and none on a clean answer; the retry's usage recorded; a refine
  binds within its beat only.
- Prompt tests: the MENTIONS block replaces the old block in all three writers; the schema's `ref` enum
  equals the attached handles.

## Open questions

- A Multishot cut built from a script shot: does the cut keep the shot's `onScreen`, `products` and
  `location`, so the writer can be told who and what is in each shot, and code can check it?
- Should a beat the writer left without a chip for a named product or person be marked in the beat
  editor, or is the strip's "Not cited" marker enough?
