# Script from a template — design

*2026-12-09 · status: approved; revised 2026-12-15 (a concept is drafted from one video) and
2026-12-16 (what the provider test found, §9, §11, §12; Make it offers a finished clip or the canvas,
§3, §8; the whole flow as numbered steps, §2, §3, §9, with a check against the problem, §13),
revisions awaiting approval. Later on 2026-12-16: Make it only
makes the clip; the canvas ending and the Review step are removed (§3, §8, D665); a made clip can be
sent for client review or made again (§8, D666), and every clip made is kept (§8, D667).
Revised 2026-12-18 after the concept-to-reel spike ([2026-12-17-concept-to-reel-spike-findings.md](2026-12-17-concept-to-reel-spike-findings.md)): a concept is a shot sheet, ideas
differ by angle, a typed story is optional, and the rough board shows each shot's full details (§5,
§7, §9, §12, D670–D673); a category's details are one list with no fixed or variable (D674); a
team member can add a concept while making a reel (D675); no concept is seeded (D676); these revisions await
approval · ADRs D652–D676*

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
| Set up 2 · Set the product details | The product types it covers, the details it keeps for every product (ticking the ones that change between ideas), and its rules for every reel. Phase 1: typed in by hand. Phase 2: the app proposes them from sample reels and the super admin checks (§9) |
| Set up 3 · Add concepts | Upload one video; the app drafts the concept from it; check it and save it. Repeat for a handful of concepts |
| Set up 4 · Switch it on | The team can now use the category |

**Make a reel, every time** — the team member making the reel:

| Step | What happens |
|---|---|
| 1 · Product | On a brand's Scripts page, From a template. Add the product, or choose one already added; the app fills in its details and the person corrects them. Once per product |
| 2 · Concept and ideas | Choose a concept by its example clip. The app writes ideas, each telling the concept from a different angle with this product's own details; an optional typed story gets its own idea; tick up to 3. A concept can be added here from a video. Nobody writes or stores ideas during setup |
| 3 · Assets | Check each reel's avatar, location and product |
| 4 · Rough boards | Check the sketches and their words; fix them here; press Make it |
| 5 · Make it | The app makes each reel's clip. Send it for client review, or make it again |

Setup is done once per category, in `/admin`, by a super admin: in practice the designer who has
been given that access. Team members making reels choose from the concepts that exist; they do not
add or change concepts, for now (D659).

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
2  Set the product details  product types, details (tick what changes between ideas), rules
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
   Ideas        the concept told from different angles (who, concern, moment of use)
                with this product's details; an optional typed story; tick up to 3
3  Rough boards one quick storyboard per idea, shot text and voiceover under each panel;
                edit, redraw, remove a reel, or go back for other ideas
4  Make it      per board; the app makes the reel's clip, about 20 s
                then: Send for client review, or Make it again (redraw the board or a shot first)
