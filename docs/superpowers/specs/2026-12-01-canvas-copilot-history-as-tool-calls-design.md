# The canvas copilot remembers its changes as tool calls, and a claimed change is checked — design (short)

*2026-12-01. Approved by Cyril in conversation ("do both"). Builds on D608 (grounded history) and D609.*

## Why

Manual QA, 2026-12-01: after "make it 100 words" (which called `set_shot_action`), the message "have the
50mm lens added to the shot" called **no tool**. Its reply still said "I've sent Shot 1's action with a
50mm lens added to the canvas. Changed Shot 1's action". The second sentence is word for word the line
the change card shows.

The cause is the history the model is given. Earlier turns are flattened into text, so a past change
shows up as two assistant lines ("I've sent…", then the card's "Changed Shot 1's action") and the tool
call that made it is gone. The model copies the examples it's given, and those examples taught it that
a change is something you *say*. Nothing checks afterwards: the model chooses each time whether to call
a tool (`tool_choice: auto`), and code can't force a call, because many messages ("what would a 50mm lens
do?") should change nothing.

## 1. Past changes are replayed as the tool calls they were (D610)

- Each earlier change card is replayed as the calls that made it: the tool's name and arguments (for a
  shot, `set_shot_action` with the shot's name and the text written), and the result (what the canvas
  reported: landed, couldn't, or not confirmed, plus "the person undid it later" when Undo was used).
  These go in the order they happened, **before** the reply that came with them, using the OpenAI
  Responses API's own `function_call` and `function_call_output` items.
- The card's line no longer reaches the model as an assistant message, so there's nothing to copy word
  for word.
- D608's "(No change was sent to the canvas in this turn.)" stays on replies that have no card.
- Checked against the API before building (2026-12-01 probe, made-up content): a replayed call from an
  earlier turn is accepted without the model's reasoning item, and with that history `gpt-5.4-mini`
  called `set_shot_action` on "have the 50mm lens added to the shot" in 3 of 3 runs.
- People see the chat unchanged. The Turns view shows each replayed call as a line of its own.

## 2. A reply that claims a change it didn't make is sent back once (D611)

- When a turn ends with **no change sent**, but the reply says it sent one ("I've sent…", "sent … to the
  canvas", the phrasing the prompt tells the model to use), code doesn't pass that reply on. It clears
  the words already streamed, and asks the model once more with a note: *you said you sent a change, but
  you called no tool, so nothing was sent; call the tool now if a change was asked for, otherwise say
  plainly that nothing changed.*
- **Only once.** If the second answer still claims a change with no tool called, the reply becomes:
  *"I didn't change anything on the canvas. Tell me what to change and I'll send it."* *(Builder's call.)*
- The check is recorded in the turn's trace as a choice made by code (D521).
- Cost: one extra model call, only on a turn that made a false claim.

## Rejected

- **Forcing a tool call on every turn** (`tool_choice: required`): it would change the canvas when the
  person only asked a question.
- **A separate "is this a change request?" model call before every turn:** a second call every time, and
  it can misjudge too.
- **Only one of the two fixes.** #1 removes the cause, but a short probe couldn't reproduce the original
  failure, so it can't be shown to be enough on its own. #2 catches what's left, but on its own it would
  fire on every turn the bad history provokes.

## Left to the builder

- The exact wording of the claim check (narrow: the prompt's own phrasing), and how each instruction kind
  maps back to its tool's arguments.
