import Link from "next/link";
import type { TemplateCategorySummary } from "@/lib/db/templates";
import { categorySummary } from "@/lib/admin/templates-page";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { AgenciesState } from "@/components/admin/agencies/agencies-state";
import { Badge } from "@/components/ui/badge";
import { AddCategoryDialog } from "./add-category-dialog";

/** Every category as a card that opens its page. With none: what a category is, and the one thing to do. */
export function TemplatesList({ categories }: { categories: TemplateCategorySummary[] }) {
  if (categories.length === 0) {
    return (
      <div className="rounded-xl border bg-card shadow-card">
        <AgenciesState title="No categories yet" actions={<AddCategoryDialog />}>
          A category is a kind of product, like Skin or Hair. Add one to start.
        </AgenciesState>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {categories.map((c) => (
        <Link
          key={c.id}
          href={`${TEMPLATES_PAGE}/${c.id}`}
          className="flex flex-col gap-1.5 rounded-xl border bg-card p-5 shadow-card transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex items-center gap-2">
            <span className="font-display text-base font-semibold">{c.name}</span>
            <Badge variant={c.active ? "default" : "outline"}>{c.active ? "On" : "Off"}</Badge>
          </span>
          <span className="text-sm text-muted-foreground">{categorySummary(c)}</span>
        </Link>
      ))}
      <AddCategoryDialog />
    </div>
  );
}
