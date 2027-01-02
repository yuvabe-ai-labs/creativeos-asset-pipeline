"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { saveTemplateConceptAction } from "@/lib/actions/templates";
import { TEMPLATES_PAGE } from "@/lib/templates/constants";
import { shownVideo, videoWithDraft } from "@/lib/templates/pull/view";
import { applyDraft, conceptSaveProblem, draftLandsAtOnce, emptyConceptForm, measuredLine, showsDraftCard } from "@/lib/templates/draft/view";
import type { ConceptDraft } from "@/lib/templates/draft/clean";
import type { ConceptForm, ConceptSource, TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ConceptAboutFields } from "./concept-about-fields";
import { ConceptClipCheck } from "./concept-clip-check";
import { ConceptDraftNotes } from "./concept-draft-notes";
import { ConceptDraftStatus } from "./concept-draft-status";
import { ConceptShotSheet } from "./concept-shot-sheet";
import { ConceptVideoPanel } from "./concept-video-panel";
import { useClipPull } from "./use-clip-pull";
import { useConceptDraft } from "./use-concept-draft";
import { useConceptVideoFlow } from "./use-concept-video-flow";

const toForm = (c: TemplateConcept): ConceptForm => ({
  id: c.id, categoryId: c.categoryId, name: c.name, idea: c.idea, cameraStory: c.cameraStory, feel: c.feel, clipUrl: c.clipUrl,
  source: c.source, productTypes: c.productTypes, onScreen: c.onScreen, sound: c.sound, lengthSeconds: c.lengthSeconds,
  beats: c.beats, leftOut: c.leftOut, active: c.active,
});
const card = "flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-card";
const cardTitle = "font-display text-xl font-semibold";

/** Set up 3: one video in, a draft out, checked and saved. Holds the concept's form; nothing is
 *  stored until Save concept (D658). */