```

**Four steps since 2026-12-22 (D696).** There was an Assets step between ideas and the rough
boards (an avatar, a location in two angles, the product). Cyril took it out for now: after ideas
the person goes straight to the rough boards, the place is one line of text on each idea, and the
person on screen is only described in words until Make it. §6 is kept below, marked removed.
Where later sections say "step 4" for the rough board or "step 5" for Make it, read 3 and 4.

**The Reels list: many reels at once (D664).** Every ticked idea becomes a reel in a list straight
away and is saved there. A person does the quick part (product, ideas), presses Next, and can
leave or start the next product while the app draws the rough boards.

The list is shown in two places, and is one component in both:
- **Inside a brand**, as a Reels tab next to Scripts on the Scripts page: this brand's reels, with who
  started each.
- **On the home page**, as a Reels tab next to Recent: reels from every brand the person can open,
  with the brand's name, so they can step straight into their work.

Reels are grouped by who they wait for, and the ones that need a person come first:

| Group | State | Opening it |
|---|---|---|
| Needs you | Check the board | Step 3 |
| Needs you | Needs a fix: something failed, or credits ran out | Says what went wrong, with Try again |
| The app is working | Drawing the board · Making the clip | What it is doing now |
| Done | Clip made | The clip, with Send for client review and Make it again |

- Coming back to a half-done reel is opening it from the list; nothing is kept only in the browser.
- One reel failing or waiting never holds up another.
- Make it is still pressed on the board, with its cost; nothing at full quality starts from the list.
  Try again shows its cost when it costs anything.

The template way in follows the same rule as New script: while new scripts wait for market
research approval (copilot journey spec §5.3), From a template waits too.

## 4. Step 1 — Add product

**It is adding a product to the brand's products.** Step 1 is the ordinary "add a product" of a
product catalogue: the product goes into the brand's products, where every later reel of it finds
it. If it is already there, the person chooses it and moves on. The screen uses the catalogue's
plain words (product, details, Fill in details, Add product) and no unusual steps. "Card"
and "scaffold" are this spec's words for the builder and never appear on the team's screens; on
screen the scaffold is **Product details**. In this spec, "the product card" means the product's
details as saved. (Until 2026-12-18 details were marked fixed or variable; D674 removed that.)

**Pictures first.** The person uploads the product's pictures (front, open, texture, box…) or picks
a product the brand already has. The pictures are the client's real product; products are never
generated.

**Fill in details.** When the person presses it, the app reads them. From the pictures, the brand knowledge base and the
brand's website it works out the category (Skin › Night cream) and fills every field of that
category's scaffold it can. Each field shows where its answer came from (picture, website, brand
KB), like the brand KB review.

**One list of details (D674).** Most details are a single fact, the same in every idea for this
product (what it is, key ingredient, can't claim, where to buy). Some hold a short list of answers
(several concerns, several moments of use, several kinds of person); the app fills in every answer
it can support from the sources, and the person adds and removes answers. The category ticks which
details **change between ideas**; each idea takes one answer from each, and that is its angle (§5).

**The person checks it.** They confirm or edit each answer and type in what wasn't found. Nothing
asks them questions. They press **Add product** once; the product is saved to the brand's
products and reused by every later reel of it. Editing it later changes future reels, not ones already written.

If the category can't be worked out, or it is one with no scaffold yet, the person is told this
product's category isn't supported yet (and which ones are).

**Skin's product details (a super admin owns them, §9).** Nine, after D674 dropped Skin type and
Routine step.

Same in every idea:
- What it is — one line ("2% kojic acid night cream")
- Product type — night cream, serum, sunscreen, face wash, moisturiser, face mask…
- Key ingredient(s) — kojic acid, niacinamide, vitamin C, hyaluronic acid, retinol, SPF…
- Can't claim — words and claims to avoid for this product ("removes" spots)
- Where to buy — the shop named in the outro
- Visible on camera — rich texture · blends non-greasy · morning glow (what a shot may honestly show)

Change between ideas (the angle):
- Concern — pigmentation · dullness · uneven tone
- Moment of use — before bed at the mirror · after a late shift · travel night
- Who — college student · working woman · new mum (within the brand's audience)

The three ticked details make ideas differ; the rest keep every idea true, on-brand and safe.
The brand KB still supplies the audience, voice and look; the card never repeats them.

## 5. Step 2 — concepts as clips, then ideas

Each category offers a set of **concepts**. A concept is one example video and what the app needs
to write reels like it: a one-line idea, its length, who is on screen (a person, hands only, or
nobody), a voice or music only, two short paragraphs on the whole reel (how the camera tells it;
pace and look), and its **shot sheet** (D670): every shot of the video, in order, written down in
full.

| For each shot | In every reel made from the concept |
|---|---|
| Beat and its job | Kept as written |
| How the shot begins, camera, light | Kept as written |
| Framing, movement, product in frame | A guide: filmed again with the reel's own product |
| What the sample showed | Kept for reference only; always replaced |

A sample is a starting point, not something to copy. The reel keeps its camera work and the order
of its story; the product, and the true way that product is used, come from the reel's own product.

**One video makes one concept.** The person setting up the category picks a video that shows the format; the app
watches it and drafts the whole concept (§9); a person checks the draft and saves it. The video
becomes the concept's example clip. Clips are examples, not previews: made with any product, they
cost nothing per brand and load at once.

```
Night routine · 20 s · person · voice                    (drafted from its video, then checked)
  HOOK    show who and where        opens on her at the mirror · eye level, slight push in · warm light
  INTRO   show the skin             hard cut · macro, locked off · soft side light
  STORY   introduce the product     hard cut · slow tilt up to the label · product brightest
  STEP    show it being used        match cut · macro, follows the fingers · bright, even
  PAYOFF  how it feels after        slow dissolve · slow push in · low, soft light
  OUTRO   product as last picture   hard cut · locked off, low angle · one highlight
