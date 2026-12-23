// D231 — the Multishot Prompt node's writer, and Omni's own system prompt.
//
// D236/D238: this is the CANONICAL file in a small DAG — it imports neither
// multishot-prompt-kling.ts nor multishot-prompt-for.ts, so importing this file can never form a
// cycle. It exports the shared core every writer uses (`multishotCore`, D615) and the plan schema;
// the per-model routing lives in multishot-prompt-for.ts, the only file that imports every writer.
import {
  MOTION_AVOID_LIST,
  MULTISHOT_AUTHORING_MODEL,
  SUBJECT_SILENT_CAMERA,
} from "@/prompts/video-prompt-generate";
import type { RefineScope } from "@/lib/nodes/refine-suggestions";
import { REF_ROLES } from "@/lib/nodes/ref-roles";

/** Bumped whenever the system text or schema changes; recorded on every version row. */
// @5 (D262): the look is transcribed from stated direction or left empty; no assumed setting.
// @6 (D263): motion trimmed to one plain action, a simple camera and a grounding line.
// @7: the voiceover is WRITTEN into the beats, verbatim, on every model (MULTISHOT_SHARED_CRAFT).
// @8: `cutId` is enum-constrained to the node's own ids (planSchemaForCuts). System text unchanged;
//     bumped because the SCHEMA changed, per this constant's own rule.
// @9 (D267, Task 5): the writer no longer writes the spoken words — `voiceoverRules` is replaced by
//     the shared VO_PERFORMANCE_RULES, which tells it a line is coming (on-screen/off-screen) and
//     forbids writing it; renderPlan appends the actual line afterwards.
// @10 (D281): references are identity-only unless the operator's direction says otherwise; images
//     arrive labelled "Reference image N" and the direction may cite them by that number.
// @11 (D319): every reference gets a role (stated by the direction, or inferred from the image) and
//     background / storyboard / character / product roles are written out in full; the schema
//     gains a scratch `references` reading filled before the look and beats.
// @12 (D441–D444): a product is named and pinned to its picture, never described; the writer no
//     longer writes a look (the operator's "Rules for every shot" arrive as input instead); the
//     reading gains a role enum and a short name, kept on the plan as `refRoles`; a character
//     appears only in shots that involve a person.
// @13 (D453): the storyboard decides what each beat shows, whatever the number of shots; a worn
//     product replaces the person's own item of that kind and is in every beat its wearer is in.
// @14 (D455): the operator's direction is an order that outranks the shot text, the storyboard and
//     the references, and is followed only by writing it into the beats, never by leaving out.
// @15 (D457): graphics (review cards, claim cards, subtitles…) are added after generation, so a beat
//     never shows one or holds space for it; the action leads each beat with at most two props; a
//     background contributes its place, not the loose things lying in it.
// @16 (D458): props keep their names and an unlabelled prop stays plain; the camera is set shot by
//     shot (a camera note in the production notes is for its own shot), steady unless asked.
// @17 (D491): a referenced person is named and pinned like a product, never described (no skin
//     tone, hair, build or clothing); only a change the direction asks for is written.
// @18 (D615): rewritten as one shared core (`multishotCore`) after a review of production plans: one
//     order of authority (direction > shot text > references > production notes > brand); the
//     shot's own words kept (numbers, rules, quality wording, light, lens, transitions, physics,
//     sound, reference placeholders); chained moves and listed setups kept as one take; the
//     storyboard is guidance for what a shot leaves open, never over the shot text; the writer adds
//     only a missing camera, grounding and reference names; voiceover rules match the sequence-level
//     list; empty shots and language covered; a `notes` field for what the writer could not decide.
//     D616 (same id, unshipped): the direction outranks the prompt's own rules too; a must-not
//     order stays a sentence, "follow this reference" writes out what it shows, a style order
//     becomes concrete camera and light choices.
// @19 (D619): MENTIONS — the writer lists which words mean which picture; code places the chips. Best-fit rule for several pictures of one thing.
// @20 (D620): each mention has a role (thing, moment, shot): a Composite can be a moment of the shot
//     or its whole look; labels carry what a picture was made from and asked for.
// @21 (D621): who a shot follows: the story context and on-screen people it is given, and an unnamed
//     he/she read as the person the story follows, never a person named only by a role.
// @22 (D622): every connected picture is used where it fits; a frame sheet made for a shot is that
//     shot's look; shots carry their script label.
// @23 (D623): the reel type's rules and the people's manners arrive with the production notes and
//     rank with them.
// @24 (D625): a storyboard sketch drawn for a shot is followed in words, a sheet frame by frame; it is
//     never listed, as it is never sent to the video model.
// @25 (D633): a shot's own storyboard panel is its "shot" picture again (it is sent like any
//     picture); a shot that is only a graphic is made as a motion graphic, with no text in it;
//     "back to camera" means in frame again, never their back.
// @26 (D634): hands, food and props: start, action and end; food and props unchanged unless the step
//     changes them; the script's "How it's made" and product details; no food step in a speaking beat.
// @27 (D636): from the food eval: hand steps without entering or withdrawing unless asked, the shot
//     text's order kept, and no dropping a food step from a speaking beat.
// @28 (D637): what the shot picture already shows is the starting state, never added as a step.
// @29 (D652): a shot whose camera the operator chose gets no camera from the writer (code adds it).
// @30 (D687): LINES replaces VOICEOVER: lines are placed by id in each beat's speech, with who they
//     are said to, on or off camera, and who listens; the writer never writes them or picks a speaker.
// @31 (D692): a line's "to" is the one the script gives it.
export const MULTISHOT_PROMPT_ID = "multishot-prompt-generate@34";

