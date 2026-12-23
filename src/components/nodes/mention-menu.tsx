"use client";

import {
  ChevronDown,
  ChevronRight,
  ImageIcon,
  Paperclip,
  Pencil,
  Search,
  UserRound,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { isGeneratedImageType } from "@/lib/nodes/image-node-types";
import { MentionCameraPanel } from "./mention-camera-panel";

export type MentionMenuItem = {
  id: string;
  label: string;
  type: string;
  fileUrl?: string;
  fileKind?: string;
};

/** A tool row under the images: the camera grid (D656). */
export type MenuAction = "camera";

/** An open panel's state: which tool, the text span it writes into, and where it starts. */
export type MenuPanelState = {
  kind: MenuAction;
  /** Offsets into the field's text: the `@…` being replaced, or the chip being changed. */
  at: number;
  end: number;
  /** The shot's current move. */
  initial: string;
  replacing: boolean;
};

/** How many images the sectioned menu shows before "Show all". */
export const MENU_IMAGE_PREVIEW = 4;

export function nodeTypeLabel(type: string): string {
  if (type === "image-gen") return "Image";
  if (type === "composite") return "Composite";
  if (type === "file") return "File";
  if (type === "draw") return "Sketch";
  if (type === "avatar") return "Avatar";
  return type;
}

function NodeIcon({ type }: { type: string }) {
  if (isGeneratedImageType(type))
    return <ImageIcon className="size-3 shrink-0" />;
  if (type === "file") return <Paperclip className="size-3 shrink-0" />;
  if (type === "draw") return <Pencil className="size-3 shrink-0" />;
  if (type === "avatar") return <UserRound className="size-3 shrink-0" />;
  return null;
}

/** The images the sectioned menu shows: all of them once expanded or filtered, else the first few. */
export function visibleMenuItems(
  items: MentionMenuItem[],
  expanded: boolean,
  query: string,
): MentionMenuItem[] {
  return expanded || query ? items : items.slice(0, MENU_IMAGE_PREVIEW);
}

type Props = {
  style: React.CSSProperties;
  /** D656 — sections (images, then the tools) for a field with a tool; else the plain list. */
  sectioned: boolean;
  /** The search box's placeholder: what the field offers, e.g. "Search images, camera". */
  searchHint: string;
  query: string;
  items: MentionMenuItem[];
  expanded: boolean;
  /** The tool rows the query matches, in display order. */
  actions: MenuAction[];
  /** Over the visible images, then the tool rows in order. */
  activeIndex: number;
  onPick: (item: MentionMenuItem) => void;
  /** Typing in the search box: filters the images and the tool rows. */
  onSearch: (query: string) => void;
  /** Arrows, Enter and Escape in the search box, as in the text. */
  onSearchKey: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onExpand: () => void;
  onOpenAction: (action: MenuAction) => void;
  panel: MenuPanelState | null;
  onPickCamera: (camera: string) => void;
  onRemoveCamera: () => void;
  onBackToList: () => void;
  onClose: () => void;
};

/** How each tool row reads. */
const ACTION_ROWS: Record<MenuAction, { title: string; icon: typeof Video }> = {
  camera: { title: "Camera movement", icon: Video },
};

/**
 * The `@` menu. Rows are picked on mousedown with the default prevented, so the caret never leaves
 * the text and the pick lands where `@` was typed. The camera panel is the exception: it takes the
 * focus, so the editor remembers the `@` position before opening it (MenuPanelState).
 */
export function MentionMenu({
  menuRef,
  ...p
}: Props & { menuRef: React.Ref<HTMLDivElement> }) {
  return (
    <div
      ref={menuRef}
      style={p.style}
      className="scrollbar-none min-w-50 max-w-xs overflow-y-auto overscroll-contain rounded-lg border border-border bg-popover shadow-lg"
    >
      {p.panel ? (
        <MentionCameraPanel
          current={p.panel.initial}
          replacing={p.panel.replacing}
          onPick={p.onPickCamera}
          onRemove={p.onRemoveCamera}
          onBack={p.onBackToList}
          onClose={p.onClose}
        />
      ) : p.sectioned ? (
        <SectionedList {...p} />
      ) : (
        p.items.map((item, i) => (
          <ItemRow
            key={item.id}
            item={item}
            active={i === p.activeIndex}
            onPick={p.onPick}
          />
        ))
      )}
    </div>
  );
}

function SectionedList(p: Props) {
  const visible = visibleMenuItems(p.items, p.expanded, p.query);
  const hidden = p.items.length - visible.length;
  return (
    <div className="flex w-80 max-w-full flex-col py-1">
      {/* The search the list is filtered by: what was typed after `@`, or typed here. A pick from
          here still replaces the `@…` in the text (the editor measured it when the menu opened). */}
      <InputGroup className="mx-2 mb-1 h-8 w-auto">
        <InputGroupAddon>
          <Search strokeWidth={1.5} />
        </InputGroupAddon>
        <InputGroupInput
          value={p.query}
          onChange={(e) => p.onSearch(e.target.value)}
          onKeyDown={p.onSearchKey}
          placeholder={p.searchHint}
          aria-label={p.searchHint}
          className="text-xs"
        />
      </InputGroup>

      {visible.length === 0 && p.actions.length === 0 && (
        <p className="px-3 py-2 text-xs text-muted-foreground">No matches</p>
      )}

      {visible.map((item, i) => (
        <ItemRow
          key={item.id}
          item={item}
          active={i === p.activeIndex}
          onPick={p.onPick}
        />
      ))}
      {hidden > 0 && (
        <Button
          variant="ghost"
          onMouseDown={(e) => {
            e.preventDefault();
            p.onExpand();
          }}
          className="h-auto justify-start gap-1 rounded-none px-3 py-1.5 text-xs font-normal text-primary hover:bg-muted"
        >
          <ChevronDown className="size-3.5" strokeWidth={1.5} />
          Show all {p.items.length} images
        </Button>
      )}

      {p.actions.map((action, i) => {
        const row = ACTION_ROWS[action];
        const Icon = row.icon;
        const active = p.activeIndex === visible.length + i;
        return (
          <div
            key={action}
            className={cn(
              (visible.length > 0 || i > 0) &&
                "mt-1 border-t border-border pt-1",
            )}
          >
            <Button
              variant="ghost"
              data-active={active}
              onMouseDown={(e) => {
                e.preventDefault();
                p.onOpenAction(action);
              }}
              className={cn(
                "flex h-auto w-full items-center justify-start gap-2 rounded-none border-0 px-3 py-2 text-left text-xs font-normal whitespace-normal",
                active
                  ? "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary"
                  : "text-foreground hover:bg-muted",
              )}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                <Icon className="size-3.5" strokeWidth={1.5} />
              </span>
              <span className="min-w-0 flex-1 font-medium leading-tight">
                {row.title}
              </span>
              <ChevronRight
                className="size-3.5 shrink-0 opacity-60"
                strokeWidth={1.5}
              />
            </Button>
          </div>
        );
      })}
    </div>
  );
}

function ItemRow({
  item,
  active,
  onPick,
}: {
  item: MentionMenuItem;
  active: boolean;
  onPick: (item: MentionMenuItem) => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      data-active={active}
      onMouseDown={(e) => {
        e.preventDefault();
        onPick(item);
      }}
      className={cn(
        "flex h-auto w-full items-center justify-start gap-2 rounded-none border-0 px-3 py-2 text-xs font-normal whitespace-normal text-left transition-colors hover:bg-transparent dark:hover:bg-transparent",
        active
          ? "bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary dark:hover:bg-primary/10"
          : "hover:bg-muted hover:text-foreground text-foreground dark:hover:bg-muted",
      )}
    >
      {item.fileUrl && item.fileKind === "image" ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.fileUrl}
          alt=""
          className="size-6 rounded object-cover shrink-0 border border-border"
        />
      ) : (
        <span className="size-6 flex items-center justify-center shrink-0 text-primary">
          <NodeIcon type={item.type} />
        </span>
      )}
      <div className="min-w-0">
        <span className="block truncate font-medium leading-tight">
          {item.label.replace(/^[^:]+:\s*/, "")}
        </span>
        <span className="block text-[10px] opacity-50 leading-tight">
          {nodeTypeLabel(item.type)}
        </span>
      </div>
    </Button>
  );
}
