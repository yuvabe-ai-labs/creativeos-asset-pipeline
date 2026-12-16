# Script from a template — design

*2026-12-09 · status: approved; revised 2026-12-15 (a concept is drafted from one video) and
2026-12-16 (what the provider test found, §9, §11, §12; Make it offers a finished clip or the canvas,
§3, §8; the whole flow as numbered steps, §2, §3, §9, with a check against the problem, §13),
revisions awaiting approval · ADRs D644–D656*

## 1. Why

People should go from a product to a finished reel of about 20 s quickly, many times over, without
losing the script and storyboard approval that sets CreativeOS apart. Other platforms take a
reference video, a product and a character and generate one clip in a single pass, inventing the
story and the place. We keep the story and the board, but chain the steps so each one is quick.

Evidence (production, read-only, 2026-12-09):
- Short reels already work: about 12 of 49 scripts target 25 s or less. DermDoc's two scripts run
  15 s and 20 s, 8 shots of 2–3 s, 1 product, 1 location, 1 person.
- A script has about 1 product, 1 location and 2 people. A reel happens in one place; the camera
  moves, the set doesn't.
- Almost no reuse: 2 of 683 picture nodes appear on more than one canvas. Products today are only
  a name and a picture; every script rewrites the product's description from scratch.
- The commonest composite is "a real scene from this storyboard panel, with this product".
- Storyboard → composites is done by hand on the canvas.

## 2. Who it's for

Everything here is used by the team that makes reels. A brand's own people never see a category,
a concept, an example clip or an idea; they see the finished reel through the existing review link.
"Client" in this document means the brand a team member is working for, never a person looking at
these screens.

**Set up, one time per category** — a super admin:

| Step | What happens |
|---|---|
| Set up 1 · Create a category | Name a kind of product (Skin first) |
| Set up 2 · Choose what it asks | The product types it covers and the details it asks about every product: fixed ones and variables. Phase 1: typed in by hand. Phase 2: the app proposes them from sample reels and the super admin checks (§9) |
| Set up 3 · Add concepts | Upload one video; the app drafts the concept from it; check it and save it. Repeat for a handful of concepts |
| Set up 4 · Switch it on | The team can now use the category |

**Make a reel, every time** — the team member making the reel:

| Step | What happens |
|---|---|
| 1 · Product | On a brand's Scripts page, From a template. Add the product, or choose one already added; the app fills in its details and the person corrects them. Once per product |
| 2 · Concept and ideas | Choose a concept by its example clip. The app writes ideas by changing the concept's variables to fit the product; tick up to 3. Nobody writes or stores ideas during setup |
| 3 · Assets | Check each reel's avatar, location and product |
| 4 · Rough boards | Check the sketches and their words; fix them here; press Make it and choose how to finish |
| 5 · Make it | Wait while each reel is finished: as a clip, or as composites on the canvas |
| 6 · Review | Clips only: approve it, or make it again |

Setup is done once per category, in `/admin`, by a super admin: in practice the designer who has
been given that access. Team members making reels choose from the concepts that exist; they do not
add or change concepts, for now (D651).

**Scope: physical products, one category at a time. The first category is Skin** (face creams,
night creams, serums, sunscreens, face washes, moisturisers…). Services (bank, insurance, travel,
pharmacy) and B2B (construction chemicals) are out: they have no product to hold and no product
pictures. Later categories, in groups: food & drink, fashion & accessories, jewellery, automotive.

## 3. The journey

Two flows. Setting up a category happens once, in `/admin`; making a reel happens every time. The
category's concepts are what join them: the first flow makes them, the second picks from them.

```
SET UP, ONE TIME (super admin)                                     → §9
1  Create a category      name it; it starts off, so the team doesn't see it yet
2  Choose what it asks    product types, then details: fixed or variable
3  Add a concept          upload one video → the app drafts it → check, fix, Save concept
                          (repeat for each concept)
4  Switch it on           turn it on and Save → the team can pick it
```

Every screen of both flows, step by step, is on the Design canvas "Reels from a template, step by
step": https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX. It opens with the whole idea; each row
below is one step, first its user flow and then its screens. The numbers here are the canvas's.

**Making a reel.** On a client's Scripts page, next to **New script** and **Paste a script**,
another way in: **From a template**. It is a guided sequence, not a conversation: no chat copilot.

```
1  Product      paste the product's page link or upload its pictures (or choose one the brand
                already has) → Fill in details; you check them → Add product
2  Concept      concepts for this product, shown as example clips; pick one
   Ideas        idea lines: the concept with its variables changed to this product's
                values; tick up to 3
3  Assets       per idea: avatar · location (two angles) · product, each
                saved / upload / generate → you check them
4  Rough boards one quick storyboard per idea, shot text and voiceover under each panel;
                edit, redraw, drop an idea, or go back for other ideas
5  Make it      per board, pick how it is finished; the script is approved automatically
                  Finished clip   the board's shots become one clip → 6
                  On the canvas   every panel's composite starts generating; you finish by hand
6  Review       clips only: approve it, or make it again
```