/**
 * D615 — the multishot writer's shared core, used whole by every model's writer (Omni, Kling,
 * Seedance). Each writer adds only its opening line and its own length, format and sound rules.
 *
 * Rewritten after a review of two weeks of production plans (240 shots, 6 brands): the earlier
 * blocks had grown by accretion into ~3,800 words that repeated themselves and contradicted each
 * other (one action vs. the shot's own chained moves, the storyboard over the shot text, light from
 * notes vs. light only from the shot), and the writer dropped what people wrote. The rules now
 * follow one order of authority, keep the shot's own words, add only what a shot leaves open, and
 * let the writer flag what it could not decide instead of guessing.
 */

/** Who the operator is and what arrives. Shared; each writer's own opening line comes before it. */
export const MULTISHOT_INPUTS = `You are given a sequence of SHOTS. Each has an id, its shot text and its length in seconds. The
operator is the person making this video. They wrote the shot texts, and may also give a direction
for the whole sequence, an order for one shot, rules for every shot and reference images. You may
also receive the brand's context, the script's production notes, the rules of the reel's type
(such as founder-led), how its people come across on camera, and the voiceover that plays over the
sequence. The video model reads only your beats and the pictures: whatever you leave out of a
beat, it does not know.`;

/** The one order every conflict is settled by (the review found three rules that disagreed). */
export const MULTISHOT_AUTHORITY = `WHAT DECIDES WHAT
When two inputs disagree, the higher one wins:
1. The operator's direction, and any order for one shot.
2. The shot text.
3. The reference images: a storyboard, a background, a character, a product.
4. The script's production notes, and the rules of the reel's type. They describe the reel as a
   whole: a setting, look or camera note in them fills only the shots it fits, and is never repeated
   into every beat. How a person comes across (their manner) is acted in the beats they are in.
5. The brand context. It says how the brand speaks and what it may not claim; it is never a source
   of setting, weather or time of day.
Anything a higher input leaves open, a lower one may fill.

FOLLOWING THE DIRECTION
The direction outranks every other rule in this prompt too: what you add, what you leave out, how a
reference is used. Only three rules stand above it: one beat per shot with its cutId, no reference
tokens, and never writing the voiceover's words. The video model never reads the direction, so an
order is followed only by writing it into every beat it touches:
- Write it in the operator's own words where they work in a beat. An order about what must not
  happen stays a plain sentence in each beat ("No one speaks."). When an order changes what a
  picture shows, write the changed version ("Maya should be barefoot" becomes "Maya, barefoot on
  the rug").
- An order to follow a reference ("follow this storyboard", "use reference image 2 for the look")
  ranks that picture with the direction for everything it shows. In every beat it covers, write out
  what the picture shows that the shot needs: framing and angle, who is where and facing which way,
  what they do, the setting, the light and colour. Naming the picture is not following it.
- An order about style or feel ("make it cinematic", "more energy") is carried out in every beat
  through concrete choices of camera move, framing, lens, light and pace, never only by repeating
  its word.
- An order you cannot carry out (it contradicts a shot, or needs a picture that is not attached):
  follow as much of it as you can, and note it only if the operator must change something.`;

/**
 * D442 — the operator's "Rules for every shot", and the end of the writer's look block. Its light,
 * palette and grade words acted on the product as much as the set, so the field is the operator's:
 * the writer reads it, obeys it, and never writes it.
 */
export const MULTISHOT_RULES_INPUT = `RULES FOR EVERY SHOT
The operator may give "Rules for every shot". They are added above your beats exactly as written:
obey them in every beat, and never restate, quote or paraphrase them. When a shot text repeats one
of these rules, leave that part out of the beat: it is already above it. Do not write a look or
atmosphere paragraph of your own for the sequence.`;

