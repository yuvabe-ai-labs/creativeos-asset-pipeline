import Link from "next/link";
import { Grid2x2Plus } from "lucide-react";
import type { TemplateCategorySummary } from "@/lib/db/templates";
import { categoryLines } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { cn } from "@/lib/utils";
import { AddCategoryDialog } from "./add-category-dialog";

/** Every category as a card that opens its page, then a tile to add one. With none: what a
 *  category is, and the one thing to do. */
export function TemplatesList({ categories }: { categories: TemplateCategorySummary[] }) {
  if (categories.length === 0) {
    return (
      <section aria-label="Categories" className="flex flex-col items-center gap-2.5 rounded-2xl border-[1.5px] border-dashed bg-card px-6 py-[88px] text-center">
        <Grid2x2Plus className="size-9 text-muted-foreground" strokeWidth={1.5} aria-hidden />
        <h2 className="font-display text-xl font-semibold">No categories yet</h2>
        <p className="max-w-[420px] text-muted-foreground">A category is a kind of product, like Skin or Hair. Add one to start.</p>
        <div className="mt-2"><AddCategoryDialog /></div>
      </section>
    );
  }
  return (
    <section aria-label="Categories" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {categories.map((c) => (
        <Link
          key={c.id}
          href={`${TEMPLATES_PAGE}/${c.id}`}
          className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-card transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex items-center justify-between gap-2">
            <span className="font-display text-xl font-semibold">{c.name}</span>
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", c.active ? "bg-foreground text-background" : "border text-muted-foreground")}>{c.active ? "On" : "Off"}</span>
          </span>
          {categoryLines(c).map((line) => <span key={line} className="text-sm text-muted-foreground">{line}</span>)}
        </Link>
      ))}
      <AddCategoryDialog tile />
    </section>
  );
}
