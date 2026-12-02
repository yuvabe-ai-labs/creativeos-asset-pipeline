# Handoff: piece 6, the copilot on the canvas (2026-11-26)

Use this to pick the conversation up in a new session. Read it together with the design:
**[2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md)**.

## Where things stand

- **Worktree:** `.claude/worktrees/market-research`. **Branch:** `feat/copilot-canvas`, cut from `origin/staging` at `2e574837`.
- **The design is committed** at `27b1dabb` (`docs(copilot-canvas): piece 6 design…`). It is local only, not pushed.
- **Now (2026-11-27):** the design was approved and is built on `feat/copilot-canvas`, not pushed. It waits on Cyril applying migration 0108 and on the manual QA (see "Built" below). *(Superseded 2026-11-27: this line used to read "Waiting on Cyril's approval of the design. No code yet.")*
- **origin/staging is at `2e574837`.** It holds piece 3, the Start-build fix, and D533 likely answers (compliance left out, cost recorded per D560).
- **Next free ADR number: D607.** D602–D606 are this piece's; staging billing used D551–D572. *(Superseded 2026-11-27: was D602.)*

## What Cyril asked for and decided

The ask: "proceed to canvas, and restore the old actions in this new copilot."

- **Purpose (Cyril):** mostly **editing shots**. Also a **base for later copilot abilities**, such as making an entire video with the copilot and iterating on the prompts of every node.
- **Its own saved chat per canvas**, separate from the script's thread, and combinable later (design §9).
- **One new ability:** change a node's fields. **Text only.** That means a shot's action, spoken line and on-screen text, and the prompt of prompt and video-prompt nodes. No settings, references, or other node types.
- **The node detail panel opens beside the left dock, not over it.** "The focus trap needs to be reworked": modal to the canvas, not to the copilot.
- **What it reads besides the canvas:** "you pick". I picked the approved brand KB plus the source script on every turn, plus the avatar's description when a shot names the avatar (design §5.3).
- **Approach A, chosen:**
  - The shared server agent loop (`runAgent`) decides.
  - Each canvas change is streamed as a small instruction.
  - The browser applies it through the canvas store, and autosave saves it.
- **Rejected:**
  - B: move the old panel over (no streaming or traces, a second engine).
  - C: the server writes the canvas (races autosave, the D31/D32 bugs).

## My calls (Cyril to check while reading the design)

1. The panel is open by default. Ctrl+Space toggles the new panel. The old floating copilot is retired.
2. Everyone who can open the canvas sees its thread.
3. The opening line names the source script and links to it. The script's conversation is not shown.
4. ~~Pictures attached in the canvas chat are refused for now.~~ **Overruled by Cyril (2026-11-26):** an attached picture can be added as a reference (a File node connected into the target node) or described (design §5.4). My calls inside that: a picture with no clear ask gets a question back, and the picture stays visible in the thread after a reload.
5. "Image for a shot" is a guided run. The step after a person's step runs in code, with no model call.
6. A guided run lasts while the canvas is open. After a reload the thread offers to start it again.
7. Text changes apply at once, with Undo on the thread line (no before/after card).
8. Undo works only while the field still holds the copilot's text. Undo is stored with the line, so it survives a reload.
9. The brand KB, the script and the avatar are read on every turn, never changed. Their text is data, not instructions.

## Open questions (design §13, both answered)

1. *(Answered: pictures become a referenced File node, or are described; design §5.4.)*
2. *(Answered: the link to the script is enough until the threads are combined.)*

## Facts found while designing (for the plan)

**The old canvas copilot:**
- `copilot-panel.tsx` is hidden; only Ctrl+Space opens it.
- Actions come from `/api/copilot/actions` (gpt-4o-mini):
  - `add_node`
  - `create_script_node`
  - `parse_script`
  - `open_node`
  - `connect_nodes`
  - `run_playbook` (image-for-shot)
- The browser applies them with canvas-store functions: `addNode`, `updateNodeData`, `connectNodes`, `fanOutShots`, `setFocusedNodeId`, `playbookRun`.
- Its chat lives only in `useState`.

