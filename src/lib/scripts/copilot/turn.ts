import type { ScriptDoc } from "../schema";
import { shotSummary } from "../utils";
import type { Change } from "./change";
import type { CopilotContext } from "./context";
import { newShotId as randomShotId, toScriptDoc } from "./draft";
import { fieldLabel, parseFieldPath, readField, writeField } from "./fields";
import { fillToFinal } from "./fill-to-final";
import { cleanAnswerGroups } from "./answer-groups";
import { DRAFT_REPLY_PREFIX, MAX_MESSAGE_CHARS, RESEARCH_HANDED } from "./constants";
import { streamDraftCall } from "./draft-call";
import { mightBeScript } from "./import";
import { SCRIPTS_LOCKED_MESSAGE } from "@/lib/journey/stages";
import { prepareImport } from "./import-turn";
import { anglesPrompt, cardPrompt, detectPrompt, draftPrompt, editPrompt, extractPrompt, inlinePrompt, type CopilotBase } from "./messages";
import type { StreamingCall, StructuredCall } from "./model";
import type { PartialDraft } from "./partial-draft";
import { applyOps, beforeAfter, changesNothing, staleTargets, type OpsGen } from "./ops";
import { callEdit, lengthFacts } from "./edit-check";
import { anglesOutputSchema, cardOutputSchema, detectOutputSchema, draftOutputSchema, editTurnSchema, extractionSchema, inlineOutputSchema } from "./output";
import { nextReelNumber, renderAvatars, renderLibrary, renderSignalBrief } from "./prompt-context";
import { formatFor, renderFormatMenu, SCRIPT_FORMATS } from "./formats";
import { cleanSuggestions } from "./suggestions";
import type { AnswerGroup, Brief, GenerateScript, MessageCard, OfferCard, ProposalCard, ScriptMessage, ScriptNotes } from "./schema";
import { visualiseTurnSchema, type EditOp } from "./output";
import { boardText, type BoardFacts } from "./board-text";
import { routeVisualiseOps, VISUALISE_REFUSALS } from "./visualise-edits";
import { renderConversation } from "./conversation";
import {
  anglesSignals, angleText, applyAngle, builtFromSignals, cardToNotes, mergeExtraction, nextStep, normalizeAngles, normalizeCard,
  askedBefore, openItemsLine, questionFor, type Step,
} from "./brief";

// Spec 2 §5–§9 — one copilot turn. Model calls first (async), then a pure change that
// changeGenerateScript runs against the script as it is now and compare-and-sets (D332, D337).

/** `suggestions`: the brand-aware chips the model wrote with this reply (brand-neutral spec §3.1). */
export type Reply = {
  content: string; card: MessageCard | null; suggestions?: string[];
  /** D613 — answers to the items still open after this turn, by item. */
  answers?: AnswerGroup[];
  /** Piece 5.1 — panel versions to pick, at Visualise only. The route sets them and drops them
   *  before the reply is saved. */
  picks?: { shotId: string; version: number }[];
};
export type TurnDeps = {
  /** The writing model (SCRIPT_WRITER_MODEL): the draft and chat edits. */
  call: StructuredCall;
  /** A faster model (SCRIPT_QUICK_MODEL) for reading the message, the angles and the card; the
   *  writer when absent. */
  quick?: StructuredCall;
  /** Streams the first draft (D337, refined); with it, `onDraft` sees each new part as it arrives. */
  stream?: StreamingCall;
  onDraft?: (draft: PartialDraft) => void;
  newShotId?: (taken: Set<string>) => string;
  /** D532 — research the person asked for goes to the market research agent; the route runs it
   *  after the reply. Absent: nothing is handed over. */
  onResearch?: (question: string) => void;
};

/** Hands a research question to market research (D532) and returns the line that says so, or null
 *  when the person asked for none. The script copilot never searches itself. */
