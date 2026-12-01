# History as tool calls, and the claim check — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The canvas copilot's model sees its past changes as the tool calls they were (D581), and a reply that claims a change with no tool called is sent back once (D582).

**Architecture:**
- `AgentMessage` gains a `tool` kind, and the OpenAI adapter sends it as a `function_call` plus a `function_call_output`.
- `modelHistory` turns each canvas card into those, placed before the reply that came with it.
- `runCanvasTurn` checks the finished reply and asks once more when it claims a change that wasn't sent.

**Tech Stack:** TypeScript, the OpenAI Responses API through `src/lib/journey/agent-model.ts`, vitest.

**Spec:** [docs/superpowers/specs/2026-12-01-canvas-copilot-history-as-tool-calls-design.md](../specs/2026-12-01-canvas-copilot-history-as-tool-calls-design.md)

## Global Constraints

- **The new message kind:** `{ role: "tool"; id: string; name: string; args: unknown; output: string }`. The adapter sends `{ type: "function_call", call_id: id, name, arguments: JSON.stringify(args) }` followed by `{ type: "function_call_output", call_id: id, output }`, with no `id` field and no reasoning item.
- **Replayed call ids:** `hist-<messageId>-<index>`.
- **Replayed result text:** `Sent to the canvas. <instructionLine text>.` with ` The person undid it later.` added when `card.undone` holds the index.
- **Nudge, verbatim:** `(From the canvas, not the person.) You said you sent a change, but you called no tool this turn, so nothing was sent. If the person asked for a change, call the tool now. Otherwise tell them plainly that nothing was changed.`
- **Fallback reply, verbatim:** `I didn't change anything on the canvas. Tell me what to change and I'll send it.`
- **The check fires only when** no instruction was emitted this turn **and** the reply matches `/\b(?:i've|i have|i)\s+(?:just\s+|now\s+)?sent\b/i` or `/\bsent\b[^.?!]{0,80}\bto the canvas\b/i`. It retries at most once.
- **KB copilot behaviour must not change.** It never builds `tool` messages.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never commit vitest-rewritten ai-models snapshots.

## Review Focus

1. **A `tool` message reaching code that reads `m.content` without narrowing** (KB turn, recorder, trace view): `tsc` must be clean, and the trace view shows tool lines.
2. **A card whose reply is just before the window:** its calls are still replayed, on their own.
3. **The claim check firing on an honest reply** ("Want me to send it to the canvas?"): the negative tests pin this.
4. **Streamed draft words left on screen after a retry:** `on.reset` must be called before the second ask.
5. **A retry that does call the tool:** its instructions are emitted and stored exactly like the first ask's.

---

### Task 1: The `tool` message kind and the adapter (D581)

**Files:** `src/lib/journey/agent.ts`, `src/lib/journey/agent-model.ts`, `src/components/journey/traces/turn-trace-view.tsx`; tests in the existing agent-model test file.

- [ ] Write the failing test: `responsesInput([{ role: "user", content: "a" }, { role: "tool", id: "hist-m1-0", name: "set_shot_action", args: { node: "Shot 1", text: "x" }, output: "Sent to the canvas. Changed Shot 1's action." }])` returns the user item, then `{ type: "function_call", call_id: "hist-m1-0", name: "set_shot_action", arguments: "{\"node\":\"Shot 1\",\"text\":\"x\"}" }`, then `{ type: "function_call_output", call_id: "hist-m1-0", output: "Sent to the canvas. Changed Shot 1's action." }`. Run it and watch it fail.
- [ ] Implement: make `AgentMessage` a union, have `responsesInput` use `flatMap`, and have the trace view show a tool message as `tool: <name>(<args JSON>) → <output>`. Fix any `tsc` narrowing errors.
- [ ] Run the test, the KB copilot tests and `tsc`. Expect a PASS. Commit `feat(copilot): a past tool call can be replayed to the model (D581)`.