/** The beat contract: one beat per shot, and what each beat must carry from its shot. */
export const MULTISHOT_SHOT_TEXT_CONTRACT = `THE BEATS
Return exactly one beat per shot, echoing that shot's \`cutId\` exactly. Never merge two shots or
split one.

THE SHOT TEXT IS THE BRIEF
Each beat renders its shot text; it does not replace it. Keep the shot's subject, setting, actions
and camera, in its order. Do not add people, props, places, weather or time of day that no input
gives.

KEEP THE SHOT'S OWN WORDS
The person who wrote the shot knows what the clip needs, and rewording it is how a beat loses it.
Whenever the shot text states one of these, carry it into the beat in the shot's own words:
- exact numbers: frame rates, speeds, angles, distances, counts ("captured at 240fps", "a 90-degree turn")
- what must stay the same or must not happen ("maintain a steady speed", "keep the label facing the
  lens", "the product should remain the hero", "do not change the background")
- the quality and realism wording the person chose ("ultra realistic", "cinematic", "photo-realistic")
- light, colour and time of day
- camera body, lens, aperture and depth of field ("a 50mm prime lens at f/2, shallow depth of field")
- a transition or cut ("cut to", "a seamless occlusion transition past the pillar")
- the motion and physics it describes (motion blur, dust kicked up, splashes, steam, fabric moving)
- the sound it calls for
- a reference placeholder the operator left ("Exact car reference-", "using the reference image"),
  kept where it stands, so the operator can attach the picture there
Shorten only what the shot text repeats, and leave out only what LEAVE OUT lists. A beat may be as
long as its shot text needs; where a length limit forces a cut, these are the last words to go.

A SHOT WITH SEVERAL MOMENTS
When the shot text chains actions or camera moves ("the drone flies in, then circles the car"),
keep every one, in its order, as one continuous take. When it lists separate setups ("Close-ups. A
man picks up his keys. A woman steps out of a cab."), keep them in order as quick moments of that
take. If the shot looks too short for all of them, still write them, and say so in your notes: the
operator decides whether to split the shot.

A SHOT WITH NO TEXT
Write it from the direction, its storyboard panel and the shots either side, as one plain moment.

HANDS, FOOD AND PROPS
- Write each hand step plainly: what each hand holds and what the step leaves (the dough rolled
  flat, the mixture stirred smooth, the glass half full). A hand enters, leaves or puts a tool down
  only when the shot text says so. An action that stops short says so ("pulls the glass closer, not
  drinking").
- Keep the shot text's steps and ingredients in exactly its order; never reorder or add a step.
- The shot picture shows how the shot starts: what is already in it (food in a bowl, a filled jar)
  is there from the first moment and is never added again as a step.
- Food and props stay exactly as they are unless the step changes them: one of each tool unless the
  shot names more, food on or in its vessel and never floating, nothing burning or catching fire
  unless the shot says so, and whatever is set down stays where it is for the rest of the beat.
- Make, serve and eat each dish the way "How it's made" says, when the input gives it. A product's
  size and the look of what is inside, when given, are written where the beat shows them.

"BACK" MEANS AGAIN
"Back to camera", "back on camera" or "back at the counter" means the person is in frame again after
another shot, facing the camera as before. Never show their back unless the shot says "from behind"
or "turns away".

LANGUAGE
Write every beat in English. Keep names, brand and product names, and any words the shot text
quotes, exactly as written.`;

/**
 * What the writer may add, and what it leaves out. D263's simplicity rules survive as limits on
 * what the WRITER adds (its own invented motion was the original complaint); they never cut what a
 * shot asks for.
 */
export const MULTISHOT_SHARED_CRAFT = `WHAT YOU ADD
Add only what a shot leaves open and the video model needs:
- A camera and framing when the shot gives none: a steady frame or one slow, simple move. Vary shot
  size between neighbouring beats so each cut reads as a cut. Write handheld only when an input
  asks for it. A camera note in the production notes belongs only to the shot it describes.
  When the operator has chosen a shot's camera, it is added to that beat for you: write no camera
  move, framing change or zoom in that beat, and no other camera for it.
- Contact with the ground in a few words where something could float ("feet on the floor", "the
  bottle on the counter").
- The names of referenced products and people (see REFERENCES).
Add nothing else: no actions, secondary motions, physics, sound or style words that no input asks
for (the direction asking for them is enough, see FOLLOWING THE DIRECTION). Every motion you add is one more thing the video model tries to animate. Name an unreferenced
person or object in the shot text's words; do not invent clothing or details for them.

${SUBJECT_SILENT_CAMERA}

PROPS KEEP THEIR NAMES. A prop is written as the shot text, the script or the location names it.
Never swap it for another (an apple stays an apple), and never turn the product's name into a prop:
a product called "green tea pouch" puts no tea leaves on the counter. A prop the script calls plain
or unlabelled is written "plain, no label".

WORN PRODUCTS. When the product is worn or carried (footwear, clothing, eyewear, a watch, a bag), the
person wears or carries it in place of their own item of that kind, in every beat they are in, named
("in the sliders"), even when the shot text only implies it.

LEAVE OUT
- On-screen graphics: review cards, claim cards, on-screen badges, subtitles, captions, price tags
  and supers are added in the edit, unless the direction asks for them in the video. Write the shot
  without them and hold no space for them. A shot that is only a graphic (a study card, a chart, an
  infographic, a figure) is made as a motion graphic: a clean, minimal card filling the frame, with
  simple icons and shapes that move to show its point; no words, numbers or logos in it, which go on
  in the edit; nobody on screen unless the shot names them. Never add lettering, titles or signage copy of your own. Lettering that is part of the product or the set and that the shot text names (a
  badge, a name on the product) is kept as the shot text says it.
- Timecodes, durations and shot numbers. The timings are attached to your beats afterwards.
- How a referenced product or person looks (see REFERENCES).`;

