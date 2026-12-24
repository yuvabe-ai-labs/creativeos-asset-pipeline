import { nextStep } from "./brief";
import { formatFor } from "./formats";
import { avatarLabel } from "./avatar-label";
import { DRAFT_REPLY_PREFIX, IMPORT_REPLY_PREFIX, NARRATOR } from "./constants";
import type { CopilotAvatar, GenerateState } from "./schema";
import type { CastMember } from "@/lib/scripts/schema";

// One-tap suggestions above the copilot's message box, for quick demos. Worked out from where the
// conversation is; no model call. A suggestion either sends at once or only fills the box.

/** D480 — one avatar in the dialog. Choosing one for the lead sends its name with its id, so the
 *  turn links that exact avatar instead of the model matching a name (two can share one; D362). */
export type AvatarOption = { id: string; name: string; label: string; front: string | null; suggested: boolean };

/** D480 — the chip's dialog. With `castId` a choice links that character (an import asks who plays
 *  whom; paste-a-script §4.3) and posts no message; without it, a choice answers "who leads?". Only
 *  a choice links: nothing is linked unasked. */
export type AvatarPick = { title: string; castId: string | null; options: AvatarOption[] };

export type Suggestion = { label: string; text: string; send: boolean; pick?: AvatarPick };

/** The options whose label holds the search, case aside; all of them for an empty search. */
export function matchingAvatarOptions(options: readonly AvatarOption[], query: string): AvatarOption[] {
  const q = query.trim().toLowerCase();
  return options.filter((o) => o.label.toLowerCase().includes(q));
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (word: string, text: string) => word.length > 1 && new RegExp(`\\b${escapeRe(word)}\\b`, "i").test(text);

/** An avatar that plainly fits a character: either's name is a whole word in the other's name or words. */
export function avatarFits(member: { name: string; description: string }, avatar: CopilotAvatar): boolean {
  return hasWord(avatar.name.trim(), `${member.name} ${member.description}`) || hasWord(member.name.trim(), `${avatar.name} ${avatar.story}`);
}

const send = (text: string, label = text): Suggestion => ({ label, text, send: true });

const avatarOption = (avatar: CopilotAvatar, all: readonly CopilotAvatar[], suggested: boolean): AvatarOption => ({
  id: avatar.id, name: avatar.name, label: avatarLabel(avatar, all), front: avatar.front, suggested,
});

/** The most chips one message offers, and the longest one (brand-neutral spec §3.1). */
const MAX_CHIPS = 4;
const MAX_CHIP_CHARS = 80;

/** What the model suggested, made safe to show: trimmed, no empties, nothing too long, no repeats
 *  (case aside), nothing a code chip already offers, at most four. */
export function cleanSuggestions(raw: readonly unknown[], taken: readonly string[] = []): string[] {
  const seen = new Set(taken.map((t) => t.trim().toLowerCase()));
  const out: string[] = [];
  for (const chip of raw) {
    const text = typeof chip === "string" ? chip.trim() : "";
    const key = text.toLowerCase();
    if (!text || text.length > MAX_CHIP_CHARS || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length === MAX_CHIPS) break;
  }
  return out;
}

/** The chips the copilot wrote for this brand: those of its newest reply that has any, looking back
 *  no further than the person's last message (an inline edit or an accepted proposal posts a reply
 *  with none, and must not clear the edits on offer). */
function modelChips(state: GenerateState, taken: readonly string[]): Suggestion[] {
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const m = state.messages[i];
    if (m.role === "user") break;
    if (m.suggestions.length) return cleanSuggestions(m.suggestions, taken).map((t) => send(t));
  }
  return [];
}

/** After an import the copilot asks who plays whom: the first character still unlinked (the lead
 *  first), while the import's reply is the newest message and there are avatars to choose from. A
 *  guessed Narrator is asked about in words instead. A link posts no message, so the question moves
 *  on to the next character, and any later message ends it. */
