"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import type { UpstreamNode } from "./connected-inputs-card";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";
import { mentionChipLookup } from "@/lib/nodes/mention-chip-lookup";
import { clampCameraAt, queryWantsCamera, shiftCameraAt } from "@/lib/nodes/camera-chip";
import {
  chipText,
  readEditorState,
  restoreCaretAt,
  populateEditor,
  measureCaretViewport,
  menuPlacement,
  readCameraChip,
  isCameraChip,
  caretAfter,
  MENU_MAX_HEIGHT,
  PANEL_MAX_HEIGHT,
  type CameraChip,
  type CaretRect,
} from "./mention-editor-dom";
import {
  MentionMenu,
  nodeTypeLabel,
  visibleMenuItems,
  type MenuAction,
  type MenuPanelState,
  type MentionMenuItem,
} from "./mention-menu";

// ── Segment model ─────────────────────────────────────────────────────────────

import {
  mentionDialect,
  serializeSegments as serializeWith,
  type Segment,
  type TokenDialect,
} from "@/lib/nodes/prompt-token-dialect";

export type { Segment, MentionSegment, TextSegment } from "@/lib/nodes/prompt-token-dialect";

/** Stable identity so it can be a default prop value without re-running effects each render. */
const DEFAULT_DIALECT = mentionDialect();

/** Back-compat for callers that only ever meant the `@[Label](id)` format. */
export const parseSegments = (value: string): Segment[] => DEFAULT_DIALECT.parse(value);
export const serializeSegments = (segments: Segment[]): string =>
  serializeWith(segments, DEFAULT_DIALECT);

// ── Types ─────────────────────────────────────────────────────────────────────

type DropdownItem = MentionMenuItem;

/**
 * D656 — a shot's camera move, for the Multishot Prompt's shot fields only. `value` and `at` are the
 * shot's own `camera` and `cameraAt`; the editor draws the move as a chip at `at` and reports each
 * pick, move or removal through `onChange`. The chip is never part of the text.
 */
export type EditorCameraTool = {
  value: string | undefined;
  at: number | undefined;
  /** `null` clears the shot's camera. */
  onChange: (camera: string | null, at: number | null) => void;
};

export type MentionInstructionEditorProps = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  upstream: UpstreamNode[];
  className?: string;
  disabled?: boolean;
  /**
   * Replaces what the `@` menu offers. Given for a field that points at something other than the
   * connected upstreams — a refine note points at parts of the PLAN (the look, each shot), which
   * are not nodes and have no thumbnail. Omit for the normal connected-references behaviour.
   */
  mentionables?: DropdownItem[];
  /**
   * How a reference is written in THIS field's text. Defaults to the Instruction's own
   * `@[Label](id)`. The generated motion prompt passes `imageRefDialect`, because what it stores
   * has to be Omni's `<IMAGE_REF_N>` — same editor, same chips, different source syntax.
   */
  dialect?: TokenDialect;
  /**
   * D656 — the camera tool, for a Multishot shot only: `@` offers "Camera movement" after
   * the images, and the chosen move shows as a chip where `@` was typed. Saving and the prompt are
   * unchanged (the shot's `camera` field, placed per model by `withCamera`). Omit everywhere else.
   */
  camera?: EditorCameraTool;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function getAtQuery(text: string, caretPos: number): string | null {
  const slice = text.slice(Math.max(0, caretPos - 40), caretPos);
  const atIdx = slice.lastIndexOf("@");
  if (atIdx === -1) return null;
  const afterAt = slice.slice(atIdx + 1);
  if (afterAt.includes(" ") || afterAt.includes("\n")) return null;
  return afterAt;
}