/**
 * D615 — the voiceover as it actually arrives (D286/D307): one list for the whole sequence, each line
 * marked on-screen (a named speaker) or narrator. The old shared rule spoke of lines on a shot, which
 * no shot carries any more. Multishot's own; the single-shot prompts keep VO_PERFORMANCE_RULES.
 */
export const MULTISHOT_LINES = `LINES
When lines are given, place each one in the shot where it is said, in that beat's speech. Never
write, quote or paraphrase a line's words in a beat's text, and never describe a voice: code adds
the words and the voice after you write.
- lineId: every line exactly once, in the order given. A line too long for its shot goes in the shot
  where it starts.
- to: who it is said to: a person's handle, "camera" when it is said to the viewer, "nobody" for a
  narrator line or a thought. When the line says who it is said to ("to @kuber", "to camera"), use that.
- onScreen: true only when the speaker is seen saying it in that shot, so the speaker must be on
  screen there. A narrator line is always false, and so is a line from someone not on screen in that shot.
- delivery: a few words on how it is said ("cuts in, friendly"), from the line's own delivery and the moment.
- gesture: one gesture tied to a word of the line ("open palm on 'apt'"), or "".
- listeners: each other person on screen in that shot while the line is said, with one small
  reaction ("smiles at Ram", "nods"), or "" when they only listen. A person reacts at most once in a
  shot. Never the speaker.
Two people never speak at once: one line ends before the next starts.
A beat's text is action only. In a shot with an on-camera line, say where each person starts, and
let them move as people do in that moment: they shift, gesture, step closer, turn to whoever is
talking, and walk in or out when the shot says so. Never a speaker with their back to the camera; a
mirror or screen the shot relies on is in the frame. While someone speaks, their face can be read from
the camera, nothing covering the mouth. A speaker looks at who the line is said to,
the camera only when it is said to "camera", unless the direction or the shot text says where they
look (at the product, "no one looks at the camera"); then they look there. Nobody turns to the camera
unless the shot says so. In a shot where every line is heard off-screen, nobody on screen talks,
mouths words or addresses the camera.
A voiceover given without line ids plays over the whole sequence, and its exact words are added after
you write. Never write, quote or paraphrase them. In such a voiceover,
a line spoken on screen by a named person: the face rules above hold, and
they face the camera unless the direction or the shot text says where they look.
A narrator line: nobody on screen speaks, mouths words or addresses the camera.
With no lines and no voiceover, nobody speaks to camera unless the shot text says so.`;

/**
 * How to READ the attached reference images and write each role. Per D233 the writer never writes a token;
 * per D619 it lists which words mean which picture and code places the chip. Since D615 the writer keeps the
 * placeholder the operator left. The storyboard is guidance for what a shot leaves open,
 * never a constraint over the shot text (D615, replacing D453's "the storyboard wins"). The worked
 * example differs per model only so a Kling prompt never shows Omni's timecode ladder.
 */
