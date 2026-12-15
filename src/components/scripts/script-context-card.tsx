"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ScriptDoc } from "@/lib/scripts/schema";
import type { ScriptStage } from "@/lib/scripts/constants";
import { headerLine, reelLabel, shotSummary } from "@/lib/scripts/utils";
import { ScriptStageBadge } from "./script-stage-badge";
import { useScriptEdit } from "./script-edit-context";
import { ScriptText } from "./script-text";
import { ScriptHeaderFields } from "./script-header-fields";
import { SCRIPT_CONTEXT_ANCHOR } from "@/lib/scripts/anchors";
import { liveScriptType, SCRIPT_TYPE_LABEL } from "@/lib/scripts/script-types";

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    // One column at a readable measure, about 68 characters a line (asked for in testing).
    <div className="flex min-w-0 max-w-[68ch] flex-col gap-1">
      <span className="text-eyebrow">{label}</span>
      <div className="text-sm leading-relaxed text-foreground">{children}</div>
    </div>
  );
}

/** `after` is room inside the card for a later spec's work on the context (spec 4: its comments).
 *  `side` is a second area beside the brief (D465: the Visualise board's cast, locations and
 *  products). `audience="client"` keeps only what the client signs off on: the title, the facts,
 *  the purpose and the disclaimers — not the team's setting notes or watch-outs (D465). */
export function ScriptContextCard({ doc, stage, after, side, audience = "team" }: {
  doc: ScriptDoc;
  stage: ScriptStage;
  after?: ReactNode;
  side?: ReactNode;
  audience?: "team" | "client";
}) {
  const { header } = doc;
  const forClient = audience === "client";
  // D634 — how the food is made is the team's production note, like the setting.
  const context = forClient ? { ...doc.context, settingAndCamera: "", watchOuts: [], howItsMade: "" } : doc.context;
  // Spec 2: in the Generate workspace every section shows, empty or not, so it can be filled.
  const editing = useScriptEdit() !== null;
  const [addingWatchOut, setAddingWatchOut] = useState(false);
  const facts = [headerLine(header), liveScriptType(doc.scriptType) ? SCRIPT_TYPE_LABEL[doc.scriptType!] : "", header.theme, [header.aspect, header.targetLength].filter(Boolean).join(", "), header.production]
    .filter(Boolean)
    .join(" · ");
  return (
    <section id={SCRIPT_CONTEXT_ANCHOR} aria-label="Context" className="flex scroll-mt-6 flex-col gap-5 rounded-2xl border border-border bg-card p-6 shadow-card has-[[data-part-commented]]:border-client/40">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-[3_1_26rem] flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium text-muted-foreground">{reelLabel(header.reelNumber)}</span>
              <h1 className="font-display text-2xl font-medium"><ScriptText path="header.title" value={header.title} multiline={false} /></h1>
              {editing ? <ScriptHeaderFields header={header} scriptType={doc.scriptType} /> : <span className="text-sm text-muted-foreground">{facts}</span>}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-muted-foreground">{shotSummary(doc)}</span>
              <ScriptStageBadge stage={stage} />
            </div>
          </div>
          <div className="flex flex-col gap-5">
            {(context.purpose || editing) && <Section label="Purpose"><ScriptText path="context.purpose" value={context.purpose} /></Section>}
            {(context.settingAndCamera || editing) && <Section label="Setting and camera"><ScriptText path="context.settingAndCamera" value={context.settingAndCamera} /></Section>}
            {(context.howItsMade || (editing && !forClient)) && <Section label="How it's made"><ScriptText path="context.howItsMade" value={context.howItsMade ?? ""} /></Section>}
          </div>
          {(context.disclaimers || context.watchOuts.length > 0 || editing) && (
            <div className="flex flex-col gap-5 border-t border-border pt-5">
              {(context.disclaimers || editing) && <Section label="Disclaimers"><ScriptText path="context.disclaimers" value={context.disclaimers} /></Section>}
              {(context.watchOuts.length > 0 || editing) && (
                <Section label="Watch-outs">
                  <ul className="flex list-disc flex-col gap-1 pl-4">
                    {context.watchOuts.map((w, i) => <li key={`${i}-${w}`}><ScriptText path={`context.watchOuts.${i}`} value={w} /></li>)}
                    {editing && (addingWatchOut ? (
                      <li><ScriptText path={`context.watchOuts.${context.watchOuts.length}`} value="" initiallyEditing onDone={() => setAddingWatchOut(false)} /></li>
                    ) : (
                      <li className="list-none">
                        <Button variant="outline" size="xs" className="-ml-4 border-dashed border-primary/40 text-primary hover:bg-primary/5" onClick={() => setAddingWatchOut(true)}>
                          <Plus strokeWidth={1.5} /> Add a watch-out
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}
            </div>
          )}
        </div>
        {side && (
          <div className="flex min-w-0 flex-[2_1_20rem] flex-col gap-4 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            {side}
          </div>
        )}
      </div>
      {after}
    </section>
  );
}
