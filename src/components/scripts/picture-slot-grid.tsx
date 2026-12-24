import { ImagePlus, RotateCcw, Star, Trash2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export type PictureSlot = {
  url: string;
  name: string;
  onRemove?: () => void;
  onMakeMain?: () => void;
  /** Still uploading: how far it has got, shown over the picture. */
  percent?: number;
  /** It failed to upload: why, shown over the picture, with Try again when `onRetry` is given. */
  problem?: string;
  onRetry?: () => void;
};

/** D446 — the fixed slots: filled ones in order (the first is the main picture), then the add slot,
 *  then quiet empty ones. The script picker's Upload tab and the Add product page share it;
 *  `className` sets the grid's height and rows. `plain` is the Add product page's look: square
 *  tiles with no frame around them, each with a round remove button that is always there. */
export function PictureSlotGrid({ pictures, slots, over, onAdd, className, plain = false }: {
  pictures: PictureSlot[];
  slots: number;
  over: boolean;
  onAdd: () => void;
  className?: string;
  plain?: boolean;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-3 gap-2 transition-colors",
        plain ? "*:aspect-square" : "rounded-2xl border bg-muted/30 p-2",
        className,
        over && !plain && "border-primary bg-primary/5",
      )}
    >
      {Array.from({ length: slots }, (_, i) => {
        if (i < pictures.length) {
          const p = pictures[i];
          return (
            <div key={p.url} className={cn("group relative min-h-0 overflow-hidden border bg-background", plain ? "rounded-[10px] bg-muted" : "rounded-lg")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.name} className={cn("size-full object-cover", (p.percent !== undefined || p.problem) && "opacity-40")} />
              {i === 0 && p.percent === undefined && !p.problem && (
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-foreground/70 px-2 py-0.5 text-[0.7rem] font-medium text-background">
                  Main
                </span>
              )}
              {p.percent !== undefined && !p.problem && (
                <span className="absolute inset-0 flex items-center justify-center text-sm font-medium tabular-nums" aria-live="polite">
                  {p.percent}%
                </span>
              )}
              {p.problem && (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 p-1 text-center">
                  <span className="text-xs font-medium text-destructive-text">{p.problem}</span>
                  {p.onRetry && (
                    <Button variant="secondary" size="icon-xs" aria-label={`Try ${p.name} again`} onClick={p.onRetry}>
                      <RotateCcw className="size-3.5" strokeWidth={1.5} />
                    </Button>
                  )}
                </span>
              )}
              {/* Shown on hover (or keyboard focus), as on the product card: the star makes it
                  the main picture, the bin removes it. */}
              <span className={cn("absolute flex gap-1", plain ? "right-1 top-1" : "right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100")}>
                {i > 0 && p.onMakeMain && (
                  <Button
                    // Same look as the product card's star (secondary, its own hover).
                    variant="secondary"
                    size="icon-xs"
                    aria-label={`Make ${p.name} the main picture`}
                    onClick={p.onMakeMain}
                  >
                    <Star className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
                {p.onRemove && plain && (
                  <Button variant="outline" size="icon-xs" aria-label={`Remove ${p.name}`} onClick={p.onRemove} className="size-[22px] rounded-full bg-background text-muted-foreground">
                    <X className="size-3" strokeWidth={1.5} />
                  </Button>
                )}
                {p.onRemove && !plain && (
                  <Button
                    variant="outline"
                    size="icon-xs"
                    aria-label={`Remove ${p.name}`}
                    onClick={p.onRemove}
                    className="bg-background/90 hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive dark:hover:bg-destructive/20"
                  >
                    <Trash2 className="size-3.5" strokeWidth={1.5} />
                  </Button>
                )}
              </span>
            </div>
          );
        }
        if (i === pictures.length) {
          return (
            <Button
              key="add"
              variant="ghost"
              onClick={onAdd}
              className="h-full min-h-0 flex-col gap-1.5 whitespace-normal rounded-lg border border-dashed border-primary/40 px-2 text-center text-primary hover:bg-primary/5 hover:text-primary"
            >
              <ImagePlus className="size-5" strokeWidth={1.5} />
              <span className="text-sm font-medium">{pictures.length === 0 ? "Add pictures" : "Add a picture"}</span>
              {pictures.length === 0 && (
                <span className="text-xs font-normal text-muted-foreground">Drop or click to browse</span>
              )}
            </Button>
          );
        }
        return <div key={`empty-${i}`} aria-hidden className="rounded-lg border border-dashed border-border/70" />;
      })}
    </div>
  );
}
