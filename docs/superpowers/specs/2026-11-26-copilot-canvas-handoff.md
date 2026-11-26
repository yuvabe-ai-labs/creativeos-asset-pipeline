# Handoff: piece 6, the copilot on the canvas (2026-11-26)

Use this to pick the conversation up in a new session. Read it together with the design:
**[2026-11-26-copilot-canvas-design.md](2026-11-26-copilot-canvas-design.md)**.

## Where things stand

- **Worktree:** `.claude/worktrees/market-research`. **Branch:** `feat/copilot-canvas`, cut from `origin/staging` at `2e574837`.
- **The design is committed** at `27b1dabb` (`docs(copilot-canvas): piece 6 design…`). It is local only, not pushed.
- **Waiting on:** Cyril's approval of the design. Next comes `superpowers:writing-plans`. **No code yet.**
- **origin/staging is at `2e574837`.** It holds piece 3, the Start-build fix, and D533 likely answers (compliance left out, cost recorded per D560).
- **Next free ADR number: D573.** Staging billing used D551–D572.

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

## Open questions (design §13, neither blocks the plan)

1. *(Answered: pictures become a referenced File node, or are described; design §5.4.)*
2. Should the script's conversation show on the canvas now (read-only), or is the link enough until the threads are combined?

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

- Full superpowers flow: design approved → `writing-plans` → execute. Specs say what, not how.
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
- If Cyril approves the design, invoke `superpowers:writing-plans` on it.
- If he changes it, edit the design first and recommit it.
