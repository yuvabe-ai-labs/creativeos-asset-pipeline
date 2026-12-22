"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
// changes this prompt only, and the Multishot node keeps its own lines.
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
        <div key={row.lineId} className="flex flex-col gap-1">
          {disabled ? (
            <span className="text-eyebrow text-muted-foreground">
              {row.narrator ? "Voiceover" : row.speaker}
            </span>
          ) : (
            <PickerSelect
              label="Who says it"
              value={row.speakerValue}
              options={row.speakers}
              disabled={disabled}
              onChange={(v) => onChange({ kind: "speaker", lineId: row.lineId, speaker: v })}
            />
          )}
          <EditableField
            value={row.text}
            onCommit={(text) => onChange({ kind: "words", lineId: row.lineId, text })}
            readOnly={disabled}
            multiline
            ariaLabel="The words of the line"
            renderDisplay={(v) => <>“{v}”</>}
            className="whitespace-pre-wrap text-sm leading-relaxed text-primary/80"
            editClassName="min-h-14 rounded-md border-0 bg-primary/5 px-1.5 py-1 text-sm shadow-none focus-visible:border-0 focus-visible:ring-0"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            {!row.narrator && (
              <PickerSelect
                label="On camera or off-screen"
                value={row.onScreen ? HEARD_ON : HEARD_OFF}
                options={[
                  ...(row.canBeOnCamera || row.onScreen ? [{ value: HEARD_ON, label: "On camera" }] : []),
                  { value: HEARD_OFF, label: "Heard off-screen" },
                ]}
                disabled={disabled}
                onChange={(v) => onChange({ kind: "choice", lineId: row.lineId, onScreen: v === HEARD_ON })}
              />
            )}
            {row.onScreen && (
              <PickerSelect
                label="Said to"
                value={row.to}
                options={row.targets.map((t) => ({ value: t.value, label: `To ${t.value === "camera" || t.value === "nobody" ? t.label.toLowerCase() : t.label}` }))}
                disabled={disabled}
                onChange={(v) => onChange({ kind: "choice", lineId: row.lineId, to: v })}
              />
            )}
            {row.shots.length > 1 && (
              <PickerSelect
                label="Shot"
                value={row.cutId}
                options={row.shots.map((s) => ({ value: s.cutId, label: s.label }))}
                disabled={disabled}
                onChange={(v) => onChange({ kind: "move", lineId: row.lineId, cutId: v })}
              />
            )}
            <EditableField
              value={row.delivery}
              onCommit={(delivery) => onChange({ kind: "choice", lineId: row.lineId, delivery: delivery.trim() })}
              readOnly={disabled}
              singleLine
              placeholder="How it is said"
              ariaLabel="How the line is said"
              className="text-xs text-muted-foreground"
              editClassName="h-7 rounded-md border-0 bg-primary/5 px-1.5 py-0.5 text-xs shadow-none focus-visible:border-0 focus-visible:ring-0"
            />
          </div>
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

function PickerSelect({ label, value, options, disabled, onChange }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const current = options.find((o) => o.value === value)?.label ?? value;
  return (
    <Select value={value} disabled={disabled} onValueChange={(v) => { if (v && v !== value) onChange(v); }}>
      <SelectTrigger size="sm" aria-label={label} className="nodrag h-7 w-fit gap-1.5 border-dashed px-2 text-xs">
        <SelectValue>{current}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
