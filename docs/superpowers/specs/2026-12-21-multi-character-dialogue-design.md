# Two or more people talking in one clip

Status: design, 21 Dec 2026. ADR: D687 in roadmap §7.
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

### Several avatars on one script

Before this design a Script node used one avatar: the newest one connected to it. Connecting a
second quietly replaced the first, and anyone else had to be wired into each prompt node by hand
(D436). With this design a Script node takes one avatar per cast member.

- **Joined by id.** Each Avatar node connected to the script is the cast member with the same
  `avatarId`. With one avatar connected, everything behaves as before.
- **Connecting adds, never replaces.** When a script is added to a canvas, the lead's avatar and
  the rest of the cast's land connected (refining D479, where the rest landed unconnected). An
  avatar dropped on a script that already has one goes to the next place in the stack.
- **A script with no saved cast** uses only its newest avatar, as before, and the Script node says
  so on the others.
- **An avatar the cast does not have.** The Script node shows it as "Not in this script's cast",
  with a picker of the cast members who have no avatar yet. Picking one sets that cast member's
  `avatarId` in the script, the same field the script page sets.
- **Two avatars for one cast member.** The newest wins, as today, and the older one is shown as "Not
  used: Ramya already has an avatar".
- **Reads stay flat.** The prompt node's upstream reads every avatar edge of the script in one query
  and the avatars in parallel. The browser reads them from the client's avatar list query, never
  one request per avatar.

### In this shot, per person

The single "In this shot" switch becomes a **People** list on the prompt node, one row per avatar
the script brings. It replaces `PresenterSwitch` everywhere it showed (the Multishot and Shot prompt
focus views), so the switch looks and behaves the same on every screen. Video Gen never had the
switch; it follows the people in the shot instead: a model is unavailable when it cannot take any
of their faces, and the presenter notes and the default voice apply only when one person is in.

Each row has the face, the name, the switch and one line saying why it is on or off:

| State | Switch | Line under the name |
|---|---|---|
| The script puts them on screen in these shots | on | "On screen in S1 and S3, from the script" |
| The script keeps them out of every shot here | off | "Not on screen in these shots. Their lines are heard, not seen." |
| The script does not say who is on screen | on (D438) | "In every shot unless you switch it off" |
| Set by hand | as set | "Set by you" and a "Use the script's" link |

- **Default from the script.** A person is in the shot when the script puts them on screen in any of
  this node's shots, and out when it puts them in none. Where the script does not say, the D438
  default (on) stays. How it is worked out is below.
- **A choice by hand sticks**, per person, until "Use the script's" clears it.
- **Switched off with an on-camera line here:** the row says "Ramya has a line on camera in S2.
  With them switched off, it is said off-screen." The checks in §6 then place the line off-screen.
  Shots are named by the script's labels (S1, S2), as the script page names them.
- **Switched on with nobody's line:** no warning. A person can be in a shot without speaking.
- **Avatars wired straight into the node** (D436) are not repeated in People. They show in the
  node's input list above it, with their own remove control, and are always sent.
- **What switching changes.** An avatar switched off sends no picture, is left out of the cast block
  for this node, and cannot be named as on screen. Its lines stay, as off-screen.

### How the default is worked out, so it can be trusted

The default was set to always on (D438) because the earlier rule, "on only when the shot has an
on-camera line", guessed from the lines, and the lines reached the canvas as the narrator (fixed
later by D648). The new rule never guesses: it reads the script's on-screen lists by cast id, and
when anything it needs is missing, it says it does not know and leaves the person on.

