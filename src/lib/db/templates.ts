import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";
import { fieldKeyFor, withFieldKeys } from "@/lib/templates/fields";
import { CATEGORY_COLUMNS, CONCEPT_COLUMNS, toCategory, toConcept } from "@/lib/templates/rows";
import type { CategoryForm, ConceptForm, ScaffoldField, TemplateCategory, TemplateConcept } from "@/lib/templates/schema";

// Reel templates (migration 0119): platform-wide categories and their concepts. Read and written
// only by Admin › Templates, through the service role. Each read is one query.

const CATEGORIES = "template_categories";
const CONCEPTS = "template_concepts";

type Row = Record<string, unknown>;

/** A new category asks one thing until its list is written (a category can't be saved with none). */
const STARTER_FIELD: ScaffoldField = { key: "what_it_is", name: "What it is", hint: "One line: the product", changes: false, suggest: false };

export type TemplateCategorySummary = TemplateCategory & { conceptCount: number; clipCount: number };

/** Every category with how many concepts it has and how many of them have a video. One query. */
export async function listTemplateCategories(): Promise<TemplateCategorySummary[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(CATEGORIES)
    .select(`${CATEGORY_COLUMNS}, ${CONCEPTS}(id, clip_url)`)
    .order("sort", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Row[]).map((row) => {
    const concepts = (row[CONCEPTS] ?? []) as { clip_url: string | null }[];
    return { ...toCategory(row), conceptCount: concepts.length, clipCount: concepts.filter((c) => c.clip_url).length };
  });
}

/** The categories that are switched on, in order, with no concepts. One query. */
export async function listActiveTemplateCategories(): Promise<TemplateCategory[]> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(CATEGORIES)
    .select(CATEGORY_COLUMNS)
    .eq("active", true)
    .order("sort", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return ((data ?? []) as Row[]).map(toCategory);
}

/** One category without its concepts, or null when it isn't there. One query. */
/** The example clip of each concept that has one. One read for a page of reels. */
export async function conceptClipUrls(conceptIds: string[]): Promise<Map<string, string>> {
  const clips = new Map<string, string>();
  if (conceptIds.length === 0) return clips;
  const { data, error } = await createServerSupabase().from(CONCEPTS).select("id, clip_url").in("id", conceptIds);
  if (error) throw error;
  for (const row of (data ?? []) as { id: string; clip_url: string | null }[]) if (row.clip_url) clips.set(row.id, row.clip_url);
  return clips;
}

export async function getTemplateCategoryOnly(id: string): Promise<TemplateCategory | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase.from(CATEGORIES).select(CATEGORY_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? toCategory(data as Row) : null;
}

/** A category with its concepts in order, or null when it isn't there. One query. */
export async function getTemplateCategory(id: string): Promise<{ category: TemplateCategory; concepts: TemplateConcept[] } | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from(CATEGORIES)
    .select(`${CATEGORY_COLUMNS}, ${CONCEPTS}(${CONCEPT_COLUMNS})`)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Row;
  const concepts = ((row[CONCEPTS] ?? []) as Row[]).map(toConcept).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  return { category: toCategory(row), concepts };
}

/** Adds a category, switched off, and returns its id. */
export async function addTemplateCategory(name: string, userId: string): Promise<string> {
  const supabase = createServerSupabase();
  const existing = await supabase.from(CATEGORIES).select("key");
  if (existing.error) throw existing.error;
  const keys = ((existing.data ?? []) as { key: string }[]).map((r) => r.key);
  const { data, error } = await supabase
    .from(CATEGORIES)
    .insert({ key: fieldKeyFor(name, keys), name, active: false, fields: [STARTER_FIELD], rules: [], sort: keys.length, updated_by: userId })
    .select("id")
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function saveTemplateCategory(form: CategoryForm, userId: string): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from(CATEGORIES)
    .update({
      name: form.name,
      active: form.active,
      product_types: form.productTypes,
      fields: withFieldKeys(form.fields),
      rules: form.rules,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", form.id);
  if (error) throw error;
}

/** Inserts a new concept at the end of its category, or updates an existing one. Returns its id. */
export async function saveTemplateConcept(form: ConceptForm, userId: string): Promise<string> {
  const supabase = createServerSupabase();
  const values = {
    name: form.name,
    idea: form.idea,
    camera_story: form.cameraStory,
    feel: form.feel,
    clip_url: form.clipUrl,
    source: form.source,
    product_types: form.productTypes,
    on_screen: form.onScreen,
    sound: form.sound,
    length_seconds: form.lengthSeconds,
    beats: form.beats,
    left_out: form.leftOut,
    active: form.active,
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  if (form.id) {
    const { data, error } = await supabase.from(CONCEPTS).update(values).eq("id", form.id).eq("category_id", form.categoryId).select("id").single();
    if (error) throw error;
    return (data as { id: string }).id;
  }
  const last = await supabase.from(CONCEPTS).select("sort").eq("category_id", form.categoryId).order("sort", { ascending: false }).limit(1);
  if (last.error) throw last.error;
  const sort = ((last.data ?? []) as { sort: number }[])[0]?.sort ?? -1;
  const { data, error } = await supabase.from(CONCEPTS).insert({ ...values, category_id: form.categoryId, sort: sort + 1 }).select("id").single();
  if (error) throw error;
  return (data as { id: string }).id;
}