```

**No Add a concept here, for now (D697, 2026-12-22).** D675 put an Add a concept beside the
concepts, so a team member could add one without leaving the page. Cyril took it out for now:
concepts are added only in Admin › Templates (§9), by a super admin. When no concept suits the
product, the page says so and offers nothing to press.

The person sees only the concepts that suit this product (a night cream sees routine and texture
concepts, not sunscreen-on-the-beach ones). Each concept says which product types it suits.

**No concept is seeded (D676).** Every concept is added from a video, uploaded or brought in by a
Pinterest link, so every concept has a shot sheet and a cover clip. Skin starts with no concepts.
The list below is no longer seeded; it stays as the formats worth finding a video for first.

**Skin concepts to find videos for.**
- Night routine — the avatar's last step before bed, at the mirror; moment-of-use led. Person.
- Texture close-up — macro on the cream, the scoop, the blend; no face needed. Hands only.
- Mirror talk — avatar to camera: the concern, the product, how it feels. Person.
- Ingredient spotlight — the key ingredient named and shown; product-hero shots. Product only or hands.
- Morning routine — for day products (sunscreen, moisturiser): getting ready, the step, out the door. Person.
- Product hero, no voice — clean macro shots, the texture, a hand blending it, and a final logo
  lockup; music only, 15 s (DermDoc's Product Video). Hands only.

**Every reel is about 20 s, whatever its concept (D663).** A concept's example clip keeps the length
its video has (DermDoc's Product Video is 15 s), and that length is only shown; the reels written from
it are about 20 s, with about 5–8 shots and one location.

Checked against DermDoc's two approved scripts: the 20 s UGC reel is Night routine with concern
"dark spots", moment "last step before bed", who "woman 18–30"; the 15 s Product Video is Product
hero. Both come out of this flow as made, and another angle gives their siblings.

**Ideas: the concept, told from an angle (D671).** Once a concept is picked, the app makes a few
**ideas**. Each keeps the concept's shot sheet, runs about 20 s, and comes at it from a different
**angle**: one answer each for who the reel is for, the concern, and the moment of use, taken from
this product's own details. The category marks which details give the angle (§9).

```
Concept: Night routine
  ☐ After a late shift, one step and done          Working woman · Uneven tone · After a late shift
  ☐ Travel night: the one jar in the pouch         Working woman · Dullness · Travel night
  ☐ Hostel-room routine: dark spots, small budget  College student · Dark spots · Before bed
