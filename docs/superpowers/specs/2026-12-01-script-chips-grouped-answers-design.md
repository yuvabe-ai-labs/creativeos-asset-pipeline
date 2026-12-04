# Script copilot: answer several open items at once

**Date:** 2026-12-01 · **ADR:** D613 · **Builds on:** D612,
[2026-12-01-script-chips-answer-open-item-design.md](2026-12-01-script-chips-answer-open-item-design.md)

## The problem

After the first draft a script usually has several things still open (post date, purpose, setting,
disclaimers…). Today the person settles them one message at a time: the copilot names one, the
person answers, the copilot names the next. Eight open items is eight round trips.

Two more faults sit in the same place:

- The copilot's reply can ask one question in its own words ("Next: where is this set?") while the
  line under it, written by code, asks another ("First: what's the post date?").
- D612 asks the model to aim its chips at the open item, but nothing checks that it did.

## What we want

Under a reply, the copilot offers answers to the next few open items, grouped by the item each
answers. The person picks one answer in as many groups as they like and sends them together.

```
7 things to settle before it's final. Pick what fits, or type your own.

Post date       ( Thu 3 Dec )  (•Sat 5 Dec )  ( I'll give a date )
Setting         (•Bedroom vanity, shot on iPhone )  ( Propose one )
Disclaimers     ( None apply )

                                              [ Send 2 answers ]
```

### How it behaves

- **Groups.** Up to three, for the first open items the copilot can sensibly propose answers to, in
  the checklist's order. Each has the item's name and two or three answers written for this brand
  and this reel.
- **Picking.** A chip in a group selects; tapping it again clears it; picking another in the same
  group replaces it. Nothing is sent until the person presses Send.
- **Sending.** One button, labelled with the count ("Send 2 answers"), shown once anything is
  picked. It sends one message, one line per answer, each naming its item ("Post date: Sat 5 Dec").
  The copilot makes all the changes in that one turn.
- **Post date.** Its group offers two dates in the next seven days and "I'll give a date", which
  puts "Post date: " in the message box for the person to finish (as in D612).
- **Ungrouped chips.** While groups are showing, the copilot's one-tap edits ("Shorten the hook") are
  left out: under the groups they asked for the same things twice. With no groups, they are all
  there is, one tap each, as today.
- **A group never asks what is not open.** After the copilot's change is made, a group whose item is
  no longer open is dropped before anything is shown or stored.
- **One voice for the question.** The line under the reply counts what is open and points at the
  groups; it no longer names a single "First:" item when groups are shown. The copilot's own reply
  says what it changed and asks nothing.
- **After a reload** the groups under the newest reply are the same as before it.

### Where

The script copilot at Generate, on the first-draft turn and every edit turn after it. Not before the
draft (format, occasion, lead and angle keep their chips), and not at Visualise, where the script is
already final.

The selected look of a chip is defined once beside the shared reply chip, so the brand KB and canvas
copilots can use the same look when they need it. They do not change now.

## Not in this change

- Picking more than one answer inside a group.
- Groups in the other copilots.
- Changing what counts as an open item, or their order.

## Approaches

1. **The model writes grouped answers; code checks them (chosen).** Proposals are written for the
   brand, and the check after the change guarantees no group answers a closed question.
2. **Flat chips, grouped on screen by the words before the colon.** No change to what the model
   returns, but it breaks whenever the model words a chip differently.
3. **Groups written by code.** Always right, but generic: no real dates, no proposed purpose line.

## Success

- With several items open, the person settles three of them in one message.
- No chip is ever shown for an item that is not open.
- The reply and the line under it never ask two different questions.
- With nothing open, the chips are edits, exactly as before.

## Calls made here that are yours to overrule

- **Three groups at most.** More pushes the message box off a laptop screen.
- **"To confirm" items keep their own one-tap Confirm chip** and are not a group.
- **Picks and typed text are separate.** Send sends the picks; whatever is in the message box stays
  there. (The other way: one message carrying the picks and the typed text together.)
- **Picks are not remembered across a reload.** They are a few taps and nothing is saved until Send.
