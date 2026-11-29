import { Clapperboard, Coins, FileText, ImageIcon, Mic } from "lucide-react";
import { formatRelativeTime } from "@/lib/format/relative-time";
import type { ActivityItem } from "@/lib/admin/agency-overview";

const RUN_ICON: Record<string, typeof ImageIcon> = { image: ImageIcon, video: Clapperboard, edit: Clapperboard, lipsync: Clapperboard, voice: Mic, dub: Mic, transcribe: Mic, prompt: FileText };

// Recent activity on the agency's Overview: AI runs and billing changes in one list, newest first.
export function ActivityList({ items }: { items: ActivityItem[] }) {
  if (items.length === 0) return <p className="py-6 text-sm text-muted-foreground">Nothing has happened in this agency yet.</p>;
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((item) => {
        const Icon = item.kind === "billing" ? Coins : RUN_ICON[item.runType ?? ""] ?? ImageIcon;
        return (
          <li key={item.id} className="flex items-start gap-3 py-3">
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border bg-muted text-muted-foreground">
              <Icon className="size-4" strokeWidth={1.5} />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm">{item.title}</span>
              {item.detail && <span className="text-xs text-muted-foreground">{item.detail}</span>}
            </div>
            <span className="shrink-0 text-xs text-muted-foreground">{formatRelativeTime(item.at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