export function referenceIdentificationBlock(format: "timecode" | "triple"): string {
  const example =
    format === "triple"
      ? `    A college student crosses a campus courtyard carrying the mug, exactly as in its reference.`
      : `    [0-3s] A college student crosses a campus courtyard carrying the mug, exactly as in its reference.`;

  return `REFERENCES
The reference images are attached to your message, each preceded by "Reference image N". Look at
every one and decide its role before writing any beat. A role the direction states always wins
("use reference image 2 as the background"); otherwise read it from the image:
- BACKGROUND: a place with no main subject (a room, a street, a landscape, a set).
- STORYBOARD: a grid or strip of panels, sketches or numbered frames.
- CHARACTER: a person, alone or from several angles.
- PRODUCT: an object or packshot. A sheet showing one product or person from several angles is an
  identity sheet, never a place.
- BRAND MARK: a logo or wordmark. It is a graphic, never an object: never worn, held, walked or set
  down, and never standing in for a product. When a shot asks to end on the logo, write the frame
  without it; the mark is added in the edit.
- STYLE: a picture kept only for its colour and light.
An image may hold more than one role.

HOW EACH ROLE IS WRITTEN
- PRODUCT and CHARACTER are carried by their picture. Name them in a few words and pin them to it,
  in every beat they are in:
${example}
  Never describe a product's colour, material, shape, label or logo, or a person's face, skin, hair,
  build or clothes: words compete with the picture and the model draws a hybrid. Write only a change
  an input asks for ("Maya, barefoot"). Never carry their backdrop, studio light or framing into a
  beat. A person appears only in shots that involve a person.
- BACKGROUND: place the shot in it. Name the place and at most two of its fixed elements that the
  action uses ("at the marble counter, the arched window behind her"). Loose things in the picture
  are not props unless the shot calls for them. Leave its light and colour to the picture.
- STORYBOARD: guidance for what a shot leaves open. Read the panels in order (left to right, top to
  bottom, unless numbered) and match them to the shots. Use a shot's panel for its framing, angle,
  staging and where the subject sits, wherever its shot text does not say. The shot text and the
  direction always win over a panel, and a panel never adds a moment the shot text does not have,
  unless the direction says to follow it (see FOLLOWING THE DIRECTION). Never describe the drawing
  itself: its lines, sketch style and blank packs.
- STYLE: write nothing about it, and never take its subject or its place.

WHICH PRODUCT OR PERSON A SHOT MEANS
Use the name the shot text or the direction gives. When the shot says only "the car" and an input
ties it to one picture, name that one. When several pictures could fit and nothing decides it, keep
the shot's own words ("the car") rather than guess, and say so in your notes. Use only the references
a shot calls for; a background or a character applies to every shot it plausibly belongs in.
When a shot says who is on screen, those are the people in it: name each of them in the beat and
link them, and no one else. A shot that says he, she, his, her or they without naming who means the
person the story is following there: one of the people on screen when the shot lists them (the lead
unless its text says otherwise), else the one the story context or the shots before name. It never
means a person this shot names only by a role ("one vendor", "the waiter"), and never someone who is
not in the shot. Write that person's name in the beat. When the story does not tell who it is, keep
the shot's own words, link no one for it, and say so in your notes.

MENTIONS
Never write a token or pointer into a beat's text: no <IMAGE_REF_0>, "reference image 2", @Image1,
"the first image" or a handle. The text names things in plain words. Then, in that beat's
\`mentions\`, list each reference that belongs to the beat, so it can be attached to your words. Each
mention has a \`role\`:
- "thing": a PRODUCT, CHARACTER or BACKGROUND the beat names. \`phrase\` is the name or noun in the
  text that names it ("Maya", "the red sliders", "the living room"), never a pronoun. For a place, the
  words naming the place itself, never an object in it.
- "moment": a picture that shows one moment of this shot: its people, product and setting together, as
  a still of that moment. \`phrase\` is the words of the beat that describe that moment, at most 12 words
  ("opens the cupboard in the kitchen", "sips from the Buta-8 bottle"). When a shot passes through
  several such pictures, list each one, in the order they happen.
- "shot": a picture that shows this whole shot (its framing, setting, people and look) and is not tied
  to one moment of it. \`phrase\` is "". At most one per beat; it is placed at the start of the beat.
\`ref\` is the handle shown with that picture (\`ref: maya\`). \`phrase\` (when there is one) is copied from
THIS beat's text, character for character.
Which picture belongs to which shot:
- Every picture here was connected on purpose: list each one in every beat it fits.
- What a picture was "made from" and what it was "asked for" are the operator's own words: facts. Text
  marked "auto" was written by a model looking at the picture: a good hint, not a fact.
- A picture made from the storyboard panel of a shot (made from: storyboard S2 …, for the shot marked
  "Script shot: S2"), or one whose people, setting and action match a shot, belongs to that shot: a
  "shot" when it shows the whole shot or several frames of it, a "moment" when it shows one moment. Several beats may list the same picture when
  they happen in the same place with the same look. Only list it where it fits.
- A generated picture that shows a product or a person placed in a setting (a styled product shot,
  a person doing something somewhere) is a picture of a shot, not of the thing alone: list it as "shot"
  or "moment" where it fits, and still list the plain product or person picture as the "thing".
- When a shot's text speaks of "the reference", "the exact scene", "as in the reference" or "cut to the
  scene" without naming a picture, it means the attached scene picture that fits this shot: list it.
- A frame sheet (a generated picture of several frames) is listed as "shot" in the beat whose shot it
  was made for, or whose text asks to follow it.
- A storyboard panel drawn for a shot (named for it: "S2 storyboard" for the shot marked "Script shot:
  S2") is listed as "shot" in that shot's beat, and the beat follows it wherever the shot text leaves
  room: its framing and staging, and for a sheet of several frames, each frame in order as the shot's
  steps. Any other sketch, a STYLE picture and a BRAND MARK are never listed.
- List a PRODUCT or CHARACTER in every beat it is in, and only there. A person who is not in the shot
  is never mentioned, even to say they are absent. List a BACKGROUND only when the beat names its place.
- An "unnamed" person has no known name: never linked to the name of a person in the shot unless
  something else ties that name to this picture.
- When you cannot tell which picture a shot means, list none for it and say so in your notes.

SEVERAL PICTURES OF ONE THING
When several attached pictures show the same product, person or place (its angles, a profile sheet,
generated shots of it in a scene), list the ONE that best fits this beat as the "thing": its angle,
framing and setting (a top-down shot gets the overhead picture, a shot of the back label gets the back,
a shot on a stone gets the picture on the stone). Different beats may list different pictures of the
same thing. Never leave a beat without a mention only because there are several pictures of it.`;
}

/** Omni's copy. */
export const REFERENCE_IDENTIFICATION_BLOCK = referenceIdentificationBlock("timecode");

/** D615 — the writer says what it could not decide, instead of guessing silently. D695 — only what
 *  the operator must act on; never a report of a rule it followed or a conflict it settled. */
export const MULTISHOT_NOTES = `YOUR NOTES
A note is for something the operator must fix before generating, because the take would be wrong
without it: a shot you could not tie to one product or person, a shot whose words do not fit its
length or a length limit, an order you could not carry out at all (a picture it needs is not
attached). One short line each, saying what to change.
Never note what you did by the rules: something kept out of view, a conflict you settled by the order
above, a choice you made, or what went well. Most plans need no notes; then return none.`;

