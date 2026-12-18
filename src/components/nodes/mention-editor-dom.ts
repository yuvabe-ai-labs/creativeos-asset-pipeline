// The chip editor's DOM side: reading the field's text back off the page (each chip as the text it
// stands for), putting the caret back, drawing chips, and placing the `@` menu. Split out of
// mention-instruction-editor.tsx (D656), which keeps the component and its state.
import type { UpstreamNode } from "./connected-inputs-card";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";
import { cameraLabel } from "@/lib/nodes/camera-preview";
import { clampCameraAt } from "@/lib/nodes/camera-chip";
import type { MentionSegment, TokenDialect } from "@/lib/nodes/prompt-token-dialect";

/** D656 — a shot's camera chip: the move and where it sits in the text. */
export type CameraChip = { value: string; at: number };

/** The source text a rendered chip stands for — read back off the DOM through the dialect. */
function chipToken(node: HTMLElement, dialect: TokenDialect): string {
  return dialect.tokenOf({
    kind: "mention",
    label: node.dataset.mentionLabel ?? "",
    id: node.dataset.mentionId ?? "",
  });
}

/**
 * The text any chip stands for, or null for a node that is not a chip. A reference chip reads back
 * through the dialect. The camera chip (D656) is not text at all: it reads back as nothing, and is
 * read by `readCameraChip`.
 */
export function chipText(node: Node, dialect: TokenDialect): string | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node.dataset.mentionId) return chipToken(node, dialect);
  return null;
}

export function readEditorState(
  el: HTMLElement,
  dialect: TokenDialect,
): { text: string; caretOffset: number } {
  const sel = window.getSelection();
  let caretOffset = 0;
  let foundCaret = false;
  let text = "";

  const childNodes = Array.from(el.childNodes);
  for (const [index, node] of childNodes.entries()) {
    // Check caret position before processing this node
    if (sel && sel.rangeCount > 0 && !foundCaret) {
      const range = sel.getRangeAt(0);
      // D656 — the caret between two nodes (before this one). Needed beside the camera chip, which
      // stands for no text: a caret right after it is addressed this way and was otherwise lost.
      if (range.startContainer === el && range.startOffset === index) {
        caretOffset = text.length;
        foundCaret = true;
      } else if (node === range.startContainer) {
        caretOffset = text.length + range.startOffset;
        foundCaret = true;
      } else if (node.contains && node.contains(range.startContainer)) {
        caretOffset = text.length;
        foundCaret = true;
      }
    }

    const token = chipText(node, dialect);
    if (node.nodeType === Node.TEXT_NODE) {
      text += node.textContent ?? "";
    } else if (token !== null) {
      // Check if caret is positioned after this chip (startOffset = nodeIndex + 1 in parent)
      if (sel && sel.rangeCount > 0 && !foundCaret) {
        const range = sel.getRangeAt(0);
        if (range.startContainer === el) {
          const nodeIndex = childNodes.indexOf(node as ChildNode);
          if (range.startOffset === nodeIndex + 1) {
            caretOffset = text.length + token.length;
            foundCaret = true;
          }
        }
      }
      text += token;
    }
  }

  if (!foundCaret) caretOffset = text.length;
  return { text, caretOffset };
}

export function restoreCaretAt(el: HTMLElement, targetOffset: number, dialect: TokenDialect) {
  let remaining = targetOffset;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0;
      if (remaining <= len) {
        const range = document.createRange();
        range.setStart(node, remaining);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return;
      }
      remaining -= len;
    } else if (chipText(node, dialect) !== null) {
      const tokenLen = (chipText(node, dialect) ?? "").length;
      if (remaining < tokenLen) {
        const range = document.createRange();
        const nodeIndex = Array.from(el.childNodes).indexOf(node as ChildNode);
        range.setStart(el, nodeIndex + 1);
        range.collapse(true);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return;
      }
      remaining -= tokenLen;
    }
  }
  // Fallback: end of editor
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
}

