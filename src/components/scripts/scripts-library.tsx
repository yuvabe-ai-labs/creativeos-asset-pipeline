"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { CreditsUsed } from "@/components/shared/credits-used";
import { cn } from "@/lib/utils";
import type { Script } from "@/lib/scripts/schema";
import type { UnwrittenScript } from "@/lib/scripts/copilot/schema";
import { SCRIPT_STAGES, SCRIPT_STAGE_LABEL, type ScriptDeleteBlock, type ScriptStage } from "@/lib/scripts/constants";
import { ScriptCard } from "./script-card";
import { ScriptUnwrittenCard } from "./script-unwritten-card";
import { NewScriptButton } from "./new-script-button";
import { FromTemplateButton } from "@/components/template-reels/from-template-button";
import { BrandReels } from "@/components/template-reels/reels-list/brand-reels";
import { CountTabTrigger } from "@/components/shared/count-tab-trigger";
import { Tabs, TabsContent, TabsList } from "@/components/ui/tabs";
import type { ReelRow } from "@/lib/reels/schema";

type Filter = "all" | ScriptStage;
export type LibraryTab = "scripts" | "reels";

/** Keeps the tab in the address (`?tab=reels`) without a navigation, so a reload or a shared link opens it. */
function rememberTab(tab: LibraryTab) {
  const url = new URL(window.location.href);
  if (tab === "reels") url.searchParams.set("tab", "reels");
  else url.searchParams.delete("tab");
  window.history.replaceState(null, "", url);
}

// Spec 1 §3, with spec 2's New script and the scripts the copilot has not written yet, and spec 4's
// client-feedback count on each card.
export function ScriptsLibrary({ clientId, clientName, clientSlug, scripts, unwritten, feedback, deleteBlocks, scriptingCredits = 0, locked = false, templates = false, reels = [], initialTab = "scripts" }: {
  /** D653 — credits spent on scripting across all this client's scripts (the brand total). */
  scriptingCredits?: number;
  /** The brand's reels from a template, for the Reels tab (shown only when `templates`). */
  reels?: ReelRow[];
  initialTab?: LibraryTab;
  /** Copilot journey spec §5.3 — new scripts wait for market research approval; a paste does not. */
  locked?: boolean;
  /** Whether a template category is switched on: From a template shows only then. It does not wait
   *  for market research, as new scripts do (D681). */
  templates?: boolean;
  clientId: string;
  clientName: string;
  clientSlug: string;
  scripts: Script[];
  unwritten: UnwrittenScript[];
  feedback?: Record<string, number>;
  /** D384 — why a script can't be deleted, by script id; absent when nothing blocks it. */
  deleteBlocks?: Record<string, ScriptDeleteBlock>;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [tab, setTab] = useState<LibraryTab>(templates ? initialTab : "scripts");
  const shown = filter === "all" ? scripts : scripts.filter((s) => s.stage === filter);
  // A script with no draft yet is at Generate.
  const shownUnwritten = filter === "all" || filter === "generate" ? unwritten : [];
  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: scripts.length + unwritten.length },
    ...SCRIPT_STAGES.map((stage) => ({
      id: stage,
      label: SCRIPT_STAGE_LABEL[stage],
      count: scripts.filter((s) => s.stage === stage).length + (stage === "generate" ? unwritten.length : 0),
    })),
  ];
  const newScript = (
    <div className="flex flex-wrap gap-2">
      {templates && <FromTemplateButton clientSlug={clientSlug} />}
      <NewScriptButton clientId={clientId} clientSlug={clientSlug} label={locked ? "Paste a script" : undefined} />
    </div>
  );

  return (
    <section className="animate-rise mt-4 flex flex-col gap-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-eyebrow">{clientName}</span>
          <h1 className="font-display text-3xl font-medium">Scripts</h1>
          <p className="max-w-xl text-muted-foreground">Every reel script for this client, from first draft to client sign-off.</p>
          {locked && (
            <p className="max-w-xl text-sm text-muted-foreground">
              New scripts open once market research is approved. You can still paste a script you already have.
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <CreditsUsed credits={scriptingCredits} label="Scripting Consumption" />
          {newScript}
        </div>
      </header>

      {templates && (
        <Tabs value={tab} onValueChange={(v) => { setTab(v as LibraryTab); rememberTab(v as LibraryTab); }}>
          <TabsList variant="line" className="h-auto w-full justify-start gap-6 border-b p-0">
            <CountTabTrigger value="scripts" label="Scripts" count={scripts.length + unwritten.length} />
            <CountTabTrigger value="reels" label="Reels" count={reels.length} />
          </TabsList>
          <TabsContent value="reels" className="pt-6">
            <BrandReels clientId={clientId} clientSlug={clientSlug} initial={reels} />
          </TabsContent>
        </Tabs>
      )}

      {tab === "reels" ? null : scripts.length === 0 && unwritten.length === 0 ? (
        <EmptyState
          title="No scripts yet"
          body="Scripts are written with the copilot, then visualised and sent to the client for sign-off."
          action={newScript}
        />
      ) : (
        <>
          <div role="group" aria-label="Filter by stage" className="flex flex-wrap gap-2">
            {filters.map((f) => (
              <Button
                key={f.id}
                variant="outline"
                size="sm"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={cn("rounded-full", filter === f.id && "border-foreground bg-foreground text-background hover:bg-foreground/90 hover:text-background")}
              >
                {f.label}
                <span className={cn("tabular-nums", filter === f.id ? "text-background/70" : "text-muted-foreground")}>{f.count}</span>
              </Button>
            ))}
          </div>
          {shown.length === 0 && shownUnwritten.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scripts at this stage.</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
              {shownUnwritten.map((u) => (
                <ScriptUnwrittenCard key={u.id} clientId={clientId} script={u} href={`/clients/${clientSlug}/scripts/${u.id}`} />
              ))}
              {shown.map((s) => (
                <ScriptCard
                  key={s.id}
                  clientId={clientId}
                  script={s}
                  href={`/clients/${clientSlug}/scripts/${s.id}`}
                  feedbackCount={feedback?.[s.id] ?? 0}
                  deleteBlock={deleteBlocks?.[s.id] ?? null}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
