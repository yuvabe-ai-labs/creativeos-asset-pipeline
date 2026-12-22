"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { pictureProblem } from "@/lib/products/read/view";
import { useUploadProductPicture } from "@/hooks/queries/products";

/** A picture on its way to storage: its own percent, and its own failure with a retry. */
export type PictureUpload = { id: string; preview: string; name: string; percent: number; problem: string | null };

/** The product's pictures on their way to storage, one upload per file. `have` is how many the
 *  product already has; `onUploaded` takes each one as it lands. A tile removed while it uploads
 *  never lands. */
export function usePictureUploads(clientId: string, { have, onUploaded }: { have: number; onUploaded: (url: string) => void }) {
  const [uploads, setUploads] = useState<PictureUpload[]>([]);
  const files = useRef(new Map<string, { file: File; preview: string }>());
  const uploadPicture = useUploadProductPicture(clientId);
  const landed = useRef(onUploaded);
  useEffect(() => { landed.current = onUploaded; });
  useEffect(() => {
    const held = files.current;
    return () => held.forEach(({ preview }) => URL.revokeObjectURL(preview));
  }, []);

  const patch = (id: string, next: Partial<PictureUpload>) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...next } : u)));
  function dismiss(id: string) {
    const held = files.current.get(id);
    if (held) URL.revokeObjectURL(held.preview);
    files.current.delete(id);
    setUploads((list) => list.filter((u) => u.id !== id));
  }
  function retry(id: string) {
    const held = files.current.get(id);
    if (!held) return;
    patch(id, { percent: 0, problem: null });
    uploadPicture.mutateAsync({ file: held.file, onProgress: (percent) => patch(id, { percent }) }).then(
      ({ url }) => {
        if (!files.current.has(id)) return; // removed while it uploaded
        dismiss(id);
        landed.current(url);
      },
      (e: unknown) => {
        patch(id, { problem: "Couldn't upload" });
        toast.error(e instanceof Error ? e.message : "Couldn't upload the picture. Try again.");
      },
    );
  }
  function addFiles(incoming: File[]) {
    let count = have + uploads.length;
    const next: PictureUpload[] = [];
    for (const file of incoming) {
      const problem = pictureProblem(file, count);
      if (problem) { toast.error(problem); continue; }
      count += 1;
      const id = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      files.current.set(id, { file, preview });
      next.push({ id, preview, name: file.name, percent: 0, problem: null });
    }
    if (next.length === 0) return;
    setUploads((list) => [...list, ...next]);
    next.forEach((u) => retry(u.id));
  }

  return { uploads, uploading: uploads.some((u) => !u.problem), addFiles, retry, dismiss };
}
