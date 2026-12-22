# Reels from a template: Make it — design

*2026-12-22 · status: written for Cyril's approval · slice 4 of
[Script from a template](2026-12-09-template-reels-design.md) (its §8, as changed by what is
decided here). It builds on slice 3,
[concept, ideas, rough boards](2026-12-22-template-reels-ideas-boards-design.md). Everything in
those two that this page does not mention still holds.*

## 1. Why

A team member can go from a product to up to three rough boards today, and then the flow stops:
a board is a script and a sketch per shot, and nothing makes the reel from it.

When this is done, a team member presses Make it under a board and gets that reel's clip, about
20 seconds, and can make it again after changing the board. Every clip made is kept.

Sending a clip to the client is not part of this piece. Cyril, 2026-12-22: "forget the review for
now, that will be built later." 

## 2. Who uses it

A team member making reels for a client. The client's own people never see it.

## 3. What the person does

Screens: the Design canvas https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX, board
[3a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-87905d457ee6) (the Make it row) and
board [4a](https://claude.ai/artifact/PQ99yagfc2yvXFiLa3uWnX#artboard-59ef20438841) (the clips).
Both are older than this page in places; §8 lists what is redrawn.

```
3  Rough boards   under every board, one Make it row:
                  the avatar · the video model · Make it, with its cost on the button
4  Make it        each reel's clip: being made, then made
                  a made reel: Make it again
   The Reels list a reel being made is In progress; a made reel is Done
```

**The Make it row** sits under every board, open or closed, laid out like a shot row.

- **The video model.** Three to pick from, for each reel on its own: Seedance 2.5, HappyWan,
  HappyWan Prime. Each makes the whole clip in one go.
- **The shape**: upright (9:16) unless the person picks wide (16:9).
- **The product's pictures that are sent**, with Seedance 2.5 only: the row shows the product's
  pictures, all ticked, under the line about a real person's photo. The person unticks the ones
  that show a person.
- **The avatar**, in the place a shot's sketch has, when the concept has a person on screen:
  - With **Seedance 2.5** the row shows Create avatar and one line: "Seedance can't use a real
    person's photo." Create avatar makes one with Seedream, described from the reel's "Who".
  - With **HappyWan** or **HappyWan Prime** the row shows the product's pictures straight away, to
    pick one from, and Upload beside them.
  - With every model the row also offers the brand's existing avatars. With Seedance, only the
    ones made with Seedream.
  - Nothing is set for the person. They pick, and Make it is off until an avatar is set.
- **Make it** is one press, with the clip's cost on the button. No confirm step.

**The board says what the sketches are for**: they are there to see the shots, and the clip is not
made from them.

**After Make it is pressed**, the board's buttons (Hide shot details, Redraw board, the trash) give
way to one small button, "Making the clip", which goes to step 4. The board can't be changed or
removed while its clip is being made.

**Step 4, Make it:**

```
4 · Make it
Reel 1 · Night routine · After a late shift, one step and done
┌──────────┐  Making the clip · Seedance 2.5          (while it runs)
│          │
│   clip   │  ‹ Version 2 of 2 ›                     (once made)
│          │  [Make it again]
└──────────┘
Spent so far · ✦ N credits
```

- While a clip is being made the reel shows one line saying so. The person can leave; the reel is
  under In progress in the Reels list.
- A made clip plays there. The arrows step through every version the reel has.
- **Make it again** opens the reel's board. The person redraws a shot or the board, or changes
  words, picks the model and avatar again if they want, and presses Make it.

## 4. What it must do

### The video models (D695)

- Seedance 2.5, HappyWan and HappyWan Prime, and no others for now. Each makes about 20 s in one
  generation, so no clip is ever joined from parts and none is charged twice.
- Models that stop at 15 s (Gemini Omni 1.2, Kling 3.0, Kling 3.0 Omni) are left out. Kling 4.0
  can make 20 s and is left out for now.
- The list is the same for every reel. The row opens on Seedance 2.5 *(my call, from the mock)*.

### What the clip is made from (D696)

- **The shots' words**, every shot with its own start and end second.
- **The product's pictures**, as reference pictures, so the product in the clip is the real one.
  With HappyWan and HappyWan Prime, all of them. With Seedance 2.5, the ones left ticked in the
  row, because Seedance refuses a picture of a real person and the app does not check which
  pictures show one. At least one stays ticked. A clip Seedance refuses for this reason says so
  in plain words, so the person knows to untick a picture and try again.
- **The avatar**, the same way, when there is one.
- **Never the sketches.** They are only for a person to see the shots. So redrawing a shot changes
  the clip only through the words.
- **Each model gets the script in its own form**: how a shot is timed and how a picture is named
  differ by model, as the spike found (its findings, section 5). The script and the board do not
  change with the model.
- The model is asked only for natural sound and the spoken lines. Never for music, and never for
  text on screen.
- The clip's length is the shots' seconds added up.
- **The clip's shape** is chosen in the Make it row, for each reel on its own: upright (9:16),
  which is what the row opens on, or wide (16:9) (Cyril, 2026-12-22). The sketches stay upright
  whichever is chosen; they are only for seeing the shots.
- A shot's seconds can be changed on the board, so a board can add up to more than a model can
  make (Seedance 2.5: 30 s; HappyWan and HappyWan Prime: 45 s) or to fewer than it needs. Make it
  is then off for that model and says why *(my call)*.
- A concept whose sound is music has no spoken lines, and the model is never asked for music, so
  its clip has natural sound only *(my call, following D698)*.
- What was sent for each clip (the words, the model, the pictures, the avatar) is kept with the
  clip, so clips can be compared later.

### The avatar (D697)

- **Create avatar** makes one of the brand's avatars, with Seedream, from the reel's "Who". It is
  charged, with its cost on the button, and it shows on the cost line. It is kept in the brand's
  avatars and can be used again anywhere avatars are used.
- One press makes one picture of the person, and that picture is the avatar: there is no choosing
  between several, no second sheet of angles and no voice. It is named after the reel's "Who".
  Elsewhere in the app it is an avatar with a face only, which a person can finish there. If
  making it fails, nothing is charged, the row says so, and Create avatar is still there *(my
  call)*.
- **A product picture or an uploaded photo** is used for that reel as it is. It is not added to
  the brand's avatars. No consent tick is asked for in this flow.
- **One avatar per reel.** An avatar created or chosen on one reel of a page is offered on the
  page's other reels, so three reels with the same Who need one avatar *(my call)*.
- **Changing the model** keeps the avatar when the new model can use it, and clears it only when
  it can't (a photo, on switching to Seedance) *(my call; the mock clears it every time)*.
- **Changing an avatar that is set**: the row's other choices stay in view, and picking one
  replaces it *(my call; the mock shows nothing once an avatar is set)*.
- **A concept with nobody on screen**, or with hands only, has no avatar part in its row *(my
  call)*.

### Making the clip (D699)

- It is paid work and runs in the background, each reel on its own. Up to three clips of a page
  can be made at the same time.
- Make it is refused, with nothing started and nothing charged, when the credits don't cover the
  clip. A member without Generate has Make it off, with the reason, as for redraws.
- There is no Stop. The provider charges when a clip is started, so stopping would save nothing.
- **A clip either is made whole or fails whole.** A clip that fails costs nothing: its whole cost
  is returned. The reel shows under Needs you with what went wrong and Try again, which starts it
  again with the same model and avatar.
- A clip that never finishes is treated as failed after the app's usual wait for a video, and its
  cost is returned.
- A clip is never paid for twice: a second press, a second tab or a late background run must not
  start a second clip for the same press.

### "Finished" (D698)

- For this first version a finished clip is exactly what the video model returns: the shots,
  natural sound and the spoken lines.
- No captions, no on-screen text, no music, no logo. Adding them is a later piece of its own.

### Clip versions and Make it again (D667, D699)

- Every clip made is kept as a version of its reel. None is replaced.
- Make it again charges a whole clip again; redraws on the board cost what they cost today.
- The earlier clip stays the latest until the new one is made. If the new one fails, the earlier
  one is still the latest.
- Boards are not versioned.

### Client review: later, not in this piece

- A made reel has no Send for client review yet. Until it is built, a clip is watched in the app.
- Decided for when it is built: one link per reel (D700).
- Not decided: whether a reel's link always shows the latest clip (D667 says so) or each version
  has its own link, as on the canvas (D496, where a link that always shows the latest was
  rejected). The two can't both hold on one shared review page. It is settled when review is
  designed.

### The cost, all along the way (D693)

- The cost line gains the avatar and the clip. Make it shows the clip's cost on the button, for
  the model chosen and the reel's length, and changes when the model changes.
- A reel's "credits so far" counts its sketches, an avatar created for it and every clip made.

### The Reels list

- A reel whose clip is being made is under In progress.
- A reel with at least one made clip is under Done. Its row opens step 4 and offers Make it
  again.
- A reel whose latest try at a clip failed is under Needs you, with Try again.
- A made reel whose new clip is being made is under In progress until it lands *(my call)*.

## 5. Goals, non-goals, anti-goals

**Goals**
- From a rough board to a clip, with one press and a cost seen before it.
- The person always chooses the model, and always sees what the avatar rule is for it.
- Every clip kept, with what it was made from.
- One place where video is charged and refunded, shared with the canvas.

**Non-goals**
- Captions, on-screen text, music, a logo.
- Joining clips, and models that need two generations.
- A canvas for a template reel, or a Review step inside the app (D665).
- Choosing the avatar's voice.
- Send for client review, and anything the client sees. Built later.
- A side-by-side test of the three models' quality. The app makes that possible; it is not part
  of building this.

**Anti-goals**
- A clip paid for twice, or a failed clip that is not refunded.
- A canvas video that behaves differently after this is built.
- A second avatar kind, or a second way of charging video.

## 6. Approaches considered

Paid video and clip versions belong to a canvas node today. A finished video with no node is
thrown away and refunded.

1. **A reel owns its clips directly (chosen, D701).** The paid video path learns one more owner,
   the reel, as sketches already have. A reel keeps its own list of clip versions. It touches
   shared video code, so canvas videos are protected with tests before anything changes.
2. **A hidden canvas and video node behind every reel.** Nothing shared changes, but it
   contradicts "no canvas in this flow" (D665), and hidden canvases would show up in lists and
   counts.
3. **A separate path for reels**: its own background task and completion. Charging and refunds
   would exist twice and drift apart.

Cyril left the how to the builder; the first is the builder's pick.

## 7. Decided, my calls, and open

**Decided by Cyril (2026-12-22)**
- The three models: Seedance 2.5, HappyWan, HappyWan Prime (D695).
- The sketches are only for seeing the shots, and the board says so; each model gets its own form
  of the script (D696).
- No consent tick. A reel offers the brand's existing avatars. Seedance uses the create flow, the
  other two show the product's pictures first, as on the mock. The app does not try to find which
  picture shows a person (D697).
- The first version's clip is what the model returns (D698).
- One review link per reel (D700), and review itself is built later, not in this piece.
- With Seedance, the person chooses which of the product's pictures are sent.
- The clip is upright (9:16) by default and can be wide (16:9).
- Already decided before this page: D665, D666, D667, D689, D690, D691, D693, and one Make it row
  with no confirm step.

**Shown to Cyril and not corrected** (played back on 2026-12-22 with "is anything wrong or missing")
- No Stop. A failed clip is refunded whole, with Try again. Make it again charges a whole clip.
  The earlier clip stays the client's until the new one is made (D699).
- The board can't be changed or removed while its clip is being made.
- A concept with nobody on screen, or hands only, has no avatar part.
- One avatar per reel, offered on the page's other reels. Changing the model keeps a usable avatar.
- The row opens on Seedance 2.5.

**My calls, never shown**
- Picking another choice in the row replaces an avatar that is set.
- The clip is as long as its shots add up to.
- A wide clip's sketches stay upright.
- No voice is chosen: the model voices the spoken lines itself.
- A made reel being made again is under In progress.
- Make it is off when the board's seconds don't fit the chosen model.
- Create avatar makes one picture, with no choosing, no sheet and no voice.
- A music concept's clip has natural sound only.
- What was sent for each clip is kept with it.

**Open, for Cyril**
0. **The review link**, when it is built: always the latest clip, or a link per version as on the
   canvas (see §4).
1. **The mock's "Making the clip" page lists a page's three reels side by side.** A made reel
   opened from the Reels list: does it open that page with its sibling reels, or the one reel
   alone? This page assumes the page with its siblings, as rough boards do.
2. **Whose voice.** A brand avatar can carry a voice, and Seedance can be given one. This page
   leaves the voice to the model. Is that right for the first version?
3. **HappyWan's own guide warns** that lips matching exact words is unreliable and that many cuts
   in one clip are risky. Our reels are six shots with spoken lines. Nothing here guards against
   it; the first real clips on staging will show it.

## 8. Left to the builder (the plan)

- How a reel's clip, its state and its versions are stored. A clip needs its own state; the
  board's state is not overloaded.
- **Use the canvas's generation and version framework wherever it can take a reel** (Cyril asked
  for this on 2026-12-22). A clip's charge is a generation owned by the reel, as a sketch's is.
  Its versions show in the app's one version list. For storing them, first try giving the
  canvas's versions a second kind of owner, the reel, each version belonging to exactly one node
  or one reel; that table is tied to the canvas in three places (a saved version marks its canvas
  as changed, its organisation is found through the canvas, approvals read it), and each must
  be shown to leave reel versions alone. If that can't be done safely, a reel keeps its versions
  in a list of its own with the same fields.
- How the paid video path and the stuck-video sweep take a reel, with tests that hold canvas
  videos as they are first.
- The wording each model needs, from the spike's findings. Never copy from `spikes/`.
- Checking that both shapes are offered by all three models (the app's list of models names
  them for Seedance only). The resolution, and which of a product's pictures are sent when there are many.
- **Testing.** Video never completes on localhost, so the click-through happens on staging. That
  needs slice 3 and this slice pushed and merged into staging, which Cyril decides.
- The boards to redraw on the canvas: on 3a the model list, the brand's avatars in the row, the
  line about the sketches, the pictures to tick with Seedance, and the avatar kept on a model
  change; 4a as in §3 (four steps, no joins, no "generations", no Stop, no Send for client
  review).
- The decisions D695–D701 go into the ADR log when this page is approved.
