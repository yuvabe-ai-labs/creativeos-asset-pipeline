import type { LockRole } from "@/lib/canvas/lock-state";
import type { AppNode } from "@/lib/canvas-nodes";
import { formatBytes } from "@/lib/kb/utils";
import { FILE_NODE_IMAGE_SIZE_LIMIT } from "@/lib/nodes/file-constants";
import { nodeHandle, nodeLabel } from "@/lib/nodes/describe-node";
import { cardName, chipLabel } from "./context";
import { CANVAS_IMAGE_EXTENSIONS } from "./constants";

// What the copilot panel on the canvas works out from the canvas and the lock (spec §4, §6). Pure.

/** Shown in place of the message box to a person without Generate on the client. */
export const VIEW_ONLY_LINE = "You can read this conversation. Asking the copilot needs edit access to this client.";

/** Shown while the canvas's lock is still being asked for: no one is known to hold it yet. */
export const ACQUIRING_LINE = "Getting the canvas ready…";
/** Shown when asking for the lock got no answer at all. */
export const UNREACHABLE_LINE = "Couldn't open the canvas for editing. Reload to try again.";

/** Why this session cannot ask the copilot, or null when it can: only a person with Generate, in the
 *  session that holds the canvas (spec §4.5). "Someone else has it" is said only once the lock says so. */
export function askBlockedLine(s: {
  generate: boolean; canEdit: boolean; viewOnly: boolean; heldByName: string | null; lock: LockRole;
}): string | null {
  if (s.generate && s.canEdit) return null;
  if (!s.generate || s.viewOnly) return VIEW_ONLY_LINE;
  if (s.lock === "acquiring") return ACQUIRING_LINE;
  if (s.lock === "unreachable") return UNREACHABLE_LINE;
  return `${s.heldByName ?? "Someone else"} has this canvas open. You can ask the copilot once it's yours.`;
}

export type ContextNode = { id: string; label: string; handle: string };
/** What the next message is about: the open node alone, else the selected nodes (spec §6.2). */
export type ComposerContext = { openNodeId: string | null; nodes: ContextNode[] };

export function composerContext(s: {
  nodes: AppNode[]; edges: { source: string; target: string }[]; focusedNodeId: string | null; openFocusViewIds: string[];
}): ComposerContext {
  const contextNode = (n: AppNode): ContextNode => ({ id: n.id, label: chipLabel(n, s.nodes, s.edges), handle: nodeHandle(n) });
  const byId = (id: string | null) => (id ? s.nodes.find((n) => n.id === id) : undefined);
  // The view opened last is the one in front.
  const open = [...s.openFocusViewIds].reverse().map(byId).find(Boolean) ?? byId(s.focusedNodeId);
  if (open) return { openNodeId: open.id, nodes: [contextNode(open)] };
  return { openNodeId: null, nodes: s.nodes.filter((n) => n.selected).map(contextNode) };
}

/** Which nodes a context is, for remembering that it was taken off one message. */
export const contextSignature = (c: ComposerContext) => `${c.openNodeId ?? ""}|${c.nodes.map((n) => n.id).join(",")}`;

/** One row of the @-mention picker. `label` is the card's own name ("Shot 1") when it has one that
 *  differs from `name`, which is what the node shows (a shot's visual description, a file's name). */
export type MentionOption = { id: string; handle: string; label: string | null; name: string };

/** The @-reference being typed right before the caret, or null. One space is let through when only a
 *  number follows it, so "@shot 1" stays one reference while "@shot and" ends it. */
export function mentionQueryAt(beforeCaret: string): { query: string; start: number } | null {
  const m = beforeCaret.match(/@([\w-]*(?: \d*)?)$/);
  return m ? { query: m[1], start: beforeCaret.length - m[0].length } : null;
}

/** The nodes the picker lists for what was typed after "@": matched by card name ("shot 1", "shot1"),
 *  handle, or what the node shows. Shots found by card name come first; shots are in shot order. Every
 *  match is listed (D646); the picker scrolls. */
export function mentionOptions(nodes: { id: string; type?: string; data: Record<string, unknown> }[], query: string): MentionOption[] {
  const q = query.trim().toLowerCase();
  const squashed = q.replace(/\s+/g, "");
  return nodes
    .map((n, at) => {
      const option = mentionOptionOf(n);
      const { label } = option;
      const byLabel = label !== null && label.toLowerCase().replace(/\s+/g, "").includes(squashed);
      const order = label !== null && typeof n.data?.order === "number" ? n.data.order : Infinity;
      return { option, byLabel, order, at };
    })
    .filter((r) => r.byLabel || r.option.handle.toLowerCase().includes(q) || r.option.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.byLabel) - Number(a.byLabel) || a.order - b.order || a.at - b.at)
    .map((r) => r.option);
}

