import * as z from "zod";
import { PRODUCT_PICTURES_MAX } from "./constants";

/** Where an answer came from. `brand_kb` is only on answers saved before D681; nothing writes it now. */
export type AnswerSource = "page" | "pictures" | "suggested" | "you" | "brand_kb";
/** What a reading can give as a source. */
export type ReadSource = "page" | "pictures" | "suggested";
/** The product's page and the read that brought its words and pictures (D682, D685). */
export type ProductPage = { url: string; jobId: string };
export type FixedAnswer = { value: string; source: AnswerSource | null; found: string };
export type VariableAnswer = { values: Array<{ value: string; source: AnswerSource }>; removed: string[] };
export type ProductDetails = {
  fixed: Record<string, FixedAnswer>;
  variable: Record<string, VariableAnswer>;
  own: { name: boolean; productType: boolean };
  /** What a reel may say about it (D684): a list like any other, never suggested. */
  maySay: VariableAnswer;
};
export type ProductPicture = { url: string };
export type ClientProduct = {
  id: string; clientId: string; categoryId: string; name: string; productType: string;
  pictures: ProductPicture[]; details: ProductDetails; page: ProductPage | null;
};
export type ProductSummary = { id: string; name: string; categoryName: string; productType: string; pictureUrl: string | null };
export type ProductRead =
  | {
      supported: true; categoryId: string; name: string; productType: string;
      fixed: Record<string, { value: string; source: ReadSource }>;
      variable: Record<string, Array<{ value: string; source: ReadSource }>>;
      maySay: Array<{ value: string; source: "page" | "pictures" }>;
    }
  /** `kind` is what the reading took the product to be ("coffee mug"); a reading made before it was kept has none. */
  | { supported: false; categories: string[]; kind?: string };

/** `fixed` and `value` are what a person may type and what a reading may give. `keptLine` and
 *  `keptValue` are what is kept on a save: enough for an answer converted when its detail's tick
 *  changed, so nothing is lost (a full list joined into one line; a full line as one list value). */
export const LIMITS = { name: 80, kind: 40, fixed: 300, value: 80, values: 12, claim: 160, claims: 12, suggestTo: 3, keptLine: 12 * 80 + 11 * 2, keptValue: 300 } as const;
export const SOURCE_LABEL: Record<AnswerSource, string> = { page: "Product page", pictures: "Pictures", suggested: "Suggested", you: "You", brand_kb: "Brand KB" };
export const NOT_FOUND = "Not found";

const source = z.enum(["page", "pictures", "suggested", "you", "brand_kb"]);
const list = z.object({ values: z.array(z.object({ value: z.string(), source })), removed: z.array(z.string()) });
const DetailsSchema = z.object({
  fixed: z.record(z.string(), z.object({ value: z.string(), source: source.nullable(), found: z.string() })),
  variable: z.record(z.string(), list),
  own: z.object({ name: z.boolean(), productType: z.boolean() }),
  maySay: list.default({ values: [], removed: [] }),
});

export const ProductFormSchema = z.object({
  categoryId: z.string(),
  name: z.string().trim().min(1, "Give the product a name.").max(LIMITS.name, `Keep it under ${LIMITS.name} characters.`),
  productType: z.string().trim().min(1, "Pick the product type."),
  pictures: z.array(z.object({ url: z.string().min(1) })).min(1, "Add at least one picture.").max(PRODUCT_PICTURES_MAX, "That is too many pictures."),
  details: DetailsSchema,
  page: z.object({ url: z.url(), jobId: z.uuid() }).nullable().default(null),
});
export type ProductForm = z.infer<typeof ProductFormSchema>;
