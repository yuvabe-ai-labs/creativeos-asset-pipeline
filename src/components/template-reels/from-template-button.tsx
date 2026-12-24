import Link from "next/link";
import { LayoutTemplate } from "lucide-react";
import { Button } from "@/components/ui/button";
import { templatePath } from "@/lib/products/constants";

/** Opens step 1 of a reel from a template: Add a product. */
export function FromTemplateButton({ clientSlug }: { clientSlug: string }) {
  return (
    <Button variant="outline" nativeButton={false} render={<Link href={templatePath(clientSlug)} />}>
      <LayoutTemplate strokeWidth={1.5} />
      From a template
    </Button>
  );
}