function handOff(deps: TurnDeps, research: string | null | undefined): string | null {
  const question = research?.trim();
  if (!question) return null;
  deps.onResearch?.(question);
  return RESEARCH_HANDED;
}
/** `leadAvatarId` comes with a lead chip: the avatar the person picked, linked as is (D362).
 *  `history`: the messages before this one; the copilot reads the last 10 of them (conversation.ts). */
export type TurnInput = {
  script: GenerateScript; ctx: CopilotContext; text: string; history: ScriptMessage[]; leadAvatarId?: string | null;
  /** New scripts wait for market research approval (copilot journey spec §5.3): only a whole pasted
   *  script goes on for a script that is not written yet. */
  locked?: boolean;
  /** Piece 5.1 (D524) — the stage the turn is for, and at Visualise the storyboard as it stands. */
  stage?: "generate" | "visualise";
  board?: BoardFacts;
};
export type Apply = (current: GenerateScript) => Change<Reply[]>;

function baseFor(ctx: CopilotContext, format: string): CopilotBase {
  return {
    clientName: ctx.clientName, kbText: ctx.kbText, library: renderLibrary(ctx.library, format), avatars: renderAvatars(ctx.avatars),
    today: ctx.today, signalDigest: ctx.signals.digest, formatMenu: renderFormatMenu(format),
  };
}

/** D687 — a rewrite that leaves everything as it was is said plainly, never claimed as done. */
const NOTHING_CHANGED = "The script already reads that way, so nothing was changed. Tell me what you'd like different, or type it straight into the script.";
const paragraphs = (...parts: string[]) => parts.filter(Boolean).join("\n\n");

export async function prepareTurn(input: TurnInput, deps: TurnDeps): Promise<Apply> {
  const format = input.script.doc?.header.format ?? input.script.brief.format.value;
  const base = baseFor(input.ctx, format);
  // A whole pasted script is imported, wherever the brief is (paste-a-script spec §3). The quick
  // model is asked only for long, many-line messages; chips and ordinary replies never pay for it.
  if (mightBeScript(input.text)) {
    const quick = deps.quick ?? deps.call;
    const seen = await quick({ name: "script_detect", ...detectPrompt(base, { hasDraft: input.script.doc !== null, text: input.text }), schema: detectOutputSchema });
    if (seen.wholeScript) {
      // Piece 5.1 §3.3 — at Visualise a new script would replace every shot, and every panel with it.
      if (input.stage === "visualise") return () => ({ patch: null, result: [{ content: VISUALISE_REFUSALS.replace, card: REOPEN_OFFER }] });
      return prepareImport(input, deps, base);
    }
  }
  if (input.stage === "visualise") {
    if (input.text.length > MAX_MESSAGE_CHARS) return () => ({ patch: null, result: [{ content: TOO_LONG, card: null }] });
    if (!input.script.doc || !input.board) return () => ({ error: "There's no storyboard to change.", status: 409 });
    return prepareVisualiseEdit(input, deps, base, input.script.doc, input.board);
  }
  // The route refuses short messages up front; a long one that is not a whole script stops here,
  // before any brief is read, so the gate cannot be walked around with a padded message.
  if (input.locked && input.script.doc === null) {
    return () => ({ patch: null, result: [{ content: SCRIPTS_LOCKED_MESSAGE, card: null }] });
  }
  // Up to MAX_PASTE_CHARS is let in for a pasted script; anything else keeps the message limit.
  if (input.text.length > MAX_MESSAGE_CHARS) return () => ({ patch: null, result: [{ content: TOO_LONG, card: null }] });
  return input.script.doc ? prepareEdit(input, deps, base, input.script.doc) : prepareBrief(input, deps, base);
}

/** The script's "Built from" signals in full, for an edit (D531): "Rewrite with these signals" is an
 *  ordinary edit that can read them. "" when none are set or loaded. */
function builtFromText(input: TurnInput): string {
  return renderSignalBrief(builtFromSignals(input.ctx.signals.all, input.script.brief.signalIds));
}

