-- Reel templates, reworked: a concept is a shot sheet read from a video (D662, D663, D666, D668).
-- Spec: docs/superpowers/specs/2026-12-18-template-reels-rework-design.md
--
-- template_categories: gains `rules`, the short list of things true of every reel in the category.
-- Its details (the `fields` array) lose `kind` (fixed or variable) and gain `changes`: true when the
-- detail gives each idea its own angle (Skin: who, concern, moment of use). Skin drops Skin type and
-- Routine step, leaving nine details, and gets its five rules.
-- template_concepts: gains `camera_story` and `feel` (read from the video), `left_out` (what the
-- reading did not put in the sheet) and `source` (the pin a video came from: url, by, title,
-- description; null for an upload). Loses `variables`: a concept no longer names any detail.
-- No concept saved so far has a shot sheet, so all of them are deleted and every category is
-- switched off until it has a new one (D668). Their videos stay in storage, unused.
--
-- The block that deletes and rewrites runs once: it is skipped when `variables` is already gone.

alter table template_categories add column if not exists rules text[] not null default '{}';
alter table template_concepts add column if not exists camera_story text not null default '';
alter table template_concepts add column if not exists feel text not null default '';
alter table template_concepts add column if not exists left_out text[] not null default '{}';
alter table template_concepts add column if not exists source jsonb
  check (source is null or jsonb_typeof(source) = 'object');

-- Everything below runs once: it is skipped when template_concepts.variables is already gone.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'template_concepts' and column_name = 'variables') then
    -- No concept saved so far has a shot sheet (D668): seeded or drafted, all go.
    delete from template_concepts;
    update template_categories set active = false;

    -- Skin: nine details, three of them changing between ideas, and its five rules.
    update template_categories c set
      fields = (select coalesce(jsonb_agg((f - 'kind') || jsonb_build_object('changes', f->>'key' in ('who', 'concern', 'moment_of_use')) order by ord), '[]'::jsonb)
                from jsonb_array_elements(c.fields) with ordinality as t(f, ord)
                where f->>'key' not in ('skin_type', 'routine_step')),
      rules = array[
        'Show the steps in the order the product is truly used.',
        'If it goes on the face, show the face.',
        'Only what a camera can see. No claims the picture can''t show.',
        'With the sound off, it is still clear what kind of product this is.',
        'Say a product fact only in a spoken line, only if it is in the product''s details, and in plain words. Never as ad copy.'
      ]
    where c.key = 'skin';

    -- Any other category: a variable detail becomes one that changes between ideas.
    update template_categories c set
      fields = (select coalesce(jsonb_agg((f - 'kind') || jsonb_build_object('changes', f->>'kind' = 'variable') order by ord), '[]'::jsonb)
                from jsonb_array_elements(c.fields) with ordinality as t(f, ord))
    where c.key <> 'skin';

    alter table template_concepts drop column variables;
  end if;
end $$;

notify pgrst, 'reload schema';
