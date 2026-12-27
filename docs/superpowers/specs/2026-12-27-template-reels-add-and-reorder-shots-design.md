# Template reels: add, remove and reorder shots on the board

**Status: approved by Cyril and built, 2026-12-27 (D721).**

## Why

A reel's board holds the concept's shots in the concept's order. A person can change a
shot's words and redraw it, but cannot add a shot the story is missing (a problem at the
start, a result at the end) or put the shots in a better order. Today the only way to get
either is another concept.

## What is added

**Add a shot.** On a board that is ready, a person adds a shot at any place in the row:
between two shots or at the end. They type a short note saying what the shot is for. The
writer fills in every part of the shot (what happens, framing, movement, camera, light,
product, sound, spoken line, seconds) in the reel's own style, knowing the story and the
shots on either side. The shot is then sketched like the others and is charged as one
sketch. The price is on the button before it is pressed.

**Reorder.** A person moves a shot one place earlier or later with two arrow buttons on the
shot. Its words and its sketch go with it. Nothing is redrawn and nothing is charged. (Arrows,
not dragging: it is how the app already reorders a list, on the models page, and it needs no
new library. Open for Cyril: dragging instead.)

**Remove.** A person removes a shot with one press, with no question asked first. Its words
and its sketch go; what was charged for the sketch is not given back. The other shots keep
their seconds, so the reel gets shorter. A reel always keeps at least one shot: the last
one cannot be removed.

**Rewrite to flow, by hand.** Adding, removing or moving a shot changes nothing in the other shots.
A button, "Rewrite the lines to fit", has the writer read the reel in its current order and
rewrite the spoken lines and the joins between shots (where each shot begins) so it reads
as one story. What happens in a shot, its framing, camera and light are kept, and so are
the sketches. It costs no credits. The rewritten words shimmer and then land. It replaces
spoken lines edited by hand; that is why it is a button and not automatic (Cyril: manual to
start).

**Time.** A shot's seconds can already be edited under "Show shot details", and the clip's
length is the shots' seconds added together. That stays. A new shot arrives with its own
seconds, so the reel gets longer; nobody else's seconds are changed. The header already
shows the total. Make it already refuses, in plain words, a reel longer or shorter than the
chosen model can make.

## What stays the same

- A new shot looks and behaves like every other shot: same row, same details, same redraw
  with a note, same pace warning.
- Clips already made stay as older versions. A changed board only affects the next Make it.
- Nothing blocks. A line that no longer fits its seconds shows the existing warning.

## Not in this change

- A limit on how many shots a reel can have.
- Rewriting automatically after a change.
- Sharing the seconds out again when a shot is added.

## Approaches considered

- **A new shot is written from a note.** Chosen (my call; Cyril has not objected): it is the
  same pattern as "redraw with a note", and the shot matches the reel's style.
- A new shot starts empty and is filled in by hand: slow, and every part has to be typed.
- A new shot copies its neighbour: quick, but invites near-duplicate shots.

For the knock-on effects of a change: automatic rewrite after every add or move was
proposed and set aside by Cyril in favour of a manual button to start with.

## Calls made by me, for Cyril to check

- Add and reorder are available only when the board is ready and no clip is being made.
- Remove is available then, and also on a board that needs a fix (Cyril, 2026-12-27: "allow remove"),
  so a shot whose sketch won't draw can be taken out. When every sketch left is drawn, the board is
  ready again.
- A shot added by a person has no concept beat behind it; its job is the person's note.
- Removing a shot asks nothing first and cannot be undone; a removed shot is added again
  with a note, for the price of a sketch.
- The "Rewrite the lines to fit" button is always there on a ready board, not only after a
  change.

## Left to the builder

How the order is saved, and whether the database needs a change.