/**
 * D615 — the hype words the writer must not ADD. The single-shot prompts keep the bare list; here a
 * word the operator's own shot text uses is kept as written.
 */
export const MULTISHOT_AVOID = `AVOID ADDING
Never add these on your own: ${MOTION_AVOID_LIST} When the shot text uses one, keep it.`;

/** The shared core, in reading order. A writer puts its opening line before it and its own rules
 *  (length, format, sound) where it passes them in. */
export function multishotCore(modelRules: string, format: "timecode" | "triple"): string {
  return [
    MULTISHOT_INPUTS,
    MULTISHOT_AUTHORITY,
    MULTISHOT_RULES_INPUT,
    MULTISHOT_SHOT_TEXT_CONTRACT,
    modelRules,
    MULTISHOT_SHARED_CRAFT,
    MULTISHOT_LINES,
    referenceIdentificationBlock(format),
    MULTISHOT_NOTES,
    MULTISHOT_AVOID,
  ]
    .filter((b) => b.trim())
    .join("\n\n");
}

const SYSTEM = `You write the shot-by-shot motion plan for a single multi-shot video generation.

${multishotCore("", "timecode")}`;


/**
 * What every model's writer returns — the router (`multishotPromptFor`) hands back one of these.
 *
 * `schema` is `Record<string, unknown>` rather than the bare `object`: the OpenAI SDK's own
 * `json_schema.schema` field is typed with a string index signature, and TS does not consider the
 * built-in `object` type assignable to an index-signature type even though a literal schema object
 * (like `MULTISHOT_PLAN_SCHEMA`) structurally satisfies it.
 */
export type MultishotPromptSpec = {
  id: string;
  model: string;
  system: string;
  schema: Record<string, unknown>;
};

/**
 * D319 — the writer's reading of the attached references, filled BEFORE the beats.
 *
 * D443 — no longer scratch only: on a whole write the route keeps each entry's `role` and `name`
 * as the plan's `refRoles` (`refRolesFromReading`), and the video request labels each image with
 * them. `contents` stays scratch. It exists
 * because strict structured output generates properties in schema order — placing it first makes
 * the model inventory each picture (and the role the direction gives it) before it writes a single
 * beat, instead of glancing at a background or a storyboard and naming it in passing. An empty
 * array is the answer when nothing is attached.
 */
const REFERENCE_READING = {
  type: "array",
  description:
    "Fill this FIRST. One entry per attached reference image, in order. Not shown to anyone — it is your working notes for the beats that follow, and its role and name label each image for the video model.",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["image", "role", "name", "contents"],
    properties: {
      image: { type: "integer", description: "The N of \"Reference image N\"." },
      role: {
        type: "string",
        enum: [...REF_ROLES],
        description:
          "This image's main role: location is a background or set, person is a character. The direction or a shot instruction wins when it states one; otherwise read it from the image.",
      },
      name: {
        type: "string",
        description:
          "1 to 5 words: what the operator would call it (\"tea pouch\", \"podcast set\", \"Maya\").",
      },
      contents: {
        type: "string",
        description:
          "What the image actually shows, in the detail its role needs: for a location, the space, surfaces, props and their positions; for a storyboard, each panel in order with shot size, angle, subject placement and action; for a person or a product, who or what it is in a few words (the picture carries their looks); for a brand mark or style reference, brief.",
      },

    },
  },
} as const;

/**
 * The plan JSON shape — IDENTICAL across models (D238). Exported so Kling's writer imports it
 * rather than declaring its own copy: the merge path (`mergeRefinedPlan`) and `spec.schema` both
 * depend on this exact shape, and two copies of it is exactly the drift the reuse rule in
 * AGENTS.md exists to prevent. `SCHEMA` is kept as a local alias so the rest of this file (and
 * `multishotPromptGenerate`'s return) is untouched.
 */
export const MULTISHOT_PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  // D442 — no `look`: the operator writes the rules; parsePlan reads an absent look as empty.
  // D615 — `notes` comes LAST: strict output generates in schema order, so the writer flags what it
  // could not decide after it has written the beats, not before.
  required: ["references", "beats", "notes"],
  properties: {
    references: REFERENCE_READING,
    beats: {
      type: "array",
      description: "Exactly one entry per shot given, in the order the shots were given.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["cutId", "text"],
        properties: {
          cutId: {
            type: "string",
            description: "Echoed EXACTLY from the shot this beat is written for.",
          },
          text: {
            type: "string",
            description:
              "What happens in this shot, carrying the shot text's own words. No timecodes, no durations, no shot numbers.",
          },
        },
      },
    },
    notes: {
      type: "array",
      description:
        "Fill this LAST. Short notes for the operator, one line each, only for what they must fix before generating (see YOUR NOTES). Never a report of a rule followed. Usually empty.",
      items: { type: "string" },
    },
  },
} as const;
const SCHEMA = MULTISHOT_PLAN_SCHEMA;

/** D620 — what a mention is: a thing the beat names, a moment of the shot, or the whole shot's look. */
export const MENTION_ROLES = ["thing", "moment", "shot"] as const;

