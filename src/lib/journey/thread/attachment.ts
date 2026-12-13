import { z } from "zod";

export const attachmentSchema = z.object({
  kind: z.enum(["document", "image"]),
  id: z.string().uuid(),
  name: z.string().min(1).max(300),
  /** An image's thumbnail; null for a document. */
  url: z.string().nullable(),
});
export type Attachment = z.infer<typeof attachmentSchema>;
