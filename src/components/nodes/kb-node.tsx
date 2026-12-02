"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { BookOpenIcon, ArrowUpRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import type { KBNodeData } from "@/lib/canvas-nodes";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { useNodeConnectionState } from "./use-node-connection-state";
import { useFocusViewRegistration } from "@/hooks/use-focus-view-open";
import { NodeCardHeader } from "./node-card-header";
import { NodeFocusSheet, NodeFocusSheetContent } from "./node-focus-sheet";
import { formatDate } from "@/lib/kb/utils";
import { useAiCatalog } from "@/hooks/queries/ai-models";
import { catalogModelLabel } from "@/lib/ai-models/model-lists";

// ── Types ────────────────────────────────────────────────────────────────────

type DocMeta = {
  id: string;
  filename: string;
  fileExt: string;
  sizeBytes: number | null;
  createdAt: string;
};

type VersionMeta = {
  id: string;
  fillRate: number | null;
  createdAt: string;
  modelUsed: string;
  docIdsUsed: string[];
};

type ImageMeta = {
  id: string;
  filename: string;
  storageUrl: string;
};

type FetchState = {
  loading: boolean;
  version: VersionMeta | null;
  documents: DocMeta[];
  images: ImageMeta[];
};

// ── Skeleton ─────────────────────────────────────────────────────────────────

function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded bg-muted", className)} />;
}

function SheetSkeleton() {
  return (
    <div className="grid gap-4 p-5">
      <div className="flex gap-2">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-24" />
      </div>
      {[1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-md" />
          <div className="flex-1 grid gap-1.5">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
      <div className="flex gap-2 pt-1">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="size-16 rounded-md" />
        ))}
      </div>
    </div>
  );
}

// ── Format helpers ────────────────────────────────────────────────────────────

