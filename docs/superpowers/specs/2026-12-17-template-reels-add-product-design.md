# Reels from a template, slice 2: Add product — design

*2026-12-17 · status: awaiting Cyril's approval · part of
[Script from a template](2026-12-09-template-reels-design.md) (§4), whose words and decisions
(D652–D667) hold here. This page adds what that spec left open for step 1.*

## 1. Why

A brand has no product list today. The brand kit holds loose product pictures, and every script
describes its product again from nothing. Reels from a template need the opposite: a product added
once, with its real pictures and its details, that every later reel of it picks up.

Slice 2 builds that and nothing after it. When it is done a team member can add a product to a
brand and find it again. Picking a concept (step 2) arrives with slice 3.

## 2. Who uses it

A team member making reels for a brand. The brand's own people never see it.

## 3. What the person does

```
Scripts page  →  From a template  →  Add a product

  Product pictures        [Choose an existing product]     Product details
  Product page link  (coming soon, can't be used)          Not filled in yet
  [pic] [pic] [pic]                                        Fills in from: 4 pictures ·
  [pic]  + Add pictures                                    the brand KB
                                                                          [Fill in details]

            ↓ Fill in details: each step shows as it happens

  Product pictures                                         Kojic Acid Night Cream
  [pic] [pic] [pic]                                        Skin › Night cream  [Change]
  [pic]  + Add pictures                                    Details
                                                             What it is      2% kojic…   Pictures
                                                             Where to buy    type it     Not found
                                                           For the reels · add as many as fit
                                                             Concern  [Pigmentation ×] [+ Add]
                                                                               [Add product]
```

1. **From a template** is a button on the brand's Scripts page, beside New script and Paste a
   script. It opens Add a product, the first of the five steps shown along the top.
2. **Pictures.** The person uploads the product's pictures: front, back label, open, texture, box.
   They can remove any. The pictures are always the brand's real product; nothing here generates one.
3. **Fill in details.** Pressed when the pictures are in. The app looks at the pictures and at
   the brand KB, works out the category and product type, names the product, and fills in every
   detail that category asks for.
4. **Check.** Every detail shows where it came from: Pictures or Brand KB. A detail the
   app could not find says Not found and waits to be typed. The person edits any answer, and adds
   or removes values in the "For the reels" rows.
5. **Add product.** Pressed once. The product is saved to the brand's products.

**Choosing an existing product.** Choose an existing product lists the brand's products, with a
picture, name and category each. Picking one opens it on the same screen, filled in and editable,
with Save changes where Add product was.

## 4. What it must do

**Pictures**
- At least one picture before Fill in details can be pressed. The screen suggests adding the box
  and back label, because that is where ingredients and claims are.
- Adding or removing pictures after the details are filled in changes nothing by itself. The
  person can press Fill in details again.

**The product page link**
- Shown where board 1b has it, switched off, marked as coming soon. It does nothing in this slice.
  See §8.

**Fill in details**
- It runs in the background and the screen says what it is doing at each step (looking at the
  pictures, reading the brand KB, working out the category, filling in the details).
  Closing the tab and opening the page again finds the same reading, finished or not.
- It fills in only the details of the category it chose, as that category is set up in
  Admin › Templates at that moment.
- A fixed detail gets one answer. A "for the reels" detail gets every value the sources support,
  each one a short phrase.
- It never invents. What the sources don't say is left as Not found.
- Only categories that are switched on can be chosen, and the product type is always one from
  the category's own list: the app picks the nearest.
- **The sources are the pictures and the brand KB.** The pictures carry the product's facts
  (what it is, ingredients, how it is used, the claims on the pack); the brand KB carries the
  brand's (what it can't claim, who it is for). The app does not search the brand's website for
  the product (Cyril, 2026-12-17). What isn't on the pack, such as where to buy it, shows as Not
  found until the product page link exists (§8).

**Changing what the app chose (Cyril, 2026-12-17)**
- **The product type can be changed**, before and after saving, from the category's own list.
  It reads nothing again and changes no detail. It only changes which concepts suit the product
  in step 2.
- **The category cannot be changed**, before or after saving. Every detail and every "for the
  reels" row belongs to the category, so a different category is a different product to fill in,
  not an edit.
- Its cost is recorded against the brand, like the app's other readings. It takes no credits and
  is never refused for lack of them (D560; Cyril, 2026-12-17). See §8 for charging later.

**The person's answers win**
- An answer the person typed or changed is marked as theirs and shows "You" as its source.
- The product also keeps what the app first found for that detail.
- Pressing Fill in details again never changes an answer marked as the person's. It refreshes the
  rest, and adds values to "for the reels" rows without removing ones the person added or bringing
  back ones they removed.
- A name or product type the person changed counts as theirs in the same way.
- On a saved product, what Fill in details brings back is not saved until Save changes.

**Before the product is saved**
- The pictures and the reading are kept: opening the page again at the same address shows them.
- What the person typed on top of the reading is not kept until Add product. Leaving the page
  with unsaved answers warns first.
- A person can have several unsaved readings; each is its own address. Nothing lists them, and
  one nobody saves is simply never seen again.

**Saving**
- Nothing is saved as a product until Add product. A reading nobody saves leaves no product behind.
- A product needs a name, a category, a product type and at least one picture. Details may be
  left empty; an empty one stays marked Not found.
- Two products of one brand cannot share a name.
- After Add product the person stays on the product, now saved, with a line saying it was added
  to the brand's products. (When slice 3 exists, this is where step 2 begins.)

