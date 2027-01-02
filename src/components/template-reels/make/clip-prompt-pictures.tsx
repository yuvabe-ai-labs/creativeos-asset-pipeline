import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { readPromptParts } from "@/lib/reels/clip/prompt-parts";
import type { ClipSent } from "@/lib/reels/schema";

/** The pictures a clip was sent, in the order sent, set inside the prompt straight after the lines
 *  that name them ("Image 1 … show the product"), so each name can be checked against its picture.
 *  The storyboard sheet and the avatar are labelled as such. Open to begin with; it folds away to
 *  leave the prompt alone. Not part of the prompt's words. */
export function ClipPromptPictures({ sent }: { sent: ClipSent }) {
  if (sent.pictures.length === 0) return null;
  return (
    <Accordion defaultValue={["pictures"]} className="rounded-xl border bg-muted/40 px-4">
      <AccordionItem value="pictures">
        <AccordionTrigger className="font-sans text-sm font-semibold text-foreground hover:no-underline">
          <span className="flex flex-wrap items-baseline gap-x-2">
            Pictures sent, in this order
            <span className="font-normal text-muted-foreground">Click one to open the file.</span>
          </span>
        </AccordionTrigger>
        <AccordionContent className="pb-4 [&_a]:no-underline">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-x-2.5 gap-y-3">
            {sent.pictures.map((url, i) => {
              const role = i === sent.sheetAt ? "storyboard" : i === sent.avatarAt ? "avatar" : null;
              return (
                <li key={`${i}-${url}`} className="flex flex-col items-center gap-1">
                  {/* The whole picture, never cropped. A browser turns a photo by its own orientation tag,
                      and a video model may not: a photo that looks upright here can still reach the model
                      turned. The link opens the file itself, to check. */}
                  <a href={url} target="_blank" rel="noreferrer" className="block aspect-square w-full overflow-hidden rounded-lg border bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt={role ? `Image ${i + 1}, the ${role}` : `Image ${i + 1}`} loading="lazy" className="size-full object-contain" />
                  </a>
                  <span className="text-center text-sm font-medium text-foreground tabular-nums">{role ? `Image ${i + 1} · ${role}` : `Image ${i + 1}`}</span>
                </li>
              );
            })}
          </ul>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

/** How many of a prompt's lines to read before the pictures: up to the last line that names one ("Image 1",
 *  "@Image 2") ahead of the first shot. A prompt may open on other lines first (its story, the music line). */
export function pictureLines(prompt: string): number {
  const parts = readPromptParts(prompt);
  const firstShot = parts.findIndex((p) => p.kind === "shot");
  const opening = firstShot === -1 ? parts : parts.slice(0, firstShot);
  return opening.reduce((count, p, i) => (p.kind === "text" && /\bImage \d+\b/.test(p.text) ? i + 1 : count), 0);
}