**Journey parts to reuse:**
- `runAgent` (`src/lib/journey/agent.ts`) with `openaiAgentModel(modelId, recordFor)`.
- `JourneyPanelShell`: `lg:w-[29rem]`, folds to `lg:w-12`.
- `traceRecorder`.
- `CopilotTarget` / `useFollowCopilot`.
- `frame.ts` currently gives canvases `NO_FRAME`.

**Stored threads:**
- `client_copilot_messages` and `copilot_turn_traces` both allow only the `'onboarding'` thread today.
- A canvas thread needs a migration. Cyril applies migrations himself.

**The canvas:**
- `canvases.source_script_id` exists (0056, D372).
- The canvas has an edit lock (`lock-banner.tsx`) and no store-level undo.
- Focus views are a modal bottom `Sheet` (`side="bottom"`, `h-[92vh]`).
- `useFocusViewRegistration(id, open)` makes the canvas inert through `openFocusViewIds`. This is the focus trap to rework.

**Cost recording (D560):**
- Every production `structuredCaller` call must pass `recordFor`.
- `src/lib/generations/__tests__/record-for-callers.test.ts` enforces it.

## Standing rules for this work

- ~~Full superpowers flow: design approved → `writing-plans` → execute.~~ *(Done: design approved, plan written, all 15 tasks built and reviewed.)* Specs say what, not how.
- Never apply migrations or run SQL; tell Cyril when one is ready.
- Nothing is pushed or merged without Cyril's say.
- Commits: add files by name; end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never decide product questions silently; mark my own calls "my call".
- Say "avatar", not "presenter". shadcn primitives only.
- Vitest rewrites the ai-models snapshots with LF line endings. Restore them with `git checkout --`; never commit that change.

## Still owed by Cyril (from earlier pieces)

- Migration 0067 status.
- QA §11 and 4.17.
- The Gemini key on staging.
- The T7 deviation sign-off.
- Approving empty research.
- D503 / QA 1.5.
- The "Save changes" thread-line question.

I offered these and they were not started:
- A production runbook for 0063–0067.
- Regenerating the QA artifact.
- Design-journal entries.

## To resume

Say: *"Read docs/superpowers/specs/2026-11-26-copilot-canvas-handoff.md and the design, then continue."*
- The design is approved and built (see "Built (2026-11-27)" below). Next: Cyril applies migration 0108, then runs the manual QA checklist there.
- After QA, decide what to push. The next piece is the shot ↔ script sync.
- *(Superseded 2026-11-27: this used to say to invoke `superpowers:writing-plans` once the design was approved.)*

---

## Built (2026-11-27)

- **Branch:** `feat/copilot-canvas`, in `.claude/worktrees/market-research`. **Nothing is pushed.**
- **Commits:** `git log --oneline 25748c87..HEAD`, by task (first to last):
  - **1:** migration 0108 and the canvas thread kind (D602).
  - **2:** one place for the connection rules and the changeable fields.
  - **3:** canvas instructions, the card and the code-worded thread lines (D603).
  - **4:** canvas thread rows and trace scope, plus the schema map for 0108.
  - **5:** a user message can carry images to the agent model (D605).
  - **6:** canvas abilities and the turn route on the shared agent loop (D603, D604); fixes R13–R16 (shot labels, the 6000-character open field, rewrite only what was shown, one `ndjsonTurn`).
  - **7:** the browser's confirm, undo and notes routes, plus the traces routes.
  - **8:** pictures attached in the canvas chat upload under the canvas (D605); fix R17 (extension and content type checked).
  - **9:** the editor carries out the instructions through the store.
  - **10:** the send-apply-confirm loop and the thread's data layer; fix R19 (one turn per canvas, a turn confirms only its own card).
  - **11:** the copilot docked on the canvas with its own thread (D606); fixes R21.
  - **12:** "image for a shot" as a guided run with code-written lines (D604); R22, R23. The old copilot panel's browser files go here.
  - **13:** a shared `NodeFocusSheet`, so a detail panel opens beside the dock (D606); fixes R24, R25.
  - **14:** the old floating copilot retired; Ctrl+Space folds the docked one.
  - **15:** ADRs D602–D606 and this hand-off.
- **Decisions:** D602–D606 in the roadmap's §7. Rulings R1–R25, with their reasons, are in `.superpowers/sdd/2026-11-27-copilot-canvas/progress.md`.

### Migration 0108 must be applied by Cyril before anything works on a database

