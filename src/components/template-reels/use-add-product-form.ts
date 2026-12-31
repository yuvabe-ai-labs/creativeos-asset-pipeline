"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import type { StatusLine } from "@/lib/journey/thread/schema";
import { addClaim, addValue as addAnswer, removeClaim, removeValue as removeAnswer, setFixed as setFixedAnswer } from "@/lib/products/answers";
import { READ_FAILED } from "@/lib/products/constants";
import { ideasPath } from "@/lib/reels/constants";
import {
  addressAfterSave, addressWith, applyReading, emptyProductForm, formFromProduct, isReadingLive, mayStartReading, readingLandsAtOnce, readingLines, readingStarting, pendingStartFor,
  toProductForm, unsupportedLine, type PendingStart, type ProductFormState,
} from "@/lib/products/read/view";
import { LIMITS, type ClientProduct, type ProductRead } from "@/lib/products/schema";
import type { TemplateCategory } from "@/lib/templates/schema";
import { useAddProduct, useProductReadingStatus, useSaveProduct, useStartProductReading } from "@/hooks/queries/products";
import { isDraftLost } from "@/hooks/queries/template-drafts";
import { PICTURES_FULL, landPage, togglePicture } from "@/lib/products/page/choose";
import { usePictureUploads } from "./use-picture-uploads";
import { useProductPage } from "./use-product-page";

type Read = Extract<ProductRead, { supported: true }>;
type Offer = { read: Read; category: TemplateCategory };

const formFromCategory = (product: ClientProduct, category: TemplateCategory | undefined) =>
  formFromProduct(product, category?.name ?? "", category?.fields); // the one place a saved product's answers are converted

const same = (a: ProductFormState, b: ProductFormState) => JSON.stringify(toProductForm(a)) === JSON.stringify(toProductForm(b));

