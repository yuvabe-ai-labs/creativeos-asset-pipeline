"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveTemplateConceptAction } from "@/lib/actions/templates";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { applyDraft, emptyConceptForm, measuredLine } from "@/lib/templates/draft/view";
import type { ConceptForm, TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConceptAboutFields } from "./concept-about-fields";
import { ConceptBeatsEditor } from "./concept-beats-editor";
import { ConceptDraftNotes } from "./concept-draft-notes";
import { ConceptDraftStatus } from "./concept-draft-status";
import { ConceptVariablesEditor } from "./concept-variables-editor";
import { ConceptVideoPanel } from "./concept-video-panel";
import { useConceptDraft } from "./use-concept-draft";

const toForm = (c: TemplateConcept): ConceptForm => ({
  id: c.id, categoryId: c.categoryId, name: c.name, idea: c.idea, clipUrl: c.clipUrl, productTypes: c.productTypes,
  onScreen: c.onScreen, sound: c.sound, lengthSeconds: c.lengthSeconds, beats: c.beats, variables: c.variables, active: c.active,
});
const card = "flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-card";

/** Set up 3: one video in, a draft out, checked and saved. Holds the concept's form; nothing is
 *  stored until Save concept (D650). */
export function ConceptEditor({ category, concept }: { category: TemplateCategory; concept: TemplateConcept | null }) {
  const router = useRouter();
  const categoryPage = `${TEMPLATES_PAGE}/${category.id}`;
  const [form, setForm] = useState<ConceptForm>(() => (concept ? toForm(concept) : emptyConceptForm(category.id)));
  const [baseline, setBaseline] = useState(form); // what the form held when it was last loaded or drafted
  const [byHand, setByHand] = useState(false);
  const [asking, setAsking] = useState<string | null>(null); // the video a new draft would be read from
  const [saving, startSaving] = useTransition();
  const patch = (next: Partial<ConceptForm>) => setForm((f) => ({ ...f, ...next }));

  const draft = useConceptDraft({
    categoryId: category.id,
    onDraft: (d) => {
      const next = applyDraft(form, d);
      setForm(next);
      setBaseline(next);
    },
  });
  const clipUrl = form.clipUrl ?? draft.clipUrl;
  const dirty = JSON.stringify(form) !== JSON.stringify(baseline);
  const showForm = concept !== null || byHand || draft.drafted || draft.failed;
  const title = showForm ? form.name.trim() || "New concept" : "New concept";

  async function addVideo(file: File) {
    try {
      const url = await draft.upload(file);
      const first = form.clipUrl === null && !showForm;
      patch({ clipUrl: url });
      if (first) draft.draftFrom(url); // a new concept's first video is read at once
      else setAsking(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not upload the video. Try again.");
    }
  }
  const draftAgain = () => { if (!clipUrl) return; if (dirty) setAsking(clipUrl); else draft.draftFrom(clipUrl); };
  const setVariables = (variables: ConceptForm["variables"]) =>
    setForm((f) => ({ ...f, variables, beats: f.beats.map((b) => ({ ...b, variables: b.variables.filter((k) => variables.some((v) => v.key === k)) })) }));

  const save = () =>
    startSaving(async () => {
      const result = await saveTemplateConceptAction({ ...form, clipUrl });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Saved");
      router.push(categoryPage);
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {showForm
              ? "A concept made from one video. Ideas keep its beats and shots, and change its variables."
              : draft.reading
                ? "The app is watching the video and filling in the concept. You check it before anything is saved."
                : "One video makes one concept. The app watches it and writes the first draft."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href={categoryPage} />}>Cancel</Button>
          {showForm && <Button onClick={save} disabled={saving || draft.reading}>{saving ? "Saving…" : "Save concept"}</Button>}
        </div>
      </div>

      {!clipUrl && !showForm && draft.lines.length === 0 ? (
        <div className={card}>
          <ConceptVideoPanel clipUrl={null} busy={draft.reading} onFile={addVideo} />
          <Button type="button" variant="ghost" size="sm" className="self-center" onClick={() => setByHand(true)}>Fill it in by hand</Button>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <div className={card}>
            <ConceptVideoPanel clipUrl={clipUrl} busy={draft.reading} onFile={addVideo} />
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {draft.lines.length > 0 && !(draft.drafted && showForm) && (
              <div className={card}>
                <h2 className="font-semibold">Drafting the concept</h2>
                <ConceptDraftStatus lines={draft.lines} live={draft.reading} onFillByHand={showForm ? undefined : () => setByHand(true)} onTryAgain={clipUrl ? () => draft.draftFrom(clipUrl) : undefined} />
                {!showForm && <div className="flex flex-col gap-2" aria-hidden><Skeleton className="h-9 w-2/3" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-5/6" /></div>}
              </div>
            )}
            {showForm && (
              <>
                {draft.drafted && <ConceptDraftNotes category={category} notCovered={draft.notCovered} busy={draft.reading} onDraftAgain={draftAgain} />}
                <section className={card}>
                  <h2 className="font-semibold">About</h2>
                  <ConceptAboutFields form={form} categoryTypes={category.productTypes} onChange={patch} />
                </section>
                <section className={card}>
                  <h2 className="font-semibold">Beats</h2>
                  {draft.drafted && <p className="text-sm text-muted-foreground">{measuredLine(draft.measured)}{draft.measured ? " One beat per shot, each starting on a cut." : ""}</p>}
                  <ConceptBeatsEditor beats={form.beats} used={form.variables.map((v) => v.key)} fields={category.fields} onChange={(beats) => patch({ beats })} />
                </section>
                <section className={card}>
                  <h2 className="font-semibold">Variables this concept uses</h2>
                  <ConceptVariablesEditor fields={category.fields} variables={form.variables} onChange={setVariables} />
                </section>
              </>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Draft the concept again from this video?</AlertDialogTitle>
            <AlertDialogDescription>It replaces what&apos;s in the form.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the form</AlertDialogCancel>
            <Button onClick={() => { const url = asking; setAsking(null); if (url) draft.draftFrom(url); }}>Draft again</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
