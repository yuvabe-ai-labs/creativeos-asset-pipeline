import * as z from "zod";
import { PRODUCT_PICTURES_MAX } from "./constants";

export type AnswerSource = "pictures" | "brand_kb" | "you";
export type FixedAnswer = { value: string; source: AnswerSource | null; found: string };
export type VariableAnswer = { values: Array<{ value: string; source: AnswerSource }>; removed: string[] };
export type ProductDetails = {
  fixed: Record<string, FixedAnswer>;
  variable: Record<string, VariableAnswer>;
  own: { name: boolean; productType: boolean };
};
export type ProductPicture = { url: string };
export type ClientProduct = {
  id: string; clientId: string; categoryId: string; name: string; productType: string;
  pictures: ProductPicture[]; details: ProductDetails;
};
export type ProductSummary = { id: string; name: string; categoryName: string; productType: string; pictureUrl: string | null };
export type ProductRead =
  | {
      supported: true; categoryId: string; name: string; productType: string;
      fixed: Record<string, { value: string; source: "pictures" | "brand_kb" }>;
      variable: Record<string, Array<{ value: string; source: "pictures" | "brand_kb" }>>;
    }
  | { supported: false; categories: string[] };

export const LIMITS = { name: 80, fixed: 300, value: 80, values: 12 } as const;
export const SOURCE_LABEL: Record<AnswerSource, string> = { pictures: "Pictures", brand_kb: "Brand KB", you: "You" };
export const NOT_FOUND = "Not found";

const source = z.enum(["pictures", "brand_kb", "you"]);
const DetailsSchema = z.object({
  fixed: z.record(z.string(), z.object({ value: z.string(), source: source.nullable(), found: z.string() })),
  variable: z.record(z.string(), z.object({
    values: z.array(z.object({ value: z.string(), source })),
    removed: z.array(z.string()),
  })),
  own: z.object({ name: z.boolean(), productType: z.boolean() }),
});

export const ProductFormSchema = z.object({
  categoryId: z.string(),
  name: z.string().trim().min(1, "Give the product a name.").max(LIMITS.name, `Keep it under ${LIMITS.name} characters.`),
  productType: z.string().trim().min(1, "Pick the product type."),
  pictures: z.array(z.object({ url: z.string().min(1) })).min(1, "Add at least one picture.").max(PRODUCT_PICTURES_MAX, "That is too many pictures."),
  details: DetailsSchema,
});
export type ProductForm = z.infer<typeof ProductFormSchema>;
