"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { addValue as addAnswer, removeValue as removeAnswer, setFixed as setFixedAnswer } from "@/lib/products/answers";
import { READ_FAILED, templatePath } from "@/lib/products/constants";
import {
  applyReading, emptyProductForm, formFromProduct, isReadingLive, pictureProblem, readingLandsAtOnce, readingLines, unsupportedLine,
  type ProductFormState,
} from "@/lib/products/read/view";
import { LIMITS, type ClientProduct, type ProductForm, type ProductRead } from "@/lib/products/schema";
import type { TemplateCategory } from "@/lib/templates/schema";
import { useAddProduct, useProductReadingStatus, useSaveProduct, useStartProductReading, useUploadProductPicture } from "@/hooks/queries/products";
import { isDraftLost } from "@/hooks/queries/template-drafts";

/** A picture on its way to storage: its own percent, and its own failure with a retry. */
export type PictureUpload = { id: string; preview: string; name: string; percent: number; problem: string | null };
type Read = Extract<ProductRead, { supported: true }>;
type Offer = { read: Read; category: TemplateCategory };

/** Only what is stored: the form state also carries the category's name, for showing. */
const toProductForm = ({ categoryId, name, productType, pictures, details }: ProductFormState): ProductForm =>
  ({ categoryId, name, productType, pictures, details });
const same = (a: ProductFormState, b: ProductFormState) => JSON.stringify(toProductForm(a)) === JSON.stringify(toProductForm(b));

/** Everything the Add a product page does: its form, the pictures' uploads, the reading (its job id
 *  lives in the address as `?job=`, as a concept's does) and saving. A finished reading goes straight
 *  into the form only where nobody's typing is lost; otherwise it is offered first. */