const TOO_LONG = `That's longer than a chat message can be (${MAX_MESSAGE_CHARS.toLocaleString("en")} characters), and it doesn't read as a whole script. If it is one, paste the whole script, shot table included.`;

async function prepareBrief(input: TurnInput, deps: TurnDeps, base: CopilotBase): Promise<Apply> {
  const { script, ctx, text } = input;
  const conversation = renderConversation(input.history);
  const avatarIds = new Set(ctx.avatars.map((a) => a.id));
  const formats = SCRIPT_FORMATS.map((f) => f.name);
  const nextReel = nextReelNumber(ctx.library);
  const quick = deps.quick ?? deps.call;

  const ex = await quick({ name: "script_brief_read", ...extractPrompt(base, { brief: script.brief, conversation, text }), schema: extractionSchema });
  const merged = mergeExtraction(script.brief, ex, avatarIds, ctx.signals.list);
  // Asked to research: it goes to market research, and this turn only keeps what the message settled.
  const handed = handOff(deps, ex.research);
  if (handed) {
    const reply = [ex.ack.trim(), handed].filter(Boolean).join("\n\n");
    const kept = JSON.stringify(merged.brief) === JSON.stringify(script.brief) ? null : { brief: merged.brief };
    return (current) => (current.docVersion !== script.docVersion || current.doc
      ? { error: "The script changed while I was working. Send that again.", status: 409 }
      : { patch: kept, result: [{ content: reply, card: null }] });
  }
  let brief: Brief = merged.brief;
  let changed = merged.changed;
  // A picked lead chip is the lead, whatever the model made of the name (two avatars can share one).
  const picked = input.leadAvatarId ? ctx.avatars.find((a) => a.id === input.leadAvatarId) : undefined;
  if (picked) {
    if (brief.leadAvatarId !== picked.id) changed = true;
    brief = { ...brief, lead: { value: picked.name, status: "given" }, leadAvatarId: picked.id };
  }
  const leadAvatar = ctx.avatars.find((a) => a.id === brief.leadAvatarId);
  const lead = leadAvatar ? { avatarId: leadAvatar.id, name: leadAvatar.name } : null;
  let doc: ScriptDoc | null = null;
  let notes: ScriptNotes | null = null;
  const replies: Reply[] = [];
  const say = (content: string, card: MessageCard | null = null) => replies.push({ content: content.trim(), card });
  let ack = ex.ack.trim();
  const withAck = (line: string) => {
    const out = ack ? `${ack}\n\n${line}` : line;
    ack = "";
    return out;
  };

  // The chips of the model call that wrote the turn's last reply; format and lead are asked with
  // code chips (the format menu, the client's avatars), so only the occasion takes the reader's.
  let chips: readonly unknown[] = [];
  // D613 — after the draft, answers to what it leaves open, by item.
  let answers: AnswerGroup[] = [];

  // A card that is showing is rebuilt when the person changed a piece or a line of it.
  let step: Step = brief.card && (changed || merged.cardChange) ? { kind: "card" } : nextStep(brief, false);
  for (let guard = 0; guard < 3; guard++) {
    if (step.kind === "ask") {
      say(withAck(questionFor(step.piece, { formats, avatars: ctx.avatars })));
      chips = step.piece === "occasion" ? ex.suggestions ?? [] : [];
      break;
    }
    if (step.kind === "angles") {
      // Signals set before the angles limit them; otherwise they read every signal (D531, D335).
      const read = anglesSignals(ctx.signals.all, brief.signalIds);
      const research = read === ctx.signals.all ? ctx.signals : { brief: renderSignalBrief(read), list: read.map((s) => ({ id: s.id, name: s.name })) };
      const out = await quick({ name: "script_angles", ...anglesPrompt(base, { brief, signalBrief: research.brief, conversation, text }), schema: anglesOutputSchema });
      chips = out.suggestions ?? [];
      const angles = normalizeAngles(out.angles, research.list, avatarIds);
      if (angles.length === 0) throw new Error("The copilot proposed no angles.");
      brief = { ...brief, angles };
      // Each angle names its signal on the angles card itself (D531): no separate research card.
      say(withAck("Here are three angles. Pick one, blend two, or write your own."), { kind: "angles", angles, signals: research.list });
      if (brief.narrative.status !== "skipped") break;
      brief = applyAngle(brief, angles[0], "proposed");
      say(`You left the angle to me, so I'll go with ${angles[0].id}: ${angles[0].hook}`);
      step = nextStep(brief, false);
      continue;
    }
    if (step.kind === "card") {
      const angle = brief.angles.find((a) => angleText(a) === brief.narrative.value) ?? null;
      const out = await quick({ name: "script_card", ...cardPrompt(base, { brief, angle, cardChange: merged.cardChange, nextReel, conversation }), schema: cardOutputSchema });
      const card = normalizeCard(out, { reelNumber: brief.reelNumber ?? nextReel, avatarIds, lead });
      chips = out.suggestions ?? [];
      brief = { ...brief, card, phase: "confirm" };
      say(withAck(`Here's the brief I'll write from. Say "write it", or tell me which line to change.`), { kind: "confirmation", card });
      break;
    }
    if (step.kind === "confirm") {
      if (!ex.confirm || !brief.card) {
        say(withAck(`Say "write it" when the brief looks right, or tell me which line to change.`));
        chips = [];
        break;
      }
      const card = brief.card;
      const builtFrom = renderSignalBrief(builtFromSignals(ctx.signals.all, brief.signalIds));
      const draftArgs = { name: "script_draft", ...draftPrompt(base, { brief, card, conversation, builtFrom }), schema: draftOutputSchema };
      const out = await streamDraftCall(deps, draftArgs);
      // D623 — the format the person chose decides the type; the draft's own format word is the fallback.
      const scriptType = (formatFor(brief.format.value) ?? formatFor(out.header.format))?.scriptType ?? null;
      doc = toScriptDoc(out, { reelNumber: card.reelNumber, avatarIds, leadAvatarId: lead?.avatarId ?? null, scriptType, fitLengths: true });
      notes = cardToNotes(card);
      brief = { ...brief, phase: "written" };
      const open = fillToFinal(doc, notes);
      answers = cleanAnswerGroups(out.answers, open);
      say(`${DRAFT_REPLY_PREFIX}: ${shotSummary(doc)}. ${out.summary.trim()}\n\n${openItemsLine(open, answers.length > 0)}`);
      chips = out.suggestions ?? [];
      break;
    }
    break;
  }
  const last = replies.at(-1);
  const cleaned = cleanSuggestions(chips);
  if (last && cleaned.length) last.suggestions = cleaned;
  if (last && answers.length) last.answers = answers;

  const finalBrief = brief;
  const finalDoc = doc;
  const finalNotes = notes;
  return (current) => {
    if (current.docVersion !== script.docVersion || current.doc) {
      return { error: "The script changed while I was working. Send that again.", status: 409 };
    }
    return { patch: finalDoc && finalNotes ? { brief: finalBrief, doc: finalDoc, notes: finalNotes } : { brief: finalBrief }, result: replies };
  };
}

