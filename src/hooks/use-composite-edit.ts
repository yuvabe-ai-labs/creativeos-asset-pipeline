"use client";

import { useRef, useState } from "react";
import type { AnnotationHandle } from "@/components/nodes/image-gen-annotation-canvas";
import type { EditIntent } from "@/lib/image-gen/edit-prompt";
import { editModeForModel } from "@/lib/image-gen/edit-mode";
import type { ClientModelSpec } from "@/lib/image-gen/types";
import { compositeEditPreview } from "@/lib/composite/edit-preview";
import type { CompositeUpstreamItem } from "@/lib/composite/upstream-items";
import { MAKE_REAL_INSTRUCTION, type DrawnFromItem } from "@/lib/scripts/make-real";
import type { useCompositeVersions } from "./use-composite-versions";

type Generate = ReturnType<typeof useCompositeVersions>["generate"];

/** D312 — Edit on a composite: the form (instruction, chip intent, ticked references, any
 *  hand-edited brief), the paint canvas for models that take a mask (GPT Image, as in Image Gen),
 *  and the request. The form lives here, not in the section, because the one action button stays
 *  where Generate sits — below Output settings — in both modes. Strokes clear only on success. */
export function useCompositeEdit(args: {
  model: ClientModelSpec;
  values: Record<string, unknown>;
  activeVersionId: string | null;
  items: CompositeUpstreamItem[];
  hasAvatar: boolean;
  generate: Generate;
  /** D626 — on a storyboard sketch: the pictures it was drawn from, which Make real uses. */
  drawnFrom?: DrawnFromItem[];
  /** D626 — once a Make real run is accepted (the focus view leaves Edit; the picture lands later). */
  onMadeReal?: () => void;
}) {
  const drawnFrom = args.drawnFrom ?? [];
  const annotationRef = useRef<AnnotationHandle>(null);
  const [hasMaskRegion, setHasMaskRegion] = useState(false);
  const [instruction, setInstructionState] = useState("");
  const [intent, setIntent] = useState<EditIntent>("freeform");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  // D626 — Make real starts with every picture the sketch was drawn from ticked.
  const [drawnIds, setDrawnIds] = useState<string[]>([]);
  // null = follow the template; a string = the operator's hand-edited brief.
  const [promptOverride, setPromptOverride] = useState<string | null>(null);
  const paintMode = editModeForModel(args.model.supportsMask) === "paint";
  const masked = paintMode && hasMaskRegion;

  const real = intent === "real";
  const drawnAsItems: CompositeUpstreamItem[] = drawnFrom.map((d) => ({ id: d.id, type: d.kind, label: d.label, fileUrl: d.url, fileKind: "image" }));
  const preview = compositeEditPreview({
    items: real ? [...drawnAsItems, ...args.items] : args.items,
    selectedIds: real ? [...drawnIds, ...selectedIds] : selectedIds,
    instruction,
    intent,
    hasAvatar: args.hasAvatar,
    masked,
  });
  const finalPrompt = promptOverride ?? preview;

  function setInstruction(v: string) {
    setInstructionState(v);
    setPromptOverride(null);
  }
  function pickChip(next: EditIntent, starter: string) {
    setIntent(next);
    setInstruction(next === "real" ? MAKE_REAL_INSTRUCTION : starter);
    if (next === "real") setDrawnIds(drawnFrom.map((d) => d.id));
  }
  function toggleRef(id: string) {
    const flip = (cur: string[]) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
    if (drawnFrom.some((d) => d.id === id)) setDrawnIds(flip);
    else setSelectedIds(flip);
    setPromptOverride(null);
  }

  async function runEdit() {
    if (!args.activeVersionId) return;
    const mask = paintMode && annotationRef.current?.hasMarks() ? await annotationRef.current.toMaskBase64() : null;
    const ok = await args.generate({
      instruction,
      modelId: args.model.id,
      params: args.values,
      edit: {
        baseVersionId: args.activeVersionId,
        intent,
        extraIds: selectedIds,
        // Every recorded picture of each ticked person, product or place (an avatar's four views).
        ...(real ? { drawnFrom: drawnFrom.filter((d) => drawnIds.includes(d.id)).flatMap((d) => d.urls) } : {}),
        ...(promptOverride !== null ? { prompt: promptOverride } : {}),
        ...(mask ? { maskBase64: mask.base64, maskMime: mask.mime } : {}),
      },
    });
    if (ok) {
      annotationRef.current?.clear();
      setHasMaskRegion(false);
      if (real) {
        setIntent("freeform");
        setInstructionState("");
        setDrawnIds([]);
        args.onMadeReal?.();
      }
    }
  }

  return {
    annotationRef,
    setHasMaskRegion,
    paintMode,
    instruction,
    setInstruction,
    intent,
    pickChip,
    // The ticked references, Make real's drawn-from pictures among them while it is picked.
    selectedIds: real ? [...drawnIds, ...selectedIds] : selectedIds,
    toggleRef,
    real,
    finalPrompt,
    setPromptOverride,
    canRun: finalPrompt.trim().length > 0 && (!real || drawnIds.length > 0),
    runEdit,
  };
}
