"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTemplateCategoryAction } from "@/lib/actions/templates";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { AddChip } from "@/components/admin/models/add-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Set up 1: a category is added by name only, switched off; everything else is on its own page. */
export function AddCategoryDialog({ tile = false }: { tile?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const add = () =>
    startTransition(async () => {
      const result = await addTemplateCategoryAction({ name });
      if (result.error || !result.id) return setError(result.error ?? "Could not save the change. Try again.");
      setOpen(false);
      router.push(`${TEMPLATES_PAGE}/${result.id}`);
    });

  return (
    <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (next) { setName(""); setError(null); } }}>
      <DialogTrigger
        render={tile
          ? <Button type="button" variant="ghost" className="h-auto min-h-[120px] rounded-xl border-[1.5px] border-dashed border-primary/40 text-base font-semibold text-primary hover:bg-primary/5 hover:text-primary">+ Add a category</Button>
          : <AddChip label="Add a category" />}
      />
      <DialogContent className="gap-0 rounded-2xl p-6 sm:max-w-[460px]">
        <form className="flex flex-col gap-[18px]" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <DialogHeader>
            <DialogTitle className="font-display text-[22px] font-semibold">Add a category</DialogTitle>
            <DialogDescription className="text-[0.9375rem]">It starts switched off. The team sees it only when you switch it on.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="category-name">Name</Label>
            <Input id="category-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hair" autoFocus maxLength={60} />
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline">Cancel</Button>} />
            <Button type="submit" disabled={pending || !name.trim()}>{pending ? "Adding…" : "Add category"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
