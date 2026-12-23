import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ProposalCard } from "@/lib/scripts/copilot/schema";
import { shotChanges, type ShownField } from "@/lib/scripts/copilot/shot-changes";
import type { Shot } from "@/lib/scripts/schema";
import { cn } from "@/lib/utils";

const STATUS: Record<Exclude<ProposalCard["status"], "pending">, string> = {
  accepted: "Applied", rejected: "Not applied", stale: "Out of date, not applied",
};

const MARK = "rounded-sm bg-primary/10 text-foreground";

/** `was`: the shots before the change, on the After side, so what changed is marked (D687). */
function ShotLines({ shots, was }: { shots: Shot[]; was?: Shot[] }) {
  if (shots.length === 0) return <p className="text-muted-foreground">(none)</p>;
  return (
    <ul className="flex flex-col gap-2">
      {shots.map((s) => {
        const before = was?.find((b) => b.id === s.id);
        const { fields, others } = shotChanges(before, s);
        const mark = (f: ShownField) => fields.has(f) && MARK;
        return (
          <li key={s.id} className="flex flex-col items-start gap-0.5">
            <span className="text-eyebrow">
              <span className={cn(mark("beat"))}>{s.beat || "No beat"}</span> · <span className={cn(mark("lengthSeconds"))}>{s.lengthSeconds}s</span>
            </span>
            <span className={cn(mark("visual"))}>{s.visual}</span>
            {s.vo
              ? <span className={cn("text-muted-foreground", mark("vo"))}>VO: {s.vo}</span>
              : fields.has("vo") && <span className={MARK}>No VO</span>}
            {s.onScreenText
              ? <span className={cn("font-medium", mark("onScreenText"))}>{s.onScreenText}</span>
              : fields.has("onScreenText") && <span className={MARK}>No on-screen text</span>}
            {others.length > 0 && <span className="text-xs text-muted-foreground">Also changes {others.join(", ")}</span>}
          </li>
        );
      })}
    </ul>
  );
}

/** Spec 2 §9 — "A chat edit that touches several shots is shown as a before-and-after to accept or reject." */
export function CopilotProposalCard({ card, disabled, onResolve }: {
  card: ProposalCard;
  disabled: boolean;
  /** Absent after Generate: a pending card is shown as it was, with no choices. */
  onResolve?: (decision: "accept" | "reject") => void;
}) {
  return (
    <div className="flex w-full flex-col gap-3 rounded-xl border border-border bg-background p-3 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1"><span className="text-eyebrow">Before</span><ShotLines shots={card.before} /></div>
        <div className="flex flex-col gap-1"><span className="text-eyebrow">After</span><ShotLines shots={card.after} was={card.before} /></div>
      </div>
      {card.status === "pending" ? (onResolve && (
        <div className="flex gap-2">
          <Button size="sm" disabled={disabled} onClick={() => onResolve("accept")}>Accept</Button>
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => onResolve("reject")}>Reject</Button>
        </div>
      )) : (
        <Badge variant="outline" className="self-start">{STATUS[card.status]}</Badge>
      )}
    </div>
  );
}
