# Lines in their shots, plan 3: changing a placed line (D686 §8–§10, D688)

**Goal:** the operator changes where and how a line is said without a new write: who it is said to,
on camera or heard off-screen, how it is said, and which shot. Two people who look the same, and a
speaker the cast does not have, are pointed out.

**Spec:** [2026-12-21-multi-character-dialogue-design.md](../specs/2026-12-21-multi-character-dialogue-design.md) §8–§10.
Built on plan 2 (same branch, `feat/multi-character-dialogue`).

## Global constraints

- Controls are shadcn primitives (`Select`, `Button`); the delivery is an `EditableField`.
- Changing a line makes no model call and costs nothing. The plan changes in code and the prompt is
  built again from it; the change is an unsaved edit until Save (`planIsDirty`).
- The words and the speaker of a line are changed on the Multishot node, where the lines live.

## Task 1: the edits, in code

**Files:** create `src/lib/dialogue/edit.ts`, `src/lib/dialogue/__tests__/edit.test.ts`; modify
`src/lib/nodes/multishot-plan.ts` (`planIsDirty`).

- `lineShots(plan, lineId)`: the shots a line may move to and keep the script's order, from the
  shot of the line before it to the shot of the line after it.
- `lineTargets(plan, lineId)`: the camera, nobody, and everyone in the clip but the speaker.
- `canBeOnCamera(plan, lineId, cutId)`: the speaker has a picture and the shot does not leave them out.
- `setLineChoice(plan, lineId, { to?, onScreen?, delivery? })`: only the choices given; a line that
  cannot be seen in its shot stays off-screen.
- `moveLine(plan, lineId, cutId)`: in script order in the new shot; a move outside `lineShots` is
  refused; the moved line no longer runs on, and no line runs on into a shot that now has lines; a
  line moved where its speaker is not on screen is heard off-screen.
- `beatLineRows(plan)`: each shot's lines with what their pickers offer.
- `planIsDirty` counts a beat's `speech`.

## Task 2: the pickers on the shot card

**Files:** create `src/components/nodes/multishot-beat-lines.tsx`; modify
`multishot-beat-card.tsx` and `multishot-prompt-focus-view.tsx`.

- Each line in the shot card: the speaker (or "Voiceover"), the words, and pickers for "On camera" or
  "Heard off-screen" (not for a narrator; "On camera" only where the speaker can be seen), who it is
  said to (only when on camera), the shot (only when it may move), and how it is said.
- "Runs on into the next shot." under a line that does.
- A link to the Multishot node for the words and the speaker.
- On a plan with lines the "Voiceover · whole sequence" card is hidden: the lines are in their shots.

## Task 3: a changed speaker, and notes

**Files:** `src/lib/dialogue/lines.ts`, `src/lib/dialogue/types.ts`, `src/lib/nodes/multishot-plan.ts`,
`src/components/nodes/vo-lines-editor.tsx`, the Multishot prompt route.

- A speaker changed on the Multishot node drops the line's old cast id; in `dialogueLines` a name that
  plainly names another cast member wins over an old id (a name two people share keeps the id).
- Each stored line keeps `saidBy`, the speaker as the line named them; `planLinesStale` reports a
  changed speaker as well as changed words.
- Writer notes: two people whose looks read the same (`sameLookNotes`); a speaker the cast does not
  have is picked on the Multishot node.

## Left out, and why (D688)

- **The voiceover card stays on the Multishot node.** The lines are read from there for every write,
  and it is where a speaker is picked; moving it means moving where the lines live.
- **A person with lines and no picture does not block the run.** Their lines are heard off-screen,
  with a note (plan 2's fix in code); blocking would stop a clip the operator may want as it is.
- **The copilot's line targets** (§8, `CopilotTarget` per line) wait for the canvas copilot's next
  substantial change, as the copilot rules say.

## Checks

`npx tsc --noEmit`; `npx vitest run src/lib/dialogue src/lib/nodes src/components/nodes multishot-prompt/route`;
`npx eslint` on the changed files. A look on dev needs a plan with lines, which needs one written
(a few cents of writer calls).
