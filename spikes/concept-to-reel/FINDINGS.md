# Concept to reel: what the spike showed (as of 2026-12-18)

**Status:** a record of what the spike showed. Later on 2026-12-18 its main points were decided
and written into the product spec (`docs/superpowers/specs/2026-12-09-template-reels-design.md`, on the `feat/template-reels` branch, not on this one
§4, §5, §7, §9, §12), where they await approval. The sections below are the record as it stood
before those decisions; where they say "proposed" or "open", check this list first.

**Decided 2026-12-18 (Cyril):**
- **A concept is a shot sheet.** Everything read from its video, shot by shot. It lists no variables. Decided (D662).
- **Ideas differ by angle.** Who, concern and moment of use, ticked on the category. The category also holds rules for every reel. Decided (D663).
- **A typed story is optional.** One line at the ideas step gets its own idea. Stories are typed each time; no saved list. Decided (D664).
- **The rough board shows every shot's details.** Sketch plus the full row, edited in place. Text from the concept can be changed there too, for that reel only. Decided (D665).
- **Product details are one list.** No Fixed or Variable. A detail is either the same in every idea or changes between ideas. Skin drops Skin type and Routine step, leaving nine. Decided (D666).
- **The team can add a concept.** While making a reel, from a video or a Pinterest pin. The video becomes the concept's cover clip. Decided (D667).
- **A fifth rule for Skin.** A product fact is said only in a spoken line, only if it is in the product's details, and in plain words. Added, not yet tried.

**What the spike is:** a throwaway page on one computer (`spikes/concept-to-reel/`, kept only
on the `spike` branch) that takes a product page link all the way to a finished clip, one step at a time, so each
step's answer can be read and judged. Its code is never copied into the product.

---

## 1. The question

Slices 1 and 2 built "add a concept" and "add a product". Before the remaining slices are
designed, we wanted to know: **does a concept, applied to a product, give an idea good enough to
film, and does the filmed reel look like that product being used?**

## 2. The model we ended on

| Thing | What it is | Where it comes from |
|---|---|---|
| Category | The questions that matter for a kind of product (here: anything applied on skin) | Set up once |
| Concept | A way of shooting: a fixed order of beats, what each beat is for, and how the camera tells it, as a full shot sheet | Read from one sample clip, or written by us |
| Product | The true details: what it is, how it is used, what it may show, its pictures | Read from the product's page, then corrected by a person |
| Idea | The concept made concrete for **one** product: every beat restated for that product's real use | Written from concept + product |
| Script | The idea as timed shots, with any spoken lines | Written from the idea |
| Reel | The script filmed by a video model | One paid generation |

Six things changed from the product spec's picture of this. The first three were settled early in
the spike; the last three (the shot sheet, the angle and the seed) were added on 2026-12-17 and are built in
the spike, with the old way kept as a switch so the two can be compared. They are **proposed, not
decided**: they change what slice 1 built.

1. **An idea restates every beat for the product.** Filling in the open details alone was not
   enough. A face wash put through a "hands show the product" concept came out as a hand holding a
   tube, with no washing. The idea now says, beat by beat, what this product does in that beat.
2. **A sample clip adds a concept; it does not overrule the product.** What is taken from a sample
   is its camera story: the order of shots, shot size, angle, lens feel, movement, light, and how
   the product is shown in the frame. What happens in each shot comes from the product. A sample
   that shows only hands still becomes a reel with a face when the product is used on the face.
3. **An open detail is shown once, in the beat where it really happens**, not repeated in every
   beat and not pinned to the beat the concept first named.
4. **One shot sheet, from concept to video model.** Every shot is a row with the same columns all
   the way through. Before, a script flattened a shot into one sentence and detail was lost at
   each step.

   | Column | Who writes it | Changes per product? |
   |---|---|---|
   | Beat and its job | Concept | No |
   | How the shot begins (a hard cut, or something else) | Concept | No |
   | Camera (shot size, angle, lens feel, camera move) | Concept | No |
   | Light | Concept | No |
   | Framing (the composition) | Concept, restated by the idea to hold the right subject | Yes |
   | Movement (what moves and how fast) | Concept, restated by the idea | Yes |
   | Product in frame (in hand, alone, how close) | Concept, restated by the idea | Yes |
   | Action (what happens in front of the lens) | Idea | Yes |
   | Seconds, sound, spoken line, who says it | Script | Yes |

   **The full reading of a sample is the concept (2026-12-18).** Every column read from a clip is
   kept and carried to the video model. An earlier version showed a short table when adding a
   concept and dropped movement and "how it begins" before the script; the detailed version is
   the one that matters. Only what the sample's own product did is replaced.

   The concept's columns are copied, never rewritten. Every cell can be edited in the script, and
   the prompt is put together from the cells as they stand, with no rewrite in between.
   A concept typed in by hand has no sheet, so it needs one: drafted once and corrected, or read
   from a sample clip.
