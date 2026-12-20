# Two or more people talking in one clip

Status: design, 21 Dec 2026. ADR: D657 in roadmap §7.
Prototype (four directions, A to D, in a copy of the platform screen): design folder
`CreativeOS/MultiCharacterDialogue/dialogue-prototype.html`.

## 1. The problem

In the Madras Sarees reels, 140 of the 217 extra tries were talking or group shots. When a clip
has more than one person in it, the video model has to get these right, and today it often does not:

- **Who speaks.** The model picks whose mouth moves. In group shots the line comes from the wrong
  person, or both mouths move.
- **To whom.** A line has a speaker but no listener, so eyes go to the camera or to the wrong person.
- **Where the line falls.** All lines sit in one block above the shots (D307), and the model picks
  where each lands. On Kling through fal they reach only the first shot's entry.
- **Who is who.** A speaker reaches the canvas as a name ("Ramya"), and the video model gets one
  roles line at the top ("reference image 2 is a person, Ram"). A name only works if the model can
  tie it to a picture, and that tie is weakest in group shots.
- **Lines heard over a cutaway**, with nobody on screen to say them, look the same in the request as
  lines said on camera.
- **Listeners** do nothing, or copy the speaker. **Hands** keep moving for the whole line.

## 2. The decision in one line

The lines are written into each shot when the Multishot prompt is generated. The Multishot node only
sets the shots and their lengths. Who is who comes from the script's cast, by id, never by name.

## 3. Flow

```
Script (cast with avatar ids; each line with voSpeaker, D648)
   │  added to a canvas: each line keeps its cast id
   ▼
Multishot node: shots and lengths only
   │  "Generate prompt"
   ▼
Writer (text model, structured output)
   gets: shots, the cast block, the lines with ids (speaker already set)
   returns per shot: text, mentions, speech[], listeners[]
   ▼
Checks in code (one retry with feedback, then notes)
   ▼
renderPlan: code builds each shot's prompt in the model's own format
   ▼
Video model
```

## 4. Who is who: the script's cast is the one list

The script already has a cast (`castMemberSchema`): an `id`, a `name`, a `description`, a `manner`
(D623) and the `avatarId` of the client Avatar this person is. Each script shot records whose voice
says its line (`voSpeaker`, D648). This design uses those ids end to end and stops matching by name.

- **On the canvas.** When a script is added to a canvas, each line (`VoLine`) keeps the cast id of
  its speaker (`castId`), beside the printed name. An Avatar node on the canvas is joined to a cast
  member by `avatarId`. Nothing is matched by spelling.
- **Look, to tell people apart.** Each cast member gets a short `look` ("woman, long black hair, pink
  kurta"), written once from the avatar's front picture the first time a write needs it, and editable
  on the script's cast card. It is for telling people apart in one shot, not for describing them.
- **Lines with no cast id.** A canvas made before this, or a script pasted straight onto a canvas,
  has speaker names only. A name that matches exactly one connected avatar is used. Anything that
  matches none or more than one is shown once on the Multishot prompt, to link by hand, and saved on
  the line. After that it is never matched again.

### What the writer gets

A cast block in the brief, built by code:

```
People in this clip. Only these may speak, be spoken to or listen:
@ramya: Ramya, woman, long black hair, pink kurta. Pictures: her front, her profile sheet.
@ram: Ram, man, short hair, navy t-shirt. Pictures: his front.
```

The handles are the cast's own, and they are the same handles the roster already uses for the
pictures (D619), so a person and their pictures share one handle.

### What the video model gets (built by code, never by the writer)

- The first time a person appears in a shot, they are named with their picture and look: "Ramya
  (reference image 1, the woman in the pink kurta) speaks to Ram (reference image 2, the man in the
  navy t-shirt)". After that in the same shot, the name alone.
- A shot with a line on camera ends with "Only Ramya's lips move."
- The roles line (D443) stays, since it names every picture sent.

## 5. The writer's schema

`MULTISHOT_PLAN_SCHEMA` gains two fields on each beat. Everything else stays as it is.

```
beat {
  cutId, text, mentions        // as today; text is action only, never a quoted line
  speech: [{
    lineId                     // enum of the lines' ids for this write: "L1", "L2", …
    to                         // enum: a cast handle, "camera" or "nobody"
    onScreen                   // false: the line is heard, not seen
    runsInto                   // enum: the next cut's id if the line carries on, else null
    delivery                   // "cuts in, friendly"
    gesture                    // tied to a word: "open palm on 'apt'", or ""
  }]
  listeners: [{ who, does }]   // who: enum of cast handles; "turns to Ram, mouth closed"
}
```

- **The writer never writes the words, and never picks the speaker.** It gets each line with an id,
  its speaker already set from the script, and its exact text. It only says where the line goes, who
  it is said to and how. Code fills in the speaker and the text from the id, so Tamil and English
  mixed in one line arrive exactly as the script has them.
- **Fixed lists.** `lineId`, `to`, `who` and `runsInto` are schema enums, as `cutId` and mentions'
  `ref` are today. The writer cannot invent a person or a line.
- **Order.** `notes` stays last (D615), so the writer flags what it could not place after it has
  tried.
- **Ids are per write.** `L1`… are the line's position in the sequence's list when the write runs.
  The plan stores, beside each id, the speaker's cast id and the line's text as code filled them in,
  so a saved plan renders the same later. A plan whose stored text no longer matches the script says
  "The lines changed in the script. Write the prompt again."

## 6. Checks in code after the writer returns

- Every line is placed exactly once, in script order. A line that runs on is placed once, in the
  shot where it starts.
- An on-camera line's speaker must be on screen in that shot (the script's on-screen list, D640). If
  not, code makes it off-screen and says so in the notes.
