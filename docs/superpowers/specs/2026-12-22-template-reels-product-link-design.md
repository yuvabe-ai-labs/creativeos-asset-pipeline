# Reels from a template: the product page link, and details without the brand KB — design

*2026-12-22 · status: approved by Cyril, 2026-12-22 (decisions D681–D685) · changes
[Add product](2026-12-17-template-reels-add-product-design.md) (its §4 "sources", §4 "never
invents" and §8) and builds on [Script from a template](2026-12-09-template-reels-design.md).
Everything in those two that this page does not mention still holds.*

## 1. Why

Add product works from uploaded pictures and the brand KB. Three things are wrong with that.

- **The brand KB is the wrong source.** One client can hold several brands and many products. On
  staging a Cetaphil cleanser, added under a property client, came back with "Can't claim:
  guarantees property availability" and "Who: premium home seekers". Nothing a client's KB says
  can be trusted about one product.
- **The pack alone is thin.** Where to buy, what the product claims in full, who it is for: these
  are on the product's page, not on the bottle. The link box has been on the screen, switched
  off, since slice 2.
- **The spike read deeper than the app does.** From one page it brought back the claims a reel
  may make, and suggested a who, a moment and a shot when the page had none. Add product today
  leaves those rows empty, and slice 3's ideas are built from exactly those rows.

When this is done a team member pastes a product's page, picks its pictures, and gets details
that come from that product only, deep enough for three different reels.

## 2. Who uses it

A team member making reels for a client. The client's own people never see it.

## 3. What the person does

```
Product pictures      [Choose an existing product]

Product page link
[ https://shop.example/night-cream            ] [Get pictures]

      ↓ Get pictures: each step shows as it happens

From the page · 5 of 23 chosen                  12 at most
[✓ pic] [✓ pic] [✓ pic] [✓ pic] [✓ pic]         ← the product's own, first and ticked
[  pic] [  pic] [  pic] [  pic] [  pic] …       ← everything else, unticked

Your pictures
[pic] [pic]   + Add pictures

                                                 [Fill in details]
```

1. **Paste the link** to the product's own page on a shop or the brand's site, and press
   **Get pictures**.
2. **The page's pictures arrive.** The ones the app believes are the product's own gallery come
   first, already ticked. The rest of the page's pictures sit below, unticked.
3. **Tick and untick.** Uploading works as before and can be mixed with pictures from the page.
   A product holds 12 pictures at most, from both together.
4. **Fill in details**, as today. It now reads the page's words and the chosen pictures.
5. **Check**, then **Add product**, as today.

The link is optional. A person can still upload pictures and never paste one.

## 4. What it must do

**Getting the page**
- It runs in the background and a line always says what it is doing now (opening the page,
  reading it, finding its pictures). Closing the tab and opening the page again finds the same
  result, finished or not.
- One read brings both the page's pictures and its words. The words are kept for Fill in details;
  the person is not shown them.
- Pressing Get pictures again reads the page again. A different link replaces the first: its
  unticked pictures go, and pictures already ticked or uploaded stay.
- Its cost is recorded against the client. It takes no credits.
- Before the product is saved, the link and the pictures the page offered are found again at the
  same address. Which ones were ticked is not kept until Fill in details is pressed: a reload
  before that shows the app's first guess again. From Fill in details on, the chosen pictures are
  kept as today.

**The pictures from the page**
- The page's pictures are offered, 20 at most, leaving out icons, tiny images and repeats of the
  same picture in another size. The product's own gallery always comes before anything else: the
  rest of the page's pictures only fill what room is left under 20.
- The product's own gallery is shown first and ticked. When the app cannot tell which pictures
  those are, nothing is ticked and the person picks.
- Every picture offered is already copied into the app (D685), so a chosen one stays when the
  shop changes its page.
- Ticking a 13th picture is refused with a line saying a product holds 12.
- Pictures chosen from a page behave like uploaded ones from then on: the first is the main
  picture, any can be removed.

**Fill in details: the sources**
- The sources are **the product's page and the pictures**. The brand KB is not read, and the
  "Reading the brand KB" line goes.
- **Where both say something, the page wins.**
- With no link, it reads the pictures alone, as today without the KB.
- It can be pressed once there is at least one picture, as today.
- It uses the page's words as Get pictures last read them, on a saved product too, however long
  ago. Get pictures is the only thing that reads the page again.
- A link counts only once Get pictures has read it. A link typed and not read is not used, and
  the screen says to press Get pictures. While a page is being read, Fill in details waits.
- Each answer shows where it came from: **Product page**, **Pictures**, **Suggested** or **You**.
- **A fact comes only from a source.** An answer taken from the page carries the page's own words
  behind it, and the app checks those words are really on the page. An answer that fails the
  check is dropped: the detail then takes what the pictures say, or shows Not found.
- An answer from the pictures is not checked this way, as today: there are no words to check
  against.

**Suggestions**
- Some details set a scene and promise nothing about the product: who is using it, when and
  where, what a short shot can show. When the sources give fewer than three values for one of
  these, the app adds suggestions that fit the product to bring it up to three, each marked
  Suggested. A detail that holds a single line gets one suggestion, and only when it is empty.
- Which details may be suggested is a setting on the category (see "The category" below). A
  detail without it is never suggested: it is found or it is Not found.
- A suggestion can be kept, changed or removed like any other value. Changed, it becomes the
  person's.
- Once the person has added, changed or removed anything in such a detail, it is theirs: a later
  Fill in details adds no more suggestions to it. What the sources newly say is still added, as
  today. A detail the person has not touched keeps its suggestions and is only topped up.
- A suggested shot never shows a result on the skin or body, only what a camera can honestly
  film: the pack, the texture, the product being used.

**What a reel may say about it**
- Every product, in every category, has a list called **What a reel may say about it**: each
  separate thing the page or the pack claims the product does or is, one short line each.
- Every line comes from a source. A line from the page is checked against the page's words like
  any other fact; a line from the pack is marked Pictures. Nothing here is suggested.
- The person can change, add and remove lines. A line they wrote is marked You.
- This list is what slice 3's ideas and scripts will be held to. Slice 3 builds that; this slice
  only fills and saves the list.

**Can't claim goes**
- Skin loses its "Can't claim" detail. No product shows it, and saved answers to it are no
  longer shown.

**The category**
- In Admin › Templates, each detail of a category gains one more tick: **Suggest when not
  found**. For Skin it is on for Who, Moment of use and Visible on camera, and off for the rest.

**The person's answers still win**
- Unchanged from Add product: Fill in details never changes an answer the person gave.

**The saved product**
- A saved product keeps its link. Opening it again shows the link, and Get pictures can be
  pressed again there.
- An answer saved earlier with the source Brand KB stays as it is, still labelled Brand KB, until
  Fill in details is pressed again, which replaces it.

**Getting in**
- Add product checks nothing about the brand KB, market research or any other step of the
  client's setup, for now (Cyril, 2026-12-22). It needs only a category that is switched on.
- From a template stays where it is, on the Scripts page. **The Scripts page opens without a
  brand KB, for now** (Cyril, 2026-12-22), so a client with no KB can reach it. Writing a new
  script still needs the brand KB: New script and Paste a script keep their own conditions and
  say why when refused.

**When things go wrong**
- **Not a web address:** the box says so before anything is sent.
- **The page can't be read** (the shop blocks it, it takes too long, it does not exist): one
  plain sentence, and the person uploads pictures instead. Anything already ticked or uploaded
  stays.
- **The page is read but has no usable pictures:** the screen says so. Its words are still used
  by Fill in details.
- **A picture from the page can't be copied in:** it is not offered. The others are.
- **The link is not a product's page** (a shop's front page, a list of products): the app does
  not judge this. The person sees many unticked pictures and thin details.