/** What choosing a row writes into the message: the handle the turn resolves (resolveMentions stops
 *  at the space), then the name the person reads in the thread. */
export const mentionText = (o: MentionOption) => `@${o.handle} ${o.label ?? o.name} `;

/** A node as one row of the picker. */
function mentionOptionOf(n: { id: string; type?: string; data: Record<string, unknown> }): MentionOption {
  const { name, handle } = nodeLabel(n);
  const card = cardName(n);
  return { id: n.id, handle, label: card === name ? null : card, name };
}

/** Where a node reference sits in the message, end exclusive. */
export type MentionSpan = { start: number; end: number };

/** The node references in a message, shown as badges in the box: each "@HANDLE" of a node on this
 *  canvas, with the name the picker wrote after it ("@SHOT-D0BA Shot 1") while that name is still
 *  there whole. A handle no node has stays plain text. */
export function mentionSpans(text: string, nodes: { id: string; type?: string; data: Record<string, unknown> }[]): MentionSpan[] {
  if (!text.includes("@")) return [];
  const byHandle = new Map(nodes.map((n) => [nodeHandle(n).toUpperCase(), n]));
  const spans: MentionSpan[] = [];
  for (const m of text.matchAll(/@([\w-]+)/g)) {
    const at = m.index ?? 0;
    // An "@" inside a word (an email address) is not a reference.
    if (at > 0 && /[\w@]/.test(text[at - 1])) continue;
    const node = byHandle.get(m[1].toUpperCase());
    if (!node) continue;
    const option = mentionOptionOf(node);
    const named = ` ${option.label ?? option.name}`;
    let end = at + m[0].length;
    if (text.startsWith(named, end)) end += named.length;
    spans.push({ start: at, end });
  }
  return spans;
}

/** What Backspace does at `caret` (D645): right after a reference, or after the space the picker put
 *  behind it, the whole reference goes at once. Null when the caret is anywhere else, so the key does
 *  what it always does. */
export function mentionBackspace(text: string, caret: number, spans: MentionSpan[]): { text: string; caret: number } | null {
  const span = spans.find((s) => caret === s.end || (caret === s.end + 1 && text[s.end] === " "));
  if (!span) return null;
  return { text: text.slice(0, span.start) + text.slice(caret), caret: span.start };
}

/** Whether the person took the context chip off (the ×), and for which context. */
export type Dismissal = { seen: string; off: boolean };
export const NOT_DISMISSED: Dismissal = { seen: "", off: false };

/** The dismissal once the context is `signature`: kept while the same nodes stay in front of the
 *  person, forgotten the moment they change. So closing a node's panel and opening it again shows its
 *  chip again; the × never outlives the panel it was pressed on. */
export function dismissalAfter(d: Dismissal, signature: string): Dismissal {
  return d.seen === signature ? d : { seen: signature, off: false };
}

/** What the canvas's message box takes: the pictures a File node takes, and a script as text. */
export const CANVAS_COMPOSER_ACCEPT = ".png,.jpg,.jpeg,.webp,.md,.txt";
const SCRIPT_EXTENSIONS = new Set(["md", "txt"]);

const extensionOf = (name: string) => (name.includes(".") ? (name.split(".").pop() ?? "").toLowerCase() : "");

export function canvasFileKind(name: string): "image" | "script" | null {
  const ext = extensionOf(name);
  if (CANVAS_IMAGE_EXTENSIONS.has(ext)) return "image";
  if (SCRIPT_EXTENSIONS.has(ext)) return "script";
  return null;
}

/** Null when the picture may be uploaded; otherwise why not, ready to show. The server checks again. */
export function checkCanvasImage(file: { name: string; size: number }): string | null {
  if (canvasFileKind(file.name) !== "image") {
    const ext = extensionOf(file.name);
    return `${ext ? `.${ext} files` : "Files with no extension"} are not supported. Pictures: PNG, JPG, WEBP. Scripts: MD, TXT.`;
  }
  if (file.size > FILE_NODE_IMAGE_SIZE_LIMIT) return `${file.name} is over the ${formatBytes(FILE_NODE_IMAGE_SIZE_LIMIT)} limit for a picture.`;
  return null;
}

/** The docked copilot's root carries this (canvas-copilot.tsx); Task 13's detail panel reads it too. */
export const COPILOT_DOCK_SELECTOR = "[data-copilot-dock]";

/** Whether an event happened inside the docked copilot: its keys are the copilot's, never the
 *  canvas's shortcuts. Anything without `closest` (the window, the document) is not. */
export function isInsideCopilotDock(target: EventTarget | null): boolean {
  const closest = (target as { closest?: (selector: string) => unknown } | null)?.closest;
  return typeof closest === "function" && closest.call(target, COPILOT_DOCK_SELECTOR) != null;
}
