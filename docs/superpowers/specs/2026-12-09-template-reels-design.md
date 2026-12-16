# Script from a template — design

*2026-12-09 · status: approved; revised 2026-12-15 (a concept is drafted from one video) and
2026-12-16 (what the provider test found, §9, §11, §12), revisions awaiting approval · ADRs D644–D653*

## 1. Why

People should go from a product to a finished 20–25 s reel quickly, many times over, without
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

| Step | What happens | Who | How often |
|---|---|---|---|
| Set up a category | Create it (Skin first) and decide what it asks about a product: its fixed details and its variables. Phase 1: typed in by hand. Phase 2: the app proposes them from sample reels and the super admin checks (§9) | A super admin | Once per category, rarely changed |
| Add a concept | Pick one video; the app drafts the concept from it; check it and save it | A super admin | A handful per category, as part of setting it up |
| Add a product | On a brand's Scripts page, From a template; the app fills the category's details for the product and the person corrects them | The team member making the reel | Once per product |
| Pick a concept | Choose from the category's concepts, each with its example clip | The team member making the reel | Every reel |
| Get ideas | The app writes ideas by changing the concept's variables to fit the product. Nobody writes or stores ideas during setup | The app; the team member picks | Every reel |
| Assets, rough board, Make it | Check the pictures and the board, then Make it | The team member making the reel | Every reel |

Setup is done once per category, in `/admin`, by a super admin: in practice the designer who has
been given that access. Team members making reels choose from the concepts that exist; they do not
add or change concepts, for now (D651).

**Scope: physical products, one category at a time. The first category is Skin** (face creams,
night creams, serums, sunscreens, face washes, moisturisers…). Services (bank, insurance, travel,
pharmacy) and B2B (construction chemicals) are out: they have no product to hold and no product
pictures. Later categories, in groups: food & drink, fashion & accessories, jewellery, automotive.

## 3. The journey

On a client's Scripts page, next to **New script**, a second way in: **From a template**.
It is a guided sequence, not a conversation: no chat copilot.

```
1  Add product  paste the product's page link or upload its pictures (or choose one the brand
                already has) → Fill in details; you check them → Add product
2  Concept      concepts for this product, shown as example clips; pick one
   Ideas        idea lines: the concept with its variables changed to this product's
                values; tick up to 3
3  Assets       per idea: avatar · location (two angles) · product, each
                saved / upload / generate → you check them
4  Rough boards one quick storyboard per idea, shot text and voiceover under each panel;
                edit, redraw, drop an idea, or go back for other ideas
5  Make it      per board: the script is approved automatically and lands on the client's
                canvas; every panel's composite starts generating on its own
```

After step 5 nothing is new: it is an ordinary approved script on an ordinary canvas.

The template way in follows the same rule as New script: while new scripts wait for market
research approval (copilot journey spec §5.3), From a template waits too.

## 4. Step 1 — Add product

**It is adding a product to the brand's products.** Step 1 is the ordinary "add a product" of a
product catalogue: the product goes into the brand's products, where every later reel of it finds
it. If it is already there, the person chooses it and moves on. The screen uses the catalogue's
plain words (product, details, Fill in details, Add product) and no unusual steps. "Card",
"scaffold", "fixed" and "variable" are this spec's words for the builder and never appear on
screen; in this spec, "the product card" means the product's details as saved.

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

Each concept carries its own length: Product hero is 15 s, the others 20–25 s. All have about
5–8 shots and one location.

Checked against DermDoc's two approved scripts: the 20 s UGC reel is Night routine with concern
"dark spots", moment "last step before bed", visible "rich, non-greasy texture", who "woman 18–30";
the 15 s Product Video is Product hero. Both come out of this flow as made, and moving the variables
gives their siblings.

**Ideas: the concept, with its variables changed.** Once a concept is picked, the app makes about
five **idea lines**. Each keeps the concept's length, beats and kinds of shot, and changes the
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

Mockups: the Design canvas https://claude.ai/artifact/65cg8RQ1NgTFUCjgmgQ2dM, row "Alternate flow:
script from a template" (Template 0–4, 3b and Admin), including a user flow and a step table for the
developer.

## 7. Step 4 — the rough board

