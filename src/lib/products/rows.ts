import { emptyDetails } from "./answers";
import type { AnswerSource, ClientProduct, FixedAnswer, ProductDetails, ProductPicture, ProductSummary, VariableAnswer } from "./schema";

// client_products rows (migration 0125) to the app's types. jsonb is read loosely: a value that is
// not the expected shape becomes empty, never a crash on the product page.

export const PRODUCT_COLUMNS = "id, client_id, category_id, name, product_type, pictures, details, page_url, page_job_id";
export const SUMMARY_COLUMNS = "id, name, product_type, pictures, template_categories(name)";

type Row = Record<string, unknown>;
const isObj = (v: unknown): v is Row => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const SOURCES: readonly unknown[] = ["page", "pictures", "suggested", "you", "brand_kb"];
const source = (v: unknown): AnswerSource | null => (SOURCES.includes(v) ? (v as AnswerSource) : null);

function toPictures(v: unknown): ProductPicture[] {
  if (!Array.isArray(v)) return [];
  return v.filter((p): p is Row => isObj(p) && typeof p.url === "string" && p.url !== "").map((p) => ({ url: p.url as string }));
}

function toList(r: unknown): VariableAnswer {
  const row = isObj(r) ? r : {};
  const values = (Array.isArray(row.values) ? row.values : [])
    .filter((x): x is Row => isObj(x) && typeof x.value === "string" && source(x.source) !== null)
    .map((x) => ({ value: x.value as string, source: source(x.source) as AnswerSource }));
  const removed = Array.isArray(row.removed) ? row.removed.filter((x): x is string => typeof x === "string") : [];
  return { values, removed };
}

export function toDetails(v: unknown): ProductDetails {
  const out = emptyDetails();
  if (!isObj(v)) return out;
  if (isObj(v.fixed)) {
    for (const [k, a] of Object.entries(v.fixed)) {
      if (!isObj(a) || typeof a.value !== "string") continue;
      const answer: FixedAnswer = { value: a.value, source: source(a.source), found: str(a.found) };
      out.fixed[k] = answer;
    }
  }
  if (isObj(v.variable)) {
    for (const [k, r] of Object.entries(v.variable)) {
      out.variable[k] = toList(r);
    }
  }
  out.maySay = toList(v.maySay);
  if (isObj(v.own)) out.own = { name: v.own.name === true, productType: v.own.productType === true };
  return out;
}

export function toProduct(row: Row): ClientProduct {
  return {
    id: str(row.id), clientId: str(row.client_id), categoryId: str(row.category_id), name: str(row.name),
    productType: str(row.product_type), pictures: toPictures(row.pictures), details: toDetails(row.details),
    page: str(row.page_url) && str(row.page_job_id) ? { url: str(row.page_url), jobId: str(row.page_job_id) } : null,
  };
}

export function toSummary(row: Row): ProductSummary {
  const embed = Array.isArray(row.template_categories) ? row.template_categories[0] : row.template_categories;
  return {
    id: str(row.id), name: str(row.name), categoryName: isObj(embed) ? str(embed.name) : "",
    productType: str(row.product_type), pictureUrl: toPictures(row.pictures)[0]?.url ?? null,
  };
}
