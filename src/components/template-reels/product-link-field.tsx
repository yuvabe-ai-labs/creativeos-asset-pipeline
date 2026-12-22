"use client";

import { Link2 } from "lucide-react";
import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import type { useProductPage } from "./use-product-page";

/** Where the product's page link goes (board 1b): paste it, press Get pictures, and watch the page
 *  being read. The lines stay under the field, so what came of the page is always said. */
export function ProductLinkField({ page }: { page: ReturnType<typeof useProductPage> }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-foreground/80">Product page link</span>
      <InputGroup>
        <InputGroupAddon><Link2 strokeWidth={1.5} /></InputGroupAddon>
        <InputGroupInput
          type="url"
          inputMode="url"
          value={page.link}
          placeholder="A shop or brand page"
          aria-label="Product page link"
          aria-invalid={page.problem ? true : undefined}
          onChange={(e) => page.setLink(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); page.get(); } }}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton variant="secondary" disabled={!page.canGet} onClick={page.get}>Get pictures</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {page.problem && <p role="alert" className="text-[0.8125rem] font-medium text-destructive-text">{page.problem}</p>}
      {page.lines.length > 0 && (
        <div className="flex flex-col gap-1.5 pt-1">
          <ThreadStatusLines lines={page.lines} live={page.live} />
          {page.live && <p className="text-[0.8125rem] text-muted-foreground">You can leave this page; the pictures will be here when you come back.</p>}
        </div>
      )}
    </div>
  );
}