export function ConceptEditor({ category, concept }: { category: TemplateCategory; concept: TemplateConcept | null }) {
  const router = useRouter();
  const categoryPage = `${TEMPLATES_PAGE}/${category.id}`;
  const [form, setForm] = useState<ConceptForm>(() => (concept ? toForm(concept) : emptyConceptForm(category.id)));
  const [baseline, setBaseline] = useState(form); // what the form held when it was last loaded or drafted
  const [byHand, setByHand] = useState(false);
  const [saving, startSaving] = useTransition();
  const [offered, setOffered] = useState<{ draft: ConceptDraft; clipUrl: string | null; source: ConceptSource | null } | null>(null); // a finished draft waiting for a yes
  const startedFrom = useRef<ConceptForm | null>(null); // the form when this page last started a reading
  const patch = (next: Partial<ConceptForm>) => setForm((f) => ({ ...f, ...next }));
  /** Puts a draft in the form together with the video it was read from. A video enters the form
   *  only that way, or by the admin's own choice: Fill it in by hand, or Read this video on a concept
   *  with no video yet. Keep the form leaves the form, its video included, as it was. */
  const putDraft = (o: { draft: ConceptDraft; clipUrl: string | null; source: ConceptSource | null }) => {
    const next = { ...applyDraft(form, o.draft), ...videoWithDraft({ form, from: o }) };
    setForm(next);
    setBaseline(next);
  };
  const draft = useConceptDraft({
    categoryId: category.id,
    onDraft: (d, from) => {
      const offer = { draft: d, clipUrl: from.clipUrl, source: from.source };
      const atOnce = draftLandsAtOnce({ form, startedFrom: from.startedHere ? startedFrom.current : null, baseline, isNew: concept === null });
      if (atOnce) putDraft(offer);
      else setOffered(offer); // never over work nobody agreed to lose
    },
  });
  const pull = useClipPull();
  const got = pull.pulled; // a video the app has got and the admin has not yet said to read
  // The form's own video (a page opened again mid-reading has it only from the reading), and what
  // the page shows: a video awaiting its check, else the one being read, else the form's.
  const held = { clipUrl: form.clipUrl ?? draft.clipUrl, source: form.clipUrl ? form.source : draft.source };
  const { clipUrl, source } = shownVideo({ form: held, pulled: got, reading: draft.live ? draft.video : null });
  const edited = JSON.stringify({ ...form, clipUrl: null, source: null }) !== JSON.stringify({ ...baseline, clipUrl: null, source: null });
  const flow = useConceptVideoFlow({ form, patch, edited, held, draft, pull, startedFromRef: startedFrom });
  const showForm = concept !== null || byHand || draft.drafted || draft.failed;
  const title = showForm ? form.name.trim() || "New concept" : "New concept";
  const busy = draft.reading || pull.pulling;
  const gettingVideo = draft.uploading || (!got && pull.lines.length > 0);
  const lines = draft.uploading || got || pull.lines.length === 0 ? draft.lines : pull.lines;
  const saveProblem = conceptSaveProblem({ ...form, ...held });

  const save = () =>
    startSaving(async () => {
      const result = await saveTemplateConceptAction({ ...form, ...held });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Saved");
      router.push(categoryPage);
    });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">{title}</h1>
          <p className="max-w-2xl text-muted-foreground">
            {showForm
              ? "A concept made from one video. Every reel keeps its shots, camera and light, and films them again with its own product."
              : draft.uploading || pull.pulling
                ? "Getting the video."
                : draft.reading
                ? "The app is watching the video and filling in the concept. You check it before anything is saved."
                : got
                ? "The app has the video. Check it is the right one, then let the app read it."
                : "One video makes one concept. The app watches it and writes down every shot. The video is a starting point for new reels, not something to copy."}
          </p>
        </div>
        <div className="flex gap-2.5">
          <Button variant="outline" nativeButton={false} render={<Link href={categoryPage} />}>Cancel</Button>
          {showForm && <Button onClick={save} disabled={saving || busy || got !== null || saveProblem !== null}>{saving ? "Saving…" : "Save concept"}</Button>}
        </div>
        {showForm && saveProblem && <p className="basis-full text-right text-sm text-muted-foreground">{saveProblem}</p>}
      </div>

      {!clipUrl && !showForm && lines.length === 0 ? (
        <div className="flex flex-col rounded-xl border bg-card p-6 shadow-card">
          <ConceptVideoPanel clipUrl={null} busy={busy} onFile={flow.addVideo} onLink={pull.pullLink} onByHand={() => setByHand(true)} />
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <div className="flex flex-col rounded-xl border bg-card p-3.5 shadow-card">
            <ConceptVideoPanel clipUrl={clipUrl} source={source} busy={busy} onFile={flow.addVideo} onLink={pull.pullLink} />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            {got && (
              <div className={card}>
                <ConceptClipCheck pulled={got} busy={busy} onRead={flow.readPulled} onAnother={flow.chooseAnother} />
                {pull.failed && <ConceptDraftStatus lines={pull.lines} live={false} />}
                {!showForm && <Button type="button" variant="ghost" size="sm" className="self-center" onClick={() => { flow.fillByHand(); setByHand(true); }}>Fill it in by hand</Button>}
              </div>
            )}
            {!got && showsDraftCard({ hasLines: lines.length > 0, drafted: draft.drafted, formShown: showForm, failed: draft.failed || pull.failed }) && (
              <div className={card}>
                <h2 className={cardTitle}>{gettingVideo ? "Getting the video" : "Drafting the concept"}</h2>
                <ConceptDraftStatus
                  lines={lines} live={!gettingVideo && draft.reading}
                  onFillByHand={showForm || gettingVideo ? undefined : () => setByHand(true)}
                  onTryAgain={clipUrl && !gettingVideo ? flow.tryAgain : undefined}
                />
                {!showForm && !pull.failed && (
                  <div className="flex flex-col gap-2.5 border-t pt-4" aria-hidden>
                    <Skeleton className="h-3.5 w-[30%]" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" />
                    <Skeleton className="mt-2 h-3.5 w-[22%]" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" />
                  </div>
                )}
              </div>
            )}
            {showForm && (
              <>
                {draft.drafted && <ConceptDraftNotes places={draft.places} leftOutShots={draft.leftOutShots} busy={busy} onDraftAgain={flow.draftAgain} />}
                <section className={card}>
                  <h2 className={cardTitle}>About</h2>
                  <ConceptAboutFields form={form} categoryTypes={category.productTypes} onChange={patch} />
                </section>
                <section className={card}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className={cardTitle}>Shot sheet</h2>
                    {draft.drafted && <span className="text-[0.8125rem] text-foreground/80">{measuredLine(draft.measured)}{draft.measured ? " One beat per shot, each starting on a cut." : ""}</span>}
                  </div>
                  <ConceptShotSheet beats={form.beats} lengthSeconds={form.lengthSeconds} onChange={(beats) => patch({ beats })} />
                </section>
                {form.leftOut.length > 0 && (
                  <p role="note" className="rounded-xl border border-dashed bg-card px-4 py-3 text-sm text-foreground/80">
                    <span className="font-semibold">Left out of the concept:</span> {form.leftOut.join(", ")}. The sample is a starting point, not something to copy. Each reel uses the details of its own product, and how that product is truly used.
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={flow.asking !== null} onOpenChange={(open) => !open && flow.keepForm()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Draft the concept again from this video?</AlertDialogTitle>
            <AlertDialogDescription>It replaces what&apos;s in the form.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the form</AlertDialogCancel>
            <Button onClick={flow.confirmAsk}>Draft again</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={offered !== null} onOpenChange={(open) => !open && setOffered(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>A draft from the video is ready. Use it?</AlertDialogTitle>
            <AlertDialogDescription>It replaces what&apos;s in the form.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep the form</AlertDialogCancel>
            <Button onClick={() => { const o = offered; setOffered(null); if (o) putDraft(o); }}>Use the draft</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
