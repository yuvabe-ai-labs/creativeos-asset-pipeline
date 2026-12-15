"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SCRIPT_TYPES, SCRIPT_TYPE_LABEL, type ScriptType } from "@/lib/scripts/script-types";
import { useScriptEdit } from "./script-edit-context";

const NONE = "none";

/** D623 — the script's type, picked from the known types. It decides how the copilot writes the
 *  shots and what the multishot writer is told. Read-only without a ScriptEditProvider. */
export function ScriptTypeField({ value }: { value: ScriptType | null }) {
  const edit = useScriptEdit();
  const label = value ? SCRIPT_TYPE_LABEL[value] : "None";
  if (!edit) return <>{label}</>;
  return (
    <Select
      value={value ?? NONE}
      onValueChange={(v) => {
        const next = v === NONE || v === null ? "" : SCRIPT_TYPE_LABEL[v as ScriptType];
        if (next !== (value ? SCRIPT_TYPE_LABEL[value] : "")) edit.commit("scriptType", next);
      }}
    >
      <SelectTrigger size="sm" className="h-7 w-40" aria-label="Script type">
        <SelectValue>{label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>None</SelectItem>
        {SCRIPT_TYPES.map((t) => (
          <SelectItem key={t} value={t}>{SCRIPT_TYPE_LABEL[t]}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