## 5. Goals, non-goals, anti-goals

**Goals**
- A product's details come only from that product.
- Pasting a link is the fastest way to add a product: pictures and words in one step.
- Every product has enough who, when and what-to-show for three different ideas.
- A reel's claims can be traced to the page or the pack.

**Non-goals**
- Reading more than the one page pasted. No following links, no searching the brand's site.
- Rules written for one shop.
- Using "What a reel may say" in ideas or scripts (slice 3).
- Any other use of the brand KB in this flow. Slice 3 decides for itself.
- Charging credits.

**Anti-goals**
- A suggestion shown as if it were found on the page or the pack.
- A claim in "What a reel may say" that no source supports.
- Another brand's facts on a product.
- A page's banner or a reviewer's photo ticked without the person choosing it. (The first guess
  may be wrong; it is shown, never hidden, and one click undoes it.)
- A wait with nothing moving.

## 6. Approaches considered

**How the page's pictures are offered**
- **The product's gallery first and ticked, then the rest, 20 in all — chosen (Cyril,
  2026-12-22).** A shop page often has 40 to 80 pictures and a product holds 12, so removing what isn't wanted
  would mean dozens of clicks. A wrong guess costs a few.
- **Everything, then remove what isn't needed** (Add product §8): simplest to build, slow to use.
- **Only the product's gallery:** needs work for each shop, and a wrong guess hides the right
  picture. Ruled out before (Add product §6).

