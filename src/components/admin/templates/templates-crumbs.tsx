import Link from "next/link";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";

/** Where a Templates page sits: Templates / Skin / Night routine. The last item is the page itself. */
export function TemplatesCrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      <Link href={TEMPLATES_PAGE} className="hover:text-foreground">Templates</Link>
      {items.map((item) => (
        <span key={item.label} className="flex items-center gap-2">
          <span aria-hidden>/</span>
          {item.href ? <Link href={item.href} className="hover:text-foreground">{item.label}</Link> : <span className="font-medium text-foreground">{item.label}</span>}
        </span>
      ))}
    </nav>
  );
}