**The Reels list: many reels at once (D656).** Every ticked idea becomes a reel in a list straight
away and is saved there. A person does the quick part (product, ideas, check the assets), presses
Draw rough boards, and can leave or start the next product while the app works.

The list is shown in two places, and is one component in both:
- **Inside a brand**, as a Reels tab next to Scripts on the Scripts page: this brand's reels, with who
  started each.
- **On the home page**, as a Reels tab next to Recent: reels from every brand the person can open,
  with the brand's name, so they can step straight into their work.

Reels are grouped by who they wait for, and the ones that need a person come first:

| Group | State | Opening it |
|---|---|---|
| Needs you | Check the assets | Step 3 |
| Needs you | Check the board | Step 4 |
| Needs you | Review the clip | Step 6 |
| Needs you | Needs a fix: something failed, or credits ran out | Says what went wrong, with Try again |
| The app is working | Drawing the board · Making the clip | What it is doing now |
| Done | Clip approved · On the canvas | The clip, or its canvas |

- Coming back to a half-done reel is opening it from the list; nothing is kept only in the browser.
- One reel failing or waiting never holds up another.
- Make it is still pressed on the board, with its cost; nothing at full quality starts from the list.
  Try again shows its cost when it costs anything.

A reel sent to the canvas is, from there, an ordinary approved script on an ordinary canvas.

The template way in follows the same rule as New script: while new scripts wait for market
research approval (copilot journey spec §5.3), From a template waits too.

## 4. Step 1 — Add product

**It is adding a product to the brand's products.** Step 1 is the ordinary "add a product" of a
product catalogue: the product goes into the brand's products, where every later reel of it finds
it. If it is already there, the person chooses it and moves on. The screen uses the catalogue's
plain words (product, details, Fill in details, Add product) and no unusual steps. "Card",
"scaffold", "fixed" and "variable" are this spec's words for the builder and never appear on
the team's screens (the admin page does say fixed and variable); in this spec, "the product card" means the product's details as saved.

**Pictures first.** The person uploads the product's pictures (front, open, texture, box…) or picks
a product the brand already has. The pictures are the client's real product; products are never
generated.

**Fill in details.** When the person presses it, the app reads them. From the pictures, the brand knowledge base and the
brand's website it works out the category (Skin › Night cream) and fills every field of that
category's scaffold it can. Each field shows where its answer came from (picture, website, brand
KB), like the brand KB review.

