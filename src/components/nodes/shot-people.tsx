"use client";

import { useId } from "react";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCanvasStore, useCanvasStoreApi } from "@/components/canvas/canvas-store-provider";
import { useCanvasEditable } from "@/components/canvas/canvas-editable-context";
import { useShotPeople, type ShotPersonView } from "@/hooks/use-shot-people";
import { inShotWhyText, type ShotOnScreen } from "@/lib/avatars/in-shot";
import { lineOffWarning, readPeopleSwitches } from "@/lib/avatars/people";

// D686 — who is in this shot: one row per person the script brings, each with its own switch. The
// default comes from the script (inShotWhyText says why); a hand choice is stored per person and
// "Use the script's" clears it. Replaces the single presenter switch (D299, D438) on every screen.
export function ShotPeople({ promptNodeId }: { promptNodeId: string }) {
  const { people, shots } = useShotPeople(promptNodeId);
  const used = people.filter((p) => p.status === "used");
  if (used.length === 0) return null;
  return (
    <div className="mx-2.5 mt-3 flex flex-col gap-1 rounded-lg border border-border bg-card px-2.5 py-2">
      <p className="text-xs font-medium text-foreground">People</p>
      {used.map((p) => (
        <PersonRow key={p.avatarNodeId} promptNodeId={promptNodeId} person={p} shots={shots} />
      ))}
    </div>
  );
}

function PersonRow({ promptNodeId, person, shots }: { promptNodeId: string; person: ShotPersonView; shots: ShotOnScreen[] }) {
  const id = useId();
  const editable = useCanvasEditable();
  const updateNodeData = useCanvasStore((s) => s.updateNodeData);
  const storeApi = useCanvasStoreApi();
  const name = person.avatar.name || "Unnamed";
  const warning = lineOffWarning(person, shots);

  const write = (next: { inShot: boolean } | null) => {
    const data = storeApi.getState().nodes.find((n) => n.id === promptNodeId)?.data as Record<string, unknown> | undefined;
    const switches = { ...readPeopleSwitches(data ?? {}) };
    if (next) switches[person.avatarNodeId] = next;
    else delete switches[person.avatarNodeId];
    // The old single switch was the lead's choice: once the lead is set or reset here, it goes.
    updateNodeData(promptNodeId, { presenters: switches, ...(person.isLead ? { presenter: null } : {}) });
  };

  return (
    <div className="flex items-start gap-2.5 py-1">
      {person.avatar.front ? (
        // eslint-disable-next-line @next/next/no-img-element -- a storage URL, sized by CSS
        <img src={person.avatar.front.url} alt="" className="size-8 shrink-0 rounded-md object-cover object-top" />
      ) : (
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-muted">
          <UserRound className="size-4 text-muted-foreground/60" strokeWidth={1.5} />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block truncate text-xs font-medium text-foreground">{name}</label>
        <p className="text-[0.7rem] leading-snug text-muted-foreground">
          {person.chosen ? "Set by you" : inShotWhyText(person.why, person.castName ?? name)}
        </p>
        {person.chosen && editable ? (
          <Button variant="link" size="sm" className="h-auto p-0 text-[0.7rem]" onClick={() => write(null)}>
            Use the script&apos;s
          </Button>
        ) : null}
        {warning ? <p className="mt-0.5 text-[0.7rem] leading-snug text-foreground">{warning}</p> : null}
      </div>
      <Switch
        id={id}
        size="sm"
        checked={person.inShot}
        disabled={!editable}
        onCheckedChange={(checked) => write({ inShot: checked })}
        aria-label={`${name} in this shot`}
      />
    </div>
  );
}