function buildChip(
  segment: MentionSegment,
  upstreamMap: Map<string, UpstreamNode>,
  dialect: TokenDialect,
): HTMLElement {
  const upstream = upstreamMap.get(segment.id);
  const displayName = dialect.chipLabel(segment, upstream?.label);
  const typeKey = upstream?.type ?? "";
  // An id no upstream answers to: a deleted node, or a token the model invented past the end of
  // the roster. Marked rather than dropped — it will bind to nothing at generation time.
  const orphan = !upstream;

  const chip = document.createElement("span");
  chip.contentEditable = "false";
  chip.dataset.mentionId = segment.id;
  chip.dataset.mentionLabel = segment.label;
  chip.title = orphan
    ? `${segment.label} — no attached reference at this position`
    : `${segment.label} — ${upstream.label}`;
  chip.className = orphan
    ? "inline-flex items-center gap-1 align-middle mx-0.5 px-1.5 py-0.5 rounded text-xs font-medium bg-destructive/10 text-destructive select-none cursor-default"
    : "inline-flex items-center gap-1 align-middle mx-0.5 px-1.5 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary select-none cursor-default hover:bg-primary/20 transition-colors";

  // An Image Gen still carries no fileKind on this shape — its output IS the image — so it would
  // otherwise fall through to the generic icon and lose its thumbnail.
  if (upstream?.fileUrl && (upstream.fileKind === "image" || isGeneratedImageType(upstream.type))) {
    const img = document.createElement("img");
    img.src = upstream.fileUrl;
    img.alt = "";
    img.className = "size-3.5 rounded object-cover shrink-0";
    chip.appendChild(img);
  } else {
    const iconSpan = document.createElement("span");
    iconSpan.className = "size-3 flex items-center justify-center shrink-0";
    if (isGeneratedImageType(typeKey) || segment.label.startsWith("Image:")) {
      iconSpan.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`;
    } else if (typeKey === "file" || segment.label.startsWith("File:")) {
      iconSpan.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>`;
    } else {
      iconSpan.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>`;
    }
    chip.appendChild(iconSpan);
  }

  const labelSpan = document.createElement("span");
  labelSpan.textContent = displayName;
  chip.appendChild(labelSpan);

  return chip;
}

/**
 * D656 — the shot's camera move drawn as a chip: the same pill the shot card used to show under the
 * text, now where the operator picked it. It stands for no text (`chipText` is null), so the shot's
 * text reads back without it; its move is in `data-camera`. Clicking it reopens the camera grid.
 */
function buildCameraChip(value: string): HTMLElement {
  const chip = document.createElement("span");
  chip.contentEditable = "false";
  chip.dataset.camera = value;
  chip.title = `Camera: ${cameraLabel(value)}. Click to change`;
  chip.className =
    "inline-flex items-center gap-1 align-middle mx-0.5 px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary select-none cursor-pointer hover:bg-primary/15 transition-colors";
  const icon = document.createElement("span");
  icon.className = "size-3 flex items-center justify-center shrink-0";
  // Lucide "video", as on the pill it replaces.
  icon.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>`;
  const label = document.createElement("span");
  label.textContent = cameraLabel(value);
  chip.append(icon, label);
  return chip;
}

/** Whether a node is the camera chip. */
export function isCameraChip(node: Node | null | undefined): boolean {
  return node instanceof HTMLElement && !!node.dataset.camera;
}

/** D656 — the camera chip on the page and its offset in the text, or null when there is none. */
export function readCameraChip(el: HTMLElement, dialect: TokenDialect): CameraChip | null {
  let n = 0;
  for (const node of Array.from(el.childNodes)) {
    if (node instanceof HTMLElement && node.dataset.camera) return { value: node.dataset.camera, at: n };
    n += node.nodeType === Node.TEXT_NODE ? (node.textContent?.length ?? 0) : (chipText(node, dialect)?.length ?? 0);
  }
  return null;
}

/**
 * Puts the camera chip at offset `at` of the drawn text: inside a text node it splits it; an offset
 * inside a reference chip puts it after that chip, so a chip never lands inside another.
 */
function placeCameraChip(el: HTMLElement, chip: HTMLElement, at: number, dialect: TokenDialect) {
  let n = 0;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent?.length ?? 0;
      if (at <= n + len) {
        const tail = (node as Text).splitText(at - n);
        el.insertBefore(chip, tail);
        return;
      }
      n += len;
    } else {
      const len = chipText(node, dialect)?.length ?? 0;
      if (at <= n) {
        el.insertBefore(chip, node);
        return;
      }
      if (at < n + len) {
        el.insertBefore(chip, node.nextSibling);
        return;
      }
      n += len;
    }
  }
  el.appendChild(chip);
}

