# Reels from a template: concept, ideas, rough boards and the Reels list — design

*2026-12-22 · status: approved by Cyril, 2026-12-22 ("yes to all, write the plan"; decisions D696–D702) · slice 3 of
[Script from a template](2026-12-09-template-reels-design.md) (its §3, §5 and §7, as changed by
D696–D700). Everything there that this page does not mention still holds.*

## 1. Why

A team member can add a product today, and then the flow stops: Add product saves the product and
stays on its page. The categories, the concepts read from videos and the product's details are all
there, and nothing uses them yet.

When this is done, a team member goes from a saved product to up to three rough storyboards, each
its own reel, in a few minutes, and finds every reel again in one list. Making the clip itself is
the next slice.

## 2. Who uses it

A team member making reels for a client. The client's own people never see it.

## 3. What the person does

Screens: the Design canvas "Reels from a template, step by step",
https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, rows "Make a reel 2" and "3" and "Reels in
progress".

```
1  Product        (built) Add product, or choosing a product the brand already has, now
                  ends by going on to step 2
2  Concept        the concepts that suit this product, as example clips; pick one
   Ideas          type a story if there is one, press Write ideas; tick up to 3; press Next
3  Rough boards   one board per ticked idea: a sketch for each shot with its full details
                  change the words, redraw a shot or the board, or remove the reel
   The Reels list every reel, in a brand and across brands; open one to carry on
```

**Step 2, concept and ideas** (board [2a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-55eb03000df9)).
- The page shows the switched-on concepts of the product's category that suit its product type.
  Each plays its example clip. The clip can show another product, and the page says it is an example.
- The person picks one concept. No ideas show yet.
- There is a box for a story: a line about a real person or moment, several lines allowed, one
  story per line. It can be left empty.
- **Write ideas** writes up to five ideas. Pressing it again writes a different set.
- Each idea shows its title, its angle (who, concern, moment of use), its place, and the story it
  came from if any. It can be opened to see every shot in full.
- The person ticks up to three and presses **Next: rough boards**. The button shows what the
  boards will cost.

**Step 3, rough boards** (board [3a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-87905d457ee6)).
- Each ticked idea is one reel with one board. Boards are drawn in the background; the person can
  watch them arrive or leave the page.
- A board shows every shot: its sketch, and beside it the seconds, what happens, framing,
  movement, product in frame, how it begins, camera, light, sound, the spoken line and who
  says it.
- Any of that text is changed by clicking it. Text that came from the concept is shown in grey;
  changing it changes this reel only.
- **Redraw** on a shot draws that sketch again from its current words. **Redraw board** draws them
  all. Each shows its cost.
- The trash icon removes the reel.
- The shot details can be hidden, leaving the row of sketches.
- The Make it row on the mockup (video model, avatar, Make it) is not part of this slice.

**The Reels list** (boards [Wa](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-8faebf98a864)
and [Wb](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-8054d2a4e59c)).
- Inside a brand it is a Reels tab beside Scripts; on the home page it is a Reels tab beside
  Recent, covering every brand the person can open, with the brand named on each row.
- Reels are grouped by who they wait for: Needs you, The app is working, Done.
- Mine / Everyone chooses whose reels show.
- Opening a reel opens its board.

## 4. What it must do

### Concepts shown

1. Only concepts that are switched on, in a switched-on category, and that suit the product's
   type are shown.
2. When none suits the product, the page says so and offers nothing to press (D697).
3. A product whose category is switched off can't start a reel; the page says the category isn't
   available yet.

### Ideas

4. Ideas are written when the person presses Write ideas, and are not kept anywhere until one is
   ticked and Next is pressed. Leaving the page loses them.
5. Each idea keeps the concept's shot sheet (the beats, how each shot begins, camera, light) and
   fills in, for every shot, what happens, the framing, the movement and where the product is.
6. Each idea takes one answer from each detail the category marks as changing between ideas. No
   two ideas in a set share the same angle.
7. Each idea names one place, as a line of text, fitting its moment of use.
8. A typed story gets an idea built around it, on the same concept, and that idea shows the story.
9. An idea uses only the product's saved details. It invents nothing about the product.
10. An idea uses every saved answer the same way, whatever its source, including the
    ones marked Suggested.
11. Writing ideas reads the concept, the product's details, its "may say" lines and
    the category's rules. It does not read the brand KB (as Add product does not, D681).
