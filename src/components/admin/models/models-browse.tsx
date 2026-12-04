"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { cn } from "@/lib/utils";
import { modelHref, type AttentionItem, type ModelListRow } from "@/lib/admin/models-list";
import { BROWSE_GROUPS, browseCounts, browseGroupOf, browseRows, groupPickers, inPicker, type BrowseGroup } from "@/lib/admin/models-browse";
import { BrowseRow } from "./browse-row";
import { KindOrderPopover } from "./kind-order-popover";
import { NeedsALookButton } from "./needs-a-look-button";

const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.closest("input, textarea, select, [role='textbox']") !== null);

/** The open model's id, from /admin/models/<id>; /admin/models itself shows the first model. */
function openId(pathname: string, firstId: string | null): string | null {
  const m = /^\/admin\/models\/([^/?#]+)/.exec(pathname);
  return m ? decodeURIComponent(m[1]) : firstId;
}

/** What a model's dot says: a problem first, else a scheduled price change. */
function flags(items: readonly AttentionItem[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const a of items) {
    if (!a.modelId) continue;
    if (a.tone === "bad" || a.tone === "warn") out.set(a.modelId, "Needs a look");
    else if (a.tone === "next" && !out.has(a.modelId)) out.set(a.modelId, "Price change coming");
  }
  return out;
}

/**
 * The kinds and the kind's models, the left two columns of Models. Picking a kind opens its first
 * model; the open model is the page beside these columns, so they stay put while it changes. The
 * search covers every model; "/" focuses it.
 */
export function ModelsBrowse({ rows, attention, firstId = null }: { rows: ModelListRow[]; attention: AttentionItem[]; firstId?: string | null }) {
  const router = useRouter();
  const selectedId = openId(usePathname() ?? "", firstId);
  const selected = rows.find((r) => r.id === selectedId) ?? null;
  // A kind picked with no model in it stays picked; otherwise the column follows the open model.
  const [picked, setPicked] = useState<{ group: BrowseGroup; forId: string | null } | null>(null);
  const group: BrowseGroup =
    picked && picked.forId === selectedId ? picked.group : selected ? browseGroupOf(selected) : (picked?.group ?? "Video");
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => browseCounts(rows), [rows]);
  const shown = useMemo(() => browseRows(rows, group, query), [rows, group, query]);
  const flagged = useMemo(() => flags(attention), [attention]);
  const pickers = useMemo(() => (group === "Retired" ? [] : groupPickers(rows, group)), [rows, group]);
  const searching = query.trim() !== "";

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      search.current?.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  function pick(g: BrowseGroup) {
    setQuery("");
    const first = browseRows(rows, g, "")[0] ?? null;
    setPicked({ group: g, forId: first ? first.id : selectedId });
    if (first && first.id !== selectedId) router.push(modelHref(first.id));
  }

  const caption = searching
    ? `${shown.length} ${shown.length === 1 ? "match" : "matches"}`
    : group === "Retired"
      ? `${shown.length} retired`
      : `${shown.filter(inPicker).length} live${pickers.length ? "" : " · picker order"}`;

  return (
    <>
      <nav aria-label="Kinds" className="flex gap-1 overflow-x-auto border-b p-2 lg:flex-col lg:overflow-visible lg:border-r lg:border-b-0 lg:p-2.5">
        {BROWSE_GROUPS.map((g) => (
          <Fragment key={g}>
            {g === "Retired" && <div aria-hidden className="mx-3 my-1.5 hidden h-px bg-border lg:block" />}
            <Button
              variant="ghost"
              aria-pressed={!searching && g === group}
              onClick={() => pick(g)}
              className={cn(
                "shrink-0 justify-between gap-4 px-3 font-normal lg:h-10 lg:w-full",
                !searching && g === group && "bg-primary/8 font-semibold text-foreground hover:bg-primary/10",
              )}
            >
              {g}
              <span className="text-xs tabular-nums text-muted-foreground">{counts[g]}</span>
            </Button>
          </Fragment>
        ))}
        <div className="hidden lg:mt-auto lg:block">
          <NeedsALookButton items={attention} />
        </div>
      </nav>

      <div className="flex min-h-0 flex-col border-b lg:border-r lg:border-b-0">
        <div className="border-b p-3">
          <InputGroup className="bg-card">
            <InputGroupAddon>
              <Search aria-hidden strokeWidth={1.5} />
            </InputGroupAddon>
            <InputGroupInput
              ref={search}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models or providers"
              aria-label="Search models or providers"
            />
          </InputGroup>
          <div className="mt-1.5 flex min-h-7 items-center justify-between gap-2 pl-1">
            <p className="text-xs text-muted-foreground" aria-live="polite">{caption}</p>
            {!searching && pickers.length > 0 && <KindOrderPopover group={group} pickers={pickers} />}
          </div>
        </div>
        {shown.length ? (
          <ul aria-label="Models" className="flex max-h-80 flex-col gap-0.5 overflow-y-auto p-1.5 lg:max-h-none lg:flex-1">
            {shown.map((r) => (
              <BrowseRow key={r.id} row={r} selected={r.id === selectedId} flag={flagged.get(r.id) ?? null} />
            ))}
          </ul>
        ) : (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {searching ? `No models match "${query.trim()}".` : "No models here yet."}
          </p>
        )}
        <div className="border-t p-1.5 lg:hidden">
          <NeedsALookButton items={attention} />
        </div>
      </div>
    </>
  );
}