One pure function, `inShotDefault`, used by the browser for the switch and by the server for the
request, so the switch always shows what is sent (the same pattern as D640's `isOffScreenSpeaker`):

```
inShotDefault({ castId, shots }) → { inShot: boolean, why: Reason }
  shots: for each of this node's shots, the script's on-screen cast ids, or null when not known
```

| Case | Result | Why shown |
|---|---|---|
| The avatar is not linked to a cast member | on | "Not linked to anyone in the script" |
| No shot of this node can be traced to a script shot | on | "The script doesn't say who is in these shots" |
| On screen in at least one known shot | on | "On screen in S1 and S3, from the script" |
| Not on screen in any known shot, but some shots are not known | on | "Not in S1 and S2; the other shots aren't in the script" |
| A known shot's text or line names them, but its on-screen list leaves them out | on | "S2 mentions Ramya" |
| Not on screen in any shot, and every shot is known | off | "Not on screen in these shots" |

- **Off only when certain.** The switch defaults to off in one case only: every shot of this node is
  traced to a script shot, and none of them has this person on screen or mentions them. When the
  answer is unsure, it stays on, because a person's face missing from a shot they are in gives the
  wrong person, which is worse than an extra face.
- **A shot is "known"** when the node's cut maps to a script shot (`seededFrom.shotIndexes`) and
  that script shot has an on-screen list. A cut added by hand on the Multishot node is not known.
- **The mention check uses names as a safety net only.** It can switch a person on, never off. It
  matches the whole name as words ("Woman 1" does not match "Woman 3"), without the cast's
  bracketed notes ("(Lead)").
- **Always read fresh.** The default is worked out each time from the saved script, never stored,
  so a script edited after the canvas was made is followed. Only a hand choice is stored.
- **Measured before release.** Prompt nodes where operators set the switch by hand are the answer
  key: the default must match their choice, and every mismatch is read before this ships.

Measured on production, 21 Dec 2026: 255 prompt nodes are fed by a script with an avatar, and on 101
of them an operator set the switch by hand. Every script had one avatar.

| | Matches the operator's choice |
|---|---|
| Today's default (always on) | 43 of 101 |
| This rule | 70 of 101 |
| When this rule says off | 34 of 41 |
| When this rule says on because the script puts them on screen | 9 of 23 |

The weak row is the last: operators switched off 14 people the script puts on screen. A scene
picture of that person already attached (a Composite or Image Gen made from the avatar) does not
explain it: with one attached, operators switched the person off 12 times in 23, and adding "off
when one is attached" to the rule leaves it at 70 of 101 ("off when any scene picture is attached":
71). Nothing else in the node tells these cases apart, so the rule stays as above, and these stay a
choice made by hand, which the row's "Set by you" keeps.