5. **An idea is the sheet filmed from one angle; concepts and beats no longer list what they
   "change with".** An angle is one answer to each of the category's angle questions (for skin:
   who, concern, moment of use), taken from the product's own answers. The angle decides who is
   seen, where and when the reel happens, and what the spoken lines are about. It is not tied to
   any beat.
   - The **category** keeps ideas consistent: it says which questions make an angle, and it
     carries the rules true of every reel (steps in their true order; the face is shown when the
     product goes on the face; nothing a camera cannot see).
   - The **product** is unchanged: its answers are where angles come from.
   - A **concept** is ruled out only by product type. "The product has no value for X" no longer
     blocks one.

   Why: the per-beat variables caused most of the idea problems (one value pasted into several
   beats, ad copy in shots, near-identical ideas for a concept with one variable). The only part
   that helped was the fit check.
6. **A seed is what makes an idea interesting.** A seed is one line of story from a person: a
   situation, a tension, a surprise ("She is late, and does it in the lift mirror", "One hand is
   holding the baby"). It is not tied to a product.

   | Part | What it gives | Who holds it |
   |---|---|---|
   | Concept | How it is shot | The designer, by choosing sample clips |
   | Angle | Who it is for: relevance | The product's answers |
   | Seed | Why it is worth watching: the story | The designer, typed per reel or picked from a deck |

   - More variables or angles give ideas that differ on paper and look the same on screen. Without
     a seed, three ideas for a face wash were all "a gentle cleanse at the sink".
   - The seed lands where there is room: the first beat, the last beat, the place the reel
     happens in, and the spoken lines. The middle beats still show the product's true use, inside
     the seed's situation. The camera stays the concept's.
   - With several seeds, each idea is built on a different one. The seed picks the angle that
     suits it, so angles may repeat.
   - A seed is an input given before ideas are written. It is not a box for fixing an idea after
     it comes out wrong.

## 3. The flow that was built

1. **Paste a product page link.** The page is read, and the product's name, details and all its
   gallery pictures come back for a person to correct. Every product and run is kept, so the same
   product can be tried again.
2. **See which concepts fit.** A concept that needs something the product cannot show is marked
   as not fitting, with the reason.
3. **Optionally add a concept from a sample.** "Add a concept" opens a drawer on the same page:
   paste a Pinterest pin link or choose a clip, and it is pulled and read in one go. The drawer
   shows the video and the full reading, beat by beat, before it is added and picked. Concepts that
   do not fit the product are folded away with the reason.
4. **Get ideas for one concept**, each with its shot sheet written out. Optionally give one or
   more seeds first; each idea then shows the seed it was built on.
5. **Write a script for the chosen ideas**, timed for the chosen video model. It is the idea's
   shot sheet with seconds, a sound and a spoken line per shot. It reads as plain text; clicking
   a cell edits it in place.
6. **Choose the person on screen.** Either an avatar made for the purpose, or a picture of a
   person from the product's page (see section 5).
7. **Make the clip.** The prompt is put together from the edited sheet, in the chosen video
   model's own form, and shown before anything is paid for.

Every reading of a sample is kept, so a clip can be read again and the readings compared before
one is added as a concept.

## 4. What we learned

**It works, with a person checking each step.** Real clips were made for several products
(a face wash, a serum, a cream) on two video models, and they read as that product being used.

- A reel is about **20 seconds**, give or take 2 or 3 when it follows a sample's rhythm.
- **Time each shot.** Every shot carries its own start and end second in the prompt; without
  that, shots run long or short.
- **Never ask the video model for music.** Clips were refused for "copyright audio" when music
  was asked for. Music is added in the edit; the model is asked only for natural sounds and the
  spoken lines.
- **No on-screen text from the video model.** Captions, claims and logos are added in the edit.
- **A sample is read best as a camera record:** one row per shot, cut times measured from the
  file itself, not guessed. A Pinterest pin was pulled and read correctly on the first try.
- **Each video model needs its own wording** for the same script (section 5). The script and the
  idea do not change when the model changes.

**First check of the shot sheet and the angle (text only, one face wash, 2026-12-17):**

- The camera and light reached the prompt word for word, for a typed-in concept and for one read
  from a clip.
- The action was right for the product: pump, into wet hands, over wet cheeks, rinsed. A sample's
  bubble-gum ending became a towel pat.
- Only three ideas came back and two shared a concern. **Angles run out fast when the product has
  few answers.**
- A "product in frame" cell once held a result ("rinsed off, leaving clean skin") in place of
  where the product sits.
- Prompts are longer, about 600 characters a shot. If a video model starts ignoring parts, this is
  the first thing to trim.
- Not yet judged on finished clips.

**What repeats in the prompt now that every column is in it (2026-12-18):**

A shot's prompt runs to about 750 characters. Seven things are said more than once.

| Repeat | Where | Safe to remove? |
|---|---|---|
| "Hard cut." opening every shot | Every shot | Yes: each timed shot is already a cut. Keep only a shot that begins some other way |
| The product's full name, up to three times | Inside a shot | Yes: wording only |
| Action and Movement describe the same motion | Inside a shot | Not yet: a column would lose a detail |
| Framing and Product in frame both say where the product sits | Inside a shot | Not yet |
| Framing and Camera both give the shot size | Inside a shot | Not yet |
| Framing and Action both describe the subject | Inside a shot | Not yet |
| The light, and how the voice sounds, restated each shot | Every shot | Test first |

- **Decision: nothing is trimmed yet.** The prompt stays at full length so that real clips show
  what a video model actually drops; a column is cut only once it is seen not to be followed.
- The overlap starts in the reading itself (a framing cell that says "tight framing" beside a
  camera cell that says "close-up"). The real fix is to tighten what each column is for, in the
  reading and the idea step, not to trim at the prompt.
- What to look for in a clip, by column: a wrong shot size or angle (camera); the subject
  somewhere else in the frame (framing); the product missing or misplaced (product in frame); one
  light throughout (light); the action done but not in the described way (movement); shots
  running together or skipped, or later shots weaker than the first two (too much text).

**First check of seeds (text only, the same face wash and concept, 2026-12-17):**

| Seed | What came out |
|---|---|
| She is late, and does it in the lift mirror. | Set in an office lift: she checks the mirror and her watch; the lift bell dings at the end |
| One hand is holding the baby. | Every beat is done one-handed; ends on a fish-face kiss to the baby |
| It ends on something playful that has nothing to do with skincare. | A normal evening cleanse that ends with a paper plane sent across the room |

- Three clearly different stories from one concept and one product, where there were none
  before. **The seed is the lever for interesting ideas.**
- The spoken lines followed the seed at the start ("Mornings look a bit different now with one
  hand always busy") but the middle still read as a list of product facts.
- **A seed can break the product's true use.** In the lift, the face wash was wiped off with a
  damp wipe because a lift has no sink. Nothing flags this yet.
- One finding from earlier fits here: a sample clip that ended on a bubble-gum bubble lost it,
  because the rules say never copy a sample's props. The flow was removing the kind of moment a
  seed puts back.
- Not yet judged on finished clips.

**Flaws still seen, not yet fixed:**

- Product details sometimes leak into a shot as ad copy ("tailored for a busy working
  professional") instead of something a camera can see.
- A step of use is occasionally one shot out of order.
- A concept with only one open detail gives ideas that are nearly the same.
- A sample that moves between places clashes with the "one place throughout" rule.
- A concept read from a sample cannot be corrected on the page before it is used.
- Switching video model after the scripts are written rescales the shots but not the spoken lines.

## 5. The video models

| | Seedance 2.5 | Gemini Omni 1.2 | HappyWan (Alibaba, on fal) |
|---|---|---|---|
| Longest single clip | about 20 s | 15 s | 45 s |
| 20 s reel | one step | 13 s, then extended by 7 s (two charges) | one step |
| Person on screen | Refuses a photo of a real person; needs an avatar made by Seedream | Takes a photo | Takes a photo |
| How a picture is named | `@Image 2` | "the second attached image" | `Image 2` |
| How a shot is timed | `0-4s: …` | `[0-4s] …` | `Shot 1 [0–4 s] …` |
| Tried with real clips | Yes | Yes, including the extension | One 20 s clip made; quality not yet compared |

- **Person rule:** for Seedance the person must be an avatar made first; for any other model a
  picture of a person from the product's page can be used instead.
- Gemini's extension returns the whole clip (13 s + 7 s came back as one 20 s file), so nothing
  needs joining.
- HappyWan's guide warns that lip-sync to exact words is unreliable and that many cuts in one
  clip are risky. This needs a real clip before it is trusted.

## 6. Questions still open (not decided here)

1. Should a product carry **"what we may say"** about it, separate from what can be shown?
2. Should "what the camera can show" leave out **results** (clearer skin), which cannot be filmed
   honestly?
3. What should the idea step do for a concept with **one open detail**: offer one idea, or vary
   something else?
4. A concept beat that **cannot be filmed** (an ingredient "working"): drop it, or change it to a
   pack shot?
5. Does a reel made from a sample keep the **sample's number of beats**, or may it change?
6. **What do we keep from a sample's reading?** *(Answered 2026-12-18: all of it. The detailed
   reading is the concept and matters more than anything else in it. Whether columns merge is
   question 20.)*
7. Which **video model is the default**, and is the person given a choice?
8. Who **edits a concept** read from a sample, and where?
9. May an idea go beyond the details written on the product? *(Answered in the spike: yes, the
   idea maps the product onto the beats. To be confirmed for the product.)*
10. **Do we drop the "changes with" lists** from concepts and beats, and with them the checkboxes
    slice 1 put on the concept page? (Point 5 in section 2.)
11. **Which questions make an angle** in each category, and who marks them? The spike uses who,
    concern and moment of use for skin.
12. **Where do the category's rules live**, and who writes them? The spike's four rules for skin
    came from what went wrong in its own clips.
13. **What happens when a product has too few answers** for more than two or three different
    angles?
14. **How does a typed-in concept get its shot sheet:** drafted and corrected by a person, or must
    every concept come from a sample clip?
15. With variables gone, **what tells us a concept does not fit a product** beyond its type?
16. **Is the seed part of the product,** and is it optional or asked for every time?
17. **Typed per reel, a deck per category, or both?** A deck would be 20 to 30 seeds written once
    by a designer and dealt one per idea. Who writes and keeps it?
18. **What happens when a seed and the product's true use cannot both hold** (a rinse-off product
    in a place with no water): refuse the idea, flag it, or let the person decide?
19. **Should a sample clip's own playful moment be kept as a seed** when it is read, since the
    current rules drop it?
20. **Which columns does each video model actually follow** when the prompt is long? To be
    answered from clips, then used to decide what each column is for and whether any merge.
21. **May a script change the concept's own cells** (how it begins, camera, light), or are they
    fixed once the concept is picked? The spike lets them be edited per script.

## 7. Where this would go in the product spec

| Finding | Product spec section |
|---|---|
| The idea restates each beat for the product | §5, concepts then ideas |
| A sample adds a concept; the product's true use wins | §9, setting up concepts; §5 |
| What is taken from a sample (the camera story) | §9 |
| Pinterest pin as a way to bring in a sample | §9 and the open question in §12 |
| The person on screen: avatar or page picture, by model | §6, the assets |
| No music and no text from the video model; shots timed; about 20 s | §8, Make it |
| Per-model wording and the extension step | §8, Make it |
| The shot sheet as the one shape, concept to video model | §5, §7 the rough board, §8, §9 |
| Ideas by angle; no "changes with" on concepts | §5, §9 |
| The category marks its angle questions and carries its rules | §9 |
| The seed: one line of story given before ideas are written | §5; a deck of seeds would be §9 |
| Open questions above | §12 |

## 8. For the remaining slices

- **Ideas (slice 3)** would be built on section 2: an idea is the concept's shot sheet filmed for
  the product from one angle, checked by a person before a script is written.
- **If the shot sheet and the angle are accepted, slice 1 changes too:** the concept page loses its
  variable checkboxes and its beats table grows into the full sheet, and the category gains its
  angle questions and rules.
- **Script and Make it (slice 4)** would be built on sections 3 to 5: an editable timed script, a
  person on screen chosen by the model's rule, and a prompt written per model.
- Questions 1 to 6 and 10 to 19 need answers before slice 3 is specified; 7, 8, 20 and 21 before
  slice 4.
