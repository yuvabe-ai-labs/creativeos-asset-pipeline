"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ArrowLeft, Eye, EyeOff, RefreshCw, FileUp, Clapperboard, MoreHorizontal } from "lucide-react";
import { ScriptDocumentSkeleton } from "./script-document-skeleton";
import { toast } from "sonner";
import { SheetTitle } from "@/components/ui/sheet";
import { NodeFocusSheet, NodeFocusSheetContent } from "./node-focus-sheet";
import { EditableField } from "./editable-field";
import { normalizeTitle } from "@/lib/nodes/title";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { looksLikeReelScript, type ReelScript } from "@/lib/nodes/reel-script";
import { setScriptValue, addItem, removeItem } from "@/lib/nodes/script-edit";
import type { KBSliceKey } from "@/lib/kb/parse-context";
import { DEFAULT_SIGNAL_MODE, type SignalMode } from "@/lib/market/constants";
import {
  CURRENT_GROUPING_VERSION,
  describeGenerations,
  type GroupingVersion,
} from "@/lib/nodes/group-shots";
import type { SceneBeatCache } from "@/lib/nodes/scene-beats";
import { ScriptDocument } from "./script-document";
import { ScriptEmptyState } from "./script-empty-state";
import { ScriptSignalsPicker } from "./script-signals-picker";
import { ScriptPresenterBlock } from "./script-presenter";
import { useGalleryDrawer } from "@/components/canvas/gallery-drawer-context";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useCanvasStore } from "@/components/canvas/canvas-store-provider";
import { scriptViewMode } from "@/lib/nodes/script-view-mode";

type Path = (string | number)[];

type ScriptFocusViewProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  nodeId: string;
  title: string;
  source: string;
  parsed: ReelScript | null;
  groupModes?: Record<string, boolean>;
  groupingVersion?: GroupingVersion;
  /** D286 — the Script node's re-split cache, so the badges read a fresh split when there is one. */
  sceneBeats?: SceneBeatCache;
  slices: KBSliceKey[];
  signalIds: string[];
  signalMode: SignalMode;
  onPatch: (patch: Record<string, unknown>) => void;
  onSaveOutput: (output: ReelScript) => Promise<void>;
  onFanOut: () => void;
};

