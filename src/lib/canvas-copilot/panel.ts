import type { AppNode } from "@/lib/canvas-nodes";
import { formatBytes } from "@/lib/kb/utils";
import { FILE_NODE_IMAGE_SIZE_LIMIT } from "@/lib/nodes/file-constants";
import { nodeHandle } from "@/lib/nodes/describe-node";
import { cardName } from "./context";
import { CANVAS_IMAGE_EXTENSIONS } from "./constants";

// What the copilot panel on the canvas works out from the canvas and the lock (spec §4, §6). Pure.

/** Shown in place of the message box to a person without Generate on the client. */
export const VIEW_ONLY_LINE = "You can read this conversation. Asking the copilot needs edit access to this client.";

/** Why this session cannot ask the copilot, or null when it can: only a person with Generate, in the
 *  session that holds the canvas (spec §4.5). */
export function askBlockedLine(s: { generate: boolean; canEdit: boolean; viewOnly: boolean; heldByName: string | null }): string | null {
  if (s.generate && s.canEdit) return null;
  if (!s.generate || s.viewOnly) return VIEW_ONLY_LINE;
  return `${s.heldByName ?? "Someone else"} has this canvas open. You can ask the copilot once it's yours.`;
}

export type ContextNode = { id: string; label: string; handle: string };
/** What the next message is about: the open node alone, else the selected nodes (spec §6.2). */
export type ComposerContext = { openNodeId: string | null; nodes: ContextNode[] };

const contextNode = (n: AppNode): ContextNode => ({ id: n.id, label: cardName(n), handle: nodeHandle(n) });

export function composerContext(s: { nodes: AppNode[]; focusedNodeId: string | null; openFocusViewIds: string[] }): ComposerContext {
  const byId = (id: string | null) => (id ? s.nodes.find((n) => n.id === id) : undefined);
  // The view opened last is the one in front.
  const open = [...s.openFocusViewIds].reverse().map(byId).find(Boolean) ?? byId(s.focusedNodeId);
  if (open) return { openNodeId: open.id, nodes: [contextNode(open)] };
  return { openNodeId: null, nodes: s.nodes.filter((n) => n.selected).map(contextNode) };
}

/** Which nodes a context is, for remembering that it was taken off one message. */
export const contextSignature = (c: ComposerContext) => `${c.openNodeId ?? ""}|${c.nodes.map((n) => n.id).join(",")}`;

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