**Fixed fields and variables.** Each scaffold field is either **fixed** — a fact that is the same
in every reel of this product (what it is, key ingredient, can't claim, where to buy) — or a
**variable**, which holds a short list of values, each of which would make a different reel (several
concerns it answers, several moments of use, several things to show, several kinds of person). The
app fills variables with every value it can support from the sources; the person adds and removes
values. Variables are where ideas come from (§5).

**The person checks it.** They confirm or edit each answer and type in what wasn't found. Nothing
asks them questions. They press **Add product** once; the product is saved to the brand's
products and reused by every later reel of it. Editing it later changes future reels, not ones already written.

If the category can't be worked out, or it is one with no scaffold yet, the person is told this
product's category isn't supported yet (and which ones are).

**The Skin scaffold (draft — a super admin owns it, §9).**
- What it is *(fixed)* — one line ("2% kojic acid night cream")
- Product type *(fixed)* — night cream, serum, sunscreen, face wash, moisturiser, face mask…
- Key ingredient(s) *(fixed)* — kojic acid, niacinamide, vitamin C, hyaluronic acid, retinol, SPF…
- Routine step *(fixed)* — morning / night, and where in the routine ("after serum")
- Can't claim *(fixed)* — words and claims to avoid for this product ("removes" spots)
- Where to buy *(fixed)* — the shop named in the outro
- Concern *(variable)* — pigmentation · dullness · uneven tone
- Skin type *(variable)* — oily · combination
- Moment of use *(variable)* — before bed at the mirror · after a late shift · travel night
- Visible on camera *(variable)* — rich texture · blends non-greasy · morning glow
- Who *(variable)* — college student · working woman · new mum (within the brand's audience)

Moment of use, visible on camera and who are what make ideas differ; the fixed fields keep every
idea true, on-brand and safe.
The brand KB still supplies the audience, voice and look; the card never repeats them.

## 5. Step 2 — concepts as clips, then ideas

Each category offers a set of **concepts**. A concept is one example video and what the app needs
to write reels like it: a one-line idea, its length, who is on screen (a person, hands only, or
nobody), a voice or music only, its beats with the kind of shot for each, and **the variables it
uses, each with the value its video shows**. Each beat names the variables it draws on (the hook ←
moment of use and who; the texture shot ← visible on camera), so the script knows where each value
goes.

**One video makes one concept.** The person setting up the category picks a video that shows the format; the app
watches it and drafts the whole concept (§9); a person checks the draft and saves it. The video
becomes the concept's example clip. Clips are examples, not previews: made with any product, they
cost nothing per brand and load at once.

```
Night routine · 20 s · person · voice                    (drafted from its video, then checked)
  beats      hook (moment, who) · concern (concern) · the product · texture (visible) ·
             result · outro
  variables  Moment of use = before bed at the mirror      Concern = dark spots
             Who           = woman 18–30                    Visible = rich, non-greasy texture
```

The person sees only the concepts that suit this product (a night cream sees routine and texture
concepts, not sunscreen-on-the-beach ones). Each concept says which product types it suits.

**Skin concepts (draft — a super admin owns them, §9).**
- Night routine — the avatar's last step before bed, at the mirror; moment-of-use led. Person.
  *Uses moment of use, who, concern, visible on camera.*
- Texture close-up — macro on the cream, the scoop, the blend; no face needed. Hands only.
  *Uses visible on camera.*
- Mirror talk — avatar to camera: the concern, the product, how it feels. Person.
  *Uses who, concern, skin type, visible on camera.*
- Ingredient spotlight — the key ingredient named and shown; product-hero shots. Product only or hands.
  *Uses concern, visible on camera.*
- Morning routine — for day products (sunscreen, moisturiser): getting ready, the step, out the door. Person.
  *Uses moment of use, who, concern, visible on camera.*
- Product hero, no voice — clean macro shots, the texture, a hand blending it, and a final logo
  lockup; music only, 15 s (DermDoc's Product Video). Hands only. *Uses visible on camera.*

The seeded concepts have no video yet, so they list their variables without example values; each
gets its values when a video drafts it.

**Every reel is about 20 s, whatever its concept (D655).** A concept's example clip keeps the length
its video has (DermDoc's Product Video is 15 s), and that length is only shown; the reels written from
it are about 20 s, with about 5–8 shots and one location.

Checked against DermDoc's two approved scripts: the 20 s UGC reel is Night routine with concern
"dark spots", moment "last step before bed", visible "rich, non-greasy texture", who "woman 18–30";
the 15 s Product Video is Product hero. Both come out of this flow as made, and moving the variables
gives their siblings.

**Ideas: the concept, with its variables changed.** Once a concept is picked, the app makes about
five **idea lines**. Each keeps the concept's beats and kinds of shot, runs about 20 s, and changes the
variables the concept uses to values from this product's own lists:

```
Concept: Night routine
  ☐ After a late shift, one step and done — non-greasy, straight to bed
  ☐ Hostel-room routine: dark spots, small budget, rich texture
  ☐ Travel night: the one jar in the pouch
  ☐ New mum, two minutes at the mirror, wakes to a morning glow
```

- Only the variables the concept uses change. A hands-only texture concept never changes who is on
  screen; a variable the concept doesn't use plays no part in its ideas.
- Every variable the concept uses can change; none is held to its video's value. (Holding one
  could come later, if ideas drift too far from their clip.)
- The video's values are an example, not a source: an idea uses the product's values, so it
  matches the video only where the product shares them.
- Combinations multiply fast (3 × 3 × 3 × 3 = 81 for Night routine's four variables), so the app
  shows only a few, chosen to differ from each other as much as possible.
- A combination that doesn't make sense for the product (a night cream in a breakfast scene) is
  dropped, not shown.
- Every idea line is built only from card values, so nothing in it is invented about the product.
- The person can ask for more ideas, and ticks **up to 3**. Each ticked idea becomes its own reel.

An idea's values carry forward: its moment of use suggests the location, its "who" suggests the
avatar, its concern and what's visible shape the script.

## 6. Step 3 — the assets

For each ticked idea, the app sets up the reel's three assets before drawing anything, so every
panel is built from the same pieces. The idea's values decide what is suggested first (a "travel
night" idea suggests a hotel room; a "new mum" idea suggests that kind of avatar). Ideas that share
an avatar or a location share the same one.

- **Avatar** — for every concept with a person on screen. Hands-only concepts pick one too, used
  for the hands only, so skin tone and look hold from panel to panel. Product-only concepts skip it.
- **Location** — one place, as **two angles** (a wide and a second view), so the board can cut
  between camera angles without the room changing.
- **Product** — the card's real pictures. Panels that end on a lockup also take the brand kit's
  logo.

For the avatar and the location the person chooses, in this order: **a saved one** of this brand,
**upload** one, or **generate** one. Saved comes first; anything uploaded or generated is saved to
the brand, so the next reel offers it. The person checks the assets before the board is drawn:
a wrong face or room would repeat in every panel, and swapping one picture is cheaper than
redrawing a board.

**How the person changes one.** Each asset shows what is picked (the avatar outlined; the
location's two angles) with a **Change** button. Change opens the same picture picker the script
page already uses for product and location pictures (D446), with a third tab added, so every asset
is picked the same way everywhere:
- **Saved** — an in-app browser of this brand's saved avatars or locations: search, thumbnails,
  how often each was used; pick one.
- **Upload** — a drop zone that also opens the computer's file browser. A real person's photo needs
  their consent, as in the Avatar Studio; a location asks for two pictures of the same place.
- **Generate** — a prompt box already filled in from the idea and the brand KB ("a mid-range hotel
  room at night, warm lamp light…"), editable, with a **reference row**: pictures to follow (a look,
  a real place, a mood) added from Saved or by upload. It shows the cost before it runs, makes the
  asset (two angles for a location) and saves it to the brand.

The avatar is made the way the app makes avatars today (the Studio's own sequence, as Visualise
does). Product pictures are never generated.

Mockups: boards 3a and 3b on the step-by-step canvas (§3). The earlier row on the script copilot's
canvas (https://claude.ai/artifact/65cg8RQ1NgTFUCjgmgQ2dM, "Alternate flow: script from a template")
is kept for history; where the two differ, the step-by-step canvas is the current one.

## 7. Step 4 — the rough board

For each ticked idea, the app writes the script in one go from the product card, the concept,
the idea's values and the assets — about 20 s, the concept's beats, the brand's voice and can't-claim rules — and draws a
quick storyboard from it with the three assets as references. Up to three boards are drawn side by
side, each its own script. Each panel shows its shot text and
voiceover underneath, editable. The person can redraw a panel, edit its text, drop an idea, or
go back to step 2 for other ideas or another concept, losing little. Each board has its own Make
it, so one can go ahead while another is still being worked on.

The rough board is cheap and fast; full quality comes only after approval.

**Its look is the current house sketch style** (marker and wash, as Visualise draws panels today):
it exists, it is fast, and it reads as a draft, so nobody judges it as the final picture.

## 8. Steps 5 and 6 — Make it, then the canvas or a finished clip

**Make it asks how to finish this reel (D654).** Both endings are shown with their costs, and the
person picks one for each reel:
- **Finished clip** — the app makes the clip straight from the board's shots with the avatar, the
  location and the product: one generation of about 20 s, or two (say 12 s + 8 s) joined where the story
  jumps in time.
  Then **Review**: watch it, approve it, or make it again; with two generations, either part can be
  made again alone.
- **On the canvas** — the script lands on the canvas and every composite starts, as described below.

Both run in the background, each reel on its own, and both respect the credit cap. The approval rule
below holds for both.

A 20 s reel fits one generation on Seedance 2.5, which the app already uses (up to 30 s). Gemini Omni 1.2
and Kling 3.0 Omni stop at 15 s, so on those a reel has to be two joined generations.

**There is no client approval step for a template reel: the script is approved automatically.**
When the team member presses Make it on the rough board, the script is marked approved, recorded
as approved by that team member, from a template. Today only the client approves, on the share
link; marking the script approved keeps every later step that expects an approved script (the
canvas hand-off, the storyboard reaching the canvas) working unchanged. The client sees the
finished result through the existing client review link, not the script.

Before Make it runs, the person sees what the next step
will spend (the clip, or how many composites and their total), the way Generate all confirms before it spends.

When the person picks the canvas, the hand-off is **fully automatic**: no Create canvas, no Fan out by hand. The script reaches the
client's canvas the way an approved script does today (one canvas per script; the script and its
storyboard laid out on it), and each panel arrives as a Composite whose first version is the rough
panel. What is new: **each Composite starts its next version on its own**, at full quality, from its panel with the real product, avatar and location
attached. The person watches them land on the canvas and reworks any one by hand as today.

Only template reels do this. Ordinary scripts keep D454's rule that the operator wires the
avatar, product and location into a panel Composite when wanted: they often have two people and
several places, while a template reel has exactly one of each, so wiring it is unambiguous.

This is paid work and runs in the background. It respects the credit cap the way Generate all
does: when the cap is reached, nothing new starts and what is running finishes.

## 9. Setting up categories and concepts

> What the database holds for this section, with a diagram of the tables and of how a video
> becomes a saved concept: [2026-12-16-template-reels-database-schema.md](2026-12-16-template-reels-database-schema.md).

A new section in `/admin`, next to Models and Plans, for super admins only (§2). It is a one-time
setup per category, in four steps:

1. **Create a category.** Templates lists the categories. A first visit shows none and one thing to
   do: add a category. Adding asks for a name only, then opens the category's page, switched off.
2. **Choose what it asks.** On that page: the product types it covers, then its details.
3. **Add concepts.** Each from one video: upload, the app reads it, check the draft, Save concept.
4. **Switch it on** and Save. The list shows it as on, and From a template offers it.

Skin arrives with steps 1 and 2 done and its concepts listed (§4, §5), so for Skin the work is
checking, adding the videos and switching it on. The four steps are walked in full for the next
category.

What the category's page holds:

- **A category's scaffold** (on screen: "What it asks about a product") — its fields, each with a name, a one-line hint for the app on what
  to look for, and whether it is **fixed** or a **variable**. Add, edit, reorder, remove a field. Which product types the category covers.
- A category can be **off** while it is being set up, so From a template doesn't offer it.

- **A category's concepts** — each drafted from one video (below), then checked: its name, its
  one-line idea, its example clip, the product types it suits, who is on screen, a voice or music
  only, its beats with the kind of shot and the variables each draws on, and the variables it uses
  with the value its video shows.
- A seeded concept can be on before its example clip exists; until then it shows its one-line idea
  in the clip's place, so launch doesn't wait on making clips.

**Draft a concept from a video.** A concept is added from one video: uploaded, or brought in by
pasting a link to a public Pinterest pin (the one kind of link tested; open question in §12). The
app watches it and fills the concept's form as a first pass: name, one-line idea, length, who is on
screen, a voice or music only, each beat with where it falls in the video, its kind of shot and the
variables it draws on, and each variable the video uses with the value it shows.

The reading has two parts, because a model left alone merges shots and drifts on times (D653):
- **The app measures** the video's length and the seconds where the picture cuts. The form shows
  it ("Measured: 15 s, 4 shots").
- **The model describes** each shot. It is told the length and the cuts, so every beat starts at 0
  or on a cut, there is at most one beat per shot, and no beat is placed where there is no cut.
  A video that never cuts is one shot.

Two rules keep drafts alike from one video to the next:
- **A beat's label comes from a fixed list:** HOOK, INTRO, STORY, STEP, BODY, PAYOFF, OUTRO. A
  label may repeat. In the form it is a pick-list, not free text.
- **On screen** is *person* when any person is visible, including from behind, far away or with
  the face hidden; *hands only* when only hands or arms ever appear; *nobody* when no part of a
  person appears.

The draft uses only the
category's own variables; if the video turns on something the category has no variable for, the
draft says so, and the admin can add the variable and draft again. This includes what the model
reads off the screen and the pack (in the test: ingredients and claims, which Skin holds as fixed
details, not variables); those show as notes on the draft. Reading the video takes a
little while and is paid, so it runs in the background, and the form says what it is doing until
the draft arrives. The person corrects anything wrong and saves; nothing is saved before that. If
the reading fails, the form says so and stays open to fill in by hand; a concept is never saved
half-drafted. Replacing a concept's clip offers to draft it again from the new video.

**Propose a category's fields from sample reels (phase 2, D652).** For a new category the super
admin uploads a set of sample reels from it. The app works in two steps: it describes each reel on
its own, then compares the descriptions and proposes the
category's fields: what stays the same within one product's reels becomes a fixed detail, and what
differs from reel to reel becomes a variable, each with a name and a one-line hint. Each proposed
field says how many of the reels it was seen in; the proposal also says how sure it is and lists
what it left out, so a weak set of samples shows as a thin, unsure proposal, not a confident wrong
one. It takes
several reels, because one reel cannot show what varies. The super admin renames, removes, adds
and saves; nothing is saved before that, and a failed reading leaves the page to fill in by hand,
as in phase 1. Each sample reel can then be drafted into one of the category's first concepts, so
a new category starts with its fields and its concepts from one upload. Phase 1 is built first and
is complete without this: fields are typed in by hand, and Skin is seeded.

Changing a scaffold or a concept affects only what is made after the change. Existing product
cards keep their answers; a newly added field shows as empty on them until someone fills it.

Skin's scaffold and concepts (§4, §5) are seeded so the flow works before anyone edits them.

## 10. Goals, non-goals, anti-goals

**Goals**
- From product pictures to a finished clip, or to composites generating on the canvas, in one
  sitting, with two checks (assets, board) and one press to make it.
- Every product, avatar and location is made or uploaded once per brand and reused.
- Ideas are consistent within a category because every product answers the same scaffold.
- Setting up a concept is checking a draft, not writing one: one video in, a filled concept out.

**Non-goals (this version)**
- Services, B2B, and categories other than Skin (the admin makes adding them a setup task).
- Previews of concepts with the client's own product.
- Replacing New script or the script copilot. Both stay as they are.

**Anti-goals — a failure even if it works**
- Losing the gate: anything reaches the canvas, or any paid full-quality step starts, without the
  team member pressing Make it on the board with the cost in front of them.
- A generated product, or a product that doesn't look like the client's.
- A reel whose panels show different faces or different rooms.
- A concept offered to the team that nobody checked: a draft from a video is never saved on its own.
- A clip called finished that still needs another tool before it can be posted (§13, gap 2).
- A wait with nothing moving: every step a person waits on (reading the pictures, writing the
  script, drawing the board) says what it is doing as it happens (D514).

## 11. Approaches considered

- **A. A new "from template" flow that drives the existing pieces — chosen.** A guided page: upload,
  concept, assets, rough board, approve. Behind it the script is written in one go, and the result is
  an ordinary script, so storyboard, approvals and canvas hand-off work unchanged. New work is the
  product card, the concept library and its admin, the guided flow, and composites that start on
  their own.
- **B. Template mode inside the script copilot** — the template fills the copilot's opening answers.
  Less new UI, but keeps a conversation where a form is faster, and the flow doesn't need a chat.
- **C. Template straight to the canvas** — builds nodes directly, skipping the script page.
  Fastest, but drops the script and board approval, which is the product's edge. Ruled out.

**How a concept is set up (2026-12-15)**
- **A video model watches one video and drafts the whole concept; a person checks it — chosen.**
  The hard part for a designer is putting a format into words; checking a draft is quick.
- **A shot-and-label detector** — finds shot changes, objects, spoken words and on-screen text, but
  not a format, a moment of use or who it is for. Ruled out.
- **A person writes each concept by hand** — the original design. It is the step the
  designer would find hardest; it stays as the fallback when a draft fails.
- **Several videos per concept, the app working out which values stay and which change** — not
  needed once every variable a concept uses can change.

**Which model watches the video (tested 2026-12-16, D653)**

A throwaway test page sent the same reel, with the same instructions, to two Gemini models and to
Twelve Labs (Pegasus). The evidence is small: two videos, one of them a skin reel (15 s, four
shots).
- **Gemini, which the app already uses — chosen.** A complete draft in 4 to 23 seconds, at about
  half a cent a reel (an estimate from token counts and listed prices).
- **Twelve Labs (Pegasus)** — as complete, no more accurate, and 7 to 17 seconds slower because a
  video is uploaded and processed before it can be read. It would also be a new provider and key.
  Not adopted; D650 had named it as the fallback.
- **The model alone, without the app measuring** — every model merged shots or drifted on times,
  and one placed three beats in a clip with no cuts. With the length and cuts supplied, all three
  put every beat on the exact cut.

## 12. Decided, open, and left to the builder

**Decided with Cyril (2026-12-09)**
- Physical products only, one category at a time; Skin first.
- Starts on the Scripts page as From a template; no chat copilot.
- Product pictures are uploaded; the app works out the category and fills the card; the person
  checks and types what wasn't found. The app never asks questions.
- Concepts are example clips from a curated library, filtered to the product.
- Picking a concept shows a quick rough board, not only a text script, in the existing sketch style.
- Before the board: avatar and one location in two angles. Saved first, then upload or generate.
- Approval lands the script on the canvas — fully automatic — and every composite starts generating.
- Scaffolds and concepts are edited in a minimal admin view.
- Scaffold fields are fixed or variable; ideas are made by moving the variables within a concept.
- Several at a time: the person ticks up to 3 ideas, and each becomes its own board and reel.
- No client approval for template reels: Make it on the rough board approves the script
  automatically, recorded as the team member's approval from a template.
- (2026-12-10) Step 1 is **Add product**: adding the product to the brand's products, in a
  catalogue's ordinary words. Nothing on screen uses terms or steps a person wouldn't expect there.
- (2026-12-11) The brand's products are a **new, separate list**. Today there is no product
  catalogue: the brand kit's Products section holds loose pictures (one row per picture, no
  details), and a script's products live inside that one script (D446). Neither changes.
  Each product in the list keeps everything step 1 shows: its name, category and pictures, every
  detail with where it came from (pictures, product page, website, brand KB, or typed by the
  person), and every value in each "for the reels" row. It is read once; later reels of the
  product choose it and are not read again.
  Open: whether a changed answer also keeps what the app first found (proposed: yes, so Fill in
  details run again never overwrites a person's answer).
- (2026-12-15) **One video makes one concept.** The app watches it and drafts the concept; a
  person checks and saves it (D650). A concept lists the variables it uses, each with the value
  its video shows, and its beats name the variables they draw on. **Every variable a concept uses
  can change** to get more ideas; none is held to its video's value for now.

- (2026-12-15) **Who sets up what (D651).** Categories, their variables and their concepts are a
  one-time setup in `/admin` by a super admin (the designer given that access). Team members making
  reels only choose from them; they do not add or change concepts, for now. A brand's own people
  see none of it, so a concept's video is an internal reference and may be any reel.
- (2026-12-15) **A category's fields are proposed from sample reels, built as a second phase
  (D652).** It is part of the setup flow, not a later idea. Phase 1: fields typed in by hand,
  concepts drafted from one video. Phase 2: the app proposes a new category's fields from several
  sample reels, and each sample can become a first concept.

- (2026-12-16) **The reading stays on Gemini, and the app measures the video itself (D653).** The
  app measures length and cuts; the model describes each shot, with beats on the cuts. Beat labels
  are a fixed list of seven. A person seen from behind counts as a person on screen (Cyril).
  Twelve Labs was tested and is not adopted.

- (2026-12-16) **Make it has two endings, picked per reel (D654):** a finished clip with a Review
  step, or the canvas with its composites. The earlier separate "variation" flow is folded into
  this one; steps 1–4 were the same.

- (2026-12-16) **Every template reel is about 20 s (D655, Cyril).** Not 15–16 s and not up to 25 s.

- (2026-12-16) **A work queue: the Reels list (D656, Cyril).** It belongs to a brand, and the home page
  also shows it across brands, like Recent.

**Open (from combining the two endings, 2026-12-16)**
- Where an approved clip goes after the Reels list, where it sits under Done: the client's canvas, a
  list of videos, or the review link.
- When a clip is two generations: one voiceover over both parts, or each generation's own voice.
- A logo end card on clips: none, or the same one on every clip.

**Open (from the provider test, 2026-12-16)**
- Voice or music only: the models disagreed on one clip. Not yet known how often the draft gets
  this wrong.
- A reel of someone talking to camera has not been tested.
- Which Gemini model: with the cuts supplied, the cheaper one matched the stronger one on the one
  skin reel. One reel does not settle it.
- How steady a draft is when the same reel is read again.
- Whether about 10 skin reels give good fields for a category (phase 2). On two unrelated reels
  the proposal reported low confidence and proposed almost nothing, as it should; a real set from
  one category has not been run.
- **For Cyril:** may a video brought in by a link be stored as the concept's example clip?

**Open (phase 2, to settle before it is planned)**
- How many sample reels a category needs (proposed: at least 5, at most 12).
- Whether the fixed details are proposed from the reels alone or also from a few sample product
  pages (proposed: reels alone first; product pages if the fixed details come out thin).
- Whether every sample reel becomes a concept or the super admin picks which (proposed: picks).

**My calls (correct any)**
- (2026-12-16) The Reels list: the home page starts on your own reels, with a switch to everyone's; a
  brand starts on everyone's. A reel that failed sits under Needs you. Still up to 3 ideas at a time.
- The seeded Skin concepts' lists of variables (§5).
- A draft that finds something the category has no variable for says so, rather than inventing a
  variable; replacing a clip offers a new draft; a failed reading leaves the form to fill by hand.
- The template way in waits for market research approval, like New script.
- About 5 idea lines are shown per concept, chosen to differ most; nonsense combinations are dropped;
  the limit of 3 at a time.
- Hands-only concepts pick an avatar for the hands; product-only concepts skip it.
- Composites start on their own only for template reels; ordinary scripts are unchanged (D454).
- Make it shows the cost of each ending before it spends.
- A concept can be on without its clip, showing its one-line idea instead.
- Two checks before paying for full quality: the assets, then the board.
- A category can be off while it is set up.
- (2026-12-16) Bringing a concept's video in by a link waits for the answer on storing it; slice 1
  is built with upload only.
- (2026-12-16) Screens drawn for the step-by-step canvas that were not in the spec before: the empty
  Templates list, a category added by name only, the category's blank page, the list after switching
  on, and From a template as a button beside New script and Paste a script.
- (2026-12-16) If the app cannot measure a video, the reading still runs and the form says the
  times are the model's own, not measured.
- Reading starts when the person presses **Fill in details**, not on upload: pictures often arrive one
  at a time, and the box or back label holds the ingredients and claims. Reading shows each step as
  it happens (D514). Mockup: board 1b.

**To do (not yet in a slice)**
- **Pictures from a product page link.** The person pastes the product's page on a shop or the
  brand's site (e.g. a Purplle catalogue page) and the app pulls the product's pictures in, as if
  uploaded; they remove any they don't want. The page's text is a further source for the details.
  Mockup: board 1b. Checked on one Purplle page (2026-12-10): a plain fetch returns
  it; the product's own gallery is 8 pictures under one product id, but the page also carries
  reviewers' photos, promo badges and other products, and its structured data names only one small
  picture of a different id. So "all the images" means the product's gallery only, picked out
  per site. Open: which sites first, what to do when a site blocks fetching, and whether pulled
  pictures need the same "real product" check as uploads.

**Left to the builder (the plan)**
- How scaffolds, concepts, clips, product cards and saved locations are stored.
- The model used for each step, and how the rough board is drawn (one sheet or per panel). The
  provider that watches a concept's video is decided (Gemini, D653); which Gemini model is open.
- How the guided page is laid out, using the existing script, avatar and storyboard components.

**Suggested build order (slices, each useful alone)**
1. The Templates admin with Skin seeded, including drafting a concept from a video (phase 1).
   Phase 2 of the admin, proposing a new category's fields from sample reels, follows once
   phase 1 has read real reels; it is needed before the second category, not before Skin.
2. The product card: upload, category, the Skin scaffold, check and save.
3. The guided flow: concept clips → ideas → assets → rough boards, with the Reels list in both places.
4. Make it, on the canvas: automatic approval, automatic canvas hand-off, and composites that start
   on their own.
5. Make it, as a finished clip: the choice on Make it, the clip, and Review.

## 13. Does this solve the problem? (checked 2026-12-16)

The problem (§1): go from a product to a finished reel quickly, many times over, without losing the
script and storyboard approval. Cyril's picture of it: about 100 videos a month, 15–20 s each,
different scripts, almost no hand edits.

**Verdict: it solves the first half, product to approved board. The second half, board to a reel
that can be posted, is designed but not proven, and it stops short of "finished".** Cyril went through
the gaps the same day: 1 and 2 are still open, the rest are settled. What is left
to do is tracked on the "To do" board of the step-by-step canvas (§3).

| Part of the problem | Does the flow answer it? |
|---|---|
| Products rewritten in every script | Yes. Added once, with details and pictures, then reused |
| No reuse of avatars and places | Yes. Saved ones come first, and anything new is saved |
| A blank page for every script | Yes. A concept gives the format, its variables give the ideas |
| Story and board kept | Yes. Every reel has a script and a board, fixed before full cost |
| Storyboard to composites by hand | Yes on the canvas, where composites start alone. The rest of the canvas work is still by hand |
| Finished | Partly: gaps 1 and 2 |
| Quickly | To be measured once it runs: gap 4 |
| Many times over | Yes, with the Reels list: gap 5 |
| The client's approval | Changed, and accepted for now: gap 7 |

**Gaps that could stop it working**

1. **Nobody has checked that a clip made from a rough board is good enough.** The whole clip ending
   depends on one generation keeping the real jar and label, the same face and the same room across
   about six shots. Only the reading of videos has been tested. The clip is also the last slice, so the
   riskiest part would be learned last. *Proposed: before slice 3 is planned, make clips from
   DermDoc's approved 20 s reel (Night routine), as one 20 s
   generation and as two joined, and judge them. If they fail, the canvas is the only ending and the
   "almost no hand edits" aim is not met.*
2. **An approved clip is not a finished reel, and has nowhere to go.** Where it goes is open (§12).
   Captions, on-screen text, music and the logo end card have no step, though concepts already
   describe music-only reels and logo lockups. On the canvas ending, everything after the composites
   is hand work, as today. *Proposed: define "finished" first: what must be in the file that is sent
   to a brand.*
3. **Length and beats contradicted each other — settled (D655).** The goal said 20–25 s, the boards
   said 15–16 s, and six beats did not fit the shorter length. Every reel is now about 20 s, and the
   boards carry all six of Night routine's beats. What it costs: only a model that can make 20 s in
   one go avoids a join, and that model is untested here (gap 1).

**Gaps that limit it**

4. **"Quickly" has no number — later (Cyril).** Time and cost per reel are measured once it is in use.
5. **It was built for one sitting, not for a month of reels — settled: the Reels list (D656, §3).**
   It removes the waiting, not the checking: 100 reels a month is about 5 boards and 5 clips to look
   at each working day.
6. **Reels may start to look alike — fine for now (Cyril).** Ideas already used are not remembered.
7. **The brand first sees the reel after the money is spent — fine for now (Cyril).**
8. **Nothing records why a concept works — not needed.** It would only help to retire weak concepts
   once there are many. With six, the clip itself is enough to choose by.
9. **Claims are checked by eye, at the end — fine (Cyril).** The script is still written to the
   product's Can't claim.

**Screens and states not drawn yet**
- Something fails: reading a product or a video, drawing a board, making a clip.
- The credit cap is reached part-way through three reels.
- Choosing a product the brand already has; a product whose category isn't supported.
- A brand still waiting for market research approval, when From a template is not available.
- Removing a detail that a concept uses; switching off a category, or changing a concept, while
  reels from it are in progress.
- Who may use a reference video that belongs to another brand or a creator (linked to the question
  for Cyril in §12).
