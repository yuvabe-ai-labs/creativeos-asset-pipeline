"use client";

import { Combine, History } from "lucide-react";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import type { CompositeUpstreamItem } from "@/lib/composite/upstream-items";
import type { DrawnFromItem } from "@/lib/scripts/make-real";
import { NodeIcon } from "./connected-inputs-card";
import { AddConnection } from "./add-connection";
import { RailItem } from "./focus-rail-item";
import { useRailDisconnect } from "./use-rail-disconnect";

/** "compose", "history", or the id of a wired input whose preview is open. */
export type CompositeRailSelection = string;

type Props = {
  nodeId: string;
  upstream: CompositeUpstreamItem[];
  selected: CompositeRailSelection;
  onSelect: (next: CompositeRailSelection) => void;
  versionCount: number;
  /** D626 — a storyboard sketch's own pictures: what it was drawn from. Never removable. */
  drawnFrom?: DrawnFromItem[];
};

// D312 — the Composite focus view's left rail: compose, the wired inputs, History. A wired input
// opens its read-only preview, as every other focus view's rail does.
export function CompositeFocusRail({ nodeId, upstream, selected, onSelect, versionCount, drawnFrom = [] }: Props) {
  const editable = useCanvasEditable();
  const { removeFor } = useRailDisconnect(nodeId, (removedId) => {
    if (selected === removedId) onSelect("compose");
  });
  return (
      <nav className="flex w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border px-3 py-4">
        <RailItem icon={<Combine className="size-4 text-primary" strokeWidth={1.5} />} label="Composite" active={selected === "compose"} onClick={() => onSelect("compose")} />
        <div className="flex items-center justify-between px-2.5 pb-1 pt-3">
          <span className="text-eyebrow">Connected · {upstream.length}</span>
          <AddConnection targetId={nodeId} targetType="composite" connectedIds={upstream.map((u) => u.id)} />
        </div>
        {upstream.length === 0 ? (
          <p className="px-2.5 text-xs text-muted-foreground">Nothing wired — describe the whole picture.</p>
        ) : (
          upstream.map((u) => {
            const remove = editable ? removeFor(u.id, u.label) : null;
            return (
              <RailItem key={u.id} icon={<NodeIcon type={u.type} />} label={u.label} active={selected === u.id} onClick={() => onSelect(u.id)} onRemove={remove?.onClick} removeLabel={remove?.label} removeKind={remove?.kind} />
            );
          })
        )}
        {drawnFrom.length > 0 && (
          <>
            <div className="px-2.5 pb-1 pt-3"><span className="text-eyebrow">Drawn from · {drawnFrom.length}</span></div>
            {drawnFrom.map((d) => (
              <RailItem
                key={d.id}
                // eslint-disable-next-line @next/next/no-img-element
                icon={<img src={d.url} alt="" className="size-5 rounded object-cover" />}
                label={d.label}
                active={selected === d.id}
                onClick={() => onSelect(d.id)}
              />
            ))}
          </>
        )}
        <div className="mx-2.5 my-2 h-px bg-border" />
        <RailItem icon={<History className="size-4 text-primary" strokeWidth={1.5} />} label="History" active={selected === "history"} onClick={() => onSelect("history")} badge={versionCount ? <span className="text-xs text-muted-foreground">{versionCount}</span> : undefined} />
      </nav>
  );
}
