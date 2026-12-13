# The canvas copilot's context: grounded history, and clearing the chat — design (short)

*2026-12-01. Builds on the copilot on the canvas ([2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md), D602–D607).*

## Why

The copilot reads the last 12 messages of a canvas's thread as its memory. In manual QA (2026-11-30) a
bug, since fixed, left four replies that said "I've sent…" when nothing was sent. After the fix, the
copilot kept second-guessing itself and asked the person to paste the text instead of changing the shot.
It was reading its own unchecked claims as if they had happened.

Two things follow from that, and both are in this piece (Cyril, 2026-12-01):

- **A. The copilot reads its history next to what actually happened**, so a false claim can't mislead it.
  This fixes the cause.
- **B. A person can clear the chat** and start fresh. This is the escape hatch for starting a new topic,
  or for a thread that has gone wrong some other way.

The pattern behind both: keep the **record** (everything that happened, kept whole for evals and
debugging) separate from the **working context** (what the model reads this turn, rebuilt fresh and
small). Clearing changes the working context and never destroys the record.

## A. History grounded in what happened

- Each change the copilot sends is already recorded on a change card under its reply, with what the
  editor did (landed, failed, not confirmed). The model already reads those card lines.
- New: when the model reads an earlier reply of its own that has **no change card after it**, that reply
  carries one plain line: *"(No change was sent to the canvas in this turn.)"* It goes on every such
  reply, without trying to tell from the wording whether the reply claimed a change. It is true either
  way and costs a few words.
- Not on the opening line, a guided-run note, or a person's message.
- What people see in the chat doesn't change. Only what the model reads does, and the turn's trace shows
  it exactly as sent (D521).

## B. Clear chat

- The copilot panel's header has a **Clear chat** action, next to the Turns switch.
- It asks first: *"Clear this canvas's copilot chat? It's cleared for everyone on this canvas, and Undo on
  earlier changes goes with it. Changes already on the canvas stay."* Buttons: **Cancel**, **Clear chat**.
- Confirming **marks** every message of this canvas's thread as cleared (with the time). Cleared messages
  are never shown and never read by the copilot again, but **they stay in the database** for evals and
  debugging. To the person it works like a delete: the thread empties, the opening line comes back, and
  the next turn reads nothing older.
- A cleared change card can no longer be confirmed or undone.
- Turn traces are untouched, and they keep their link to the reply they produced.
- Nothing on the canvas changes.

### Rules

- **Only the person holding the canvas can clear it**, like every other copilot write.
- **Not while something is running:** the action is disabled during a turn, a guided run, or while a
  node's detail panel is open. *(Builder's call: the panel's own dialogs sit under the raised dock, D606,
  so a confirm opened from the dock would be hidden.)*
- No new realtime channel and no polling. Other people's open panels show the cleared thread the next
  time they read it.

## Approaches

- **A, grounding (chosen):** label replies that sent nothing. *Rejected:* a code check that reads the
  reply's wording for claims (fragile); summarizing older turns (compaction), which isn't needed at a
  12-message window and can come later if threads grow long.
- **B, clear by marking (chosen by Cyril, 2026-12-01, after evals came up):** rows stay, flagged
  cleared. *Rejected:* deleting the rows (loses the change-card outcomes, the labels an eval needs, for
  good); "start fresh below a line" with older messages still visible (the thread is never actually
  cleared).

## Non-goals

- Clearing the onboarding (brand KB / market) thread.
- Un-clearing, or clearing single messages.
- How long traces are kept (30 days today). That limits evals more than this does, and it's a separate
  decision.

## Left to the builder

- The icon and its tooltip (Lucide, 1.5 stroke); the confirm uses the shadcn alert dialog.
- The migration: a nullable cleared-at time on the thread's messages. The "one opening per thread" rule
  must ignore cleared openings, so the fresh opening can be stored.

Decisions to record: **D608** (A) and **D609** (B).