12. An idea that breaks one of the category's rules is shown with the rule it breaks
    as a warning. It can still be ticked and made (D717, 2026-12-26).
13. If writing fails, the page says so and Write ideas can be pressed again. Ideas
    already on the page stay.
14. Writing ideas is one request the person waits on. A line says what the app is doing from the
    moment the button is pressed.
15. At most three ideas can be ticked. A fourth can't be ticked until one is unticked.

### Reels

16. A reel starts to exist when Next is pressed: one reel per ticked idea, saved
    with its idea, its product, its concept and who started it.
17. A reel stays until someone removes it with the trash icon. Nothing removes it by itself
    (Cyril, 2026-12-22). The trash icon is disabled while the reel is being written or drawn,
    a redraw included (Cyril, 2026-12-22). A reel whose drawing has stopped by mistake reads
    as needing a fix, so it can always be removed in the end.
18. A reel belongs to one client. Anyone who can open the client can open its reels. Starting
    boards and redrawing need the Generate permission, as drawing a storyboard does today.
    Removing a reel needs the permission that deleting a script needs.
19. Changing the product or the concept afterwards does not change a reel already started.

### Rough boards

20. For each reel the app writes the script from the idea: about 20 s, and for each shot its
    seconds, its sound, the spoken line and who says it.
21. It then draws one sketch per shot in the house sketch style, with the product's pictures as
    references. The person and the place are drawn from the words in each shot (D696).
22. **Drawing is charged (D700).** A board's sketches, Redraw on a shot and Redraw board all cost
    credits. The model that draws them is fixed by the app; the person does not choose it. The
    only model the person chooses is the video model, at Make it (D699).
23. Because drawing is charged, every button that starts it shows its cost first:
    Next: rough boards, Redraw, Redraw board, and Try again.
24. Drawing runs in the background, each reel on its own. One board failing or waiting never
    holds up another. Sketches appear on the board as each is finished.
25. It respects the credit cap as Generate all does: at the cap nothing new starts and what is
    running finishes.
26. A change to a shot's text is saved when the person leaves the field. It does not redraw the
    sketch; the person presses Redraw for that.
27. Text that came from the concept can be changed on the board, and changes for that reel only
    (D673).
28. A board that failed to draw, in whole or in part, says what went wrong and offers Try again
    for what is missing only.
29. Boards are not versioned: a redraw replaces the sketch (D667).

### The cost, all along the way (D702)

30. Every step of the flow shows a cost line in the same place: what these reels have cost so
    far, and what the next press will cost. It is there from step 2 on.
31. It updates as the person goes: when ideas are ticked or unticked (the boards for 1, 2 or 3
    reels), when boards are drawn, and after each redraw.
32. Each reel also shows what it has cost so far, on its board and on its row in the Reels list.
33. The numbers are credits, written as the rest of the app writes them. What was spent is what
    was really charged, after any refund for a failure.
34. *(my call)* Writing ideas and writing the script are not charged to the person, so they add
    nothing to the line. Step 1 (the product) shows no cost line: nothing there is charged.

### The Reels list

35. A reel's states in this slice:

    | Group | State | When |
    |---|---|---|
    | The app is working | Drawing the board | from Next until every sketch is drawn |
    | Needs you | Check the board | the board is drawn |
    | Needs you | Needs a fix | writing the script or drawing failed, or credits ran out |

    "Making the clip" and "Clip made" come with slice 4.
36. The list is one component in both places. It loads once for the screen, however many reels
    there are.
37. A reel that is being drawn updates in the list and on its board without a reload.
38. From a template does not wait for market research approval, as built (D681). The parent
    spec's §3 says it waits; that line is out of date.
39. Mine / Everyone starts on Mine on the home page and on Everyone inside a brand (parent §12).

## 5. Goals, non-goals, anti-goals

**Goals**
- From a saved product to three rough boards without typing anything.
- Every reel is found again from the Reels list; nothing is kept only in the browser.
- The person sees the cost before anything is spent.

**Non-goals (this slice)**
- Make it: the video model, the avatar, the clip, Send for client review, Make it again (slice 4).
- An assets step (D696). Adding a concept from the reel page (D697).
- Saving ideas that were not ticked, or a history of idea sets.
- Versions of a board.
- A chat copilot anywhere in this flow.

**Anti-goals**
- A reel that says something about the product that its saved details do not.
- A board drawn, or redrawn, without the person having seen the cost.
- One reel's failure stopping the others.
- A second look for something the app already shows (the storyboard sketch, a status line, a
  list row).

