import { Link2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

/** Where the product's page link goes (board 1b). Switched off in this slice (spec §8). */
export function ProductLinkPlaceholder() {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-foreground/80">Product page link</span>
      <InputGroup data-disabled="true">
        <InputGroupAddon><Link2 strokeWidth={1.5} /></InputGroupAddon>
        <InputGroupInput disabled placeholder="A shop or brand page" aria-label="Product page link" />
        <InputGroupAddon align="inline-end"><Badge variant="outline">Coming soon</Badge></InputGroupAddon>
      </InputGroup>
      <p className="text-[0.8125rem] text-muted-foreground">Soon you&apos;ll be able to paste the product&apos;s page and bring its pictures in.</p>
    </div>
  );
}