For each ticked idea, the app writes the script in one go from the product card, the concept,
the idea's values and the assets — 20–25 s, the concept's beats, the brand's voice and can't-claim rules — and draws a
quick storyboard from it with the three assets as references. Up to three boards are drawn side by
side, each its own script. Each panel shows its shot text and
voiceover underneath, editable. The person can redraw a panel, edit its text, drop an idea, or
go back to step 2 for other ideas or another concept, losing little. Each board has its own Make
it, so one can go ahead while another is still being worked on.

The rough board is cheap and fast; full quality comes only after approval.

**Its look is the current house sketch style** (marker and wash, as Visualise draws panels today):
it exists, it is fast, and it reads as a draft, so nobody judges it as the final picture.

## 8. Step 5 — approve, then the canvas

**There is no client approval step for a template reel: the script is approved automatically.**
When the team member presses Make it on the rough board, the script is marked approved, recorded
as approved by that team member, from a template. Today only the client approves, on the share
link; marking the script approved keeps every later step that expects an approved script (the
canvas hand-off, the storyboard reaching the canvas) working unchanged. The client sees the
finished result through the existing client review link, not the script.

Before Make it runs, the person sees what the next step
will spend — how many composites and their total — the way Generate all confirms before it spends.

The hand-off is **fully automatic**: no Create canvas, no Fan out by hand. The script reaches the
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

A new section in `/admin`, next to Models and Plans, for super admins only (§2). It is a one-time
setup per category. Minimal:

- **Categories** — the list (Skin first). Open one to edit it.
- **A category's scaffold** — its fields, each with a name, a one-line hint for the app on what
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
- From product pictures to composites generating on the canvas in one sitting, with two checks
  (assets, board) and one press to make it.
- Every product, avatar and location is made or uploaded once per brand and reused.
- Ideas are consistent within a category because every product answers the same scaffold.
- Setting up a concept is checking a draft, not writing one: one video in, a filled concept out.

**Non-goals (this version)**
- Services, B2B, and categories other than Skin (the admin makes adding them a setup task).
- Previews of concepts with the client's own product.
- Generating the final video clips. The flow ends with composites generating on the canvas.
- Replacing New script or the script copilot. Both stay as they are.

**Anti-goals — a failure even if it works**
- Losing the gate: anything reaches the canvas, or any paid full-quality step starts, without the
  team member pressing Make it on the board with the cost in front of them.
- A generated product, or a product that doesn't look like the client's.
- A reel whose panels show different faces or different rooms.
- A concept offered to the team that nobody checked: a draft from a video is never saved on its own.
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
- The seeded Skin concepts' lists of variables (§5).
- A draft that finds something the category has no variable for says so, rather than inventing a
  variable; replacing a clip offers a new draft; a failed reading leaves the form to fill by hand.
- The template way in waits for market research approval, like New script.
- About 5 idea lines are shown per concept, chosen to differ most; nonsense combinations are dropped;
  the limit of 3 at a time.
- Hands-only concepts pick an avatar for the hands; product-only concepts skip it.
- Composites start on their own only for template reels; ordinary scripts are unchanged (D454).
- Approve shows the cost of the composites before it spends.
- A concept can be on without its clip, showing its one-line idea instead.
- Two checks before paying for full quality: the assets, then the board.
- A category can be off while it is set up.
- (2026-12-16) Bringing a concept's video in by a link waits for the answer on storing it; slice 1
  is built with upload only.
- (2026-12-16) If the app cannot measure a video, the reading still runs and the form says the
  times are the model's own, not measured.
- Reading starts when the person presses **Fill in details**, not on upload: pictures often arrive one
  at a time, and the box or back label holds the ingredients and claims. Reading shows each step as
  it happens (D514). Mockup: artboard "Template 1a".

**To do (not yet in a slice)**
- **Pictures from a product page link.** The person pastes the product's page on a shop or the
  brand's site (e.g. a Purplle catalogue page) and the app pulls the product's pictures in, as if
  uploaded; they remove any they don't want. The page's text is a further source for the details.
  Mockup: artboard "Template 1a". Checked on one Purplle page (2026-12-10): a plain fetch returns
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
3. The guided flow: concept clips → ideas → assets → rough boards.
4. Make it: automatic approval, automatic canvas hand-off, and composites that start on their own.
