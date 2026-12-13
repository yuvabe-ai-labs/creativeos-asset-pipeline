"use client";

import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BillingMode } from "@/lib/billing/grants";
import { CreditLimitField } from "@/components/admin/credit-limit-field";
import { BILLING_MODE_LABEL } from "./billing-labels";
import { FreeCreditsField } from "./free-credits-field";

// Add an agency's Billing, sent as `billingMode`: one bordered box. Its "Managed by Yuvabe" box is
// ticked by default (as every agency is today) and keeps the monthly credit limit below the line;
// unticked, the agency pays for a plan and can start with free credits instead. No explanations
// under the fields: the labels and placeholders say it.
export function BillingModeField() {
  const [mode, setMode] = useState<BillingMode>("managed");
  return (
    <div className="flex flex-col gap-1.5">
      <Label>Billing</Label>
      <div className="divide-y divide-border rounded-lg border border-border">
        <div className="px-3.5 py-3">
          <Label className="cursor-pointer font-normal">
            <Checkbox checked={mode === "managed"} onCheckedChange={(managed) => setMode(managed ? "managed" : "plans")} />
            {BILLING_MODE_LABEL.managed}
          </Label>
        </div>
        <div className="px-3.5 pt-3 pb-3.5">{mode === "plans" ? <FreeCreditsField /> : <CreditLimitField />}</div>
      </div>
      <Input type="hidden" name="billingMode" value={mode} />
    </div>
  );
}
