"use client";

import { useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CameraSelect } from "./camera-select";

/**
 * D656 — "Camera movement" inside a shot's `@` menu: the same nine-move grid as the Motion
 * Prompt node and the old shot pill (`CameraSelect`), so a move looks and reads the same everywhere.
 * A pick puts the move's chip where `@` was typed; the move itself is still saved on the shot's
 * `camera` field and placed in the prompt per model by `withCamera`, exactly as before.
 */
export function MentionCameraPanel({
  current,
  replacing,
  onPick,
  onRemove,
  onBack,
  onClose,
}: {
  /** The shot's move now, or "" for none. Highlighted in the grid. */
  current: string;
  /** True when opened from the chip: "Change", a Remove button, and no way back to the list. */
  replacing: boolean;
  onPick: (camera: string) => void;
  onRemove: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  // Focus the chosen tile (or the first) so the grid works from the keyboard: Tab between tiles,
  // Enter to pick, Escape to close. preventScroll keeps a short menu where it opened.
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tile =
      ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]') ??
      ref.current?.querySelector<HTMLElement>("[aria-pressed]");
    tile?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={ref}
      className="flex w-80 max-w-full flex-col gap-2 p-3"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="flex items-center gap-1">
        {!replacing && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onBack}
            aria-label="Back to the list"
            className="size-7"
          >
            <ChevronLeft className="size-4" strokeWidth={1.5} />
          </Button>
        )}
        <span className="flex-1 text-sm font-medium">Camera movement</span>
        {replacing && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onRemove}
            className="h-7 text-xs text-muted-foreground"
          >
            Remove
          </Button>
        )}
      </div>
      <CameraSelect
        value={current || "auto"}
        onChange={onPick}
        showCaption={false}
        showLabel={false}
        showTooltips={false}
      />
    </div>
  );
}