// Wraps the shared formatBytes to handle null gracefully in display context.
function formatBytesOrEmpty(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const EXT_ICON: Record<string, string> = {
  pdf: "PDF",
  docx: "DOC",
  pptx: "PPT",
  md: "MD",
  txt: "TXT",
};

// ── Sheet content (purely presentational) ────────────────────────────────────

function KBSheetContent({
  clientSlug,
  loading,
  version,
  documents,
  images,
}: {
  clientSlug: string;
  loading: boolean;
  version: VersionMeta | null;
  documents: DocMeta[];
  images: ImageMeta[];
}) {
  // The extraction model by its catalog label; one the catalog doesn't hold shows nothing.
  const modelLabel = catalogModelLabel(useAiCatalog().data, version?.modelUsed);
  return (
    <NodeFocusSheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-md">
      <SheetHeader className="border-b p-5 pr-12">
        <SheetTitle className="font-display text-xl">Brand KB</SheetTitle>
        <SheetDescription>
          Source documents used to build the brand knowledge base.
        </SheetDescription>
        <Button
          size="xs"
          nativeButton={false}
          className="mt-1 w-fit gap-1.5 px-3 font-semibold hover:bg-primary/90"
          render={
            <Link href={`/clients/${clientSlug}/kb`}>
              Edit KB <ArrowUpRightIcon className="size-3" />
            </Link>
          }
        />
      </SheetHeader>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <SheetSkeleton />
        ) : (
          <div className="grid gap-0">
            {/* Version meta */}
            {version && (
              <div className="flex items-center gap-2 border-b px-5 py-3 text-xs text-muted-foreground">
                {version.fillRate != null && (
                  <span className="rounded-full bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                    {Math.round(version.fillRate * 100)}% fields filled
                  </span>
                )}
                <span>
                  Extracted {formatDate(version.createdAt)}
                </span>
                {modelLabel && <span className="ml-auto">{modelLabel}</span>}
              </div>
            )}

            {/* Document list */}
            {documents.length === 0 ? (
              <p className="px-5 py-6 text-sm text-muted-foreground">
                No documents found.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {documents.map((doc) => {
                  const usedInVersion = version?.docIdsUsed.includes(doc.id);
                  return (
                    <li
                      key={doc.id}
                      className="flex items-center gap-3 px-5 py-3"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-[0.6rem] font-bold text-muted-foreground">
                        {EXT_ICON[doc.fileExt] ?? doc.fileExt.toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">
                          {doc.filename}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {[
                            formatBytesOrEmpty(doc.sizeBytes),
                            formatDate(doc.createdAt),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      {usedInVersion && (
                        <span
                          className="size-1.5 rounded-full bg-primary"
                          title="Used in active extraction"
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Brand images */}
            {images.length > 0 && (
              <div className="border-t px-5 py-4">
                <p className="mb-3 text-eyebrow text-xs text-muted-foreground">
                  Brand Images
                </p>
                <div className="flex flex-wrap gap-2">
                  {images.map((img) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={img.id}
                      src={img.storageUrl}
                      alt={img.filename}
                      title={img.filename}
                      className="h-16 w-auto max-w-32 rounded-md border border-border bg-muted object-contain"
                    />
                  ))}
                </div>
              </div>
            )}

            {!version && (
              <p className="px-5 py-4 text-xs text-muted-foreground">
                KB not yet extracted — upload documents and click Extract KB on
                the client page.
              </p>
            )}
          </div>
        )}
      </div>
    </NodeFocusSheetContent>
  );
}

// ── Node ─────────────────────────────────────────────────────────────────────

export function KBNode({ id, data, selected }: NodeProps) {
  const d = data as KBNodeData;
  const [open, setOpen] = useState(false);
  const focusedNodeId = useCanvasStore((s) => s.focusedNodeId);
  const setFocusedNodeId = useCanvasStore((s) => s.setFocusedNodeId);
  // Open locally OR when the shared focus signal points here (copilot open_node).
  const sheetOpen = open || focusedNodeId === id;
  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next && focusedNodeId === id) setFocusedNodeId(null); // consume the signal
  };
  // KB has no context menu (it's excluded from selection/delete), but its sheet still
  // has to silence the canvas's document-level shortcuts while it's open.
  useFocusViewRegistration(id, sheetOpen);
  const connState = useNodeConnectionState(id, "kb");
  const [fetchState, setFetchState] = useState<FetchState>({
    loading: true,
    version: null,
    documents: [],
    images: [],
  });
  // Prevent duplicate fetches across hover events
  const fetchedRef = useRef(false);

  function prefetch() {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetch(`/api/clients/${d.clientId}/kb/active`)
      .then((r) => r.json())
      .then((json) =>
        setFetchState({
          loading: false,
          version: json.version ?? null,
          documents: json.documents ?? [],
          images: json.images ?? [],
        }),
      )
      .catch(() => setFetchState((s) => ({ ...s, loading: false })));
  }

  // A signal-driven open skips hover/double-click, so prime the fetch here.
  useEffect(() => {
    if (sheetOpen) prefetch();
  });

  const fillPct = d.fillRate != null ? Math.round(d.fillRate * 100) : null;

  return (
    <div
      onDoubleClick={(e) => {
        e.stopPropagation();
        prefetch();
        setOpen(true);
      }}
      className={cn(
        "w-44 rounded-lg border border-border bg-card shadow-card",
        "transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]",
        selected && "ring-2 ring-primary ring-offset-1 ring-offset-background",
        connState === "invalid" && "opacity-60 pointer-events-none",
      )}
      onMouseEnter={prefetch}
    >
      <NodeCardHeader
        icon={BookOpenIcon}
        nodeId={id}
        nodeType="kb"
        title="Brand KB"
        status={
          fillPct != null ? (
            <span className="rounded-full bg-primary/10 px-1.5 py-px text-[0.55rem] font-semibold text-primary">
              {fillPct}%
            </span>
          ) : undefined
        }
      />

      <div className="px-2 py-2">
        <p className="truncate font-display text-xs font-medium">
          {d.brandName ?? (
            <span className="text-muted-foreground">Unknown brand</span>
          )}
        </p>
        {d.extractedAt && (
          <p className="mt-0.5 text-[0.6rem] text-muted-foreground">
            {formatDate(d.extractedAt)}
          </p>
        )}

        <NodeFocusSheet open={sheetOpen} onOpenChange={handleOpenChange}>
          <SheetTrigger
            render={
              <Button
                variant="link"
                className="nodrag mt-1.5 h-auto border-0 p-0 text-[0.65rem] font-medium text-primary"
              >
                Open ↗
              </Button>
            }
          />
          {sheetOpen && (
            <KBSheetContent
              clientSlug={d.clientSlug}
              loading={fetchState.loading}
              version={fetchState.version}
              documents={fetchState.documents}
              images={fetchState.images}
            />
          )}
        </NodeFocusSheet>
      </div>

      <Handle
        type="source"
        position={Position.Right}
        className="size-4! border-2! border-card! bg-primary!"
      />
    </div>
  );
}