```

- No two ideas for a product share an angle, so they do not tell the same story.
- An idea already holds its shots: for each beat it says what happens, the framing, the movement
  and where the product is, with the concept's camera, light and how-it-begins unchanged. The
  person can open an idea to see them before ticking it.
- Every idea follows the category's rules (§9) and the product's true use, even where the sample
  did something else.
- An angle that makes no sense for the product is dropped, not shown. A product with few answers
  gives fewer ideas (what to show then is open, §12).
- Nothing in an idea is invented about the product: it uses only the product's saved details.
- The person can ask for more ideas, and ticks **up to 3**. Each ticked idea becomes its own reel.

**A story to tell (optional, D672).** Above the ideas is a box for one line about a real person or
moment ("she does it with the baby asleep on her shoulder"). The app builds an idea around each
line typed, on the same concept, and that idea shows the story under it. With the box empty, ideas
come from the angle alone. Stories are typed each time.

Each idea names the one place its reel happens in, as a line of text, fitting its moment of use
(the spike did the same). Its "who" says what kind of person is on screen, and its concern shapes
the script.

## 6. The assets — removed for now (D696, 2026-12-22)

**Not part of the flow.** Cyril took this step out on 2026-12-22. Nothing below is built or
planned. It is kept as written in case the step comes back; the two mockups are kept on the
canvas under "Removed for now · Assets". Choosing the person on screen moves to Make it (§8),
where the video model decides what that person has to be.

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

For each ticked idea, the app writes the script in one go from the product's details and the
idea's shots: about 20 s. The script adds to each shot its seconds, its sound, the spoken line and
who says it. It then draws a quick storyboard from it, with the product's pictures as references;
since D696 there is no picked avatar or location, so the person and the place are drawn from the
words in each shot. Up to three boards are drawn, each its own script. (What the script may say,
and whether it reads the brand's voice, is open: see the slice 3 questions in the handoff.)

**Each shot shows its sketch with its full details beside it (D673):** seconds, what happens,
framing, movement, product in frame, how it begins, camera, light, sound and the spoken line. Any
of it is changed by clicking the text, including what came from the concept (how it begins, camera,
light), which changes for that reel only. What is written here is what the clip is made from. The
person can also redraw one shot or the whole board, or go back to step 2 for other ideas or
another concept, losing little. A reel can be removed from its board, by a trash icon in the
board's header (Cyril, 2026-12-22): a reel that is not made is not removed by itself, it stays in
the Reels list until someone removes it. Each board has its own Make it, so one can go ahead while
another is still being worked on.

The rough board is cheap and fast; full quality comes only after approval.

**Its look is the current house sketch style** (marker and wash, as Visualise draws panels today):
it exists, it is fast, and it reads as a draft, so nobody judges it as the final picture.

## 8. Step 5 — Make it

**Make it makes the reel (D665).** Pressing Make it on a rough board starts one thing: the app makes
that reel's clip from the board's shots and the product's pictures, with the person on screen
chosen here (D696, D698). It is one
generation of about 20 s, or two (say 12 s + 8 s) joined where the story jumps in time. When the clip
is made the reel is done. It sits under Done in the Reels list, where it can be watched.

**A made reel has two things to do next (D666).**
- **Send for client review** puts the clip on the brand's existing client review link, where the
  client watches it and comments as they do for videos today. This is where a made clip goes.
- **Make it again** opens the reel's board. There the person can redraw one shot, redraw the whole
  board, or edit a shot's words, and then press Make it, with the cost shown as before.

**Every clip made is kept (D667).** Making a reel again adds a version; it never replaces the one
before. A reel keeps all its generations, the way a node on the canvas keeps its versions, so they
can be compared and used for evals. The client review link always shows the latest one. Only the clips are kept this way for now: a board that is
redrawn is not versioned.

There is no other ending. A template reel is never sent to the canvas, and there is no Review step
after the clip. Both were in earlier versions of this spec (D656, D662) and were removed by Cyril on
2026-12-16: every reel is made, and that is all.

Before Make it runs, the person sees what the clip will cost, the way Generate all confirms before
it spends. Pressing it is the only approval a template reel gets; nothing asks the client first.

It is paid work and runs in the background, each reel on its own. It respects the credit cap the way
Generate all does: when the cap is reached, nothing new starts and what is running finishes. A clip
that fails shows under Needs you in the Reels list with what went wrong and Try again.

**Choosing the video model (D699).** The person chooses the model on screen; the app never picks
one silently. It is chosen at Make it, for each reel on its own, beside the cost (Cyril,
2026-12-22). Which models are offered is for slice 4's spec. Every model offered makes a reel of about 20 s, so
the script and the rough board do not change with the choice.

**The person on screen (D698).** For a concept with a person on screen, Make it is where the
avatar is set, by the video model's rule. With Seedance, which refuses a photo of a real person,
the only action is Create avatar: it is made with Seedream. With any other model the person
uploads a photo or chooses a picture of a person from the product's own pictures, and the model
uses it as it is. What Create avatar makes the avatar from is for slice 4's spec.

**How it looks (mock, board 3a).** Under every board, open or closed, is one Make it row, laid
out like a shot row: the avatar where a shot's sketch is, with its actions on it, and beside it
the video model and the Make it button with its cost. The row carries no explaining text: one
short line appears only when the model has something the person can't see (Seedance can't use a
real person's photo; a model that needs two generations is charged twice). With a model that takes a photo, the
product's own pictures are shown in that row straight away, to pick one from, beside Upload;
there is no button to open them and nothing opens over the page. On the mock, choosing a different model clears the avatar (my call: a photo that suits one
model may be refused by another).

A 20 s reel fits one generation on Seedance 2.5, which the app already uses (up to 30 s). Gemini Omni 1.2
and Kling 3.0 Omni stop at 15 s, so on those a reel has to be two joined generations.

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

- **A category's scaffold** (on screen: "Product details") — its fields, each with a name, a one-line hint for the app on what
  to look for. Add, edit, reorder, remove a field. Which product types the category covers. Fields
are no longer marked fixed or variable (D674); a detail can still hold several answers for a product.
- **Which details give the angle (D671).** A tick on a detail. Skin ticks who, concern and moment
  of use. Each idea takes one answer from each ticked detail.
- **The category's rules (D671).** A short list, true of every reel in the category whatever the
  concept. Skin starts with five: show the steps in the order the product is truly used; if it goes
  on the face, show the face; only what a camera can see; with the sound off it is still clear what
  kind of product this is; a product fact is said only in a spoken line, only if it is in the
  product's details, and in plain words (added after the spike, where details came out as ad copy
  and one line stated a benefit nobody had checked; not yet tried).
- A category can be **off** while it is being set up, so From a template doesn't offer it.

- **A category's concepts** — each drafted from one video (below), then checked: its name, its
  one-line idea, its example clip, the product types it suits, who is on screen, a voice or music
  only, and its shot sheet (§5, D670). It no longer lists variables.
- A concept always has its video (D676): there is no concept without a cover clip and a shot sheet.

**Draft a concept from a video.** A concept is added from one video: uploaded, or brought in by
pasting a link to a public Pinterest pin (the one kind of link tested). Either way the video is
stored and becomes the concept's cover clip (D675), and the page shows what it got (the video,
its title and description, who posted it, length, shots) for the admin to confirm before anything
is read. A pin's title and description are kept with the concept and marked as not used: nothing
reads them. The
app watches it and fills the concept's form as a first pass: name, one-line idea, length, who is on
screen, a voice or music only, and each beat with where it falls in the video and its row of the
shot sheet: its job, how it begins, the camera, the framing, the light, the movement, the product
in frame, and what the sample showed (D670).

The reading has two parts, because a model left alone merges shots and drifts on times (D661):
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

The draft leaves out what belongs to the sample's own product: its name, its price line, and what
the model reads off the screen and the pack (in the test: ingredients and claims). Those show as a
note on the draft, not as part of the concept. Reading the video takes a
little while and is paid, so it runs in the background, and the form says what it is doing until
the draft arrives. The person corrects anything wrong and saves; nothing is saved before that. If
the reading fails, the form says so and stays open to fill in by hand; a concept is never saved
half-drafted. Replacing a concept's clip offers to draft it again from the new video.

**Propose a category's fields from sample reels (phase 2, D660).** For a new category the super
admin uploads a set of sample reels from it. The app works in two steps: it describes each reel on
its own, then compares the descriptions and proposes the
category's fields: what stays the same within one product's reels becomes a detail that is the same
in every idea, and what differs from reel to reel becomes one that changes between ideas, each with
a name and a one-line hint. (Written before D674; this phase needs a second look.) Each proposed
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

Skin's scaffold and rules (§4, §9) are seeded. Its concepts are not (D676): a category can be
switched on only once it has at least one concept.

## 10. Goals, non-goals, anti-goals

**Goals**
- From product pictures to a finished clip in one
  sitting, with two checks (assets, board) and one press to make it.
- Every product, avatar and location is made or uploaded once per brand and reused.
- Ideas are consistent within a category because every product answers the same scaffold.
- Setting up a concept is checking a draft, not writing one: one video in, a filled concept out.

**Non-goals (this version)**
- Services, B2B, and categories other than Skin (the admin makes adding them a setup task).
- Previews of concepts with the client's own product.
- Replacing New script or the script copilot. Both stay as they are.

**Anti-goals — a failure even if it works**
- Losing the gate: any paid full-quality step starts without the
  team member pressing Make it on the board with the cost in front of them.
- A generated product, or a product that doesn't look like the client's.
- A reel whose panels show different faces or different rooms.
- A concept offered to the team that nobody checked: a draft from a video is never saved on its own.
- A clip called finished that still needs another tool before it can be posted (§13, gap 2).
- A wait with nothing moving: every step a person waits on (reading the pictures, writing the
  script, drawing the board) says what it is doing as it happens (D514).

## 11. Approaches considered

- **A. A new "from template" flow that drives the existing pieces — chosen.** A guided page: upload,
  concept, assets, rough board, make it. Behind it the script is written in one go, and the reel keeps
  its script and its board. New work is the product card, the concept library and its admin, the
  guided flow, and making the clip (D665).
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
  needed: ideas now differ by angle, not by a concept's own values (D671).

**Which model watches the video (tested 2026-12-16, D661)**

A throwaway test page sent the same reel, with the same instructions, to two Gemini models and to
Twelve Labs (Pegasus). The evidence is small: two videos, one of them a skin reel (15 s, four
shots).
- **Gemini, which the app already uses — chosen.** A complete draft in 4 to 23 seconds, at about
  half a cent a reel (an estimate from token counts and listed prices).
- **Twelve Labs (Pegasus)** — as complete, no more accurate, and 7 to 17 seconds slower because a
  video is uploaded and processed before it can be read. It would also be a new provider and key.
  Not adopted; D658 had named it as the fallback.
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
- ~~Approval lands the script on the canvas — fully automatic — and every composite starts generating.~~
  Replaced 2026-12-16 by D665: Make it makes the clip.
- Scaffolds and concepts are edited in a minimal admin view.
- Scaffold fields are fixed or variable; ideas are made by moving the variables within a concept.
- Several at a time: the person ticks up to 3 ideas, and each becomes its own board and reel.
- No client approval for template reels: pressing Make it on the rough board is the only approval.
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
  person checks and saves it (D658). A concept lists the variables it uses, each with the value
  its video shows, and its beats name the variables they draw on. **Every variable a concept uses
  can change** to get more ideas; none is held to its video's value for now.

- (2026-12-15) **Who sets up what (D659).** Categories, their variables and their concepts are a
  one-time setup in `/admin` by a super admin (the designer given that access). Team members making
  reels only choose from them; they do not add or change concepts, for now. A brand's own people
  see none of it, so a concept's video is an internal reference and may be any reel.
- (2026-12-15) **A category's fields are proposed from sample reels, built as a second phase
  (D660).** It is part of the setup flow, not a later idea. Phase 1: fields typed in by hand,
  concepts drafted from one video. Phase 2: the app proposes a new category's fields from several
  sample reels, and each sample can become a first concept.

- (2026-12-16) **The reading stays on Gemini, and the app measures the video itself (D661).** The
  app measures length and cuts; the model describes each shot, with beats on the cuts. Beat labels
  are a fixed list of seven. A person seen from behind counts as a person on screen (Cyril).
  Twelve Labs was tested and is not adopted.

- (2026-12-16) ~~Make it has two endings, picked per reel (D662): a finished clip with a Review
  step, or the canvas with its composites.~~ Replaced the same day by D665, below.
- (2026-12-16) **Make it makes the clip, and that is the end (D665, Cyril).** No canvas ending and no
  Review step: every reel is made. Steps 1 to 4 are unchanged.

- (2026-12-16) **Every template reel is about 20 s (D663, Cyril).** Not 15–16 s and not up to 25 s.

- (2026-12-16) **A work queue: the Reels list (D664, Cyril).** It belongs to a brand, and the home page
  also shows it across brands, like Recent.

- (2026-12-16) **A made clip is sent for client review or made again (D666, Cyril).** Send for client
  review puts it on the brand's review link. Make it again opens the board, where one shot or the
  whole board can be redrawn first.

- (2026-12-18) **After the concept-to-reel spike (Cyril; D670–D673).** Findings: [2026-12-17-concept-to-reel-spike-findings.md](2026-12-17-concept-to-reel-spike-findings.md).
  - A concept keeps everything read from its video, as a shot sheet. It no longer lists variables;
    this replaces "a concept lists the variables it uses" and "ideas are made by moving the
    variables" above (D670).
  - Ideas differ by angle (who, concern, moment of use), marked on the category, which also holds
    rules for every reel (D671).
  - A typed story at the ideas step is optional; no saved list of stories for now (D672).
  - The rough board shows each shot's sketch with its full details, edited in place (D673).
  - A long shot description is not shortened for the video model until we see what gets dropped.
  - No concept is seeded: every concept comes from a video, so the six seeded Skin concepts are
    removed (D676).
  - A category's details are one list, called Product details on screen: no fixed or variable, only
    a tick for what changes between ideas. Skin drops Skin type and Routine step, leaving nine (D674).
    Skin's list in §4 and the seeded Skin category still show eleven.
  - A team member can add a concept while making a reel; a video from a link is stored as the
    concept's cover clip (D675). This changes "team members do not add concepts" above (D659).
  - Text from the concept on the rough board can be changed, for that reel only (D673).

**Open (from the concept-to-reel spike, 2026-12-18)**
- A product with few answers runs out of angles: fewer ideas, or ask for more details?
- When a typed story goes against the product's true use, which wins? (Proposed: true use.)
- Product details leak into shots as if they were ad copy; a middle line can read as a product
  fact nobody checked. A fifth Skin rule now forbids both (§9); whether the rule is enough is not
  yet tried. Banned claims are still checked by eye.
- A step sometimes comes out of order despite the rule.
- A concept added while making a reel: offered to every brand, or only that brand? Can a team
  member also change or remove concepts?
- Where fixed and variable are still used (the Add product page's "for the reels" rows, phase 2's
  proposal from sample reels, D660), what replaces them.
- A sample that changes place between shots, when a reel has one place.
- Which video model first. It decides the person on screen: one model in the spike refused
  pictures of real people and needed an avatar; the others took a picture from the product page.
  Models compared: findings §5.
- "What happens" and "movement" overlap in a shot's details; one may be enough.
- A saved list of stories per category.
- The built Templates screens and stored concepts (slice 1) hold variables; how they move to the
  shot sheet, and what happens to concepts already saved, is for the slice's plan.

**Open (about the clip, 2026-12-16)**
- (decided, D667) When a clip is made again the earlier ones are kept, and the review link
  shows the latest.
- Whether a redrawn board keeps its earlier versions too (not for now, Cyril).
- With two generations, whether one part can be made again alone.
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
- (decided 2026-12-18, D675) A video brought in by a link is stored as the concept's cover clip.

**Open (phase 2, to settle before it is planned)**
- How many sample reels a category needs (proposed: at least 5, at most 12).
- Whether the fixed details are proposed from the reels alone or also from a few sample product
  pages (proposed: reels alone first; product pages if the fixed details come out thin).
- Whether every sample reel becomes a concept or the super admin picks which (proposed: picks).

**My calls (correct any)**
- (2026-12-16) The Reels list: the home page starts on your own reels, with a switch to everyone's; a
  brand starts on everyone's. A reel that failed sits under Needs you. Still up to 3 ideas at a time.
- ~~The seeded Skin concepts' lists of variables (§5).~~ Gone with D670.
- A draft notes what belongs to the sample's own product (price, pack text) and leaves it out of
  the concept; replacing a clip offers a new draft; a failed reading leaves the form to fill by hand.
- The template way in waits for market research approval, like New script.
- About 5 idea lines are shown per concept, chosen to differ most; nonsense combinations are dropped;
  the limit of 3 at a time.
- Hands-only concepts pick an avatar for the hands; product-only concepts skip it.
- Make it shows its cost before it spends.
- ~~A concept can be on without its clip, showing its one-line idea instead.~~ Gone with D676.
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

- **Charging credits for every LLM call (Cyril, 2026-12-17).** Every LLM interaction should be
  charged; today none is (D560), including the readings in this flow. It is an app-wide pricing
  change and needs its own plan. Detail: [the Add product spec §8](2026-12-17-template-reels-add-product-design.md).

**Left to the builder (the plan)**
- How scaffolds, concepts, clips, product cards and saved locations are stored.
- The model used for each step, and how the rough board is drawn (one sheet or per panel). The
  provider that watches a concept's video is decided (Gemini, D661); which Gemini model is open.
- How the guided page is laid out, using the existing script, avatar and storyboard components.

**Suggested build order (slices, each useful alone)**
0. (2026-12-18) Before slice 3: bring slice 1 in line with D670, D671 and D674. The concept page
   shows the shot sheet instead of variables; the category page loses fixed and variable and gains
   the angle ticks and the rules. Its
   own short design spec and plan first.
1. The Templates admin with Skin seeded, including drafting a concept from a video (phase 1).
   Phase 2 of the admin, proposing a new category's fields from sample reels, follows once
   phase 1 has read real reels; it is needed before the second category, not before Skin.
2. The product card: upload, category, the Skin scaffold, check and save.
3. The guided flow: concept clips → ideas → assets → rough boards, with the Reels list in both places.
4. Make it: the clip (D665).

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
| A blank page for every script | Yes. A concept gives the format, the angle and an optional story give the ideas |
| Story and board kept | Yes. Every reel has a script and a board, fixed before full cost |
| Storyboard to composites by hand | Not in this flow: the app makes the clip from the board (D665) |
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
   generation and as two joined, and judge them. If they fail, the flow has no ending: since D665
   there is no canvas route to fall back on.*
2. **A made clip is not a finished reel.** It now has somewhere to go, the client review link (D666).
   Captions, on-screen text, music and the logo end card have no step, though concepts already
   describe music-only reels and logo lockups. *Proposed: define "finished" first: what must be in the file that is sent
   to a brand.*
3. **Length and beats contradicted each other — settled (D663).** The goal said 20–25 s, the boards
   said 15–16 s, and six beats did not fit the shorter length. Every reel is now about 20 s, and the
   boards carry all six of Night routine's beats. What it costs: only a model that can make 20 s in
   one go avoids a join, and that model is untested here (gap 1).

**Gaps that limit it**

4. **"Quickly" has no number — later (Cyril).** Time and cost per reel are measured once it is in use.
5. **It was built for one sitting, not for a month of reels — settled: the Reels list (D664, §3).**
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
