# Script copilot: the chips answer the question being asked

**Date:** 2026-12-01 · **ADR:** D612 · **Size:** a small change

## The problem

Once a script has a draft, every copilot reply ends with a line written by code: "8 things to
settle before it's final. First: What's the post date for this reel?" The chips under that reply
are written by the model, which is asked only for "edits they might ask for next". So the question
and the chips come from two places that do not know about each other. In the case that started
this, the copilot asked for the post date and offered chips for the purpose, the setting and an
on-screen text edit: none of them answered the question.

## What we want

The chips under a reply answer the question that reply ends on.

- **After an edit.** The chips answer the first item still open once the change is made. When
  nothing is open, they are edits the person might ask for next, as today.
- **After the first draft.** The same: the chips answer the first thing the draft leaves open.
- **When the question is the post date.** Two chips each propose a real date in the next seven
  days, chosen to suit the occasion, and worded so a tap is a complete answer ("Post date: Thu 3
  Dec"). A third chip, "I'll give a date", puts "Post date: " in the message box for the person to
  finish; it does not send.

## What does not change

- The checklist of open items and the "First: …" line stay as they are.
- Chips stay one tap each. Choosing several at once is a separate piece of work (step B below).
- No extra model call, nothing new stored.

## Approaches

1. **Tell the model which question to answer (chosen).** The model already reads the open list on
   an edit; it is told to aim its chips at the first item its change leaves open. Smallest change,
   and the chips stay written for this brand and this reel. It is an instruction, so the model can
   still miss now and then.
2. **Chips written by code for each kind of open item.** Always matches the question, but the chips
   are generic ("Propose a purpose line") and a post date has no fixed answer. Kept in reserve for
   kinds of item the model keeps missing; only "I'll give a date" is built this way now, because it
   is the same for every brand.
3. **A second model call after the change is applied, just for chips.** Sees the exact first item,
   but adds a call and a wait to every turn.

## Success

- Asked for the post date, the person sees two dated chips and "I'll give a date".
- Asked any other open question, the chips are answers to it.
- With nothing open, the chips are edits, as before.

## Not in this change (step B)

Chips grouped by the question they answer, one pick per group, sent together, so several open items
are settled in one message. It changes the chip every copilot shares and gets its own design.
