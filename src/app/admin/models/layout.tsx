import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth/require-super-admin";
import { adminModelsList } from "@/lib/admin/models-data";
import { CREDITS_HREF } from "@/lib/admin/models-list";
import { firstModelId, monthTotals } from "@/lib/admin/models-browse";
import { Button } from "@/components/ui/button";
import { adminPageClass } from "@/components/admin/admin-page";
import { ModelsBrowse } from "@/components/admin/models/models-browse";
import { ModelsLoadFailed } from "@/components/admin/models/models-load-failed";
import { Money } from "@/components/admin/models/money";

/**
 * Models ("Models – browse"): the kinds, the kind's models and the open model side by side. This
 * layout holds the first two, so they stay put while the page beside them changes model.
 */
export default async function AdminModelsLayout({ children }: { children: React.ReactNode }) {
  // A layout renders apart from its page, so it checks for itself (the caller is cached per request).
  await requireSuperAdmin();
  const list = await adminModelsList().catch((e: unknown) => {
    console.error("[admin] models list failed to load", e);
    return null;
  });
  const now = list?.now ?? new Date();
  const month = list ? monthTotals(list.rows) : null;
  const monthName = now.toLocaleString("en-US", { month: "long", timeZone: "UTC" });

  return (
    <main className={adminPageClass()}>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Models</h1>
          {list && month && (
            <p className="mt-1 text-sm text-muted-foreground">
              {list.rows.filter((r) => r.status === "live" && !r.broken).length} live for agencies to pick · {monthName} so far{" "}
              <span className="text-foreground tabular-nums">
                {month.runs.toLocaleString("en-US")} {month.runs === 1 ? "run" : "runs"}
              </span>
              , <Money usd={month.costUsd} className="text-foreground" /> provider cost
            </p>
          )}
        </div>
        {list && (
          <p className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {list.settingsLine}
            <Button variant="link" size="xs" className="h-auto px-0" nativeButton={false} render={<Link href={CREDITS_HREF} prefetch={false} />}>
              Credit settings
            </Button>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border bg-card shadow-card lg:h-[calc(100dvh-19.5rem)] lg:min-h-[36rem] lg:grid-cols-[200px_340px_minmax(0,1fr)]">
        {list ? <ModelsBrowse rows={list.rows} attention={list.attention} firstId={firstModelId(list.rows)} /> : <ModelsLoadFailed />}
        <section aria-label="Model details" className="min-w-0 p-5 md:p-7 lg:overflow-y-auto">
          {children}
        </section>
      </div>
    </main>
  );
}
