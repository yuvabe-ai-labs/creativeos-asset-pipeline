"use client";

import type { ReactNode } from "react";
import { UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { castAnchor } from "@/lib/scripts/anchors";
import type { CastMember } from "@/lib/scripts/schema";
import { useScriptEdit } from "./script-edit-context";
import { ScriptText } from "./script-text";

export function ScriptCastList({
  cast,
  avatarFaces,
  renderExtra,
}: {
  cast: CastMember[];
  avatarFaces: Record<string, string | null>;
  renderExtra?: (member: CastMember) => ReactNode;
}) {
  const edit = useScriptEdit();
  return (
    <section aria-label="Cast" className="flex flex-col gap-3">
      <h2 className="text-eyebrow">Cast</h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {cast.map((c) => {
          const face = c.avatarId ? avatarFaces[c.avatarId] ?? null : null;
          const extra = renderExtra?.(c);
          return (
            <li key={c.id} id={castAnchor(c.id)} className="flex flex-wrap gap-3 rounded-xl border border-border bg-card p-3 has-[[data-part-commented]]:border-client/40">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                {face ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={face} alt={`${c.name}, avatar`} className="size-full object-cover object-top" />
                ) : (
                  <UserRound className="absolute inset-0 m-auto size-6 text-muted-foreground/50" strokeWidth={1.5} aria-hidden />
                )}
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium"><ScriptText path={`cast.${c.id}.name`} value={c.name} multiline={false} /></span>
                  {c.isLead && <Badge variant="outline">Lead</Badge>}
                </div>
                <p className="text-sm text-muted-foreground"><ScriptText path={`cast.${c.id}.description`} value={c.description} /></p>
                {(c.manner || edit) && (
                  <p className="text-sm text-muted-foreground">
                    <span className="text-foreground">On camera: </span>
                    <ScriptText path={`cast.${c.id}.manner`} value={c.manner ?? ""} placeholder="How they sit, move and speak…" />
                  </p>
                )}
                {(c.look || edit) && (
                  <p className="text-sm text-muted-foreground">
                    <span className="text-foreground">In a shot: </span>
                    <ScriptText path={`cast.${c.id}.look`} value={c.look ?? ""} placeholder="What tells them apart: hair, clothes, glasses…" />
                  </p>
                )}
                {(c.voice || edit) && (
                  <p className="text-sm text-muted-foreground">
                    <span className="text-foreground">Voice: </span>
                    <ScriptText path={`cast.${c.id}.voice`} value={c.voice ?? ""} placeholder="How they sound: age, accent, background…" />
                  </p>
                )}
                {edit?.castControl ? edit.castControl(c) : !c.avatarId && <span className="text-xs text-muted-foreground">No avatar yet</span>}
              </div>
              {extra ? <div className="basis-full">{extra}</div> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