export function populateEditor(
  el: HTMLElement,
  value: string,
  upstreamMap: Map<string, UpstreamNode>,
  dialect: TokenDialect,
  camera: { value?: string | null; at?: number | null } | null = null,
) {
  const segments = dialect.parse(value);
  el.innerHTML = "";
  for (const seg of segments) {
    if (seg.kind === "text") {
      el.appendChild(document.createTextNode(seg.text));
    } else {
      el.appendChild(buildChip(seg, upstreamMap, dialect));
    }
  }
  if (camera?.value) {
    placeCameraChip(el, buildCameraChip(camera.value), clampCameraAt(value, camera.at), dialect);
  }
  // Always ensure a text node at each end, so the caret can sit before or after an edge chip.
  if (el.firstChild?.nodeType !== Node.TEXT_NODE) {
    el.insertBefore(document.createTextNode(""), el.firstChild);
  }
  if (el.lastChild?.nodeType !== Node.TEXT_NODE) {
    el.appendChild(document.createTextNode(""));
  }
}

/** Puts the caret right after a node (a chip just placed), in the editor's own child list. */
export function caretAfter(node: Node) {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

export type CaretRect = { top: number; bottom: number; left: number };

/**
 * Where the caret is on screen. A collapsed range at the start of a line (or right after a chip)
 * often measures as an empty rect, and `@` then opened nothing; the editor's own box is the
 * fallback, so the menu always has somewhere to sit.
 */
export function measureCaretViewport(editor: HTMLElement | null): CaretRect | null {
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0) {
    const range = sel.getRangeAt(0).cloneRange();
    range.collapse(true);
    const rect = range.getBoundingClientRect?.();
    if (rect && (rect.width || rect.height)) return { top: rect.top, bottom: rect.bottom, left: rect.left };
  }
  if (!editor) return null;
  const box = editor.getBoundingClientRect();
  return { top: box.top, bottom: box.top + 20, left: box.left + 12 };
}

const MENU_MARGIN = 8;
const MENU_GAP = 4;
export const MENU_MAX_HEIGHT = 320;
/** D656 — the camera panel is taller than a list: its grid of nine moves. */
export const PANEL_MAX_HEIGHT = 520;
const MENU_WIDTH = 320; // max-w-xs

/**
 * Opens on the side of the caret with more room and caps its height to that room, so a long list
 * scrolls inside the menu instead of running off the top of the screen (which used to force the
 * operator to zoom the browser out to reach the first items).
 */
export function menuPlacement(caret: CaretRect, cap = MENU_MAX_HEIGHT): React.CSSProperties {
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const above = caret.top - MENU_GAP - MENU_MARGIN;
  const below = vh - caret.bottom - MENU_GAP - MENU_MARGIN;
  const placeBelow = below >= above || below >= cap;
  const left = Math.max(MENU_MARGIN, Math.min(caret.left, vw - MENU_WIDTH - MENU_MARGIN));
  const maxHeight = Math.max(120, Math.min(cap, placeBelow ? below : above));
  return placeBelow
    ? { position: "fixed", top: caret.bottom + MENU_GAP, left, maxHeight, zIndex: 9999 }
    : { position: "fixed", bottom: vh - caret.top + MENU_GAP, left, maxHeight, zIndex: 9999 };
}

/** Where the `@` before the caret is, as an offset into the text, or -1 when there is none. */
export function atOffset(text: string, caretOffset: number): number {
  const from = Math.max(0, caretOffset - 40);
  const atIdx = text.slice(from, caretOffset).lastIndexOf("@");
  return atIdx === -1 ? -1 : from + atIdx;
}
