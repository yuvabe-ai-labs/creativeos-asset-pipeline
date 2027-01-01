import { readPromptParts } from "@/lib/reels/clip/prompt-parts";

/** A clip's prompt laid out for reading (D736): its opening lines, then one block for each shot
 *  under its time, each labelled part on a row of its own. The words are the ones sent, only cut
 *  into lines; a prompt with no shot lines reads as plain paragraphs. */
export function ClipPromptText({ prompt }: { prompt: string }) {
  return (
    <div className="flex flex-col gap-3">
      {readPromptParts(prompt).map((part, i) => part.kind === "text" ? (
        <p key={i}>{part.text}</p>
      ) : (
        <section key={i} aria-label={part.time} className="mt-3 flex flex-col gap-2.5 border-t pt-6">
          <h4 className="font-sans text-lg font-semibold text-foreground tabular-nums">{part.time}</h4>
          {part.opening && <p>{part.opening}</p>}
          {part.rows.length > 0 && (
            <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2">
              {part.rows.map((row, j) => (
                <div key={j} className="contents">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd>{row.text}</dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      ))}
    </div>
  );
}
