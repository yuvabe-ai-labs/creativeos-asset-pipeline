import type { Settings } from "@/lib/admin/credits-page";
import { WorkedExample } from "./worked-example";

/** "How credits are worked out": the sum worked at the live settings. The estimate and the charge use it alike. */
export function HowCreditsWorkedOut({ settings }: { settings: Settings }) {
  return (
    <section aria-labelledby="how-title" className="flex flex-col gap-3 rounded-xl border bg-card px-4 py-4 text-[0.8125rem] shadow-card md:px-5">
      <h2 id="how-title" className="text-sm font-semibold">How credits are worked out</h2>
      <WorkedExample settings={settings} />
      <p className="text-xs text-muted-foreground">A run keeps the settings live when it started.</p>
    </section>
  );
}
