# Script from a template — design

*2026-12-09 · status: draft for review · ADRs to be recorded on approval (next free: D621)*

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

The team members who make reels for a client (operators, designers). The Templates admin is for
the platform team (super admins), who decide what each category asks and which concepts it offers.

**Scope: physical products, one category at a time. The first category is Skin** (face creams,
night creams, serums, sunscreens, face washes, moisturisers…). Services (bank, insurance, travel,
pharmacy) and B2B (construction chemicals) are out: they have no product to hold and no product
pictures. Later categories, in groups: food & drink, fashion & accessories, jewellery, automotive.

## 3. The journey

On a client's Scripts page, next to **New script**, a second way in: **From a template**.
It is a guided sequence, not a conversation: no chat copilot.

```
1  Product      upload the product's pictures (or pick a product already saved)
                → the app works out the category and fills the product card; you check it
2  Concept      concepts for this product, shown as example clips; pick one
3  Assets       avatar · location (two angles) · product, each saved / upload / generate
                → you check them
4  Rough board  a quick storyboard drawn from those assets, shot text and voiceover under
                each panel; edit, redraw, or go back and pick another concept
5  Make it      the script is approved automatically and lands on the client's canvas;
                every panel's composite starts generating on its own
```

After step 5 nothing is new: it is an ordinary approved script on an ordinary canvas.

The template way in follows the same rule as New script: while new scripts wait for market
research approval (copilot journey spec §5.3), From a template waits too.

## 4. Step 1 — the product card

**Pictures first.** The person uploads the product's pictures (front, open, texture, box…) or picks
a product the brand already has. The pictures are the client's real product; products are never
generated.

**The app reads them and fills the card.** From the pictures, the brand knowledge base and the
brand's website it works out the category (Skin › Night cream) and fills every field of that
category's scaffold it can. Each field shows where its answer came from (picture, website, brand
KB), like the brand KB review.

**The person checks it.** They confirm or edit each answer and type in what wasn't found. Nothing
asks them questions. A card is confirmed once, saved to the brand, and reused by every later reel
of that product. Editing it later changes future reels, not ones already written.

If the category can't be worked out, or it is one with no scaffold yet, the person is told this
product's category isn't supported yet (and which ones are).

**The Skin scaffold (draft — the platform team owns it, §9).**
- What it is — one line ("2% kojic acid night cream")
- Product type — night cream, serum, sunscreen, face wash, moisturiser, face mask…
- Concern — pigmentation, acne, dryness, dullness, ageing, sun protection…
- Skin type — oily, dry, combination, sensitive, all
- Key ingredient(s) — kojic acid, niacinamide, vitamin C, hyaluronic acid, retinol, SPF…
- Moment of use — when and where it's used ("last step before bed, at the bathroom mirror")
- Routine step — morning / night, and where in the routine ("after serum")
- Visible on camera — what a 2–3 s shot can show ("rich texture, blends in without grease")
- Who it's for — only if narrower than the brand's audience
- Can't claim — words and claims to avoid for this product ("removes" spots)
- Where to buy — the shop named in the outro

Moment of use and visible on camera are what produce ideas; the rest keeps them on-brand and safe.
The brand KB still supplies the audience, voice and look; the card never repeats them.

## 5. Step 2 — concepts as clips

Each category offers a set of **concepts**. A concept is a one-line idea with an example clip
that shows it, plus what the app needs to write it: the beats, the kinds of shot, and whether it
has a person on screen. Clips are examples, not previews: one clip per concept, made with any
product, from a library the platform team curates. They cost nothing per client and load at once.

The person sees only the concepts that suit this product (a night cream sees routine and texture
concepts, not sunscreen-on-the-beach ones). Each concept says which product types it suits.

