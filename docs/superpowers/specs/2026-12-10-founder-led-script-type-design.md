# Script types: Founder-led first (D623)

## 1. Why

Five Jackfruit365 founder-led reels were made in production. Operators changed the same things by hand, shot after shot:

- They wrote the same set into every speaking shot. The one reel that changed set between speaking clips needed the most retakes (17 on one clip).
- They took product close-ups and b-roll out of speaking clips and made them separate clips, joined in the edit.
- They added the speaker's manner to each shot: "legs crossed", "casual hand gestures according to dialogue", "calm instructional expression", "steady static".
- They had the speaker show what the line names: a phone with the reviews, the whole fruit.
- They made clips longer to fit the line (5 s to 10 s, 8 s to 10 s) instead of cutting words. The final speaking clips run at about 2.2 words a second.
- They asked for continuation between speaking clips, never transitions.

52% of the founder shot prompts were edited before sending. The research (findings and frames) is kept outside the repo, in the Script type findings document.

Two of the findings were already handled: a referenced person or product is named, never described (D441, D491), and the founder's voice is put on after generation.

## 2. What changes

### 2.1 The script has a type

`ScriptDoc.scriptType`: `"founder-led"` or `null`. It is defaulted, so every stored script reads as none, and it lives in the doc (no migration). The known types are listed in `src/lib/scripts/script-types.ts`. Each type researched later is added there, with its copilot rules and its writer layer.

- **Writing a new script.** The Founder-led format on the menu (`formats.ts`) sets the type. The format the person chose decides; the draft's own format word is the fallback.
- **Pasted scripts.** The import reads the type: founder-led when one real person from the brand speaks to camera in most shots. When the paste does not name the type itself, the import still sets it, but adds an item to confirm (tied to the `scriptType` path) and asks in the reply. Changing or clearing the type settles that item.
- **Editing.** The type is a field (`scriptType`, by label or id; empty clears it). It is shown as a picker in the script's header fields and in the header's facts line. The copilot can set it with `set_field`.

### 2.2 Each person has a manner

`CastMember.manner` (optional, up to 500 characters) holds how they come across on camera: how they sit or stand, move their hands, look and speak. It never holds their looks, because a picture carries those (D491).

- The copilot writes it for the lead of a Founder-led draft, from the avatar's story when the story says it.
- It is shown under the description on the cast card ("On camera: …"), editable like any field.
- The import never writes a manner, because a paste is taken word for word.

### 2.3 How the copilot writes a Founder-led script

The draft and the edits follow these rules (`script-copilot.ts`, version 15):

- One location for every shot where the lead speaks. Product shots and b-roll may happen elsewhere.
- A speaking shot shows the lead speaking and nothing else. A close-up, cutaway or b-roll is its own shot.
- Each speaking shot holds the words said in it. This replaces the rule that later shots in a beat leave the VO empty.
- A speaking shot's length is about 0.4 seconds a spoken word (25 words fill 10 seconds, as the longest final clips did), at most 10 seconds. Only a longer line is split over two speaking shots, at a sentence end where it can be, and never shortened.
- When a line names a thing, a number or a screen, the lead shows it.
- Plain cuts between speaking shots, never written into a visual.
- The lead's manner, in one line.

Pasted scripts already estimate missing lengths at the same 0.4 seconds a word.

### 2.4 What the multishot writer is told

When a Multishot node came from a script with a type, the user turn carries a block before the direction (`reelTypeBlock`, `multishot-story.ts`):

- **The type's layer** (`src/prompts/reel-type-layers.ts`):
  - A speaking shot is the lead speaking and nothing else.
  - It is framed medium or waist-up, static and locked off, with the lead looking into the lens, unless the shot text says otherwise.
  - Speaking shots that follow each other are one continuous take: same place, position, posture and light, with no transition.
  - What the shot text has the lead show is in their hands, facing the camera.
- **Manners.** The manners of the people on screen in these shots, or the lead's when the script does not say who is on screen.

The system prompt ranks the type's rules and the manners with the script's production notes: below the direction, the shot text and the references. Prompts: generate @23, kling @20, seedance @19.

The type and the manners come in the read that already loads the script's people (`getScriptPeople`). There is no new query and nothing is loaded per node.

## 3. Not in scope

- Types other than founder-led, until each is researched.
- A manner on the avatar itself, reused across reels. It is on the script's cast for now, and the copilot copies it from the avatar's story.
- Voice: it is matched after generation, as today.

## 4. Tests

- `src/lib/scripts/copilot/__tests__/script-type.test.ts` covers:
  - the type and manner fields (reading, writing, refusing an unknown type);
  - the format menu;
  - `toScriptDoc`;
  - the import's guess and how it settles;
  - the prompt's rules.
- `src/lib/nodes/multishot-story.test.ts` covers the writer block: the layer, manners for the people on screen, the lead as fallback, and nothing at all for a script with no type.
- The recorded edit prompt fixture is regenerated, and the writer version tests are bumped.