async function prepareEdit(input: TurnInput, deps: TurnDeps, base: CopilotBase, doc: ScriptDoc): Promise<Apply> {
  const { script, ctx, text } = input;
  const conversation = renderConversation(input.history);
  const gen: OpsGen = { newShotId: deps.newShotId ?? randomShotId, avatarIds: new Set(ctx.avatars.map((a) => a.id)) };
  const out = await callEdit(deps.call<typeof editTurnSchema>, {
    name: "script_edit",
    ...editPrompt(base, { doc, notes: script.notes, openItems: fillToFinal(doc, script.notes), conversation, text, builtFrom: builtFromText(input) }),
    schema: editTurnSchema,
  }, { doc, notes: script.notes }, gen);
  const handed = handOff(deps, out.research);
  const reply = [out.reply.trim() || (handed ? "" : "Done."), handed].filter(Boolean).join("\n\n");
  const suggestions = cleanSuggestions(out.suggestions ?? []);
  const answer = (content: string, card: MessageCard | null = null, answers: AnswerGroup[] = []): Reply[] =>
    [{ content, card, suggestions, ...(answers.length ? { answers } : {}) }];
  // D613 — only for items open once the change is made: a group never asks what is settled. D687 —
  // nor what the thread has already asked.
  const groupsFor = (open: ReturnType<typeof fillToFinal>) => cleanAnswerGroups(out.answers, open.filter((o) => !askedBefore(o, input.history)));
  return (current) => {
    if (out.ops.length === 0) return { patch: null, result: answer(reply, null, current.doc ? groupsFor(fillToFinal(current.doc, current.notes)) : []) };
    if (!current.doc) return { error: "There's no draft to change.", status: 409 };
    // A shot the person typed into while the model worked is not overwritten (spec 2 §9).
    const stale = staleTargets(out.ops, doc.shots, current.doc);
    if (stale.length > 0) {
      return { patch: null, result: answer(`You changed ${stale.join(", ")} while I was working, so I left it as you wrote it. Ask me again if you still want the change.`) };
    }
    const r = applyOps(current.doc, current.notes, out.ops, gen);
    if (!r.ok) return { patch: null, result: answer(`I couldn't make that change: ${r.error} Nothing was changed.`) };
    if (changesNothing(current.doc, current.notes, r)) return { patch: null, result: answer(paragraphs(NOTHING_CHANGED, handed ?? "")) };
    const facts = lengthFacts(current.doc, r.doc, r.touchedShotIds, out.lengthAsk);
    if (r.touchedShotIds.length > 1) {
      const card: ProposalCard = { kind: "proposal", status: "pending", summary: reply, ops: out.ops, ...beforeAfter(current.doc, r.doc, r.touchedShotIds) };
      return { patch: null, result: answer(paragraphs(reply, facts, `It changes ${r.touchedShotIds.length} shots. Here they are before and after; nothing changes until you accept it.`), card) };
    }
    const open = fillToFinal(r.doc, r.notes);
    const answers = groupsFor(open);
    return { patch: { doc: r.doc, notes: r.notes }, result: answer(paragraphs(reply, facts, openItemsLine(open, answers.length > 0, input.history)), null, answers) };
  };
}

