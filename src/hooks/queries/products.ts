"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { productsService } from "@/services/products.service";
import type { ClientProduct, ProductForm } from "@/lib/products/schema";
import type { ReadStatus } from "@/lib/products/read/types";
import { isReadingLive } from "@/lib/products/read/view";
import { isPageLive } from "@/lib/products/page/view";
import { pollWhileLive, retryDraftStatus } from "./template-drafts";

// A brand's products and the reading of their pictures, through TanStack Query (D300). The keys
// are built here and nowhere else.
export const productKeys = {
  list: (clientId: string) => ["products", clientId, "list"] as const,
  detail: (clientId: string, productId: string) => ["products", clientId, "detail", productId] as const,
  reading: (clientId: string, jobId: string) => ["products", clientId, "reading", jobId] as const,
  /** Every page read of the brand: what a save refreshes. */
  pages: (clientId: string) => ["products", clientId, "page"] as const,
  page: (clientId: string, jobId: string) => ["products", clientId, "page", jobId] as const,
};

/** When to check a reading again: the same rule as a concept's reading (live, through blips, until lost). */
export function productReadPollMs(data: ReadStatus | undefined, error: unknown): number | false {
  return pollWhileLive(isReadingLive(data), error);
}

export const retryProductReading = retryDraftStatus;

export function useProducts(clientId: string, { enabled = true }: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: productKeys.list(clientId),
    queryFn: async () => (await productsService.list(clientId)).products,
    enabled,
  });
}

export function useProduct(clientId: string, productId: string, initialData?: ClientProduct) {
  return useQuery({
    queryKey: productKeys.detail(clientId, productId),
    queryFn: async () => (await productsService.get(clientId, productId)).product,
    initialData,
  });
}

export function useAddProduct(clientId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: ProductForm) => productsService.add(clientId, form),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.pages(clientId) }); // its unchosen pictures are gone now
      return queryClient.invalidateQueries({ queryKey: productKeys.list(clientId) });
    },
  });
}

export function useSaveProduct(clientId: string, productId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (form: ProductForm) => productsService.save(clientId, productId, form),
    onSuccess: (_data, form) => {
      queryClient.setQueryData<ClientProduct>(productKeys.detail(clientId, productId), { ...form, id: productId, clientId });
      void queryClient.invalidateQueries({ queryKey: productKeys.pages(clientId) }); // its unchosen pictures are gone now
      return queryClient.invalidateQueries({ queryKey: productKeys.list(clientId) });
    },
  });
}

export function useUploadProductPicture(clientId: string) {
  return useMutation({
    mutationFn: ({ file, onProgress }: { file: File; onProgress?: (percent: number) => void }) => productsService.uploadPicture(clientId, file, onProgress),
  });
}

export function useStartProductReading(clientId: string) {
  return useMutation({ mutationFn: (body: { pictures: string[]; pageJobId: string | null }) => productsService.startReading(clientId, body) });
}

/** A reading's status, line and (once it succeeds) result. Polled until the reading ends. */
export function useProductReadingStatus(clientId: string, jobId: string | null) {
  return useQuery({
    queryKey: productKeys.reading(clientId, jobId ?? ""),
    queryFn: () => productsService.readingStatus(clientId, jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => productReadPollMs(q.state.data, q.state.error),
    retry: retryProductReading,
  });
}

export function useStartProductPage(clientId: string) {
  return useMutation({ mutationFn: (url: string) => productsService.startPage(clientId, url) });
}

/** A page read's status, line and (once it succeeds) pictures. Polled until the read ends. */
export function useProductPageStatus(clientId: string, jobId: string | null) {
  return useQuery({
    queryKey: productKeys.page(clientId, jobId ?? ""),
    queryFn: () => productsService.pageStatus(clientId, jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (q) => pollWhileLive(isPageLive(q.state.data), q.state.error),
    retry: retryDraftStatus,
  });
}
