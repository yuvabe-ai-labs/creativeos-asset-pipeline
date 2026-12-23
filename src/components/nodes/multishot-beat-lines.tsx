"use client";

import { ArrowRight } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { EditableField } from "./editable-field";
import type { BeatLineRow } from "@/lib/dialogue/edit";

export type { BeatLineRow };

export type BeatLineChange =
  | { kind: "choice"; lineId: string; to?: string; onScreen?: boolean; delivery?: string }
  | { kind: "move"; lineId: string; cutId: string }
  | { kind: "words"; lineId: string; text: string }
  | { kind: "speaker"; lineId: string; speaker: string };

const HEARD_ON = "on";
const HEARD_OFF = "off";

// D686 §8 — a shot's lines in the plan, each with pickers: who it is said to, on camera or heard
// off-screen, how, and which shot. Changing one rewrites the plan in code; the prompt is built again
// from it, with no model call. D689 — the words and who says them can be changed here too; that
// changes this prompt only, and the Multishot node keeps its own lines. D693 — the pickers read as
// one sentence above the words ("ROHAN → to Kuber · on camera · playful tease"), each part still a
// picker, so a line takes two rows instead of three.
export function MultishotBeatLines({
  rows,
  disabled = false,
  onChange,
}: {
  rows: BeatLineRow[];
  disabled?: boolean;
  onChange: (change: BeatLineChange) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-2.5 border-l-2 border-primary/30 pl-2.5">
      {rows.map((row) => (
        <div key={row.lineId} className="flex flex-col gap-0.5">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground">
            <InlinePicker
              label="Who says it"
              value={row.speakerValue}
              options={row.speakers}
              shown={row.narrator ? "Voiceover" : row.speaker}
              disabled={disabled}
              className="text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-foreground"
              onChange={(v) => onChange({ kind: "speaker", lineId: row.lineId, speaker: v })}
            />
            {row.onScreen && (
              <>
                <ArrowRight className="size-3 shrink-0 text-muted-foreground/70" strokeWidth={1.5} aria-hidden />
                <InlinePicker
                  label="Said to"
                  value={row.to}
                  options={row.targets.map((t) => ({ value: t.value, label: `To ${t.value === "camera" || t.value === "nobody" ? t.label.toLowerCase() : t.label}` }))}
                  disabled={disabled}
                  onChange={(v) => onChange({ kind: "choice", lineId: row.lineId, to: v })}
                />
              </>
            )}
            {!row.narrator && (
              <>
                <Dot />
                <InlinePicker
                  label="On camera or off-screen"
                  value={row.onScreen ? HEARD_ON : HEARD_OFF}
                  options={[
                    ...(row.canBeOnCamera || row.onScreen ? [{ value: HEARD_ON, label: "On camera" }] : []),
                    { value: HEARD_OFF, label: "Heard off-screen" },
                  ]}
                  disabled={disabled}
                  onChange={(v) => onChange({ kind: "choice", lineId: row.lineId, onScreen: v === HEARD_ON })}
                />
              </>
            )}
            {row.shots.length > 1 && (
              <>
                <Dot />
                <InlinePicker
                  label="Shot"
                  value={row.cutId}
                  options={row.shots.map((s) => ({ value: s.cutId, label: s.label }))}
                  disabled={disabled}
                  onChange={(v) => onChange({ kind: "move", lineId: row.lineId, cutId: v })}
                />
              </>
            )}
            {(!disabled || row.delivery) && (
              <>
                <Dot />
                <EditableField
                  value={row.delivery}
                  onCommit={(delivery) => onChange({ kind: "choice", lineId: row.lineId, delivery: delivery.trim() })}
                  readOnly={disabled}
                  singleLine
                  placeholder="how it is said"
                  ariaLabel="How the line is said"
                  className="inline-block w-auto max-w-60 px-0.5 py-0 text-xs text-muted-foreground"
                  editClassName="h-6 w-56 rounded-md border-0 bg-primary/5 px-1.5 py-0.5 text-xs shadow-none focus-visible:border-0 focus-visible:ring-0"
                />
              </>
            )}
          </div>
          <EditableField
            value={row.text}
            onCommit={(text) => onChange({ kind: "words", lineId: row.lineId, text })}
            readOnly={disabled}
            multiline
            ariaLabel="The words of the line"
            renderDisplay={(v) => <>“{v}”</>}
            className={cn("whitespace-pre-wrap text-sm leading-relaxed text-primary/80", !row.onScreen && "italic")}
            editClassName="min-h-14 rounded-md border-0 bg-primary/5 px-1.5 py-1 text-sm shadow-none focus-visible:border-0 focus-visible:ring-0"
          />
          {row.runsOn && (
            <p className="text-[0.65rem] text-muted-foreground">Runs on into the next shot.</p>
          )}
        </div>
      ))}
      <p className="text-[0.65rem] text-muted-foreground">
        Changes here are for this prompt only. The Multishot node keeps its own lines.
      </p>
    </div>
  );
}

function Dot() {
  return <span aria-hidden className="text-muted-foreground/50">·</span>;
}

/** First letter down, so a picker's label reads inside a sentence: "To Kuber" → "to Kuber". */
function inSentence(label: string): string {
  return label.charAt(0).toLowerCase() + label.slice(1);
}

// A picker that reads as a word of the sentence: no border or chevron, the editable-text dotted
// underline on hover. The same Select and options as before; only the trigger looks different.
function InlinePicker({ label, value, options, shown, disabled, className, onChange }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  /** What the trigger says, when not the chosen option's label. */
  shown?: string;
  disabled: boolean;
  className?: string;
  onChange: (value: string) => void;
}) {
  const text = shown ?? inSentence(options.find((o) => o.value === value)?.label ?? value);
  if (disabled) return <span className={className}>{text}</span>;
  return (
    <Select value={value} onValueChange={(v) => { if (v && v !== value) onChange(v); }}>
      <SelectTrigger
        size="sm"
        hideIcon
        aria-label={label}
        className={cn(
          "nodrag h-auto rounded-sm border-0 px-0.5 py-0 text-xs underline decoration-transparent decoration-dotted decoration-2 underline-offset-4",
          "cursor-pointer transition-[text-decoration-color,background-color] duration-200 hover:bg-primary/5 hover:decoration-primary/50 dark:bg-transparent",
          className,
        )}
      >
        <SelectValue>{text}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