Nothing in the canvas copilot works on a database without it: the thread check refuses `canvas` until it is applied. It is not applied by the code or the agent. Steps and the checks to run after it are in [docs/auth-production-migration.md](../../auth-production-migration.md), under "Migration 0108". Run it once (it is not safe to re-run), and apply it before the code deploys.

### What was verified, and what was not

Every task was checked with tests, `tsc` and review. The plan's "verify in the app" steps could not run: the migration is unapplied and the builders had no browser (R20). They are the checklist below.

### Manual QA checklist (needs 0108 applied, a browser, and a canvas made from a script)

**The thread and the round trip**
- [ ] A turn's canvas card reads done (not "Not confirmed on the canvas") after the round trip. This is the end-to-end check of the canonical-JSON card match.
- [ ] After a reload the thread reads the same as after the turn: messages, cards and their states.
- [ ] An empty thread shows the opening. On a canvas made from a script it names the script, and the name links to the script page. After the first turn and after a reload, the opening still reads the same.
- [ ] A turn that fails after a change toasts "The copilot stopped partway; the thread shows what reached the canvas." and does not put the message back in the box.
- [ ] With the "Turns" switch on, the Turns tab lists this canvas's turns, and replies carry their trace.

**Changing a field**
- [ ] "Make shot 1's action more dramatic" changes shot 1's card text, the field flashes faintly, and the canvas pans to and selects the shot. The line reads "Changed Shot 1's action" with Undo.
- [ ] Undo restores the old text, marks the shot and reveals it, and the line then reads "Undone". After a reload it still reads "Undone".
- [ ] Edit the shot's action by hand after a copilot change: the line reads "Changed since; can't undo", at the latest after the next re-render. A stale Undo toasts "It has changed since." and changes nothing.
- [ ] Open a Prompt node's detail panel. The composer shows the chip (the prompt's name with its handle), and "make it moodier" changes the generated prompt in the open panel, which flashes there. Closing the panel removes the chip. With nodes selected and none open, the chip shows the selection (up to 3, then "+n").
- [ ] The chip's x leaves it off one message, and it comes back after sending.
- [ ] Typing "@" lists nodes. The arrows and Enter pick one, Esc closes the list, and the handle and name are inserted.

**Pictures and scripts**
- [ ] Attaching a PNG uploads it with a thumbnail chip. A `.md` script appears as a chip, can be sent with no text, and the copilot offers to make a script node from it. A `.pdf` is refused on its chip.

**Image for a shot (guided run)**
- [ ] "Make an image for shot 1, no references": a prompt node is added, wired from the shot and opened; the card says "Started an image for Shot 1", and the thread says whose turn it is.
- [ ] Press Generate on the prompt: an Image Gen node is added, wired from the prompt and opened, and a line appears with no model turn (the Network tab shows `POST …/copilot/notes`, not `/turn`).
- [ ] Generate the image: the thread says the image is done.
- [ ] Delete the prompt node while the run waits: a "Stopped the image for …" line appears.
- [ ] Reload mid-run: exactly one "stopped" line plus a "Start it again" chip. Reload again: no second line, and the chip is still there. Clicking the chip sends "Start an image for Shot 1 again", starts a new run, and the chip goes.
- [ ] Ask for a second run while one is waiting: the card says it couldn't start, because one is still going.
- [ ] A session that does not hold the canvas gets no stopped line and no chip.

**The dock**
- [ ] On first visit the copilot is open on the left, full height of the editor, with the canvas filling the rest.
- [ ] Ctrl+Space folds it to the rail and unfolds it, from anywhere on the canvas, including while typing in the composer. The fold survives a reload and is the same on every canvas in that browser. While a turn is running, Ctrl+Space and the fold button do not fold it.
- [ ] The old floating copilot never appears, and Ctrl+Space does not open it.
- [ ] Below `lg` the panel is not drawn and the canvas has the full width.
- [ ] Typing letters in the composer does not trigger the canvas's mnemonic shortcuts or "/".
- [ ] A second browser without the lock sees the thread and "{name} has this canvas open. You can ask the copilot once it's yours.", and gets no composer and no Undo.
- [ ] A person without Generate sees "You can read this conversation. Asking the copilot needs edit access to this client."

