# A concept's shots say what happens, and a reel follows it

**Status:** approved by Cyril, 2 January 2027. Decision number: the next free one in the log when this is built.
**Size:** a small change: how a concept's video is read, one more line on each shot, and what the
ideas writer is told to do with it.

## The problem

Cyril, 2 January 2027, on the concept "Morning Routine Glow" (made from a sunscreen pin) and a reel
made from it: "the new reel did not follow it closely enough", and "each shot [should have] a lot
more story and narrative details".

## What the test showed

The pin is 9.4 seconds and 13 shots, so a shot lasts about 0.6 seconds. Its video, the concept
saved from it and the finished reel were compared shot by shot.

The reel followed the concept's shot sheet almost line for line. Where the reel differs from the
pin, the difference was already in the sheet:

- **The sheet described the wrong shots.** From the second shot on, most lines describe a different
  shot from the one at that time. The shot of the tube alone in a hand is missing. "Forehead" is
  written twice, and the shot of both hands on the jaw is missing. Five closing shots all say the
  product is in the hand; in the pin they are a cheek tap, a glance aside and a skin close-up with
  no product.
- **The ending was cut.** The app measured 13 shots, the model wrote 13, and the concept kept 12.
  The one dropped is the last: a wink and a blown kiss.
- **No line says what happens.** A shot has its job, how it begins, camera, light, framing, movement
  and product. The one line that says what is seen, "In the sample", is never given to the ideas
  writer. So the writer makes up what happens in each shot from its own story.

The cause of the first point: the video model is shown one picture of the video each second unless
it is asked for more, and the app never asks. The app tells it "13 shots, at these times" and it
sees about 12 pictures. The same video read at 5 pictures a second, with nothing else changed, gave
a line that matched the real shot for all 12 shots kept.

## What we want

- A concept's shot sheet describes the shots that are really in its video.
- Each shot says what happens in it, in enough detail to film it again: what the person does and
  how, where they look, the look on their face, and what the shot does for the story.
- A reel made from the concept does that same thing in that shot, with its own product.
- The number of shots stays limited.

## Not in this change

- How long a reel runs. Every reel is written to about 20 seconds; the pin is 9.4.
- Voice or music. The saved concept says voice; the pin has music and one caption.
- The words on screen in the sample video.
- Any other place the app reads a video.

## What must not happen

- A reel that names the sample's product or brand, or copies how that product is used onto a
  product used another way (D748 stays: a face wash is rinsed off, a sunscreen is left on).
- A longer shot line that is only a longer guess. More words are asked for only once the model sees
  every shot.
- A concept already saved changing by itself.

## The ways considered

1. **Richer cells.** Ask for more in the framing and movement cells and allow them to be longer.
   Nothing new on the card. What happens stays scattered over cells, and the ideas writer still
   makes it up.
2. **A "What happens" line on each shot.** Chosen by Cyril, 2 January 2027.
3. **Give the ideas writer the "In the sample" line.** The least work, but that line names the
   sample's product, which is the leak D748 stopped.

## The design

**Reading the video.** When a concept is drafted from a video, the model is shown enough pictures a
second to see every shot. Five a second is the starting value, from the test.

**The "What happens" line.** Each shot of a concept gets one more line, "What happens": two or
three sentences, written without the sample's product name, brand or claims ("a product"). It says
what the person does and how, where they look, the look on their face, and what the shot does for
the story. Example, for the shot at 2.0 s of the pin:

> She brings the pump right up to her cheekbone and presses twice, leaving two white ribbons on bare
> skin, eyes on the lens. Nothing goes on her fingers first. It is the first time the product
> touches skin: the reel turns from showing it to using it.

The model writes it when it drafts the concept. The admin sees it on the shot card and can edit it,
like every other line. "In the sample" stays as it is.

**Concepts saved before this.** They have no such line and still save and work as they do today.
Draft again fills it in; so does writing it by hand.

**The ideas writer.** It is given each shot's "What happens" and keeps it: the same action, the
same look, the same place in the story. It changes only what this product, this person and this
place need, and what D748 asks for when the product is used another way. It adds no action that
the line does not have.

**The ending.** The concept's ending wins (Cyril, 2 January 2027). When the last shot has a "What
happens" line, the reel ends as the concept ends, and the ideas writer adds no closing action of its
own. D722's closing action stays only for a last shot that has no such line, which is every concept
saved before this.

**The clip.** What the ideas writer writes for a shot already goes into the clip's prompt, and so
into the rewrite in Seedance's form (D744). Nothing changes there; the fuller line arrives by the
road that exists.

**More shots than a concept holds.** The limit stays at 12. When a video has more, the last shot is
always kept, and the one left out is a repeated shot from the middle. The form says a shot was left
out. *(Proposed by Claude; approved with the design.)*

## How we will know it worked

On this same pin, with no paid clip:

1. Draft the concept again. Every shot line matches the shot at its time, the ending is there, and
   each shot has its "What happens".
2. Write ideas for a product from it. Each shot of each idea does what the concept's line says.
3. Read the clip prompt built from one idea, and its Seedance rewrite. The action of each shot is
   still there.

A real clip is made only when Cyril says so.

## Left to the builder

- The exact pictures-a-second value, and whether it needs a ceiling for a long video.
- How long the "What happens" line may be, and how long the ideas writer's line for a shot may be,
  so a clip prompt of 12 shots stays inside what the rewrite and Seedance accept.
- How the shot to leave out is picked when a video has more than 12.
- Where the line sits on the shot card.
