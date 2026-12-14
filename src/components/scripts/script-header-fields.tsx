"use client";

import type { ScriptHeader } from "@/lib/scripts/schema";
import { founderLedEnabled, liveScriptType, type ScriptType } from "@/lib/scripts/script-types";
import { HEADER_LABEL } from "@/lib/scripts/copilot/fields";
import { ScriptText } from "./script-text";
import { ScriptTypeField } from "./script-type-field";

const FIELDS = ["format", "region", "postDate", "theme", "aspect", "targetLength", "production"] as const;

/** In the Generate workspace the header line opens into its fields so each can be typed (spec 2 §7). */
export function ScriptHeaderFields({ header, scriptType }: { header: ScriptHeader; scriptType: ScriptType | null }) {
  return (
    <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
      <div className="flex gap-2">
        <dt className="w-28 shrink-0 text-muted-foreground">Reel number</dt>
        <dd><ScriptText path="header.reelNumber" value={header.reelNumber === null ? "" : String(header.reelNumber)} multiline={false} /></dd>
      </div>
      {/* D643 — hidden while founder-led, the only type, is switched off. */}
      {founderLedEnabled() && (
        <div className="flex items-center gap-2">
          <dt className="w-28 shrink-0 text-muted-foreground">Script type</dt>
          <dd><ScriptTypeField value={liveScriptType(scriptType)} /></dd>
        </div>
      )}
      {FIELDS.map((f) => (
        <div key={f} className="flex gap-2">
          <dt className="w-28 shrink-0 text-muted-foreground">{HEADER_LABEL[f]}</dt>
          <dd className="min-w-0"><ScriptText path={`header.${f}`} value={header[f]} multiline={false} /></dd>
        </div>
      ))}
    </dl>
  );
}
