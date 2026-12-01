import type { LockRole } from "@/lib/canvas/lock-state";
import type { AppNode } from "@/lib/canvas-nodes";
import { formatBytes } from "@/lib/kb/utils";
import { FILE_NODE_IMAGE_SIZE_LIMIT } from "@/lib/nodes/file-constants";
import { nodeHandle } from "@/lib/nodes/describe-node";
import { chipLabel } from "./context";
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