- `runsInto` must be the next cut. The next cut's prompt then gets "Ram's voice goes on, off-screen.
  Nobody on screen speaks."
- Timing is checked per shot with the speaking-length rule (D648); a line that runs on counts its own
  shot plus the next.
- Listeners must be on screen in that shot, and never the speaker.
- Problems go back to the writer in one retry, the same way mentions do (D619). What still fails is
  dropped with a line in the writer notes. A plan that fails the checks is never saved half-fixed.

## 7. Building the prompt

`renderPlan` builds each shot's entry from `text`, then `speech`, then `listeners`, in each model's
own format (Omni, Kling, Seedance and the rest). The wording is fixed and the same every time:

```
Ramya (reference image 1, the woman in the pink kurta) speaks to Ram, on camera, warm and quick:
"…". Only Ramya's lips move. Open palm on "apt". Ram listens: turns to her, mouth closed.
```

- **Kling.** Each shot's entry carries its own lines, not only the first.
- **The block above the shots** (`withSequenceVoiceover`) is not sent for a plan that has speech.
  Plans saved before this have none and keep rendering with the block until written again.
- **Length.** Speech counts toward each model's per-shot limit (Kling's 512 characters), checked as
  today. When a shot is over, the writer notes say which one, and nothing is cut silently.
- **Voiceover.** A narrator line is `onScreen: false`, `to: "nobody"`, and is rendered as
  "Voiceover: …" in its shot, with "Nobody on screen speaks."

## 8. Changing lines

- **Who it is said to, on camera or off-screen, delivery, which shot:** pickers on the line inside
  the plan's shot card. Code changes the plan and builds the prompt again. No model call, no cost.
- **Who says it, and the words:** in the script, the one place they live. The line in the plan shows
  a "Change in the script" link. The next write picks the change up.
- **Rewrite one shot** (exists today): keeps that shot's lines unless the note asks to change them.
- **Copilot:** it can move a line, change who it is said to or how, and rewrite a shot. Each line is a
  target (`CopilotTarget`), so each change shows on the page as it lands (D520), and each turn is
  traced (D521).

## 9. The Multishot node

The node keeps the shots, their descriptions and lengths. The voiceover card and its speaker list
leave the node. The lines still come from the script; they are shown and placed only in the
Multishot prompt. The length warning on the node (D648) stays, counted per shot from the plan once
one exists, and from the whole list before that.

## 10. Before generating

- A person with a line but no avatar connected blocks the run: "Ram has lines but no picture."
- Two cast members whose looks read the same get a warning to edit one.
- A plan whose lines changed in the script asks to be written again (§5).

## 11. Storage

No migration. Every new field sits in JSON already stored:

- `look` on a cast member, in the script doc. Optional; docs saved before it read as empty.
- `castId` on a `VoLine`, in the node's data. Optional; lines without it are linked once (§4).
- `speech` and `listeners` on a beat, in the plan saved on each prompt version. Optional; a plan
  without them renders as today.

## 12. Voices

Each avatar's saved voice (D293, D301) stays as it is. Applying a voice after generation assumes one
voice for the whole clip, which does not hold when two people talk. This design does not change how
voices are applied; until that is decided, a clip with two speakers keeps the model's own voices.

## 13. Testing

- **Schema and checks:** every line placed once and in order; an on-camera speaker not on screen is
  moved off-screen; `runsInto` only to the next cut; timing across two cuts; listeners never the
  speaker.
- **Who is who:** a line's speaker comes from its cast id even when two people share a first name; a
  pasted script links by exact name and asks for the rest; a cast member without an avatar blocks.
- **Prompt per model:** fixed expected output for Omni, Kling and Seedance, including a line that
  runs on and a voiceover line.
- **Old data:** a plan without speech and a node without cast ids render exactly as today.
- **Real clips:** a paid run on three Madras scenes (Café, Vending machine, College fest), today's
  request against this one. It needs a cost estimate and approval before it runs.

## 14. Not in this design

- Making each line as a voice first and cutting to it (prototype direction B).
- Lip-matching a line onto a finished clip (prototype direction C).
- Lines on the Multishot node's shot cards (prototype direction A).

## 15. Open questions

- Should the script ask who each line is said to, or should the writer work it out each time?
- How should two speakers' saved voices be applied to one clip?
- On a model that takes a voice per person, should the voice travel with the person's picture?
- When two people speak over each other, what should the shot do?