// The Script node's surface — a full-width bottom sheet. A three-state machine:
// EMPTY (upload + toggles) → SKELETON (parsing) → PARSED (editable doc).
// Manual edits are buffered in a draft and committed by an explicit Save.
export function ScriptFocusView({
  open,
  onOpenChange,
  nodeId,
  title,
  source,
  parsed,
  groupModes,
  groupingVersion,
  sceneBeats,
  slices,
  signalIds,
  signalMode,
  onPatch,
  onSaveOutput,
  onFanOut,
}: ScriptFocusViewProps) {
  const editable = useCanvasEditable(); // D33: false when this session is read-only
  const [draft, setDraft] = useState<ReelScript>(parsed ?? {});
  const [showOriginal, setShowOriginal] = useState(false);
  // Shared with the node card and set by whoever parses (D373): opened mid-parse, the view shows
  // the skeleton, never the upload screen.
  const parsing = useCanvasStore((s) => s.scriptParsing[nodeId] === true);
  const setScriptParsing = useCanvasStore((s) => s.setScriptParsing);
  const [replacing, setReplacing] = useState(false);
  const [seed, setSeed] = useState<{ open: boolean; parsed: ReelScript | null }>({
    open,
    parsed,
  });
  // A pending destructive action awaiting confirmation. Replaces window.confirm
  // so the prompt stays inside the design system instead of native OS chrome.
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const { openDrawer } = useGalleryDrawer();

  // Reseed the draft from the saved script when the view opens or a fresh parse
  // lands. Adjusting state during render is React's documented alternative to a
  // reset effect (https://react.dev/learn/you-might-not-need-an-effect).
  if (seed.open !== open || seed.parsed !== parsed) {
    setSeed({ open, parsed });
    setDraft(parsed ?? {});
    if (parsed) setReplacing(false);
  }

  const hasParsed = !!parsed && looksLikeReelScript(parsed as Record<string, unknown>);
  const mode = scriptViewMode({ parsing, hasParsed, replacing });

  const dirty = hasParsed && JSON.stringify(draft) !== JSON.stringify(parsed);
  const shotCount = parsed?.visual_script?.shots?.length ?? 0;
  // What Fan out creates: one node per generation. Counting script rows promised "4 shots" for a
  // 4-row single take that fans out to one node (BUG-004). Same derivation fan-out itself uses.
  // Counted from the draft: with edits pending, Fan out saves them first and fans out those.
  const clipCount = describeGenerations(
    draft?.visual_script?.shots ?? [],
    groupModes,
    groupingVersion ?? 1,
    sceneBeats,
  ).length;

  // One picker, two homes: the empty state (beside the KB slice toggles) and a
  // strip above the parsed doc — the latter is what lets a designer attach a
  // signal to an already-parsed script and hit Re-extract (D204).
  const signalsPicker = (
    <ScriptSignalsPicker
      selected={signalIds}
      mode={signalMode}
      onChange={(next) => onPatch({ signalIds: next })}
      onModeChange={(m) => onPatch({ signalMode: m })}
      // One patch, not two — clearing ids and the mode separately would put two
      // writes through the autosave path back to back for a single user action.
      onReset={() => onPatch({ signalIds: [], signalMode: DEFAULT_SIGNAL_MODE })}
    />
  );

  async function runParse(src: string) {
    if (!editable) return; // D33: read-only session cannot parse (a write)
    if (!src.trim()) return;
    setScriptParsing(nodeId, true);
    try {
      const res = await fetch(`/api/nodes/${nodeId}/parse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: src, slices, signalIds, signalMode }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(
          res.status === 404
            ? "Node is still saving — wait a second and retry."
            : (json.error ?? "Extraction failed"),
        );
      }
      // D257 — a parse adopts the current grouping rules; nodes parsed before keep theirs.
      onPatch({ parsed: json.output, groupingVersion: CURRENT_GROUPING_VERSION });
      setReplacing(false);
      toast.success("Script extracted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Extraction failed");
    } finally {
      setScriptParsing(nodeId, false);
    }
  }

  async function handleSave(): Promise<boolean> {
    try {
      await onSaveOutput(draft);   // truth: update the active version's output
      onPatch({ parsed: draft });  // mirror into the store for display + clear dirty
      toast.success("Saved");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Save failed");
      return false;
    }
  }

  // Fan out reads the SAVED script from the store (fanOutShots), so pending edits are saved
  // first — fanning out the version from before the edits would build the wrong clips.
  function handleFanOut() {
    if (!dirty) {
      onFanOut();
      return;
    }
    setConfirm({
      title: "Save your edits and fan out?",
      description:
        "This script has unsaved changes. They'll be saved first, and the clips will be built from the edited script.",
      actionLabel: "Save and fan out",
      onConfirm: () => {
        void handleSave().then((saved) => {
          if (saved) onFanOut();
        });
      },
    });
  }

  function toggleSlice(key: KBSliceKey) {
    const next = slices.includes(key)
      ? slices.filter((k) => k !== key)
      : [...slices, key];
    onPatch({ kbSlices: next });
  }

  // Re-extract from the stored original; over unsaved edits, confirm first (they'd be overwritten).
  function reExtract() {
    if (!dirty) {
      runParse(source);
      return;
    }
    setConfirm({
      title: "Re-extract the script?",
      description: "Re-extracting will overwrite your unsaved edits with a fresh extraction.",
      actionLabel: "Re-extract",
      onConfirm: () => runParse(source),
    });
  }

  function requestClose(then?: () => void) {
    const close = () => {
      onOpenChange(false);
      then?.();
    };
    if (dirty) {
      setConfirm({
        title: "Discard unsaved changes?",
        description:
          "You have edits that haven't been saved. Closing now will discard them.",
        actionLabel: "Discard",
        onConfirm: close,
      });
      return;
    }
    close();
  }

  return (
    <NodeFocusSheet
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else requestClose();
      }}
    >
      <NodeFocusSheetContent
        className="gap-0 overflow-hidden rounded-t-2xl bg-background data-[side=bottom]:h-[92vh]"
      >
        <div className="shrink-0 border-b">
          <div className="mx-auto w-full max-w-7xl px-6 pb-5 pt-3">
            <Button
              variant="ghost"
              onClick={() => requestClose()}
              className="h-auto p-0 text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
            >
              <ArrowLeft className="size-4" /> Back to canvas
            </Button>

            <header className="mt-4 flex items-center justify-between gap-8">
              <div>
                <SheetTitle className="p-0 font-display text-3xl font-semibold tracking-tight">
                  <EditableField
                    value={title || ""}
                    onCommit={(t) => onPatch({ title: normalizeTitle(t) })}
                    placeholder="Reel script"
                    className="font-display text-3xl font-semibold tracking-tight"
                  />
                </SheetTitle>
              </div>

              {/* Three tiers, and exactly ONE filled button at any time:
                    · view      — Show original, a toggle rather than an action
                    · edit      — Re-extract / Replace script, both re-runnable
                    · forward   — Fan out (filled), with Save beside it as an outline
                  Save was the only filled button before, and it is disabled
                  whenever there is nothing to save — so the footer spent most of
                  its life with no live primary and three identical outlines.
                  Purple also sat on all four icons; the design system wants it
                  spent sparingly, so it now marks only the primary. */}
              {mode === "parsed" && (
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="ghost"
                    size="lg"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={() => setShowOriginal((v) => !v)}
                  >
                    {showOriginal ? (
                      <>
                        <EyeOff className="size-4" /> Hide original
                      </>
                    ) : (
                      <>
                        <Eye className="size-4" /> Show original
                      </>
                    )}
                  </Button>
                  {/* Re-extract and Replace script act on the original, so they live in the
                      Original script card's ⋯ menu (shown by this toggle), not up here. */}
                  <div className="mx-1 h-6 w-px bg-border" aria-hidden />
                  {/* Fan out is always the filled primary: it keeps its look while edits
                      are pending (it saves them first), and Save is the purple outline. */}
                  {shotCount > 0 && (
                    <Button variant="default" size="lg" onClick={handleFanOut}>
                      <Clapperboard className="size-4" />{" "}
                      Fan out {clipCount} clip
                      {clipCount === 1 ? "" : "s"}
                    </Button>
                  )}
                  <Button
                    variant="outline-primary"
                    size="lg"
                    onClick={handleSave}
                    disabled={!dirty}
                  >
                    Save
                  </Button>
                </div>
              )}

              {mode === "empty" && replacing && hasParsed && (
                <Button variant="ghost" size="lg" onClick={() => setReplacing(false)}>
                  Cancel
                </Button>
              )}
            </header>
            {/* D298 — the script's presenter, a full-width row under the header so it lays out
                in one horizontal strip. Opening the gallery closes this sheet first: the drawer
                cannot sit over a modal sheet. */}
            <div className="mt-4">
              <ScriptPresenterBlock
                scriptId={nodeId}
                onOpenGallery={() =>
                  requestClose(() => openDrawer({ tab: "avatars", connectToNodeId: nodeId }))
                }
              />
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-7xl px-6 py-8">
            {mode === "skeleton" && (
              // Re-extraction replaces a document already on screen, so hold its
              // shape. `shotCount` is the outgoing parse's, which makes the
              // placeholder the right height on a re-extract and a sane default
              // (0 → 4 rows) on a first parse.
              <ScriptDocumentSkeleton shots={shotCount || 4} reextracting={hasParsed} />
            )}

            {mode === "empty" && !editable && (
              <p className="py-24 text-center text-sm text-muted-foreground">No script yet.</p>
            )}

            {mode === "empty" && editable && (
              <ScriptEmptyState
                title={title}
                slices={slices}
                signalsSection={signalsPicker}
                onTitleChange={(t) => onPatch({ title: t })}
                onToggleSlice={toggleSlice}
                onUpload={(s) => {
                  onPatch({ source: s });
                  runParse(s);
                }}
              />
            )}

            {mode === "parsed" && (
              <>
                <div className="mb-6 rounded-xl border bg-muted/20 p-4">
                  {signalsPicker}
                </div>
                <AnimatePresence initial={false}>
                  {showOriginal && (
                    <motion.div
                      key="original"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ ease: [0.22, 1, 0.36, 1], duration: 0.32 }}
                      className="mb-6 rounded-xl border bg-card px-5 pb-4 pt-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-eyebrow">Original script</span>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            openOnHover
                            delay={100}
                            closeDelay={200}
                            render={
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Original script options"
                                className="text-muted-foreground hover:text-foreground"
                              />
                            }
                          >
                            <MoreHorizontal className="size-4" strokeWidth={1.5} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-44">
                            <DropdownMenuItem
                              onClick={reExtract}
                              className="gap-2 data-highlighted:bg-primary/8 data-highlighted:text-primary"
                            >
                              <RefreshCw className="size-4" strokeWidth={1.5} /> Re-extract
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => setReplacing(true)}
                              className="gap-2 data-highlighted:bg-primary/8 data-highlighted:text-primary"
                            >
                              <FileUp className="size-4" strokeWidth={1.5} /> Replace script
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      <pre className="mt-3 max-h-60 overflow-y-auto whitespace-pre-wrap pr-3 font-sans text-sm leading-relaxed text-foreground/80">
                        {source || "No original script."}
                      </pre>
                    </motion.div>
                  )}
                </AnimatePresence>
                <ScriptDocument
                  script={draft}
                  scriptNodeId={nodeId}
                  groupModes={groupModes}
                  sceneBeats={sceneBeats}
                  groupingVersion={groupingVersion}
                  readOnly={!editable}
                  onChange={(path: Path, value) =>
                    setDraft((dd) => setScriptValue(dd, path, value))
                  }
                  onAddItem={(path: Path, item) =>
                    setDraft((dd) => addItem(dd, path, item))
                  }
                  onRemoveItem={(path: Path, index) =>
                    setDraft((dd) => removeItem(dd, path, index))
                  }
                />
              </>
            )}
          </div>
        </div>
      </NodeFocusSheetContent>

      <AlertDialog
        open={!!confirm}
        onOpenChange={(next) => {
          if (!next) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setConfirm(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                confirm?.onConfirm();
                setConfirm(null);
              }}
            >
              {confirm?.actionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </NodeFocusSheet>
  );
}