const REOPEN_OFFER: OfferCard = { kind: "offer", action: "reopen" };

/** The character who already had an avatar that the edit also gave someone else, or null. */
function sharedAvatar(before: ScriptDoc, after: ScriptDoc): string | null {
  for (const c of after.cast) {
    if (!c.avatarId || before.cast.find((b) => b.id === c.id)?.avatarId === c.avatarId) continue;
    const other = after.cast.find((o) => o.id !== c.id && o.avatarId === c.avatarId);
    if (other) return other.name;
  }
  return null;
}

/** The shots a card shows: the ones the edit touches, and for a character's change, every shot that
 *  character is in, since their name and description are drawn there. */
function shownShots(ops: EditOp[], doc: ScriptDoc, touched: string[]): string[] {
  const castIds = new Set(ops.flatMap((o) => (o.op === "update_cast" || o.op === "remove_cast") && o.cast?.castId ? [o.cast.castId] : []));
  const ids = new Set(touched);
  for (const s of doc.shots) if (s.onScreen.some((id) => castIds.has(id))) ids.add(s.id);
  return [...ids];
}

/** Piece 5.1 §3.3 (D524, D525) — a message at Visualise. The same edits as at Generate, routed by
 *  routeVisualiseOps: at once, on a card, or refused with a Reopen button. The model may also pick
 *  panel versions and offer one button (draw, send, reopen) that the person presses. */