**How the page is read**
- **One read that returns the page's words and its pictures together — chosen (my call).** The
  spike did this on one page. One wait, one cost.
- **The brand KB's website import for pictures, and a second read for words:** two costs, and
  that import follows links to other pages.
- **The app fetches the page by itself, with no outside service:** free, but many shops refuse a
  plain request or build the page in the browser, so it would fail on the pages that matter.

**Which details may be suggested**
- **A tick on the category's detail — chosen (my call).** The admin who sets up a category
  knows which details are facts. Nothing is suggested by accident.
- **The app decides from the detail's name and hint:** nothing to set up, but a fact such as
  Concern could be made up for a product whose page is thin.
- **Every detail ticked "changes between ideas":** no new tick, but Concern is ticked and is a
  fact, so it has the same fault.

**Where the facts come from**
- **The page and the pictures only — decided (Cyril, 2026-12-22).**
- **Keep the brand KB as a third source:** ruled out; see §1.

## 7. Decided, my calls, and open

**Decided with Cyril (2026-12-22)**
- This flow is disconnected from the brand KB.
- Sources are the page and the pictures; the page wins.
- The spike's depth comes into Add product: suggestions, the check against the page's words, and
  "What a reel may say about it".
- Can't claim is dropped.
- The page's pictures show gallery first and ticked.
- At most 20 pictures from a page are shown, the gallery always first.
- This flow checks nothing about the brand KB or any other step, for now.
- The Scripts page opens without a brand KB, for now.

**My calls (correct any)**
- "Suggest when not found" is a new tick in Admin › Templates. This adds to that page, which
  you asked me not to do without a spec: this is the spec, so say if you'd rather not.
- "What a reel may say about it" belongs to every product, not to a category's list of details.
- Suggestions top a detail up to three values, and one for a detail that holds a single line.
- A detail the person has touched gets no more suggestions.
- A page answer that fails the check falls back to the pictures' answer.
- Fill in details reuses the page's words from the last Get pictures and never reads the page.
- Ticks are not kept across a reload until Fill in details is pressed.
- Nothing in "What a reel may say" is ever suggested.
- Pictures are copied into the app while the page is read, not when ticked (D685).
- The link is kept on the saved product.
- Old Brand KB answers stay until the next Fill in details.
- New script and Paste a script keep their brand KB and market research conditions.
- A page that isn't a product's page is not detected.
- A new link keeps what was already ticked.

**Open (for Cyril)**
1. **Which pages is it tried on first?** The spike read one Purplle page. Name three to five real
   product pages (shops and brand sites your clients use) and they become the click-through.
   Some shops, Amazon among them, are known to refuse being read; better to learn which before
   the team does.
2. From the earlier list, still unanswered: the three "Questions for Cyril" under slice 1b in
   the handoff.

## 8. Left to the builder (the plan)

- How the link, the page's words, the picture choices, the suggestions and the claims are stored.
- The page is read with the outside service the app already uses for reading websites (Apify),
  through its existing runner, which sets a time limit and records the cost. Which reader on that
  service, and what it returns, is the plan's to confirm against the service's own documentation.
  It must return one page's words and its pictures' addresses in one run, and follow no links.
  (Checked on 2026-12-22 against one Purplle page: the read returns the words and the first
  gallery picture; the rest of the gallery is only in the page as a plain request gets it. The
  plan reads both.)
- When the gallery is larger than the room left under 12, how many are ticked.
- How the product's gallery is guessed.
- What counts as an icon, a tiny image or a repeat.
- The wording of each status line and each failure sentence, in the app's plain voice.
- How long a page read may take before it is given up.
- Keeping the server safe when it copies a picture from an address a web page supplied.
- Removing Can't claim from Skin and setting Skin's three suggestion ticks, as a migration for
  Cyril to apply.