## 6. Approaches considered

**How ideas are made.**
- *Written on request, by one call, and kept only when ticked* (chosen; the spike did this).
  Fast, costs nothing to throw away, and the person can ask again.
- Written ahead for every product and concept, and stored. Rejected: most would never be read,
  and they would go stale when the product's details change.
- Written in the background like a board. Rejected: it is a short wait the person stays for, so
  it is shown as it happens.

**Where a reel's script and board live.**
- *A reel is its own thing, with its script and board inside it* (chosen). A template reel never
  goes to the canvas (D665) and its script is never opened in the script copilot.
- As an ordinary script plus the existing Visualise storyboard. Rejected: a template reel has
  shot details a script does not, three reels are drawn at once, and it would appear in the
  Scripts list as something it is not. The sketch style and the way a panel is drawn are reused;
  the storage is not.

**When boards are drawn.**
- *All ticked ideas at once, on Next, with the cost on the button* (chosen; Cyril's flow).
- One at a time, each on its own button. Rejected: three presses and three waits for what the
  person already chose.

## 7. Decided, proposed, my calls, and open

**Decided by Cyril**
- Four steps, no assets step (D696). No Add a concept on the reel page (D697).
- Sketches stay, and the board has no extra actions: no confirm step; a trash icon removes a reel.
- A reel that is not made stays in the list until removed.
- Everything is charged, the sketches included. The drawing model is fixed; only the video model
  is chosen on screen, and only for the final clip (D700).
- Controls on every screen are the app's own (the mockups copy their sizes and variants).

**Confirmed by Cyril on 2026-12-22** ("yes to all")
- Slice 3 stops at the rough board; the Make it row is slice 4.
- A reel starts to exist when Next is pressed.
- Ideas use Suggested answers as they are. Ideas do not read the brand KB.
- No ideas until Write ideas; a rule-breaking idea says so and can still be ticked (D717); a failure offers Write ideas
  again.
- Every button that draws shows its cost first.
- The cost is shown all along the journey and updates at each step (Cyril, 2026-12-22, D702).
- Next and Redraw need Generate; the trash icon needs what deleting a script needs.
- The reels started together open as one page with up to three boards. Opening one from the
  Reels list opens that page at that reel.
- Write ideas pressed again keeps ticked ideas and replaces the rest. Changing the concept clears
  everything.
- A concept with music only, or nobody on screen, has no spoken line and no "who says it" on its
  shots; the sound row carries the music.
- Not enough credits at Next: Next is refused and says how many boards the credits cover.
  Nothing is half-started.

**My calls, smaller** (shown to Cyril on 2026-12-22)
- Up to five stories, one per line; each gets an idea, and the rest of the five come from angles.
- Who says a line is shown on the board and can be changed like the rest.
- A redraw puts the reel back under "Drawing the board" until it finishes. Words can be changed
  while a board is drawing; a shot that is being drawn can't be redrawn until it is done.
- A removed reel is hidden, not erased, so the record of what its sketches cost is kept. It
  can't be brought back in this slice.
- A reel uses the pictures its product had when Next was pressed.
- The step pills on the built pages still show five steps with Assets; they become four.
- Editing a shot's words does not redraw it. Leaving the ideas page loses unticked ideas. Try
  again redraws only what is missing.

**My calls on questions Cyril was asked and gave no pick for** (the plan builds these; each is
the choice that invents least, and each is one place to change)
- **A concept whose shots don't fit about 20 s.** Every concept is offered. An idea keeps every
  shot of the concept, in order; the script gives the shots seconds that add up to about 20.
  Nothing is dropped or merged.
- **What the script may say.** A spoken line claims only what the product's "may say" lines say.
  A product with none gets a reel that claims nothing: its lines describe the use and the moment.
- **The script does not read the brand's voice**, for the same reason ideas do not.
- **A product with few answers.** Fewer ideas are written, and the page says which detail has too
  few answers, with a link to the product.
- **Going back from the boards for other ideas.** The reels already started stay. New ticks add
  reels to the same page, up to three on it.

## 8. Left to the builder (the plan)

Tables and columns, routes, the background tasks, which model writes ideas and scripts, which
model draws, the prompts, how the cost of a board is worked out, how the list and the board stay
live, and how much of the Visualise drawing code is shared.