async function prepareVisualiseEdit(input: TurnInput, deps: TurnDeps, base: CopilotBase, doc: ScriptDoc, board: BoardFacts): Promise<Apply> {
  const { script, ctx, text } = input;
  const gen: OpsGen = { newShotId: deps.newShotId ?? randomShotId, avatarIds: new Set(ctx.avatars.map((a) => a.id)) };
  const out = await callEdit(deps.call<typeof visualiseTurnSchema>, {
    name: "script_visualise_edit",
    ...editPrompt(base, {
      doc, notes: script.notes, openItems: fillToFinal(doc, script.notes), conversation: renderConversation(input.history), text,
      board: boardText(board), builtFrom: builtFromText(input),
    }),
    schema: visualiseTurnSchema,
  }, { doc, notes: script.notes }, gen);
  const handed = handOff(deps, out.research);
  const reply = [out.reply.trim() || (handed ? "" : "Done."), handed].filter(Boolean).join("\n\n");
  const suggestions = cleanSuggestions(out.suggestions ?? []);
  const offer: OfferCard | null = out.offer === "none" ? null : { kind: "offer", action: out.offer };
  const picks = out.picks.length > 0 ? out.picks : undefined;
  const answer = (content: string, card: MessageCard | null, withPicks = true): Reply[] =>
    [{ content, card, suggestions, ...(withPicks && picks ? { picks } : {}) }];
  return (current) => {
    if (out.ops.length === 0) return { patch: null, result: answer(reply, offer) };
    if (!current.doc) return { error: "There's no storyboard to change.", status: 409 };
    // The notes are refused whatever else is asked, before anything is applied.
    const refused = routeVisualiseOps(out.ops, []);
    if (refused.kind === "refuse") return { patch: null, result: answer(refused.reason, REOPEN_OFFER, false) };
    const stale = staleTargets(out.ops, doc.shots, current.doc);
    if (stale.length > 0) {
      return { patch: null, result: answer(`You changed ${stale.join(", ")} while I was working, so I left it as you wrote it. Ask me again if you still want the change.`, null, false) };
    }
    const r = applyOps(current.doc, current.notes, out.ops, gen);
    if (!r.ok) return { patch: null, result: answer(`I couldn't make that change: ${r.error} Nothing was changed.`, null, false) };
    // Final review, Important 4 — the board's rule for casting (withCastAvatar): one avatar, one character.
    const twice = sharedAvatar(current.doc, r.doc);
    if (twice) return { patch: null, result: answer(`${twice} already has this avatar in this script.`, null, false) };
    if (changesNothing(current.doc, current.notes, r)) return { patch: null, result: answer(paragraphs(NOTHING_CHANGED, handed ?? ""), offer) };
    const facts = lengthFacts(current.doc, r.doc, r.touchedShotIds, out.lengthAsk);
    if (routeVisualiseOps(out.ops, r.touchedShotIds).kind === "card") {
      const shown = shownShots(out.ops, current.doc, r.touchedShotIds);
      const card: ProposalCard = { kind: "proposal", status: "pending", summary: reply, ops: out.ops, ...beforeAfter(current.doc, r.doc, shown) };
      return { patch: null, result: answer(paragraphs(reply, facts, "Here it is before and after; nothing changes until you accept it."), card, false) };
    }
    return { patch: { doc: r.doc }, result: answer(paragraphs(reply, facts), offer) };
  };
}