**Skin concepts (draft — the platform team owns them, §9).**
- Night routine — the avatar's last step before bed, at the mirror; moment-of-use led. Person.
- Texture close-up — macro on the cream, the scoop, the blend; no face needed. Hands only.
- Mirror talk — avatar to camera: the concern, the product, how it feels. Person.
- Ingredient spotlight — the key ingredient named and shown; product-hero shots. Product only or hands.
- Morning routine — for day products (sunscreen, moisturiser): getting ready, the step, out the door. Person.
- Product hero, no voice — clean macro shots and a final lockup, music only (DermDoc's 15 s Product Video). Product only.

All are 20–25 s, about 5–8 shots, one location.

## 6. Step 3 — the assets

Once a concept is picked, the app sets up the reel's three assets before drawing anything, so
every panel is built from the same pieces:

- **Avatar** — for every concept with a person on screen. Hands-only concepts pick one too, used
  for the hands only, so skin tone and look hold from panel to panel. Product-only concepts skip it.
- **Location** — one place, as **two angles** (a wide and a second view), so the board can cut
  between camera angles without the room changing.
- **Product** — the card's real pictures.

For the avatar and the location the person chooses, in this order: **a saved one** of this brand,
**upload** one, or **generate** one. Saved comes first; anything uploaded or generated is saved to
the brand, so the next reel offers it. The person checks the assets before the board is drawn:
a wrong face or room would repeat in every panel, and swapping one picture is cheaper than
redrawing a board.

The avatar is made the way the app makes avatars today (the Studio's own sequence, as Visualise
does). Product pictures are never generated.

## 7. Step 4 — the rough board

The app writes the script in one go from the scaffold, the product card, the concept and the
assets — 20–25 s, the concept's beats, the brand's voice and can't-claim rules — and draws a
quick storyboard from it with the three assets as references. Each panel shows its shot text and
voiceover underneath, editable. The person can redraw a panel, edit its text, or go back to step 2
and pick another concept, losing little.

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

## 9. The Templates admin

A new section in `/admin`, next to Models and Plans, for super admins only. Minimal:

- **Categories** — the list (Skin first). Open one to edit it.
- **A category's scaffold** — its fields, each with a name and a one-line hint for the app on
  what to look for. Add, edit, reorder, remove a field. Which product types the category covers.
- **A category's concepts** — each with a name, its one-line idea, its example clip (upload or
  replace), the product types it suits, whether it has a person on screen, and its beats with the
  kind of shot for each.
- A category can be **off** while it is being set up, so clients don't see it.
- A concept can be on before its example clip exists; until then it shows its one-line idea in
  the clip's place, so launch doesn't wait on making clips.

Changing a scaffold or a concept affects only what is made after the change. Existing product
cards keep their answers; a newly added field shows as empty on them until someone fills it.

Skin's scaffold and concepts (§4, §5) are seeded so the flow works before anyone edits them.

## 10. Goals, non-goals, anti-goals

**Goals**
- From product pictures to composites generating on the canvas in one sitting, with two checks
  (assets, board) and one press to make it.
- Every product, avatar and location is made or uploaded once per brand and reused.
- Ideas are consistent within a category because every product answers the same scaffold.

**Non-goals (this version)**
- Services, B2B, and categories other than Skin (the admin makes adding them a setup task).
- Several reels from one run. More reels means running the flow again.
- Previews of concepts with the client's own product.
- Generating the final video clips. The flow ends with composites generating on the canvas.
- Replacing New script or the script copilot. Both stay as they are.

**Anti-goals — a failure even if it works**
- Losing the gate: anything reaches the canvas, or any paid full-quality step starts, without the
  team member pressing Make it on the board with the cost in front of them.
- A generated product, or a product that doesn't look like the client's.
- A reel whose panels show different faces or different rooms.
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
- No client approval for template reels: Make it on the rough board approves the script
  automatically, recorded as the team member's approval from a template.

**My calls (correct any)**
- One concept makes one reel per run.
- The template way in waits for market research approval, like New script.
- Hands-only concepts pick an avatar for the hands; product-only concepts skip it.
- Composites start on their own only for template reels; ordinary scripts are unchanged (D454).
- Approve shows the cost of the composites before it spends.
- A concept can be on without its clip, showing its one-line idea instead.
- Two checks before paying for full quality: the assets, then the board.
- A category can be off while it is set up.

**Left to the builder (the plan)**
- How scaffolds, concepts, clips, product cards and saved locations are stored.
- The model used for each step, and how the rough board is drawn (one sheet or per panel).
- How the guided page is laid out, using the existing script, avatar and storyboard components.

**Suggested build order (slices, each useful alone)**
1. The Templates admin with Skin seeded.
2. The product card: upload, category, the Skin scaffold, check and save.
3. The guided flow: concept clips → assets → rough board.
4. Make it: automatic approval, automatic canvas hand-off, and composites that start on their own.
