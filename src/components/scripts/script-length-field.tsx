import { ScriptText } from "./script-text";

/** A shot's length, typed in place ("3", "3s", "3 sec"). It is one digit among grey text, so the
 *  underline always shows and the unit is part of what is clicked (D712). */
export function ScriptLengthField({ shotId, seconds }: { shotId: string; seconds: number }) {
  return (
    <span title="Click to change this shot's length" className="text-xs tabular-nums">
      <ScriptText
        path={`shots.${shotId}.lengthSeconds`}
        value={`${seconds}s`}
        multiline={false}
        rewritable={false}
        className="-mx-1 px-1 py-0.5 text-foreground decoration-primary/50"
      />
    </span>
  );
}
