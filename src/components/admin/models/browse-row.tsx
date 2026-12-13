import Link from "next/link";
import { cn } from "@/lib/utils";
import { STATUS_TEXT } from "@/lib/admin/model-page";
import { modelHref, type ModelListRow } from "@/lib/admin/models-list";
import { Money } from "./money";

/** The right of a row: a typical run in credits, or why there is no such number. */
function RunText({ row }: { row: ModelListRow }) {
  if (row.broken) return <span className="text-xs text-destructive-text">Fails its check</span>;
  if (!row.price) return <span className="text-xs text-warning-text">No price yet</span>;
  if (!row.typical) return <span className="text-xs text-muted-foreground">Charged at cost</span>;
  return <span className="font-medium tabular-nums">{row.typical.credits.toLocaleString("en-US")} credits</span>;
}

/**
 * One model in the Models middle column: name and maker, a typical run in credits and this month's
 * runs. A dot marks a model under Needs a look, named for what it is. Selected while its page is open.
 */
export function BrowseRow({ row, selected, flag }: { row: ModelListRow; selected: boolean; flag: string | null }) {
  const status = row.status === "live" || row.broken ? null : (STATUS_TEXT[row.status] ?? row.status);
  return (
    <li>
      <Link
        href={modelHref(row.id)}
        prefetch={false}
        aria-current={selected ? "page" : undefined}
        title={row.typical ? `A typical run: ${row.typical.label}` : undefined}
        className={cn(
          "flex items-start gap-3 rounded-lg px-3 py-2.5 text-sm outline-none transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-ring",
          selected ? "bg-primary/8" : "hover:bg-muted/60",
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-semibold">
            <span className="truncate">{row.label}</span>
            {flag && <span role="img" aria-label={flag} title={flag} className="size-1.5 shrink-0 rounded-full bg-destructive" />}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {row.provider}
            {status && ` · ${status}`}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <RunText row={row} />
          <span className="text-xs tabular-nums text-muted-foreground">
            {row.month ? (
              <>
                {row.month.runs.toLocaleString("en-US")} {row.month.runs === 1 ? "run" : "runs"} · <Money usd={row.month.costUsd} />
              </>
            ) : (
              "No runs"
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
