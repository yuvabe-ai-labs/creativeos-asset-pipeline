# Clearing a canvas's copilot chat — design (short)

*2026-12-01. Builds on the copilot on the canvas ([2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md), D573–D578).*

## Why

The copilot reads the last 12 messages of a canvas's thread. A thread can be left holding messages that
mislead it. In manual QA (2026-11-30) a bug, since fixed, left four replies that said "I've sent…" when
nothing was sent. After the fix the copilot kept second-guessing itself and asked the person to paste the
text instead of changing the shot. The person needs a way to start the canvas's chat fresh.

## What it does

- The copilot panel's header has a **Clear chat** action, next to the Turns switch.
- It asks first, in a confirm dialog: *"Clear this canvas's copilot chat? It's cleared for everyone on
  this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay."*
  Buttons: **Cancel**, **Clear chat**.
- Confirming **deletes** every message of this canvas's thread: words, change cards, guided-run notes,
  and the opening line. The panel then shows the opening line again, as on a canvas no one has talked
  on yet, and the copilot's next turn reads only what comes after.
- **Turn traces stay.** The Turns view keeps every earlier turn; a trace just loses its link to the
  deleted reply.
- **Nothing on the canvas changes.** Nodes, edges and fields stay as they are.

## Rules

- **Only the person holding the canvas can clear it**, like every other copilot write. Anyone else
  gets the same "someone else is editing" refusal.
- **Not while the copilot is working.** The action is disabled while a turn is running or a guided run
  is in progress, so no reply or note lands in a thread that was just cleared.
- Other people's open panels show the cleared thread the next time they read it. No new realtime
  channel and no polling.

## Approaches

- **Delete (chosen by Cyril, 2026-12-01).** The thread empties and the copilot starts clean. The cost:
  a teammate's conversation goes too, and so do old Undo buttons. The confirm dialog says both.
- **Start fresh below a line (rejected).** Older messages would stay visible, with their Undo, above a
  "Started fresh" divider, and the copilot would read only below it. Gentler, but the thread is never
  actually cleared, and it needs a marker stored on the thread.

## Non-goals

- Clearing the onboarding (brand KB / market) thread. This is the canvas thread only.
- Deleting single messages, or an archive or undo for a clear.

## Left to the builder

- The icon and its tooltip (Lucide, 1.5 stroke), and the confirm dialog using the shadcn alert dialog.
- How the deletion is scoped and permission-checked on the server: same canvas, same lock check as the
  other copilot writes.

Decision to record: **D579**.