export function useAddProductForm({ clientId, clientSlug, clientName, categories, product }: {
  clientId: string;
  clientSlug: string;
  clientName: string;
  categories: TemplateCategory[];
  product: ClientProduct | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const jobId = useSearchParams().get("job");
  const isNew = product === null;
  const [form, setForm] = useState<ProductFormState>(() =>
    product ? formFromProduct(product, categories.find((c) => c.id === product.categoryId)?.name ?? "") : emptyProductForm());
  const [saved, setSaved] = useState(form); // what was last saved (a new product: nothing yet)
  const [baseline, setBaseline] = useState(form); // what was last saved or read
  const [uploads, setUploads] = useState<PictureUpload[]>([]);
  const [offered, setOffered] = useState<Offer | null>(null);
  const files = useRef(new Map<string, { file: File; preview: string }>());
  const startedHere = useRef(new Set<string>());
  const startedFrom = useRef<ProductFormState | null>(null); // the form when this page last started a reading
  const handled = useRef<{ seeded: string | null; applied: string | null }>({ seeded: null, applied: null });

  const uploadPicture = useUploadProductPicture(clientId);
  const start = useStartProductReading(clientId);
  const status = useProductReadingStatus(clientId, jobId);
  const add = useAddProduct(clientId);
  const save = useSaveProduct(clientId, product?.id ?? "");
  const data = status.data;

  const put = ({ read, category }: Offer, from: ProductFormState = form) => {
    const next = applyReading(from, read, category);
    setForm(next);
    setBaseline(next);
  };
  /** A reading's pictures, for a new product's page opened again mid-reading; then its result. */
  const onStatus = useRef<(job: string) => void>(() => {});
  useEffect(() => {
    onStatus.current = (job) => {
      let [now, then] = [form, baseline];
      if (handled.current.seeded !== job && data) {
        handled.current.seeded = job;
        if (isNew && form.pictures.length === 0 && data.pictures.length > 0) {
          const pictures = data.pictures.map((url) => ({ url }));
          [now, then] = [{ ...form, pictures }, { ...baseline, pictures }];
          setForm(now);
          setBaseline(then);
        }
      }
      const read = data?.status === "succeeded" ? data.read : null;
      if (handled.current.applied === job || !read?.supported) return;
      handled.current.applied = job;
      const category = categories.find((c) => c.id === read.categoryId);
      if (!category) return; // shown as not supported
      const offer = { read, category };
      const mine = startedHere.current.has(job);
      if (readingLandsAtOnce({ form: now, startedFrom: mine ? startedFrom.current : null, baseline: then, isNew })) put(offer, now);
      else setOffered(offer); // never over work nobody agreed to lose
    };
  });
  useEffect(() => { if (jobId && data) onStatus.current(jobId); }, [jobId, data]);

  const dirty = !same(form, baseline);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    const held = files.current;
    return () => held.forEach(({ preview }) => URL.revokeObjectURL(preview));
  }, []);

  const patchUpload = (id: string, next: Partial<PictureUpload>) => setUploads((list) => list.map((u) => (u.id === id ? { ...u, ...next } : u)));
  const dropUpload = (id: string) => {
    const held = files.current.get(id);
    if (held) URL.revokeObjectURL(held.preview);
    files.current.delete(id);
    setUploads((list) => list.filter((u) => u.id !== id));
  };
  function runUpload(id: string) {
    const held = files.current.get(id);
    if (!held) return;
    patchUpload(id, { percent: 0, problem: null });
    uploadPicture.mutateAsync({ file: held.file, onProgress: (percent) => patchUpload(id, { percent }) }).then(
      ({ url }) => {
        if (!files.current.has(id)) return; // removed while it uploaded
        dropUpload(id);
        setForm((f) => ({ ...f, pictures: [...f.pictures, { url }] }));
      },
      (e: unknown) => {
        patchUpload(id, { problem: "Couldn't upload" });
        toast.error(e instanceof Error ? e.message : "Couldn't upload the picture. Try again.");
      },
    );
  }
  function addFiles(incoming: File[]) {
    let have = form.pictures.length + uploads.length;
    const next: PictureUpload[] = [];
    for (const file of incoming) {
      const problem = pictureProblem(file, have);
      if (problem) { toast.error(problem); continue; }
      have += 1;
      const id = crypto.randomUUID();
      const preview = URL.createObjectURL(file);
      files.current.set(id, { file, preview });
      next.push({ id, preview, name: file.name, percent: 0, problem: null });
    }
    if (next.length === 0) return;
    setUploads((list) => [...list, ...next]);
    next.forEach((u) => runUpload(u.id));
  }

  const lost = Boolean(jobId) && isDraftLost(status.error); // the reading can no longer be found
  const starting = start.isPending;
  const failed = !starting && (start.isError || lost || data?.status === "failed");
  const live = starting || (Boolean(jobId) && !failed && isReadingLive(data));
  let lines: StatusLine[] = [];
  if (!starting && start.isError) lines = [{ text: start.error.message, state: "failed" }];
  else if (lost) lines = [{ text: READ_FAILED, state: "failed" }];
  else if (starting || jobId) lines = readingLines(starting ? undefined : data, starting);
  const read = !starting && jobId && data?.status === "succeeded" ? data.read : null;
  const unsupported = !read ? null
    : !read.supported ? unsupportedLine(read.categories)
      : categories.some((c) => c.id === read.categoryId) ? null : unsupportedLine(categories.map((c) => c.name));

  function fill() {
    if (live || form.pictures.length === 0 || uploads.some((u) => !u.problem)) return;
    startedFrom.current = form;
    start.mutate(form.pictures.map((p) => p.url), {
      onSuccess: ({ jobId: next }) => {
        startedHere.current.add(next);
        router.replace(`${pathname}?job=${next}`, { scroll: false });
      },
    });
  }

  const own = (key: "name" | "productType") => (f: ProductFormState) => ({ ...f.details, own: { ...f.details.own, [key]: true } });
  function submit() {
    const body = toProductForm(form);
    const done = () => { setSaved(form); setBaseline(form); };
    if (isNew) {
      add.mutate(body, {
        onSuccess: ({ id }) => {
          done();
          toast.success(`Added to ${clientName}'s products.`);
          router.replace(templatePath(clientSlug, id));
        },
        onError: (e) => toast.error(e.message),
      });
    } else {
      save.mutate(body, { onSuccess: () => { done(); toast.success("Saved"); }, onError: (e) => toast.error(e.message) });
    }
  }

  return {
    form,
    category: categories.find((c) => c.id === form.categoryId) ?? null,
    uploads, isNew, lines, live, starting, failed, unsupported,
    /** Whether the form differs from what was last saved (Save changes). */
    changed: !same(form, saved),
    saving: add.isPending || save.isPending,
    offered: offered !== null,
    addFiles,
    retryUpload: runUpload,
    dismissUpload: dropUpload,
    removePicture: (url: string) => setForm((f) => ({ ...f, pictures: f.pictures.filter((p) => p.url !== url) })),
    fill,
    setName: (value: string) => {
      const name = value.trim().slice(0, LIMITS.name);
      if (name !== form.name) setForm((f) => ({ ...f, name, details: own("name")(f) }));
    },
    setProductType: (productType: string) => {
      if (productType !== form.productType) setForm((f) => ({ ...f, productType, details: own("productType")(f) }));
    },
    setFixed: (key: string, value: string) => setForm((f) => ({ ...f, details: setFixedAnswer(f.details, key, value) })),
    addValue: (key: string, value: string) => setForm((f) => ({ ...f, details: addAnswer(f.details, key, value) })),
    removeValue: (key: string, value: string) => setForm((f) => ({ ...f, details: removeAnswer(f.details, key, value) })),
    submit,
    acceptOffer: () => { if (offered) put(offered); setOffered(null); },
    declineOffer: () => setOffered(null),
  };
}
