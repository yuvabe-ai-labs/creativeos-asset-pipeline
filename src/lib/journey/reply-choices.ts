import { z } from "zod";
import type { AgentTool } from "@/lib/journey/agent";
import { KB_REPLY_CHOICE_MAX_CHARS, KB_REPLY_CHOICES_MAX } from "@/lib/journey/kb-copilot/constants";

/** The reply buttons tool every copilot offers: the person's likely answers, shown under the
 *  message. It changes nothing; `offer` receives the choices. */
export function replyChoicesTool(offer: (choices: string[]) => void): AgentTool {
  return {
    description: "Offer the person's likely answers as buttons under your message. Short phrases they could send as they are.",
    // Nothing to say back: words written beside the buttons are the reply.
    quiet: true,
    schema: z.object({ choices: z.array(z.string().min(1).max(KB_REPLY_CHOICE_MAX_CHARS)).min(1).max(KB_REPLY_CHOICES_MAX) }),
    run: async (args) => {
      offer((args as { choices: string[] }).choices);
      return "ok";
    },
  };
}
