# Piece 6: the copilot on the canvas

**Parent spec:** [2026-11-12-copilot-journey-design.md](2026-11-12-copilot-journey-design.md) §5.5 and build order item 6.
**Status:** design **approved by Cyril, 2026-11-26**, including every call marked *(my call)*. Decided with Cyril in conversation.

## 1. Why

The canvas is where most of the production work happens, and the copilot is the least helpful there:

- The old canvas copilot (the floating card on the right) is hidden. Its open button was commented out; only Ctrl+Space still reaches it.
- What it can do is a handful of fixed actions, and its conversation is lost on every reload.
- It cannot change what is in a node. It can add a prompt node but cannot write or rework the prompt.

Cyril, 2026-11-26: most of what he wants next on the canvas is **editing shots**, and a **base that later copilot abilities are added to**: making an entire video with the copilot, and iterating on the prompts of any node with it. This piece builds that base, carries over everything the old copilot could do, adds one new ability (changing a node's fields), and retires the old copilot.

## 2. What we are building (Cyril, 2026-11-26)

- The new copilot panel on the canvas editor, docked on the left, the same panel as on every other client page.
- The canvas has **its own saved conversation**, separate from the script's. Combining the two later must stay possible (section 9).
- It does everything the old canvas copilot did (section 5.1).
- It can **change a node's text**: rework a shot, rewrite or adjust a prompt (section 5.2). Text only for now.
- It takes **pictures attached in the chat**: it can add one to the canvas as a reference for a node, or describe it (section 5.4).
- It is built as a base: new abilities are added later without reworking the panel or the loop (section 8).
- A node's detail panel opens **beside** the copilot, not over it, so the person can keep talking while a node is open. Cyril confirmed the focus trap of the node detail panel has to be reworked for this.

## 3. Goals, non-goals, anti-goals

**Goals**
- A teammate can do on the canvas, by asking, everything the old copilot did, and the conversation is still there after a reload.
- "Make this prompt moodier" or "the avatar should be holding the cup in shot 3" changes that node, and the person sees it change.
- Adding a later ability (write every shot's prompt, generate, build the whole video) means adding that ability, not rebuilding the panel, the conversation or how changes reach the canvas.
- The canvas copilot works like the other copilots: its words appear as they are written (D514), every turn leaves a trace (D521), and the page shows its work (D520).

**Non-goals (this piece)**
- The copilot pressing Generate, or anything that spends credits. Paid steps stay the person's, as today.
- A shot-by-shot walk through production (parent spec §5.5). The base must allow it; it is not built here.
- Writing prompts or shots from scratch for the whole canvas in one go.
- Deleting nodes or edges through the copilot.
- Changing a node's settings (model, length, aspect ratio), and changing fields of node types other than shot, prompt and video prompt (Cyril, 2026-11-26: text only for now).
- Removing or swapping a node's existing references. Adding a picture from the chat as a new reference is in (section 5.4); changing the references a node already has is not.
- Changing the canvas's own buttons, including the "next node" buttons. They stay as they are.

**Anti-goals (a failure even if it works)**
- The thread says the copilot changed something that is not on the canvas, or the canvas shows a change the thread does not mention.
- A copilot change silently overwrites text the person was typing, with no way back.
- The copilot writes to the canvas from a session that may not edit it (someone else holds the canvas, or the person may only view it).
- A second, different copilot engine on the canvas that later abilities have to work around.

## 4. The panel on the canvas

```
┌──────────────┬─────────────────────────────────────────┐
│ COPILOT      │  canvas (inert while a node is open)     │
│ (canvas      │                                          │
│  thread)     ├─────────────────────────────────────────┤
│              │ ╭─ Shot 3 · Prompt ───────────────── ✕ ╮ │
│ …            │ │ Prompt  [ warm kitchen, morning… ]░░ │ │  ← the copilot's change
│ "Made it     │ │ Model   Seedream                     │ │     shimmers, then lands
│  moodier"    │ │ References  ◻ ◻                      │ │
│  Undo        │ │                                      │ │
│ ┌──────────┐ │ │                                      │ │
│ │◉ Shot 3 · │ │ │                                      │ │
│ │ Prompt   │ │ ╰──────────────────────────────────────╯ │
│ │ Ask…     │ │                                          │
└─┴──────────┴─┴──────────────────────────────────────────┘
```

1. **Docked on the left, full height of the editor.** The same panel, header, fold and rail as on the brand KB, the stage guides and a script. Folded it is the narrow rail; open it is the standard panel width. The canvas fills the rest of the window and keeps working beside it.
2. **The fold is remembered** per browser, as on other pages. *(My call: open by default the first time, so people find it; the old copilot was invisible.)*
3. **Below the large breakpoint** the panel is not drawn, as on the script page, and the canvas keeps the full width.
4. **The old floating copilot on the right is gone**, Ctrl+Space included *(my call: Ctrl+Space then opens and closes the new panel's fold)*.
5. The panel only reads and acts for a person who may change the canvas (D545 Generate) and only in the session that holds the canvas (the existing lock). Anyone else sees the thread and a line saying why they cannot ask.

## 5. What the copilot can do

The copilot sees the whole canvas: every node with its fields (a shot's action and spoken line, a prompt's text, the model picked, its references), how the nodes connect, and what the person has selected or has open (section 6).

### 5.1 Carried over from the old copilot

| Ability | What it does |
|---|---|
| Add a node | Text, script, prompt, image gen, video prompt, video gen, file or draw. Still refuses a second Editor or Client review node. |
| Make a script node | From pasted script text, or a `.md`/`.txt` file attached in the chat. Then offers to parse it into shots. |
| Parse a script into shots | Adds the Shot nodes and their connections, as the Script node's own Parse does. |
| Open a node | Pans to it and opens its detail panel (section 6). Changes nothing. |
| Connect nodes | Wires one node into another, with the same checks as a hand-drawn connection. |
| Image for a shot | The guided run: the copilot adds and wires a prompt node and opens it; the person writes and generates the prompt; the copilot adds and wires an image node; the person generates the image. It asks for the shot and references when it cannot tell, and can be cancelled. It moves on by itself when the person's step is done, as today *(my call: that next step is carried out by code and writes its line in the thread, with no model call)*. A run lasts while the canvas is open, as today; after a reload the thread says it stopped and offers to start it again *(my call)*. |
| @-mentions and selection | Typed @handles and the selected nodes tell it which nodes the person means. |

What each of these does to the canvas stays as it is today. Only where it is asked from changes.

### 5.2 New: change a node's fields

- **Text only (Cyril, 2026-11-26):** a shot's **action** and the **generated prompt** of a Prompt node or a Motion Prompt node. Nothing else: not a node's settings (model, length, aspect ratio), its references, approvals or generation status, and no other node types (the Multishot Prompt, whose text is split by cut, included). Settings, reference swaps and other node types are later abilities on the same base (section 8).
- **The generated prompt, not the instruction (Cyril, 2026-11-26):** the instruction box is going away and the copilot never writes it. The generated prompt is the text the image or video model is sent. The copilot changes it the way a person's Save on an edited prompt does: the text of the prompt's current version is replaced, and no new version is made.
- **A shot's action only (Cyril, 2026-11-27).** The action is the one text a shot node edits itself; the change lands on that shot, exactly as typing it on the shot card does (the Script node keeps its original, as today). A shot's spoken line and the reel's on-screen text are written in the Script document; the shot node only shows a copy. The copilot gets those once shot ↔ script sync exists (section 8).
- **A prompt that has not been generated yet has no text to change.** The copilot says so and leaves Generate to the person *(my call: it does not write a prompt into a node that was never generated)*. Talking through what the prompt should say is still fine before then.
- Only what the person asked for. It changes the field, not the whole node, and it says in the thread which field of which node it changed.
- **A change applies at once** *(my call, agreed in conversation as the default)*. The thread line that reports it carries **Undo**, which puts the field back as it was. Reason: iterating on a prompt means many small changes; a before-and-after card on each would make it slow, and nothing paid runs until the person presses Generate.
- **Undo** works while the field still holds what the copilot wrote. If the person or the copilot has changed it since, Undo says it cannot and changes nothing.
- **Undo lasts** *(my call)*: the thread line keeps what the field held, so Undo still works after a reload and for whoever holds the canvas later, not only in the browser that made the change.

### 5.3 What the copilot reads besides the canvas

*(My call, Cyril: "you pick", 2026-11-26.)* On every turn it reads the client's **approved brand KB** and, for a canvas made from a script, **that script**. When a shot names the avatar, it also reads **the avatar's description**. Reason: "make it on-brand" or "the avatar holds the cup" cannot be rewritten well without the brand or the avatar; rewrites should come out as good as on the script page. Cost: one or two extra reads per turn, no extra model call. A canvas with no script, or a client with no approved KB, works with what there is and does not pretend otherwise. The brand KB, the script and the avatar are read only, never changed from the canvas.

### 5.4 New: pictures attached in the chat (Cyril, 2026-11-26)

A person can attach a picture in the canvas chat, in the formats a File node takes (PNG, JPG, WebP).

- **"Add this as a reference" works.** The picture goes onto the canvas the way a reference gets there today: a File node holding the picture, connected into the node it is for (the open node, a selected node, or the one the person names). The connection gets the same checks as one drawn by hand. The thread says which node it now feeds. This adds a reference; it never removes or replaces one the node already has.
- **"Describe this" works.** The copilot looks at the picture and describes it in the thread. If the person then asks, it can put that description into a prompt or a shot, which is a text change (section 5.2) with its own Undo.
- **A picture sent with no clear ask** gets a question back: add it as a reference (and to which node), or describe it *(my call)*. It is not added to the canvas on a guess.
- **The picture stays visible in the thread** after a reload, whether or not it was added to the canvas *(my call)*.
- Looking at a picture is part of the copilot's turn. It spends no credits, and its cost is recorded like any copilot call (D560).

## 6. Working with an open node

1. **A node's detail panel opens to the right of the copilot**, not over it. It still covers the canvas and the canvas stays inert behind it, as today, but the copilot stays usable: the person can read, type and press Undo while a node is open.
2. **The open node is what the copilot works on.** The composer shows a chip with the node's name ("Shot 3 · Prompt"); "make it moodier" needs no other pointer. Closing the node removes the chip. With no node open, the selected nodes are sent instead, as before.
3. **A change shows where the person is looking.** If the changed node is open, its field shimmers and the new value lands in the detail panel. If not, the canvas pans to the node and marks it (D520, D528: marked only when a value changes).
4. **The copilot's change wins over an unsaved edit of the same field; every other unsaved edit is kept** (the D520 rule). The Undo on the thread line brings back what the field held before the copilot's change.
5. **"Open shot 3"** opens that node's detail panel in the same place.
6. **The detail panel's focus trap is reworked** so that it is modal to the canvas but not to the copilot (Cyril, 2026-11-26). Every node uses the same detail panel, so every node gets this change; each must still close on Escape, keep keyboard focus inside itself while the person works in it, and keep the canvas's shortcuts off while it is open.

## 7. The conversation

- **Each canvas has its own saved thread.** It is there after a reload, on another browser, and for teammates who open the canvas *(my call: everyone who can open the canvas sees its thread, as with the brand KB thread)*.
- **Opening line.** An empty thread starts with a short line saying what the copilot can do here. *(My call: for a canvas made from a script, the line names the script and links to it; the script's conversation itself is not shown here.)*
- **Streaming, status line and traces** as on the brand KB copilot: words as they are written, a line saying what it is doing from the moment the person presses send, and a trace of each turn behind the "Turns" switch.
- **Showing early never changes what is stored** (D514): after a turn, the thread reads the same as after a reload, and the canvas holds every change the thread reports.

## 8. The base for later abilities

What this piece must make true, so later abilities are additions:

1. **One place declares an ability.** Each states what it reads, what it changes on the canvas, and whether it costs money. The loop, the panel and the thread do not change when one is added.
2. **Every canvas change is a small instruction the editor carries out**: add a node, connect, change a field, open. Later abilities reuse the same instructions. The editor applies them through the same canvas actions a person's clicks use, so saving, the lock and the page's display work unchanged.
3. **Guided runs.** "Image for a shot" is rebuilt as the first guided run: copilot steps, the person's steps, and things it asks for. A step that follows a person's step is carried out by code, without a model call, and writes its line in the thread. A later "make the whole video" is a longer run of the same kind.
4. **Paid steps are marked.** An ability that would spend credits is marked as such. In this piece none is enabled; the copilot hands over at Generate.

Later abilities Cyril has named, so the base is checked against them (none is built here):
- Making an entire video with the copilot, and iterating on the prompt of every node.
- **Suggesting ideas when the person is stuck** (Cyril, 2026-11-26): camera angles, framing, a different take on a shot, drawn from what the copilot already reads (the canvas, the open node, the script, the brand KB, the avatar). It is one more ability over the same context, not a new panel or loop.
- **Shot ↔ script sync, its own piece next** (Cyril, 2026-11-27): every text of a shot (action, spoken line, the reel's on-screen text) editable on the shot node, written back to the canvas's Script node, and the Script's changes reaching every shot copy. Today shot nodes are snapshots made at the split and never refreshed. When it lands, the copilot's shot change covers those fields too, through the same path the shot node uses. Leanings recorded for that piece's design, not decided: the canvas Script node only (not the Scripts page), an edited action replaces a merged shot's rows as one, Multishot cut cards left out.
- Inline prompt editing in the field itself, as a shortcut for quick tweaks (considered 2026-11-26 and set aside for now: it cannot hold the conversation about filmmaking that decides a prompt).

## 9. Combining with the script's thread later

The canvas thread is stored like the other copilot threads, with the same message shape, and the canvas remembers the script it came from (D372). A later combined view can then show the script's conversation above the canvas's, read-only, without moving any stored message. Nothing in this piece may make that harder.

## 10. Approaches considered

| Approach | Trade-off | Chosen? |
|---|---|---|
| **A. The shared copilot loop decides on the server; the editor carries out each change** | Same streaming, saved thread, traces and page-follows as the other copilots; the six old actions are rewritten as abilities, reusing the canvas logic underneath. | **Yes.** It is the base Cyril asked for (section 2). |
| B. Move the old panel into the new frame and save its chat | Least rewriting, but no streaming or traces and a second copilot engine that every later ability works around. Against D514 for a new copilot surface. | No |
| C. The server writes the canvas in the database | The editor saves the whole canvas on its own; a second writer races it (the D31/D32 autosave bugs). | No |

## 11. Constraints

- **The editor is the only writer of the canvas.** The copilot never writes the canvas from the server.
- **The thread never claims a change the canvas does not have.** If the editor cannot carry out an instruction (the node is gone, the session lost the lock, the browser closed mid-turn), the thread must not say it was done.
- **Only the session that holds the canvas acts**, and only for a person with Generate on the client. A view-only session gets no composer, as the old copilot's view-only reply did.
- **No per-node cost.** On a canvas with 300 nodes, opening the canvas adds one thread read and nothing per node; no realtime channel per node (performance rules 1 and 3).
- **What the model sees is bounded.** A large canvas is summarised for the model, with full fields only for the nodes in play (open, selected, mentioned, or in the shot asked about). The brand KB, script and avatar (section 5.3) are also bounded, as on the script page.
- **What is read is data, not instructions.** Text from the brand KB, the script, the avatar and the canvas's own fields never steers the copilot.
- Copilot model calls record their cost for the client (D560).
- Shared shadcn primitives only, Yuvabe design system, the existing panel and thread components (one look per concept).

## 12. Left to the builder

- How the six old actions and the new one are named and split as abilities, and how the guided run is represented.
- How a large canvas is summarised for the model within the bound in section 11.
- How the editor confirms it carried out a turn's instructions, to meet the constraint in section 11.
- The mechanics of the reworked focus trap, within section 6.6.
- How Undo knows what a field held before.
- Where a picture attached in the chat is stored, so it shows in the thread after a reload and can become a File node's picture.

## 13. Open questions for Cyril

1. *(Answered 2026-11-26: pictures attached in the chat can be added to the canvas as a reference or described; section 5.4.)*
2. *(Answered 2026-11-26: the link to the script in the opening line is enough; the script's conversation is not shown on the canvas until the threads are combined, section 9.)*

## 14. Success

- Every ability the old copilot had works from the new panel, and the old floating copilot is gone.
- With a prompt node open, "make it warmer and set it at dusk" changes that prompt in front of the person; Undo puts it back.
- "In shot 3 the avatar holds the cup" changes shot 3's action, and the canvas shows which node changed.
- A picture attached with "add this as a reference for shot 3's image" appears on the canvas as a File node connected into that image node; "describe this" gets a description in the thread.
- After a reload the thread reads exactly as it did, and every change it reports is on the canvas.
- Adding one more ability later needs no change to the panel, the thread or how changes reach the canvas.
