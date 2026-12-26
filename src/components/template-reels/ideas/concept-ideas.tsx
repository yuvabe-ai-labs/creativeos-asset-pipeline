"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ThreadStatusLines } from "@/components/journey/thread-status-lines";
import { GatedButton } from "@/components/permissions/gated-button";
import { Button } from "@/components/ui/button";
import { useCan } from "@/components/permissions/use-can";
import { useAvatarCredits, useSketchCredits, useStartReels } from "@/hooks/queries/reels";
import { templatePath } from "@/lib/products/constants";
import type { ClientProduct } from "@/lib/products/schema";
import { REEL_LIMITS, reelsPath } from "@/lib/reels/constants";
import { boardsCredits, sketchPictures } from "@/lib/reels/cost";
import { canTick, ideaRoom } from "@/lib/reels/rules";
import type { TemplateCategory, TemplateConcept } from "@/lib/templates/schema";
import { ReelCostLine } from "../reel-cost-line";
import { TemplateSteps } from "../template-steps";
import { ConceptCard } from "./concept-card";
import { IdeaRow } from "./idea-row";
import { StoryBox } from "./story-box";
import { useIdeas } from "./use-ideas";

const LINK = "font-medium text-primary underline-offset-4 hover:underline";

/** Step 2 of a reel from a template (board 2a): pick a concept, write ideas for this product,
 *  tick up to three. Each ticked idea becomes its own reel at Next, which is where drawing, and
 *  so the cost, starts. */
export function ConceptIdeas({ clientId, clientSlug, product, category, concepts, conceptsHref = null, batchId, spent }: {
  clientId: string;
  clientSlug: string;
  product: ClientProduct;
  category: TemplateCategory;
  concepts: TemplateConcept[];
  /** Where this kind of product's concepts are added, in Admin. Given only to someone who may open it. */
  conceptsHref?: string | null;
  /** A page of reels already started, which the new ones join. */
  batchId: string | null;
  spent: number;
}) {
  const router = useRouter();
  const api = useIdeas({ clientId, productId: product.id });
  const start = useStartReels(clientId);
  const mayGenerate = useCan("generate", clientId);
  // A concept with a person on screen has the reel's avatar made first, and is drawn from it (D715):
  // one more picture in every sketch, and the avatar's own cost once for each reel.
  const withPerson = concepts.find((c) => c.id === api.conceptId)?.onScreen === "person";
  const perSketch = useSketchCredits(sketchPictures(product.pictures.length, withPerson));
  const perPerson = useAvatarCredits();

  const room = ideaRoom(product.details, category.fields);
  const productPage = templatePath(clientSlug, product.id);
  const count = api.ticked.length;
  const next = count > 0 ? boardsCredits(perSketch, api.ticked.map((i) => i.shots.length), withPerson ? perPerson : 0) : null;

  function goOn() {
    if (!api.conceptId || count === 0) return;
    start.mutate(
      { productId: product.id, conceptId: api.conceptId, picks: api.picks, ...(batchId ? { batchId } : {}) },
      { onSuccess: (made) => router.push(reelsPath(clientSlug, made.batchId)) },
    );
  }

  return (
    <div className="animate-rise flex flex-col gap-6">
      <TemplateSteps current={1} />
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-3xl font-semibold tracking-[-0.01em]">Pick a concept</h1>
        <p className="max-w-2xl text-muted-foreground">For {product.name}. Each clip is an example, made with another product.</p>
      </div>

      {concepts.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-foreground/80">No concept suits this product yet.</p>
          {conceptsHref && (
            <Button variant="ghost" nativeButton={false} render={<Link href={conceptsHref} />} className="border border-dashed border-primary/40 text-primary hover:bg-primary/5 hover:text-primary">
              Add a concept in Admin
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {concepts.map((c) => (
            <li key={c.id}>
              <ConceptCard concept={c} picked={c.id === api.conceptId} onPick={() => api.pickConcept(c.id)} />
            </li>
          ))}
        </ul>
      )}

      {api.conceptId && (
        <section className="flex flex-col gap-4 rounded-xl border bg-card p-[1.375rem] shadow-card">
          <StoryBox stories={api.stories} onStories={api.setStories} onWrite={api.write} writing={api.writing} hasIdeas={api.ideas.length > 0} />
          <ThreadStatusLines lines={api.lines} live={api.writing} />
          {room.short && api.error && (
            <Link href={productPage} className={LINK + " w-fit text-sm"}>Open the product</Link>
          )}

          {api.ideas.length > 0 && (
            <div className="flex flex-col">
              <p className="text-sm font-medium">Tick up to {REEL_LIMITS.ticked}. Each becomes its own reel.</p>
              <ul className="flex flex-col divide-y">
                {api.ideas.map((idea) => (
                  <IdeaRow
                    key={idea.id}
                    idea={idea}
                    ticked={api.ticked.some((t) => t.id === idea.id)}
                    canTick={canTick(api.ticked, idea)}
                    onToggle={() => api.toggle(idea)}
                  />
                ))}
              </ul>
              {room.count < REEL_LIMITS.ideas && (
                <p className="pt-1 text-[0.8125rem] text-muted-foreground">
                  <Link href={productPage} className={LINK}>Add more answers to the product</Link> for more ideas.
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
            <ReelCostLine spent={spent} next={next} nextLabel={count > 0 ? `Boards for ${count} ${count === 1 ? "reel" : "reels"}` : null} />
            <div className="flex flex-col items-end gap-1.5">
              {/* Off from the press until the boards page is up: a second press would make, and charge for, the reels again. */}
              <GatedButton allowed={mayGenerate} disabled={count === 0 || next === null || start.isPending || start.isSuccess} onClick={goOn}>
                {start.isPending ? "Starting…" : start.isSuccess ? "Opening the boards…" : "Next: boards"}
              </GatedButton>
              {start.isError && <p role="alert" className="max-w-sm text-right text-[0.8125rem] font-medium text-destructive-text">{start.error.message}</p>}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