type MenuState = {
  open: boolean;
  pos: CaretRect | null;
  /** What was typed after `@`, or in the menu's search box. */
  query: string;
  /**
   * The `@…` span in the text that a pick replaces, measured while the caret was there: the search
   * box takes the focus, so a pick made after typing in it can no longer read the caret.
   */
  at: number;
  end: number;
  filtered: DropdownItem[];
  /** The tool rows (camera) the query matches, in display order. */
  actions: MenuAction[];
  /** "Show all N images" was pressed. */
  expanded: boolean;
  activeIndex: number;
  /** D656 — a tool's panel, when it is open in place of the list. */
  panel: MenuPanelState | null;
};

const CLOSED: MenuState = {
  open: false,
  pos: null,
  query: "",
  at: 0,
  end: 0,
  filtered: [],
  actions: [],
  expanded: false,
  activeIndex: 0,
  panel: null,
};

// ── Component ─────────────────────────────────────────────────────────────────

export function MentionInstructionEditor({
  value,
  onChange,
  placeholder = "Write an instruction…",
  upstream,
  className,
  disabled = false,
  mentionables,
  dialect = DEFAULT_DIALECT,
  camera,
}: MentionInstructionEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isComposingRef = useRef(false);
  const lastEmittedRef = useRef<string>(value);
  const activeIndexRef = useRef(0);
  const upstreamMapRef = useRef<Map<string, UpstreamNode>>(new Map());
  // D656 — whether this field has the camera tool, and the shot's camera, read through a ref by the
  // memoised handlers below, like `eligible`. `cameraValue`/`cameraAt` drive the sync effect.
  const cameraOn = !!camera;
  const cameraValue = camera?.value;
  const cameraAt = camera?.at;
  const cameraRef = useRef(camera);
  useEffect(() => {
    cameraRef.current = camera;
  });

  const [menu, setMenu] = useState<MenuState>(CLOSED);

  // Keep the chip lookup in sync. `mentionables` go in too, or a chip pointing at one would find
  // no entry and render as an orphan — the red "this points at nothing" treatment, on a mention
  // the operator just picked from the menu.
  useEffect(() => {
    upstreamMapRef.current = mentionChipLookup(upstream, mentionables);
  }, [upstream, mentionables]);

  // The inputs a chip can point at arrive after the field is drawn (the script's people load a
  // moment later): draw the chips again when that set changes, or they stay marked as pointing at
  // nothing. Keyed on the ids, since `upstream` is rebuilt every render. Not while typing in it.
  const lookupKey = [...upstream.map((u) => u.id), ...(mentionables ?? []).map((m) => m.id)].join("\n");
  const drawnKeyRef = useRef(lookupKey);
  useEffect(() => {
    if (drawnKeyRef.current === lookupKey) return;
    drawnKeyRef.current = lookupKey;
    const el = editorRef.current;
    if (!el || document.activeElement === el) return;
    upstreamMapRef.current = mentionChipLookup(upstream, mentionables);
    populateEditor(el, value, upstreamMapRef.current, dialect, cameraFromProps());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ids
  }, [lookupKey]);

  // What `@` offers. Defaults to the connected image-ish upstreams; `mentionables` replaces that
  // wholesale for a field that points at something else entirely — a refine note points at parts
  // of the PLAN ("Shot 2"), which are not upstream nodes and have no thumbnail.
  const eligible =
    mentionables ??
    upstream
      .filter((u) => isGeneratedImageType(u.type) || u.type === "draw" || u.type === "file" || u.type === "avatar")
      .map((u) => ({
        id: u.id,
        label: `${nodeTypeLabel(u.type)}: ${u.label}`,
        type: u.type,
        fileUrl: u.fileUrl,
        fileKind: u.fileKind,
      }));
  // `handleInput` below is memoised on `onChange` alone, so a caller with a stable `onChange`
  // (a state setter) kept the list from the first render, which is often before the connected
  // images have loaded: `@` then offered nothing. The list is read through a ref instead.
  const eligibleRef = useRef(eligible);
  useEffect(() => {
    eligibleRef.current = eligible;
  });

  /** The shot's camera as the props hold it, for drawing. */
  function cameraFromProps(): { value?: string; at?: number } | null {
    return camera?.value ? { value: camera.value, at: camera.at } : null;
  }

  /**
   * D656 — report the chip on the page to the shot when it differs from what the shot holds: picked,
   * moved by typing before it, or removed. A chip at the start and "no position" are the same place.
   */
  function emitCamera(chip: CameraChip | null, text: string) {
    const tool = cameraRef.current;
    if (!tool) return;
    if (!chip) {
      if (tool.value) tool.onChange(null, null);
      return;
    }
    if (chip.value === tool.value && chip.at === clampCameraAt(text, tool.at)) return;
    tool.onChange(chip.value, chip.at);
  }

  // Initial population
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    populateEditor(el, value, upstreamMapRef.current, dialect, cameraFromProps());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value changes (not triggered by our own onChange)
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (value === lastEmittedRef.current) return;
    lastEmittedRef.current = value;
    const { caretOffset } = readEditorState(el, dialect);
    populateEditor(el, value, upstreamMapRef.current, dialect, cameraFromProps());
    restoreCaretAt(el, caretOffset, dialect);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, dialect]);

  // D656 — the shot's camera changed from outside the field (a rewrite put it back, a save was
  // undone): redraw the chip where the shot says. A change this field made itself already matches.
  useEffect(() => {
    const el = editorRef.current;
    if (!el || !cameraOn) return;
    const shown = readCameraChip(el, dialect);
    const same = cameraValue
      ? shown?.value === cameraValue && shown.at === clampCameraAt(value, cameraAt)
      : !shown;
    if (same) return;
    const hadFocus = document.activeElement === el;
    const { caretOffset } = readEditorState(el, dialect);
    populateEditor(
      el,
      value,
      upstreamMapRef.current,
      dialect,
      cameraValue ? { value: cameraValue, at: cameraAt } : null,
    );
    if (hadFocus) restoreCaretAt(el, caretOffset, dialect);
  }, [cameraOn, cameraValue, cameraAt, value, dialect]);

  /** The rows the list shows, in keyboard order: the visible images, then the tool rows. */
  function visibleOf(s: MenuState): DropdownItem[] {
    return cameraOn ? visibleMenuItems(s.filtered, s.expanded, s.query) : s.filtered;
  }

  function closeDropdown() {
    setMenu(CLOSED);
  }

  /** What a query matches: images by name, and the camera row by its words (D656). */
  function matchesOf(query: string) {
    const filtered = eligibleRef.current.filter((item) =>
      item.label.toLowerCase().includes(query.toLowerCase()),
    );
    const actions: MenuAction[] = [];
    if (cameraRef.current && queryWantsCamera(query)) actions.push("camera");
    return { filtered, actions };
  }

  function openDropdown(query: string, pos: CaretRect, at: number, end: number) {
    const { filtered, actions } = matchesOf(query);
    if (filtered.length === 0 && actions.length === 0) { closeDropdown(); return; }
    activeIndexRef.current = 0;
    setMenu((s) => ({
      ...CLOSED,
      open: true,
      pos,
      query,
      at,
      end,
      filtered,
      actions,
      expanded: s.open && s.expanded,
    }));
  }

  /** Typing in the menu's search box filters the list; the text is left as it is until a pick. */
  function searchMenu(query: string) {
    const { filtered, actions } = matchesOf(query);
    activeIndexRef.current = 0;
    setMenu((s) => ({ ...s, query, filtered, actions, activeIndex: 0 }));
  }

  /** The `@…` span a pick replaces, or null once the text no longer has it there. */
  function pickSpan(text: string): { at: number; end: number } | null {
    return text.slice(menu.at, menu.end).startsWith("@") ? { at: menu.at, end: menu.end } : null;
  }

  /** Puts the caret back in the text where it was, after a panel had the focus. */
  function refocusAt(offset: number) {
    requestAnimationFrame(() => {
      const el = editorRef.current;
      if (!el) return;
      el.focus();
      restoreCaretAt(el, offset, dialect);
    });
  }

  /**
   * Replaces `text[from, to)` with `insert`, the one way every pick writes into the field. The
   * camera chip moves with the text after the edit, or becomes `nextCamera` when one is given
   * (`null` removes it). The text and the camera are each reported only when they change.
   */
  function applyEdit(
    text: string,
    from: number,
    to: number,
    insert: string,
    nextCamera: CameraChip | null | undefined,
    caret: "end" | "chip",
  ) {
    const el = editorRef.current;
    if (!el) return;
    const newValue = text.slice(0, from) + insert + text.slice(to);
    const current = readCameraChip(el, dialect);
    const chip =
      nextCamera !== undefined
        ? nextCamera
        : current && { ...current, at: shiftCameraAt(current.at, from, to, insert.length) };
    if (newValue !== text) {
      lastEmittedRef.current = newValue;
      onChange(newValue);
    }
    emitCamera(chip, newValue);
    populateEditor(el, newValue, upstreamMapRef.current, dialect, chip);
    requestAnimationFrame(() => {
      const rafEl = editorRef.current;
      if (!rafEl) return;
      rafEl.focus();
      const chipNode = rafEl.querySelector("[data-camera]");
      if (caret === "chip" && chipNode) caretAfter(chipNode);
      else restoreCaretAt(rafEl, from + insert.length, dialect);
    });
  }

  function insertMention(item: DropdownItem) {
    const el = editorRef.current;
    if (!el) return;
    const { text } = readEditorState(el, dialect);
    const span = pickSpan(text);
    if (!span) { closeDropdown(); return; }
    // Null when this dialect cannot express the chosen upstream — an image that is not among the
    // attached references has no <IMAGE_REF_N> to be. Leave the typed "@" alone rather than
    // inserting a token that binds to nothing.
    const token = dialect.tokenForId(item.id, item.label);
    if (token === null) { closeDropdown(); return; }
    closeDropdown();
    applyEdit(text, span.at, span.end, token + " ", undefined, "end");
  }

  /** D656 — a tool row was picked: its panel writes into the `@…` span the menu measured. */
  function openActionPanel(kind: MenuAction) {
    const el = editorRef.current;
    if (!el) return;
    const span = pickSpan(readEditorState(el, dialect).text);
    if (!span) { closeDropdown(); return; }
    const initial = cameraRef.current?.value ?? "";
    setMenu((s) => ({ ...s, open: true, panel: { kind, ...span, initial, replacing: false } }));
  }

  /** Clicking the camera chip (D656) reopens its panel to change it. */
  function openChipPanel(chip: HTMLElement) {
    const el = editorRef.current;
    if (!el) return;
    const r = chip.getBoundingClientRect();
    const pos = { top: r.top, bottom: r.bottom, left: r.left };
    if (!isCameraChip(chip)) return;
    const at = readCameraChip(el, dialect)?.at ?? 0;
    setMenu({
      ...CLOSED,
      open: true,
      pos,
      panel: { kind: "camera", at, end: at, initial: chip.dataset.camera ?? "", replacing: true },
    });
  }

  /**
   * D656 — the shot's camera move, picked in the grid. From `@`: the typed `@…` is taken out of the
   * text and the chip goes where it was (a shot has one move, so a chip elsewhere moves here). From
   * the chip: the move changes and the chip stays. The text never holds the move.
   */
  function pickCamera(value: string) {
    const el = editorRef.current;
    const panel = menu.panel;
    if (!el || !panel) return;
    const { text } = readEditorState(el, dialect);
    closeDropdown();
    if (panel.replacing) {
      const at = readCameraChip(el, dialect)?.at ?? panel.at;
      applyEdit(text, at, at, "", { value, at }, "chip");
      return;
    }
    if (!text.slice(panel.at, panel.end).startsWith("@")) { refocusAt(panel.end); return; }
    applyEdit(text, panel.at, panel.end, "", { value, at: panel.at }, "chip");
  }

  /** D656 — "Remove" in the chip's panel: the shot's camera is cleared, as Auto was on the pill. */
  function removeCamera() {
    const el = editorRef.current;
    const panel = menu.panel;
    if (!el || !panel) return;
    const { text } = readEditorState(el, dialect);
    closeDropdown();
    applyEdit(text, panel.at, panel.at, "", null, "end");
  }

  function closePanel() {
    const panel = menu.panel;
    closeDropdown();
    if (panel) refocusAt(panel.end);
  }

  function backToList() {
    const panel = menu.panel;
    setMenu((s) => ({ ...s, panel: null }));
    if (panel) refocusAt(panel.end);
  }

  /**
   * The open list's keys, from the text or the search box: arrows move the highlight, Enter picks,
   * Escape closes. True when the key was the menu's.
   */
  function menuKey(e: React.KeyboardEvent): boolean {
    const visible = visibleOf(menu);
    const rows = visible.length + menu.actions.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(activeIndexRef.current + step, rows - 1));
      activeIndexRef.current = next;
      setMenu((s) => ({ ...s, activeIndex: next }));
      return true;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const item = visible[activeIndexRef.current];
      const action = menu.actions[activeIndexRef.current - visible.length];
      if (item) insertMention(item);
      else if (action) openActionPanel(action);
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      closeDropdown();
      return true;
    }
    return false;
  }

  /** Keys in the search box: the list's keys, and Escape puts the caret back after the `@`. */
  function searchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    const end = menu.end;
    if (menuKey(e) && e.key === "Escape") refocusAt(end);
  }

  const handleInput = useCallback(() => {
    if (isComposingRef.current) return;
    const el = editorRef.current;
    if (!el) return;
    const { text, caretOffset } = readEditorState(el, dialect);
    lastEmittedRef.current = text;
    onChange(text);
    // D656 — typing before the camera chip moves it; deleting it clears the shot's camera.
    emitCamera(readCameraChip(el, dialect), text);
    const q = getAtQuery(text, caretOffset);
    if (q !== null) {
      const pos = measureCaretViewport(el);
      if (pos) openDropdown(q, pos, caretOffset - q.length - 1, caretOffset);
    } else {
      closeDropdown();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onChange]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (menu.open && menu.panel) {
        if (e.key === "Escape") {
          e.preventDefault();
          closePanel();
        }
        return;
      }
      if (menu.open && menuKey(e)) return;

      // Atomic backspace over a chip
      if (e.key === "Backspace") {
        const el = editorRef.current;
        if (!el) return;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        if (!range.collapsed) return;
        const { startContainer, startOffset } = range;
        const isChip = (n: Node | null | undefined): n is HTMLElement =>
          n instanceof HTMLElement && (chipText(n, dialect) !== null || isCameraChip(n));

        let chipToRemove: HTMLElement | null = null;

        if (startContainer === el) {
          const prevSib = el.childNodes[startOffset - 1];
          if (isChip(prevSib)) chipToRemove = prevSib;
        } else if (startContainer.nodeType === Node.TEXT_NODE && startOffset === 0) {
          const prevSib = startContainer.previousSibling;
          if (isChip(prevSib)) chipToRemove = prevSib;
        }

        if (chipToRemove) {
          e.preventDefault();
          el.removeChild(chipToRemove);
          const { text } = readEditorState(el, dialect);
          lastEmittedRef.current = text;
          onChange(text);
          emitCamera(readCameraChip(el, dialect), text);
          return;
        }
      }

      if (e.key === "Enter" && !menu.open) {
        e.preventDefault();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [menu, onChange],
  );

  const handlePaste = useCallback((e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain");
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    range.insertNode(document.createTextNode(text));
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    handleInput();
    // MUST depend on handleInput. With `[]` this closure froze the FIRST render's handleInput,
    // which froze the first render's `onChange`, which in the Multishot Prompt view froze the
    // first render's `planDraft`. Pasting into one beat then wrote that stale snapshot back —
    // so clearing every shot and pasting into shot 1 resurrected the other shots' old text, which
    // read as the paste being duplicated into all of them.
  }, [handleInput]);

  // Arrow keys move the highlight; keep it visible once the list scrolls.
  useEffect(() => {
    if (!menu.open || menu.panel) return;
    const item = dropdownRef.current?.querySelector('[data-active="true"]');
    if (item instanceof HTMLElement) item.scrollIntoView?.({ block: "nearest" });
  }, [menu.open, menu.panel, menu.activeIndex]);

  // A click outside closes the menu. With a panel open, a click back in the text closes it too (a
  // click on another chip then opens the panel on that one).
  // Read from the event's path, not `contains(target)`: rows act on mousedown, so by the time this
  // runs, "Camera movement" or "Show all" has already re-rendered the menu and its row is gone from the
  // page. `contains` then said "outside" and closed the panel the same click opened. The path is
  // fixed when the press starts, so a row removed mid-press still counts as inside the menu.
  const panelOpen = !!menu.panel;
  useEffect(() => {
    if (!menu.open) return;
    function onMouseDown(e: MouseEvent) {
      const path = e.composedPath();
      if (dropdownRef.current && path.includes(dropdownRef.current)) return;
      if (!panelOpen && editorRef.current && path.includes(editorRef.current)) return;
      closeDropdown();
    }
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [menu.open, panelOpen]);

  const searchHint = cameraOn ? "Search images, camera" : "Search images";

  return (
    // Flex column so a `min-h-*` passed via className stretches the bordered
    // editable box itself — not just this wrapper — keeping the absolutely
    // positioned placeholder inside the border.
    <div className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
      <div
        ref={editorRef}
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder}
        aria-disabled={disabled}
        contentEditable={disabled ? false : true}
        suppressContentEditableWarning
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onClick={(e) => {
          if (disabled || !cameraOn) return;
          const chip = (e.target as HTMLElement).closest?.("[data-camera]");
          if (chip instanceof HTMLElement && editorRef.current?.contains(chip)) openChipPanel(chip);
        }}
        onCompositionStart={() => { isComposingRef.current = true; }}
        onCompositionEnd={() => { isComposingRef.current = false; handleInput(); }}
        className={cn(
          "flex-1 min-h-0 w-full h-full rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed focus:outline-none focus:ring-1 focus:ring-ring overflow-auto",
          disabled && "cursor-not-allowed opacity-50",
        )}
      />

      {!value && !cameraValue && (
        <span
          className="absolute inset-0 px-3 py-2 text-sm text-muted-foreground/60 pointer-events-none select-none"
          aria-hidden
        >
          {placeholder}
        </span>
      )}

      {menu.open && menu.pos && typeof document !== "undefined" &&
        createPortal(
          <MentionMenu
            menuRef={dropdownRef}
            style={menuPlacement(menu.pos, menu.panel ? PANEL_MAX_HEIGHT : MENU_MAX_HEIGHT)}
            sectioned={cameraOn}
            searchHint={searchHint}
            query={menu.query}
            items={menu.filtered}
            expanded={menu.expanded}
            actions={menu.actions}
            activeIndex={menu.activeIndex}
            onPick={insertMention}
            onSearch={searchMenu}
            onSearchKey={searchKey}
            onExpand={() => setMenu((s) => ({ ...s, expanded: true }))}
            onOpenAction={openActionPanel}
            panel={menu.panel}
            onPickCamera={pickCamera}
            onRemoveCamera={removeCamera}
            onBackToList={backToList}
            onClose={closePanel}
          />,
          document.body,
        )}
    </div>
  );
}