/** Everything the Add a product page does: its form, the pictures' uploads, the product's page
 *  (use-product-page), the reading (its job id lives in the address as `?job=`, as a concept's
 *  does) and saving. A finished reading goes straight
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
  const searchParams = useSearchParams();
  const jobId = searchParams.get("job");
  const pageParam = searchParams.get("page");
  const isNew = product === null;
  const [form, setForm] = useState<ProductFormState>(() =>
    product ? formFromCategory(product, categories.find((c) => c.id === product.categoryId)) : emptyProductForm());
  const [saved, setSaved] = useState(form); // what was last saved (a new product: nothing yet)
  const [baseline, setBaseline] = useState(form); // what was last saved or read
  const [pendingStart, setPendingStart] = useState<PendingStart | null>(null); // started here, not in the address yet
  const address = useRef(jobId); // the address's job now, for the start's answer
  useEffect(() => { address.current = jobId; }, [jobId]);
  const [offered, setOffered] = useState<Offer | null>(null);
  const startedHere = useRef(new Set<string>());
  const startedFrom = useRef<ProductFormState | null>(null); // the form when this page last started a reading
  const handled = useRef<{ seeded: string | null; applied: string | null }>({ seeded: null, applied: null });

  const pictures = usePictureUploads(clientId, {
    have: form.pictures.length,
    onUploaded: (url) => setForm((f) => ({ ...f, pictures: [...f.pictures, { url }] })),
  });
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
  const lost = Boolean(jobId) && isDraftLost(status.error); // the reading can no longer be found
  // Starting until the address moves on: until then it still names the old reading.
  const pending = pendingStartFor(pendingStart, jobId);
  if (pending !== pendingStart) setPendingStart(pending); // the address moved on: forget it (set during render, as React advises)
  const starting = readingStarting(start.isPending, pending);
  const failed = !starting && (start.isError || lost || data?.status === "failed");
  const live = starting || (Boolean(jobId) && !failed && isReadingLive(data));
  let lines: StatusLine[] = [];
  if (!starting && start.isError) lines = [{ text: start.error.message, state: "failed" }];
  else if (lost) lines = [{ text: READ_FAILED, state: "failed" }];
  else if (starting || jobId) lines = readingLines(starting ? undefined : data, starting);
  const read = !starting && jobId && data?.status === "succeeded" ? data.read : null;
  const unsupported = !read ? null
    : !read.supported ? unsupportedLine(read.categories, read.kind)
      : categories.some((c) => c.id === read.categoryId) ? null : unsupportedLine(categories.filter((c) => c.active).map((c) => c.name));

  const again = useRef(false); // the page being read is the one whose pictures were already offered
  const page = useProductPage({
    clientId, productId: product?.id ?? null, saved: form.page, readingLive: live,
    // The form keeps the page it holds until the new read arrives (Fill in details waits for it
    // meanwhile): a read that fails then costs the product nothing. Another link on a product
    // still being added is another product: the screen starts over (startsOver holds the rule).
    onStarted: (same, fresh) => {
      again.current = same;
      if (!fresh) return;
      const empty = emptyProductForm();
      setForm(empty);
      setBaseline(empty);
      setSaved(empty);
      setOffered(null);
      startedFrom.current = null;
    },
    // The page and the app's first guess at its pictures land in the form, and in the baseline:
    // leaving loses nothing typed (landPage holds the rules).
    onArrived: (read, offeredPictures, mine) => {
      const how = { mine, again: again.current, isNew, hasReading: Boolean(jobId) };
      setForm((f) => landPage(f, read, offeredPictures, how));
      setBaseline((b) => landPage(b, read, offeredPictures, how));
    },
  });

  function fill() {
    if (!mayStartReading({ starting, live, pictures: form.pictures.length, uploading: pictures.uploading, pageLive: page.live })) return;
    startedFrom.current = form;
    start.mutate({ pictures: form.pictures.map((p) => p.url), pageJobId: form.page?.jobId ?? null }, {
      onSuccess: ({ jobId: next }) => {
        startedHere.current.add(next);
        setPendingStart({ job: next, from: address.current });
        router.replace(addressWith(pathname, { job: next, page: pageParam }), { scroll: false });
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
          router.replace(ideasPath(clientSlug, id)); // step 2: its concept and ideas
        },
        onError: (e) => toast.error(e.message),
      });
    } else {
      save.mutate(body, { onSuccess: () => {
        done();
        toast.success("Saved");
        const next = addressAfterSave(pathname, jobId, pageParam); // its reading is in the form now; a reload must not offer it again
        if (next) router.replace(next, { scroll: false });
      }, onError: (e) => toast.error(e.message) });
    }
  }

  return {
    form, page,
    category: categories.find((c) => c.id === form.categoryId) ?? null,
    uploads: pictures.uploads, isNew, lines,
    /** Step 2 for a saved product; null until it is added. */
    nextPath: product ? ideasPath(clientSlug, product.id) : null, live, starting, failed, unsupported,
    /** Whether the form differs from what was last saved (Save changes). */
    changed: !same(form, saved),
    /** Answers not yet saved or read in (leaving would lose them). */
    dirty,
    saving: add.isPending || save.isPending,
    offered: offered !== null,
    addFiles: pictures.addFiles,
    retryUpload: pictures.retry,
    dismissUpload: pictures.dismiss,
    removePicture: (url: string) => setForm((f) => ({ ...f, pictures: f.pictures.filter((p) => p.url !== url) })),
    /** Ticks or unticks one of the page's pictures; one more than a product holds is refused. */
    togglePagePicture: (url: string) => {
      const next = togglePicture(form.pictures, url);
      if (next) setForm((f) => ({ ...f, pictures: next }));
      else toast.error(PICTURES_FULL);
    },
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
    addClaim: (value: string) => setForm((f) => ({ ...f, details: addClaim(f.details, value) })),
    removeClaim: (value: string) => setForm((f) => ({ ...f, details: removeClaim(f.details, value) })),
    submit,
    acceptOffer: () => { if (offered) put(offered); setOffered(null); },
    declineOffer: () => setOffered(null),
  };
}