### Task 2: `modelHistory` replays canvas cards as tool calls (D581)

**Files:** `src/lib/canvas-copilot/turn.ts`, `src/lib/canvas-copilot/__tests__/turn.test.ts`

**Produces:** `replayedCalls(card: CanvasCard, messageId: string): AgentMessage[]`. Mapping:

| Instruction | Tool | Arguments |
|---|---|---|
| set_field shot.action | `set_shot_action` | `{node: label, text: after}` |
| set_field prompt.text | `set_prompt` | `{node: label, text: after}` |
| add_node | `add_node` | `{type, title?, near?}` |
| create_script_node | `create_script_node` | `{title, from: "message"}` |
| parse_script | `parse_script` | `{node: label}` |
| open_node | `open_node` | `{node: label}` |
| connect | `connect_nodes` | `{from: labels, to: label}` |
| add_reference | `add_reference` | `{picture: attachment.id, to: label}` |
| start_guided | `start_image_for_shot` | `{shot: slots.shot, refs: slots.refs or "none"}` |
| cancel_guided | `cancel_guided_run` | `{}` |

`label` is `card.labels[id] ?? id`.

- [ ] Write the failing tests:
  - `[user, reply("Sent."), card(set_field Shot 1)]` gives `[user, tool(set_shot_action, {node: "Shot 1", text: after}, "Sent to the canvas. Changed Shot 1's action."), assistant "Sent."]`. No assistant message has the content "Changed Shot 1's action".
  - A failed result gives output starting `Sent to the canvas. Couldn't change Shot 1's action:`.
  - An undone index adds ` The person undid it later.`
  - With the window starting at the card, the card's calls still appear.
  - A reply with no card still carries `NOTHING_SENT`.

  Watch them fail.
- [ ] Implement, then run the turn tests and the route tests. Expect a PASS. Commit `fix(canvas-copilot): the model remembers its changes as the tool calls they were (D581)`.

### Task 3: The claim check (D582)

**Files:** `src/lib/canvas-copilot/turn.ts`, `src/lib/canvas-copilot/__tests__/turn.test.ts`

**Produces:** `claimsSent(text: string): boolean`, `CLAIMED_NOT_SENT` (the nudge), `NOTHING_CHANGED_REPLY`.

- [ ] Write the failing tests:
  - `claimsSent` is true for "I've sent Shot 1's action…", "I have sent it", "I just sent the new prompt", "Shot 1's action was sent to the canvas". It's false for "Want me to send it to the canvas?", "I can send that", "Nothing was changed".
  - A scripted model replies first "I've sent Shot 1's action." with no calls, then calls `set_shot_action`, then answers. `runCanvasTurn` emits the instruction, calls `on.reset` once, and the second ask's messages end with the draft (assistant) and `CLAIMED_NOT_SENT` (user). `trace.choice` is called with `tool: "claim_check"`.
  - A model that claims twice ends with `reply === NOTHING_CHANGED_REPLY` and no instructions.
  - A model that answers "Want me to change it?" is asked only once.

  Watch them fail.
- [ ] Implement in `runCanvasTurn`, after the first `runAgent`. The retry runs `runAgent` again with `[...messages, {role: "assistant", content: draft}, {role: "user", content: CLAIMED_NOT_SENT}]` and the same tools, so its instructions emit through the same `emit`.
- [ ] Run the canvas copilot tests, the route tests and `tsc`. Expect a PASS. Commit `fix(canvas-copilot): a claimed change with no tool called is sent back once (D582)`.

### Task 4: ADRs and QA

- [ ] Add D581 and D582 to roadmap §7 (after D580) in the same format. Add the QA lines to the handoff:
  1. A follow-up change ("add a 50mm lens") calls a tool, and its trace's Conversation shows the earlier changes as `tool:` lines.
  2. A claimed change with no tool shows a `claim_check` in the trace, and the final reply is honest.
- [ ] Commit `docs(canvas-copilot): D581, D582 and their QA lines`.