**A node's detail panel beside the dock** (a Prompt node, at `lg` or wider, copilot open)
- [ ] The dim covers the whole window, page header included, and the copilot is not dimmed. The panel starts at the copilot's right edge. Fold the copilot: the panel follows to 3rem.
- [ ] With unsaved edits, click a header breadcrumb: the press lands on the dim and the unsaved-changes confirm shows. No navigation.
- [ ] Click into the composer and type: the text lands there and the panel stays open. Undo on a thread line works and the panel stays open.
- [ ] Escape typed in the composer does not close the panel. Escape inside the panel closes it, with the confirm when dirty. Repeat with Motion Prompt and Multishot Prompt.
- [ ] Tab inside the panel cycles inside the panel. Clicking the dimmed canvas closes it (with the confirm when dirty).
- [ ] Ask the copilot to "open shot 3" while typing: the panel opens and focus stays in the composer. Opening a node from the canvas still puts focus in the panel.
- [ ] With the panel open, Ctrl/Cmd+D, "/" and the letter shortcuts do nothing on the canvas.
- [ ] Spot-check Image Gen, Video Gen, the Shot compose sheet and the KB node's right-side sheet: same placement, closes on Escape and on the dim.
- [ ] A panel's own confirm dialog (unsaved changes) shows above the dock, and the dock is not usable while it is up.
- [ ] With no panel open, the dock's tooltips (fold button, rail) show normally. With a panel open they may hide under the dock (known trade-off).

**Grounded history and Clear chat** (D608, D609; needs migration 0109 applied first)
- [ ] Migration 0109 is applied before this code runs; without it every canvas thread read fails.
- [ ] After a reply that sent nothing (no change card under it), the next turn's trace shows that reply followed by "(No change was sent to the canvas in this turn.)"; a reply with a card does not.
- [ ] Clear chat (eraser icon in the copilot header) asks first, with the "cleared for everyone… Undo… goes with it" text. Cancel leaves the thread as it was.
- [ ] Confirm: the thread empties and the opening line comes back; a second browser on the canvas sees it empty after a reload. The next turn reads none of the cleared messages (check its trace).
- [ ] The Turns view still lists the turns from before the clear.
- [ ] Clear chat is disabled during a turn, during a guided run, and while a node's panel is open; it is not shown to someone who does not hold the canvas.

**History as tool calls, and the claim check** (D610, D611)
- [ ] After a change lands, ask a short follow-up change ("add a 50mm lens"): it calls a tool and a change card appears. Its trace's Conversation shows the earlier changes as `tool:` lines, not as "Changed Shot 1's action".
- [ ] Ask a question ("what would a 50mm lens do here?"): no tool is called, nothing changes, and the reply does not say anything was sent.
- [ ] If a trace ever shows a `claim_check`, the final reply either has a change card under it or says plainly that nothing changed.

### Known deferred minors

Each is in the ledger, `.superpowers/sdd/2026-11-27-copilot-canvas/progress.md`, under its task.
- **Accessibility:** screen readers can't reach the dock while a detail panel is open (trap-focus `aria-hidden`s it); the dock's tooltips sit under it while a panel is open.
- **Races and edge cases:** read-then-update on applied/undo (a single-writer lock would fix it); held guided notes lost on unmount, and the flush keyed on React state; a failed note post is swallowed; a cancel shows a card line and a note; a failed step's reason isn't in the thread.
- **Not scoped or not checked:** `getCanvasMessage` and `setCanvasMessageCard` are not scoped by `client_id` (the routes authorise the canvas); finalize doesn't confirm the object exists in storage; `responsesInput` doesn't restrict images to the user role; `add_reference` and `parse_script` don't recheck after an async step.
- **Wording to confirm with Cyril:** "Image for a shot: …" lines (R23), and the mid-turn failure toast.
- **Tidying:** the loop sentence is duplicated in `canvas-store.ts` and `connection-rules.ts`; `abilities.ts` is ~330 lines; duplicated default classes per focus view; a source-text-only CSS guard test.

### What's next

**Shot ↔ script sync.** The copilot changes a shot's action, but not the script it came from. The next piece keeps the two in step. When the two threads are combined, the script's conversation can show above the canvas's, read-only (design §9; D602's single table allows it). Next free ADR number: D607.
