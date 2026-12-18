"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveTemplateCategoryAction } from "@/lib/actions/templates";
import { LIMITS, type CategoryForm, type TemplateCategory } from "@/lib/templates/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-4">
        <Label className="flex items-center gap-2 text-sm font-normal">
          <Switch checked={form.active} disabled={noConcepts} onCheckedChange={(on) => patch({ active: Boolean(on) })} />
          {form.active ? "On: offered in From a template" : noConcepts ? "Off: add a concept first" : "Off: being set up"}
        </Label>
        <Button onClick={save} disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
      <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-card">
        <div className="flex max-w-sm flex-col gap-1.5">
          <Label htmlFor="category-name">Name</Label>
          <Input id="category-name" value={form.name} maxLength={LIMITS.categoryName} onChange={(e) => patch({ name: e.target.value })} />
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-semibold">Product types it covers</h2>
          <ProductTypesInput types={form.productTypes} onChange={(productTypes) => patch({ productTypes })} />
        </div>
      </section>
      <section className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-card">
        <h2 className="font-semibold">Product details</h2>
        <ProductDetailsEditor fields={form.fields} onChange={(fields) => patch({ fields })} />
      </section>
      <section className="flex flex-col gap-2 rounded-xl border bg-card p-5 shadow-card">
        <CategoryRulesEditor categoryName={form.name.trim() || category.name} rules={form.rules} onChange={(rules) => patch({ rules })} />
      </section>
    </div>
  );
}