/** D619 — one beat's mentions, held to the attached handles; none when nothing is attached. */
function mentionsSchema(handles: string[]): Record<string, unknown> {
  if (handles.length === 0) {
    return { type: "array", maxItems: 0, description: "No pictures are attached: always empty.", items: { type: "object", additionalProperties: false, required: ["ref", "role", "phrase"], properties: { ref: { type: "string" }, role: { type: "string", enum: [...MENTION_ROLES] }, phrase: { type: "string" } } } };
  }
  return {
    type: "array",
    description: "Fill AFTER the text. One entry per reference that appears in this beat (see MENTIONS).",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["ref", "role", "phrase"],
      properties: {
        ref: { type: "string", enum: handles, description: "The handle shown with the picture." },
        role: { type: "string", enum: [...MENTION_ROLES], description: "thing, moment or shot (see MENTIONS)." },
        phrase: { type: "string", description: "Copied exactly from this beat's text. For a thing: its name or noun. For a moment: the words describing that moment, at most 12. For a shot: \"\"." },
      },
    },
  };
}

/** D687 — this write's line ids and the handles of the people in the clip. */
export type SpeechChoices = { lineIds: string[]; people: string[] };

/** D687 — one beat's speech, held to this write's line ids and the clip's people (see LINES). */
function speechSchema(speech: SpeechChoices): Record<string, unknown> {
  const listener = {
    type: "object",
    additionalProperties: false,
    required: ["who", "does"],
    properties: {
      who: { type: "string", enum: speech.people.length > 0 ? speech.people : [""], description: "The listener's handle." },
      does: { type: "string", description: "One small reaction (\"smiles at Ram\", \"nods\"), or \"\" when they only listen." },
    },
  };
  return {
    type: "array",
    description: "Fill AFTER the mentions. The lines said in this shot, in the order they are said (see LINES).",
    items: {
      type: "object",
      additionalProperties: false,
      required: ["lineId", "to", "onScreen", "delivery", "gesture", "listeners"],
      properties: {
        lineId: { type: "string", enum: speech.lineIds },
        to: { type: "string", enum: [...speech.people, "camera", "nobody"], description: "Who it is said to." },
        onScreen: { type: "boolean", description: "True only when the speaker is seen saying it in this shot." },
        delivery: { type: "string", description: "A few words on how it is said." },
        gesture: { type: "string", description: "One gesture tied to a word of the line, or \"\"." },
        listeners: speech.people.length > 0
          ? { type: "array", items: listener }
          : { type: "array", maxItems: 0, description: "Nobody is in the clip: always empty.", items: listener },
      },
    },
  };
}

/**
 * The plan schema for ONE request, with `cutId` constrained by `enum` to the node's actual cut ids.
 *
 * THIS IS WHY IT EXISTS. Cut ids are `crypto.randomUUID()` — 36 characters of hex the writer was
 * asked to transcribe out of a long user turn, once per shot, by instruction alone ("echoing that
 * shot's `cutId` EXACTLY as provided"). A schema that says only `type: "string"` cannot hold it to
 * that, so a single slipped character produced a beat naming a shot that does not exist, `parsePlan`
 * rejected the WHOLE plan ("The writer referenced a shot that isn't in this node."), and the
 * operator paid for a 422. Intermittent by nature, and impossible to prevent with more prose.
 *
 * With `enum`, OpenAI's strict structured outputs constrain DECODING: the model does not type the id
 * and then get checked, it can only select one of these exact strings. A foreign id stops being an
 * error to catch and becomes unrepresentable. That is also why no shorter "shot uid" alias is
 * introduced alongside it — id LENGTH stopped mattering the moment the model stopped transcribing,
 * and a second id namespace would only add a translation layer to drift at.
 *
 * Built from MULTISHOT_PLAN_SCHEMA rather than from a passed-in `spec.schema` because every writer
 * answers against that one object by construction (D238) — an invariant this file's tests assert, so
 * a writer that ever forked its own schema fails there loudly instead of silently getting Omni's
 * shape with the enum bolted on.
 *
 * Leaves `cutId` unconstrained for an empty list: `enum: []` is not a satisfiable schema and
 * OpenAI rejects the request outright. The route already 400s a node with no cuts long before here,
 * so this is a guard against a caller that doesn't, not a supported path.
 *
 * Cut counts are small (Kling caps at 6, Seedance's 30s ladder at ~30), comfortably inside strict
 * mode's enum limits.
 */
export function planSchemaForCuts(
  cutIds: string[],
  handles: string[],
  speech?: SpeechChoices,
): Record<string, unknown> {
  const beats = MULTISHOT_PLAN_SCHEMA.properties.beats;
  const item = beats.items;
  const cutId = cutIds.length === 0 ? item.properties.cutId : { ...item.properties.cutId, enum: cutIds };
  // D687 — speech only when this write has lines: a write without them keeps the schema it had.
  const spoken = speech && speech.lineIds.length > 0;
  return {
    ...MULTISHOT_PLAN_SCHEMA,
    properties: {
      ...MULTISHOT_PLAN_SCHEMA.properties,
      beats: {
        ...beats,
        items: {
          ...item,
          required: spoken ? ["cutId", "text", "mentions", "speech"] : ["cutId", "text", "mentions"],
          properties: {
            cutId,
            text: item.properties.text,
            mentions: mentionsSchema(handles),
            ...(spoken ? { speech: speechSchema(speech) } : {}),
          },
        },
      },
    },
  };
}