Run again on 22 Dec 2026 with the shipped `inShotDefault` on the same saved survey: 70 of 101, and
34 of 41 when it says off, the same as the rule measured above.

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
    to                         // enum: a person's handle, "camera" or "nobody"
    onScreen                   // false: the line is heard, not seen
    delivery                   // "cuts in, friendly"
    gesture                    // tied to a word: "open palm on 'apt'", or ""
    listeners: [{ who, does }] // who: enum of handles; "turns to Ram, mouth closed"
  }]
}
```

`runsInto` is worked out by code from the speaking time and the shot's length and stored on the line
(§6). Listeners belong to a line, not a shot (§13). A person's `look` and `voice` are fields of the
cast member: written once by code from the avatar's front picture, the cast description and the
avatar's voice, and editable on the script's cast card.

- **The writer never writes the words, and never picks the speaker.** It gets each line with an id,
  its speaker already set from the script, and its exact text. It only says where the line goes, who
  it is said to and how. Code fills in the speaker and the text from the id, so Tamil and English
  mixed in one line arrive exactly as the script has them.
- **Fixed lists.** `lineId`, `to` and `who` are schema enums, as `cutId` and mentions'
  `ref` are today. The writer cannot invent a person or a line.
- **Order.** `notes` stays last (D615), so the writer flags what it could not place after it has
  tried.
- **Ids are per write.** `L1`… are the line's position in the sequence's list when the write runs.
  The plan stores, beside each id, the speaker's cast id and the line's text as code filled them in,
  so a saved plan renders the same later. A plan whose stored text no longer matches the script says
  "The lines changed in the script. Write the prompt again."
- **Beside the camera.** PR #190 (open, 2026-12-22) adds `camera` and `cameraAt` to each beat: set by
  the operator, kept out of the writer's schema, and copied across a rewrite by the route. `speech`
  and `listeners` are the writer's, so they are written fresh on each write, but a refine of one shot
  must copy the other shots' `speech` and `listeners` the same way it copies their camera. Plan 2
  builds on that PR's `MultishotBeat` once it is merged.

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

As built (plan 3, D689): the pickers are on each line in the shot card, with a link to the
Multishot node for the words and the speaker, since the lines are read from there. The copilot's
line targets are not built yet.

## 9. The Multishot node

The node keeps the shots, their descriptions and lengths. The voiceover card and its speaker list
leave the node. The lines still come from the script; they are shown and placed only in the
Multishot prompt. The length warning on the node (D648) stays, counted per shot from the plan once
one exists, and from the whole list before that.

As built (D689): the voiceover card stays on the node. It is where the lines are read from and
where a speaker is picked. The prompt's breakup view shows the lines in their shots and hides the
whole-sequence card.

## 10. Before generating

- A person with a line but no avatar connected blocks the run: "Ram has lines but no picture."
- Two cast members whose looks read the same get a warning to edit one.
- A plan whose lines changed in the script asks to be written again (§5).

As built (D689): a person with lines and no picture does not block; their lines are heard
off-screen with a note. Two people whose looks read the same get a note from the writer step.

## 11. Storage

No migration. Every new field sits in JSON already stored:

- `look` on a cast member, in the script doc. Optional; docs saved before it read as empty.
- `castId` on a `VoLine`, in the node's data. Optional; lines without it are linked once (§4).
- `presenters` on a prompt node: the "In this shot" choice per avatar node id, only for people
  switched by hand. The old single `presenter` key is read as the choice for the script's lead, and
  cleared once the lead's switch is set or reset in the People list.
- `scriptId` on a Script node: the saved script it came from, so who is in each shot can be read
  for any script. Older nodes have it only inside `assets` or `storyboard`, and are read from there.
- `speech` and `listeners` on a beat, in the plan saved on each prompt version. Optional; a plan
  without them renders as today.

## 12. Voices

See §15: one voice reference per speaker on Seedance 2.5, described voices elsewhere.

## 13. Testing

- **Schema and checks:** every line placed once and in order; an on-camera speaker not on screen is
  moved off-screen; `runsInto` only to the next cut; timing across two cuts; listeners never the
  speaker.
- **Who is who:** a line's speaker comes from its cast id even when two people share a first name; a
  pasted script links by exact name and asks for the rest; a cast member without an avatar blocks.
- **Several avatars:** two avatars on one script each reach the prompt node; a second avatar for the
  same cast member does not replace the first person's; the "In this shot" default follows the
  script's on-screen lists, a hand choice sticks, and an old node's `presenter` key still applies to
  the lead; `inShotDefault` has a test for every row of its table, including a hand-added cut, an
  unlinked avatar and a shot whose text names a person its list leaves out; the browser and the
  server give the same answer for the same node; on a 300-node canvas the avatar reads stay one query plus one per avatar, not per node.
- **Prompt per model:** fixed expected output for Omni, Kling and Seedance, including a line that
  runs on and a voiceover line.
- **Old data:** a plan without speech and a node without cast ids render exactly as today.
- **Real clips:** a paid run on three Madras scenes (Café, Vending machine, College fest), today's
  request against this one. It needs a cost estimate and approval before it runs.

### What the first runs showed (21 December 2026)

**The writer, text only.** Ten scenes, twice each: 18 of 20 passed the checks. One put a line in the
wrong shot and one placed a line twice. Read by hand, three more marked a line as running on when it
fits its shot, so 15 of 20 were right.

**Clips.** Omni 1.2 at 360p, three scenes, today's request and this one, two takes each. All 12 clips
said every word, in order, in the right shot, with the right person's mouth moving. **This design did
not beat today's request on these scenes.** Each had one line per shot and one speaker per shot.

**Two speakers in one shot.** The café shot where Devi joins two others was generated 8 times in
production with today's request. Devi said her own line in 2 of the 8; in one of those another
person's face changed into hers. With this design's wording, the same pictures and the same scene
text, 6 of 6 new takes were right, with no face changing. The new takes are 360p, the production ones
1080p. **This is the case the design is for.** It is one shot, and its lines were written by hand in
the new form, not by the writer. Which part of the wording did it (the look, the listener, "Only X's
lips move", or no separate block at the top) was not separated.

**Three people, four lines.** A harder production shot (Nirmala, Alya and Devi, four lines in one 14 s
clip) was wrong in all 3 of the team's takes: a line missing and a look to the camera in one, Alya's
face turning into Devi's for the last line in two. With the new form, 2 takes at 360p had the right
speaker on every line. One still turned Alya's face into Devi's, at the close-up on her at the end.
Wording does not fix that face change; a still for that moment may.

**Off-screen lines.** In production, a line sent as "Voiceover, off-screen" was mouthed by the person
standing in the shot. This design's wording ("Nobody on screen speaks", both people told to keep their
mouths closed) did not stop it: 0 of 4 takes on Omni at 360p. A second wording gave the voice to "a
narrator who is not in the scene" and described the woman's lips as closed and at rest. It was better but
still 0 of 4 fully right: in 2 takes her lips moved only over the first words, in 2 she mouthed the
line. A third, much stricter wording (called a silent shot, lips and jaw described from the first frame
to the last, no voice in the first second, mouth movement listed under what to avoid) gave 1 clean take
of 2 on Omni, with a very slight parting of the lips in the other, and one clean take each on HappyWan
and H3 Max at 480p (sent as an "Avoid:" line, since neither has a negative field). **This is the form
the prompt uses**, with
leaving the line out kept as the fallback. Takes the team made of the same shot with no line in the request did not have the problem.

Changes this asks for:

- **An off-screen line from someone visible in the shot is sent as a silent shot.** The prompt calls the
  shot silent and says nobody in the picture talks, mouths, whispers or lip-syncs. It describes the lips
  and jaw of every person on screen as closed and still from the first frame to the last. It calls the
  voice a separate studio recording laid over the finished picture, which nobody in the shot hears or
  reacts to, and gives that voice no name from the cast. The first second has no voice. Talking, lip
  sync, moving lips, open mouth, visible teeth and jaw movement go into what to avoid: the negative
  field where the model has one, an "Avoid:" line where it does not. Code writes this form; the writer
  only marks the line as off-screen. If the takes still show moving lips, the fallback is to make the
  shot without the line and add the voice afterwards; how that voice is made is open (§15). An
  off-screen line over a shot with nobody in it is sent as today.
- **Every line carries both looks.** The speaker and the person spoken to are named with their picture
  and their look on each line, and everyone else on screen is told to keep their mouth closed.
- **Code works out `runsInto`** from the speaking time (`neededSeconds`) and the shot's length. It is
  not in the writer's schema.
- **Listeners belong to a line, not a shot.** With two lines in one shot, the speaker of one was also
  told to keep their mouth closed.
- **Omni's sound clause changes with the renderer.** `soundDesignClause` looks for `says on camera: "`
  and would add "Nobody speaks" to this design's wording.