/** `history`: the thread so far, so the line after it asks nothing twice (D687). */
export function acceptProposal(current: GenerateScript, card: ProposalCard, gen: OpsGen, history: readonly ScriptMessage[] = []): Change<{ card: ProposalCard; reply: string }> {
  if (card.status !== "pending") return { error: "That change was already settled.", status: 409 };
  if (!current.doc) return { error: "There's no draft to change.", status: 409 };
  // A card left pending from Generate keeps the Visualise rules: the notes stay behind a reopen.
  if (current.stage === "visualise" && routeVisualiseOps(card.ops, []).kind === "refuse") {
    return { patch: null, result: { card: { ...card, status: "stale" }, reply: VISUALISE_REFUSALS.notes } };
  }
  // card.before is the shots as they were when proposed: a shot changed since then is not overwritten.
  const stale = staleTargets(card.ops, card.before, current.doc);
  if (stale.length > 0) {
    return { patch: null, result: { card: { ...card, status: "stale" }, reply: `You changed ${stale.join(", ")} since I proposed that, so nothing was applied. Ask me again.` } };
  }
  const r = applyOps(current.doc, current.notes, card.ops, gen);
  if (!r.ok) {
    return { patch: null, result: { card: { ...card, status: "stale" }, reply: "The script changed since I proposed that, so nothing was applied. Ask me again." } };
  }
  // D687 — a card made before lengths were kept as asked can hold a change that is no change.
  if (changesNothing(current.doc, current.notes, r)) {
    return { patch: null, result: { card: { ...card, status: "stale" }, reply: "The script already reads that way, so nothing was changed." } };
  }
  const facts = lengthFacts(current.doc, r.doc, r.touchedShotIds);
  return {
    patch: { doc: r.doc, notes: r.notes },
    // At Visualise the script is final: there are no open items to point at (piece 5.1).
    result: {
      card: { ...card, status: "accepted" },
      reply: paragraphs(`Applied: ${card.summary}`, facts, current.stage === "visualise" ? "" : openItemsLine(fillToFinal(r.doc, r.notes), false, history)),
    },
  };
}

/** Replaces `selected` at `offset` in `text` (or, if the offset is stale, its first occurrence).
 *  The replacement is taken literally: `$&` and friends are not patterns. */
export function spliceSelection(text: string, selected: string, offset: number, replacement: string): string | null {
  const at = text.slice(offset, offset + selected.length) === selected ? offset : text.indexOf(selected);
  if (at < 0 || selected.length === 0) return null;
  return text.slice(0, at) + replacement + text.slice(at + selected.length);
}

export type InlineInput = { script: GenerateScript; ctx: CopilotContext; path: string; selectedText: string; offset: number; instruction: string };
type InlineApply = (current: GenerateScript) => Change<{ reply: string; undo: { path: string; before: string } }>;

export async function prepareInline(input: InlineInput, deps: { call: StructuredCall }): Promise<{ error: string; status: number } | InlineApply> {
  const target = parseFieldPath(input.path);
  if (!target || target.kind === "confirm") return { error: "That part of the script can't be edited this way.", status: 400 };
  const before = readField(input.script.doc, input.script.notes, target);
  if (before === null) return { error: "That part of the script is gone.", status: 404 };
  if (!before.includes(input.selectedText)) return { error: "That text changed. Select it again.", status: 409 };

  const base = baseFor(input.ctx, input.script.doc?.header.format ?? "");
  const out = await deps.call({
    name: "script_inline",
    ...inlinePrompt(base, { fieldLabel: fieldLabel(input.script.doc, target), fieldText: before, selectedText: input.selectedText, instruction: input.instruction }),
    schema: inlineOutputSchema,
  });

  return (current) => {
    const now = readField(current.doc, current.notes, target);
    if (now === null) return { error: "That part of the script is gone.", status: 404 };
    const next = spliceSelection(now, input.selectedText, input.offset, out.replacement);
    if (next === null) return { error: "That text changed while I was working. Select it again.", status: 409 };
    const written = writeField(current.doc, current.notes, target, next);
    if ("error" in written) return { error: written.error, status: 422 };
    return {
      patch: written.doc ? { doc: written.doc, notes: written.notes } : { notes: written.notes },
      result: { reply: `Changed ${fieldLabel(current.doc, target)}: ${out.summary.trim()}`, undo: { path: input.path, before: now } },
    };
  };
}
