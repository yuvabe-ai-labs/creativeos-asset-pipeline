"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveTemplateCategoryAction } from "@/lib/actions/templates";
import { LIMITS, type CategoryForm, type TemplateCategory } from "@/lib/templates/schema";
import { detailsSummary, rulesSummary } from "@/lib/admin/templates-page";
import { EditableField } from "@/components/nodes/editable-field";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ProductTypesInput } from "./product-types-input";
import { CategoryRulesEditor } from "./category-rules-editor";
import { ProductDetailsEditor } from "./product-details-editor";

const toForm = (c: TemplateCategory): CategoryForm => ({ id: c.id, name: c.name, active: c.active, productTypes: c.productTypes, fields: c.fields, rules: c.rules });

/** Set up 2 and 4: a category's name, what it covers, what it asks, and its on/off switch. One
 *  form with one Save; nothing changes for the team until it is pressed. */
export function CategoryEditor({ category, conceptCount }: { category: TemplateCategory; conceptCount: number }) {
  const router = useRouter();
  const [form, setForm] = useState<CategoryForm>(() => toForm(category));
  const [pending, startTransition] = useTransition();
  const noConcepts = conceptCount === 0 && !form.active;
  const [open, setOpen] = useState(conceptCount === 0);
  const patch = (next: Partial<CategoryForm>) => setForm((f) => ({ ...f, ...next }));

  const save = () =>
    startTransition(async () => {
      const result = await saveTemplateCategoryAction(form);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(form.active && !category.active ? `${form.name.trim()} is on` : "Saved");
      router.refresh(); // new details come back with their keys, and the concepts area follows the saved list
    });

  const summary = `${detailsSummary(form.fields.map((f) => ({ key: f.key ?? "", name: f.name, hint: f.hint, changes: f.changes })))} · ${rulesSummary(form.rules)}`;
  const shownName = form.name.trim() || category.name;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">
            <EditableField value={form.name} placeholder="Name the category" ariaLabel="Category name" onCommit={(name) => patch({ name: name.slice(0, LIMITS.categoryName) })} />
          </h1>
          <p className="max-w-2xl text-muted-foreground">
            A one-time setup: the details {shownName} keeps for every product, its rules, and the concepts it offers. People making reels choose from these and can&apos;t change them. Changes apply to what&apos;s made after them.
          </p>
        </div>
        <div className="flex items-center gap-3.5">
          <Label className="flex items-center gap-2.5 text-sm font-semibold">
            <Switch checked={form.active} disabled={noConcepts} onCheckedChange={(on) => patch({ active: Boolean(on) })} />
            {form.active ? "On: offered in From a template" : noConcepts ? "Off: add a concept first" : "Off: being set up"}
          </Label>
          <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      </div>

      <section className="flex flex-col gap-2.5 rounded-xl border bg-card p-5 shadow-card">
        <h2 className="font-semibold">Product types it covers</h2>
        <ProductTypesInput types={form.productTypes} onChange={(productTypes) => patch({ productTypes })} />
      </section>

      {/* Once a category has concepts, its details and rules fold into one row (board 4a). */}
      {conceptCount > 0 && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-5 py-4 shadow-card">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-semibold">Product details and rules</h2>
            <span className="text-sm text-muted-foreground">{summary}</span>
          </div>
          <Button variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? "Close" : "Open"}</Button>
        </section>
      )}
      {open && (
        <>
          <section className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-card">
            <ProductDetailsEditor fields={form.fields} onChange={(fields) => patch({ fields })} />
          </section>
          <section className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-card">
            <CategoryRulesEditor categoryName={shownName} rules={form.rules} onChange={(rules) => patch({ rules })} />
          </section>
        </>
      )}
    </div>
  );
}