- **Beats are matched to shots by `cutId`, never by position.** The writer once returned an extra
  beat; that is a failed check and a rewrite.

### Plan 2, as built (22 December 2026)

Built: the cast's look and voice (written once from the avatar's picture and voice labels, editable on
the cast card), lines by id with their speaker joined by cast id or exact name, the writer placing
them per shot, the check with one retry and the fixes in code, the speech written into each shot by
code, each speaker's voice on Seedance 2.5, the silent shot with its avoid words, and a refused
generation when the script's lines changed since the prompt was written.

Found when reading the prompts each model is sent, before any take:

- **Kling's 512 characters are tight with dialogue.** A three-person shot with one line, a gesture and
  a listener came to 528 characters. Kling now gets a short form: a shorter silent-shot opening (the
  same rules), the person spoken to named with their picture only, and one "Everyone else stays
  silent, mouth closed." The Kling writer is told that a beat holding lines shares its 512 with the
  speech and should stay at about one sentence of action. A shot that still does not fit is refused
  with the usual message.
- **A line said to someone the script keeps out of the shot** names them without their picture
  ("to Ram, who is out of frame"), so the picture does not bring them into the shot.
- Wording: a gesture says whose it is ("Ramya's gesture: open palm on 'apt'."), a line to the lens
  reads "says on camera straight to the camera", and a person on screen who is not speaking "stays
  silent, mouth closed".

Not yet run on real shots: the takes of Task 11 (Omni at 360p and Seedance 2.5 at its lowest
resolution, on the vending-machine, three-person and curd shots) wait for a cost estimate and
approval. Seedance's per-speaker voices, and Kling's short form, have no take yet.

## 14. Not in this design

- Making each line as a voice first and cutting to it (prototype direction B).
- Lip-matching a line onto a finished clip (prototype direction C).
- Lines on the Multishot node's shot cards (prototype direction A).

## 15. Decided (22 December 2026)

- **An off-screen line whose speaker is in the shot** is handled when the prompt is written: the shot
  is sent in the silent-shot form (§13). No separate voice is made in the app. If a take still shows
  moving lips, the shot is made again or its voice is changed afterwards with Change voice.
- **Who a line is said to** is the writer's call on each write (`to`). The script does not record it.
- **Several speakers' voices.** On Seedance 2.5, each speaker's own voice goes in as an audio
  reference (at most 10, 30 s in all), and each line names the reference it is said in. On every other
  model, each line describes its speaker's voice in words: gender, age, accent and background, from
  the cast and the avatar's voice. Change voice fixes the voice afterwards where needed.
- **A voice per person on Kling** is not used: the request for it is not confirmed in Kling's
  documentation. Kling gets described voices, as Omni does, until it is.
- **Two people speaking at once** does not happen: lines are said one at a time, in script order. An
  interruption is the next line starting as the last one ends.
- **A narrator line** involves no character: nobody on screen speaks while it plays.
