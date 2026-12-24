import type { ScriptDoc } from "../schema";
import { formatSeconds, totalSeconds } from "../timeline";
import type { StructuredCall } from "./model";
import { applyOps, type OpsGen } from "./ops";
import type { EditOp } from "./output";
import type { ScriptNotes } from "./schema";
import { lineTimings, tightLines, wordsThatFit, type LineTiming } from "./speaking-length";

// D712 — an edit is tried before it is shown. Models count seconds and words badly, so code adds
// them up; when the edit does not do what was asked, it goes back once with what is wrong. Whatever
// comes of that, the reply states the real length, never the model's own sum.

/** What the person asked of the whole reel's length in this message, as the model read it. */
export type LengthAsk = { seconds: number; keepVo: boolean } | null | undefined;

const secs = (n: number) => `${formatSeconds(n)} s`;
/** On the length asked for: never over it by more than rounding, nor under it by more than a tenth. */
const onLength = (total: number, asked: number) => total <= asked + 0.5 && total >= asked * 0.9;

export type EditTry = { ops: EditOp[]; lengthAsk?: LengthAsk };

/** What is wrong with an edit, in words for the model; [] when it does what was asked. */
export function editProblems(out: EditTry, doc: ScriptDoc, notes: ScriptNotes, gen: OpsGen): string[] {
  const r = applyOps(doc, notes, out.ops, gen);
  if (!r.ok) return [`${r.error} Nothing was applied.`];
  const ask = out.lengthAsk;
  if (!ask || !(ask.seconds > 0)) return [];
  const problems: string[] = [];
  const total = totalSeconds(r.doc.shots);
  if (!onLength(total, ask.seconds)) {
    problems.push(`The person asked for ${secs(ask.seconds)} in all. After your operations the shots are ${r.doc.shots.map((s) => secs(s.lengthSeconds)).join(" + ")} = ${secs(total)}.`);
  }
  if (!ask.keepVo) {
    for (const t of tightLines(r.doc)) {
      const spoken = /\d/.test(r.doc.shots[t.index].vo) ? " as said (each digit counts as a word)" : "";
      problems.push(`S${t.index + 1}'s vo is ${t.words} words${spoken}, but its ${secs(t.seconds)} hold about ${t.fits}. Shorten the line to ${t.fits} words or fewer, or give the shot more of the time.`);
    }
  }
  return problems;
}

/** One edit call, and one more when code finds the first does not do what was asked. A second call
 *  that fails, or is no better, leaves the first. */
export async function callEdit<S extends Parameters<StructuredCall>[0]["schema"], T extends EditTry>(
  call: (args: { name: string; system: string; user: string; schema: S }) => Promise<T>,
  args: { name: string; system: string; user: string; schema: S },
  script: { doc: ScriptDoc; notes: ScriptNotes },
  gen: OpsGen,
): Promise<T> {
  const first = await call(args);
  const problems = editProblems(first, script.doc, script.notes, gen);
  if (problems.length === 0) return first;
  try {
    const second = await call({
      ...args,
      user: [
        args.user,
        `## Your first answer (JSON)\n${JSON.stringify({ ops: first.ops, reply: "reply" in first ? first.reply : "", lengthAsk: first.lengthAsk ?? null })}`,
        `## What is wrong with it\n${problems.map((p) => `- ${p}`).join("\n")}\n\nNone of it has been applied. Answer the person's message again, whole, with this put right. Do not mention this correction in your reply.`,
      ].join("\n\n"),
    });
    // What was asked is the message's, so the first reading of it stands when the second drops it.
    const checked = { ...second, lengthAsk: second.lengthAsk ?? first.lengthAsk };
    return editProblems(checked, script.doc, script.notes, gen).length <= problems.length ? checked : first;
  } catch (e) {
    console.error("[script-copilot] the corrected edit failed; the first is used", e);
    return first;
  }
}

const listOf = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** Lines that may run past their time, named for the person to decide on; "" when none. */
export function tightLinesText(tight: readonly LineTiming[]): string {
  if (tight.length === 0) return "";
  const each = tight.map((t) => `S${t.index + 1} (${t.words} words in ${secs(t.seconds)})`);
  return `${tight.length === 1 ? "This line may be" : "These lines may be"} too long for ${tight.length === 1 ? "its shot" : "their shots"}: ${listOf(each)}. I kept the lengths as they are.`;
}

/** The true length after an edit, and the lines it leaves tight. "" when it changed neither. */
export function lengthFacts(before: ScriptDoc, after: ScriptDoc, touched: string[], ask?: LengthAsk): string {
  const was = totalSeconds(before.shots);
  const total = totalSeconds(after.shots);
  const asked = ask && ask.seconds > 0 ? ask.seconds : null;
  const length = asked !== null && !onLength(total, asked)
    ? `The shots add up to ${secs(total)}, not the ${secs(asked)} you asked for.`
    : was !== total || asked !== null ? `The shots add up to ${secs(total)}.` : "";
  return [length, tightLinesText(tightLines(after, new Set(touched)))].filter(Boolean).join(" ");
}

/** The timing the edit prompt shows: each shot's seconds, its line's words and what fits. */
export function timingText(doc: ScriptDoc): string {
  const rows = lineTimings(doc).map((t) => {
    const s = doc.shots[t.index];
    return `- S${t.index + 1} (${s.id}): ${secs(s.lengthSeconds)}, ${t.words === 0 ? "no vo" : `vo ${t.words} words, room for about ${t.fits}`}`;
  });
  return [`The shots add up to ${secs(totalSeconds(doc.shots))}.`, ...rows, `Room for a line: 3 s about ${wordsThatFit(3)} words, 4 s about ${wordsThatFit(4)}, 5 s about ${wordsThatFit(5)}, 8 s about ${wordsThatFit(8)}.`].join("\n");
}