export function castStillAsked(state: GenerateState): CastMember | undefined {
  const { script } = state;
  if (!script.doc || !script.brief.imported || state.avatars.length === 0) return undefined;
  const last = state.messages.at(-1);
  if (last?.role !== "assistant" || !last.content.startsWith(IMPORT_REPLY_PREFIX)) return undefined;
  return [...script.doc.cast].sort((a, b) => Number(b.isLead) - Number(a.isLead)).find((c) => !c.avatarId && c.name !== NARRATOR);
}

const CONFIRMED_PREFIX = "Yes, confirmed: ";

/** D712 — the confirm chip walks the list once: from the draft or the import on, for as long as the
 *  person keeps confirming. Once they talk about something else it stops asking under every reply;
 *  the items stay in the list under the script, each with its tick. */
function confirmStillAsked(state: GenerateState): boolean {
  const users = state.messages.filter((m) => m.role === "user");
  const last = state.messages.at(-1);
  if (users.length === 0 || !last || last.content.startsWith(IMPORT_REPLY_PREFIX) || last.content.startsWith(DRAFT_REPLY_PREFIX)) return true;
  return users.at(-1)!.content.startsWith(CONFIRMED_PREFIX);
}

/** `grouped` (D613): answers to the open items are showing under the reply (answer-groups.ts), so the
 *  copilot's own one-tap edits are left out; they would sit under the groups asking the same things. */
export function suggestionsFor(state: GenerateState, opts: { grouped?: boolean } = {}): Suggestion[] {
  const { script } = state;
  // Piece 5.1 — at Visualise only the chips the copilot wrote with its last reply.
  if (script.stage === "visualise") return script.doc ? modelChips(state, []) : [];
  if (script.stage !== "generate") return [];

  if (!script.doc) {
    const step = nextStep(script.brief, false);
    if (step.kind === "ask" && step.piece === "format") return [...state.formats.map((f) => send(f)), send("Take it from here")];
    if (step.kind === "ask" && step.piece === "occasion") return [...modelChips(state, ["You pick"]), send("You pick")];
    if (step.kind === "ask" && step.piece === "lead") {
      // A format whose lead is a real person (Founder-led): the client's real-person (Specific) avatars first.
      const founder = formatFor(script.brief.format.value)?.realPersonLead ?? false;
      const order = founder ? [...state.avatars].sort((a, b) => Number(b.specific) - Number(a.specific)) : state.avatars;
      if (order.length === 0) return [send("Cast it for me")];
      const options = order.map((a) => avatarOption(a, state.avatars, false));
      return [
        { label: "Choose an avatar", text: "", send: false, pick: { title: "Who leads this reel?", castId: null, options } },
        send("Cast it for me"),
      ];
    }
    if (step.kind === "angles") return script.brief.angles.length > 0 ? modelChips(state, []) : [send("Take it from here")];
    if (step.kind === "confirm") return [send("Write it"), ...modelChips(state, ["Write it"])];
    return [];
  }

  const out: Suggestion[] = [];
  // After an import the copilot asked who plays whom: a chip opening the avatars for the first
  // character still in words (the lead first), a fitting one first.
  const member = castStillAsked(state);
  if (member) {
    const ranked = [...state.avatars].sort((a, b) => Number(avatarFits(member, b)) - Number(avatarFits(member, a)));
    const options = ranked.map((a) => avatarOption(a, state.avatars, avatarFits(member, a)));
    out.push({ label: `Choose an avatar for ${member.name}`, text: "", send: false, pick: { title: `Who plays ${member.name}?`, castId: member.id, options } });
  }
  const confirm = script.notes.confirmations.find((c) => !c.confirmed);
  if (confirm && confirmStillAsked(state)) out.push(send(`${CONFIRMED_PREFIX}${confirm.text}`, `Confirm: ${confirm.text}`));

  // Edits come from the copilot, written for this brand; none are fixed text.
  if (!opts.grouped) out.push(...modelChips(state, out.map((c) => c.text)));
  return out;
}
