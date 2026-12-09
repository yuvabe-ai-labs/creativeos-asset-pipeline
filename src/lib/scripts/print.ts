import type { ScriptDoc } from "./schema";
import { formatRange, timeShots } from "./timeline";
import { reelLabel } from "./utils";
import { shotLabel } from "./storyboard";

// Spec 1 §5 — the handoff prints the script in the layout of the team's existing outlines
// (docs/sample-scripts/Jackfruit365_Reel_Script_Outlines_Oct26-Mar27.docx.md), which the Script
// node's parse already handles. ONE ROW PER SHOT, each named in a Shot column (S1, S2…, D380): the
// parse keeps one row per named shot and its name, so a row can find its approved storyboard panel.

const HEADER_SEP = "   ·   ";

/** A table cell: one line, with pipes escaped so a cell can never split into two. */
function cell(text: string): string {
  return text.replace(/\r?\n+/g, " ").replace(/\|/g, "\\|").trim();
}

const bold = (text: string) => (text.trim() ? `**${cell(text)}**` : "");

// D621 — a description that names neither the person nor their role ("A retired man has always
// paid in cash.") is printed after the name, so the canvas parse still knows who it is.
const mentions = (text: string, word: string) =>
  !!word && new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text);

function character(doc: ScriptDoc): string {
  return doc.cast
    .map((c) => {
      const description = c.description.trim();
      if (!description) return `${c.name}.`;
      const name = c.name.trim();
      const role = name.split(/\s+/).pop() ?? "";
      return mentions(description, name) || mentions(description, role) ? description : `${name}: ${description}`;
    })
    .join(" ");
}

export function printScript(doc: ScriptDoc): string {
  const { header, context } = doc;
  const label = reelLabel(header.reelNumber);
  const lines: string[] = [];

  lines.push(`**${label ? `${label}  ` : ""}${header.title}**`, "");

  const aspectLength = [header.aspect, header.targetLength].filter((p) => p.trim()).join(", ");
  const facts = [header.region, header.postDate, header.theme, aspectLength, header.production].filter((p) => p.trim());
  lines.push(`| ${cell(header.format)} | ${facts.map(cell).join(HEADER_SEP)} |`, "| :---- | :---- |", "");

  if (context.purpose.trim()) lines.push(`**Purpose.**  ${context.purpose.trim()}`, "");
  lines.push(`**Character.**  ${character(doc)}`, "");
  if (context.settingAndCamera.trim()) lines.push(`**Setting and camera.**  ${context.settingAndCamera.trim()}`, "");

  lines.push("| Shot | Beat | Visual | VO | On-screen text |", "| :---- | :---- | :---- | :---- | :---- |");
  timeShots(doc.shots).forEach((t, i) => {
    const beat = `${t.shot.beat.trim().toUpperCase()} ${formatRange(t.start, t.end)}`.trim();
    lines.push(`| ${shotLabel(i)} | **${cell(beat)}** | ${cell(t.shot.visual)} | ${cell(t.shot.vo)} | ${bold(t.shot.onScreenText)} |`);
  });
  lines.push("");

  if (context.disclaimers.trim()) lines.push(`**Disclaimers.**  ${context.disclaimers.trim()}`, "");
  if (context.watchOuts.length > 0) {
    lines.push("**Watch-outs**", "", ...context.watchOuts.map((w) => `* ${w.trim()}`), "");
  }

  return lines.join("\n").trimEnd() + "\n";
}