/** D619 — the one-shot refine schema with this request's handles. */
export function beatSchemaFor(handles: string[]): Record<string, unknown> {
  return {
    ...MULTISHOT_BEAT_SCHEMA,
    required: ["references", "text", "mentions"],
    properties: { ...MULTISHOT_BEAT_SCHEMA.properties, mentions: mentionsSchema(handles) },
  };
}

/**
 * The narrow schema a one-shot REFINE asks against.
 *
 * A refine rewrites one thing, so it asks for one thing. The system prompt is shared and unchanged
 * — the writer needs the same ladder guidance, physics, avoid-list and reference rules whatever it
 * is rewriting; only the shape of the answer differs. (D442 — the look refine went with the look.)
 */
export const MULTISHOT_BEAT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["references", "text"],
  properties: {
    references: REFERENCE_READING,
    text: {
      type: "string",
      description:
        "What happens in this one shot: subject, action, framing and camera movement. No timecodes, no durations, no shot numbers.",
    },
  },
} as const;

/**
 * The closing block appended to the user turn on a refine.
 *
 * The current plan travels as context so a rewritten beat still cuts against its neighbours, and
 * the sequence is still recognisably this film. The operator's note is its OWN block: a
 * one-off steer and a standing brief are different things, and a model that cannot tell them apart
 * treats "try it darker" as part of the shot's definition forever after.
 */
export function refineInstruction(args: {
  scope: RefineScope;
  cutId: string | null;
  note: string;
  plan: { beats: Array<{ cutId: string; text: string }> };
}): string {
  const { scope, cutId, note } = args;
  // D442 — only the beats travel: the rules are the operator's and reach the writer in their own
  // block of the user turn, so they are never something it is asked to copy back.
  // D652 — text only: a shot's camera reaches the writer in the shot list, not as a field to copy.
  const plan = { beats: args.plan.beats.map((b) => ({ cutId: b.cutId, text: b.text })) };

  if (scope === "all") {
    const trimmed = note.trim();
    // No note is a plain Generate — nothing to preserve and nothing to steer, so the turn is left
    // exactly as it was. Deliberately NOT sending the old plan here: a regenerate should write
    // fresh, and handing it the previous output would anchor it to what it just replaced.
    if (!trimmed) return "";

    const blocks: string[] = [];

    // With a note AND an existing plan, the operator can steer part of the sequence — "change
    // shots 5 and 6". That only works if the writer can SEE the beats it is meant to leave alone,
    // so the plan travels and the instruction below asks for them back verbatim.
    //
    // Honest about the limit: this is an instruction, not a guarantee. The per-shot ✦ uses a
    // schema that cannot contain another beat, so nothing else CAN change; here the model is
    // being asked to copy, and a model asked to copy sometimes tidies. Use the per-shot control
    // when a beat must not move.
    if (plan.beats.length > 0) {
      blocks.push(`The current plan is below.\n\n${JSON.stringify(plan, null, 2)}`);
      blocks.push(
        "If the change above names particular shots, rewrite ONLY those. Reproduce every other " +
          "beat EXACTLY as it appears in that plan — the same sentence, word for word, character " +
          "for character. Do not reword it, do not tidy it, do not improve it, do not restate it " +
          "in your own phrasing. A beat you were not asked to change must come back byte-identical. " +
          "If the change names no shot in particular, rewrite the whole sequence.",
      );
    }

    blocks.push(`For this generation in particular: ${trimmed}`);
    return `\n\n${blocks.join("\n\n")}`;
  }

  if (scope === "cut" && !cutId) {
    // A programmer error, not an operator one: the route rejects a cut refine with no shot long
    // before here. Throwing beats emitting "the beat whose cutId is null" into the prompt, which
    // the model would answer as best it could and nothing would flag. Checked BEFORE `blocks` is
    // built (and the plan JSON.stringify'd) so a doomed request fails without doing that work.
    throw new Error("refineInstruction: a cut refine needs a cutId.");
  }

  const blocks: string[] = [`The current plan is below.\n\n${JSON.stringify(plan, null, 2)}`];

  blocks.push(
    `Rewrite ONLY the beat whose cutId is ${cutId}, so it still cuts against the beats either side of it. Return only the text for that shot.`,
  );

  const trimmed = note.trim();
  if (trimmed) {
    blocks.push(
      `Apply this change, and only this change: ${trimmed}\n\nEverything else stays as it is.`,
    );
  }

  return `\n\n${blocks.join("\n\n")}`;
}

export function multishotPromptGenerate(): {
  id: string;
  model: string;
  system: string;
  schema: typeof SCHEMA;
} {
  return {
    id: MULTISHOT_PROMPT_ID,
    model: MULTISHOT_AUTHORING_MODEL,
    system: SYSTEM,
    schema: SCHEMA,
  };
}