**Editing later**
- A saved product can have its name, pictures, product type, details and values changed.
- Its product type can be changed. Its category cannot.
- A change affects reels made after it, not ones already written.
- If the category gains a detail after the product was saved, that detail shows as Not found on
  the product. If the category loses one, the product no longer shows it.

**When things go wrong**
- **The category can't be worked out, or isn't one that is switched on:** the screen says this
  kind of product isn't supported yet and names the categories that are. Nothing can be saved.
- **The reading fails:** the screen says so, keeps the pictures, and offers Try again. The person
  is not asked to fill a product in by hand from nothing, because without a category there are no
  details to show.
- **A picture fails to upload:** that picture says so and can be tried again; the others stay.
- **No category is switched on at all:** From a template says reels from a template aren't set up
  yet, instead of opening the steps.

**Who can use it**
- Anyone who can make scripts for the brand. From a template follows New script: where New
  script is unavailable (the brand KB isn't ready, or market research is waiting for approval),
  From a template is too.

## 5. Goals, non-goals, anti-goals

**Goals**
- A product is added once and never described again.
- Adding one is checking the app's answers, not writing them.
- Every answer shows where it came from, so a wrong one is easy to spot.

**Non-goals (this slice)**
- Pictures or text from a product page link (§8).
- A Products page or tab of its own.
- Deleting a product.
- Using a saved product in the script copilot, the canvas or the brand kit. Those keep their own
  products as they are today (D446).
- Steps 2 to 5.

**Anti-goals**
- A detail the app made up, shown as if it came from a source.
- Fill in details overwriting something a person typed.
- A generated product picture.
- A wait with nothing moving (D514).
- Builder's words on the team's screens: card, scaffold, fixed, variable.

## 6. Approaches considered

**How the pictures arrive**
- **Uploaded by the person — chosen (Cyril, 2026-12-17).** Simple, and the pictures are certain
  to be the real product.
- **Pulled from a product page link, with everything fetched shown for the person to prune** —
  discussed the same day and put off: it grew complicated. Kept as a placeholder on screen and as
  a to-do (§8).
- **Pulled from a link, keeping only the product's own gallery** — needs work per site. Ruled out
  earlier (parent spec §12).

**How Fill in details runs**
- **In the background, with the page following it — chosen (Cyril).** The way slice 1 reads a
  concept's video. A reading that was paid for survives a closed tab.
- **Inside one request the page waits on** — less to build, but closing the tab loses the reading.

**Where a brand's products are found again**
- **Inside Add a product, through Choose an existing product — my call, not yet confirmed.** No
  new screen, and the boards already draw it.
- **A Products tab on the Scripts page** — easier to find, but nobody has drawn it, and the brand
  kit already has a section called Products.

## 7. Decided, my calls, and open

**Decided with Cyril (2026-12-17)**
- The person can change the product type the app chose, but never the category.
- No fresh search of the brand's website for the product. Sources are the pictures and the brand KB.
- Fill in details takes no credits for now. Charging every LLM call is a larger plan (§8).
- Slice 2 is upload only. The link is a placeholder.
- Fill in details runs in the background.
- A changed answer keeps what the app first found, and Fill in details never overwrites a
  person's answer (this closes the open question in the parent spec §12).

**My calls (correct any)**
- Products are found again only through Choose an existing product.
- After Add product the person stays on the saved product.
- At least one picture; no upper limit stated here beyond what the builder finds sensible.
- The product type is always one from the category's list.
- Unsaved typing is lost on leaving, after a warning; the pictures and the reading are kept.
- A person's change to the name or product type is never overwritten by a new reading.
- A failed reading offers Try again, not a blank form.
- No delete in this slice.
- The product gets its name from the reading; the person can change it.
- From a template is hidden behind the same conditions as New script.

**Open**
- Nothing that blocks the plan.
- For the day a second category is switched on: what a person does when the app picks the wrong
  category. With only Skin it cannot happen; a product that isn't skin care is "not supported yet".

## 8. To do, not in this slice

### Pictures from a product page link

Shaped with Cyril on 2026-12-17, then put off:

- The person pastes the product's page and presses Get pictures.
- The app shows **every picture the page has**, leaving out only icons, tiny images and exact
  repeats. It does not try to tell the product's gallery from reviewers' photos or banners.
- The person removes what isn't needed, then presses Fill in details as usual.
- The page's text becomes one more source for the details, marked "Product page".
- A site that can't be read says so, and the person uploads instead.

Still to settle when it is picked up: which sites it is tried on first, and how many pictures a
page may bring in.

### Charging credits for every LLM call

Cyril, 2026-12-17: every LLM interaction should be charged. Today none is: scripts, copilots, KB
building, image analysis and now Fill in details record their cost and take no credits (D560).
Changing that is a pricing change for every agency and touches every one of those features, so
it is a plan of its own, not part of Add product. When it is done, Fill in details is charged
with the rest. To settle then: the price of a call that costs well under a cent, and what a
person sees when a copilot or a reading is refused for lack of credits.

## 9. Left to the builder (the plan)

- How products, their pictures, their answers and each answer's source are stored.
- Which model looks at the pictures.
- How the screen is laid out, reusing the app's existing upload, status-line and source-label
  pieces. Boards 1a, 1b and 1c on the step-by-step canvas are the reference.
- How many pictures a product may have and how large each may be.
