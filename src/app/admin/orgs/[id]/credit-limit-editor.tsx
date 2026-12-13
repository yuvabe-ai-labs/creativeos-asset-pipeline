"use client";

import { useState } from "react";
import { updateOrgCreditLimitAction } from "@/lib/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A managed agency's monthly credit limit: one field, empty for unlimited, like the Add an agency
// popup. Save and Cancel appear only once the value changes; Enter saves, Escape puts it back. No
// save-on-blur, so a click away never commits a half-typed value.
export function CreditLimitEditor({ orgId, initial }: { orgId: string; initial: number | null }) {
  const [committed, setCommitted] = useState(initial === null ? "" : String(initial));
  const [draft, setDraft] = useState(committed);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = draft.trim() !== committed;

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    const raw = draft.trim();
    const res = await updateOrgCreditLimitAction(orgId, raw);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCommitted(raw);
    setDraft(raw);
    setSaved(true);
  }

  function cancel() {
    setDraft(committed);
    setError(null);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Monthly credit limit"
          inputMode="numeric"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setSaved(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              cancel();
            }
            if (e.key === "Enter" && changed) {
              e.preventDefault();
              void save();
            }
          }}
          placeholder="Unlimited"
          className="max-w-48"
        />
        {changed && (
          <>
            <Button type="button" size="sm" onClick={() => void save()} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
            <Button type="button" size="sm" variant="outline" onClick={cancel} disabled={saving}>Cancel</Button>
          </>
        )}
        {saved && !saving && !changed && <span className="text-xs text-muted-foreground">Saved</span>}
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
