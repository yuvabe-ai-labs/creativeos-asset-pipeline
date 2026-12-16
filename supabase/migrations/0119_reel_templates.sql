-- Reel templates: categories and their concepts (D649–D651, D653, D655).
-- Spec: docs/superpowers/specs/2026-12-09-template-reels-design.md §4, §5, §9
--
-- template_categories: a kind of product (Skin first) and what it asks about every product. Its
-- fields are an ordered list saved together, so they are one jsonb array; each has a stable key
-- that products store answers under and concepts refer to. Platform-wide, like ai_models: no org_id.
-- template_concepts: a format of reel within a category, drafted from one video and checked by a
-- super admin: its beats, and the variables it uses with the value its video shows. A row of its
-- own because each is switched on and off, has a clip and is edited alone. length_seconds is the
-- example clip's length; reels written from a concept are about 20 s whatever it says (D655).
-- A draft read from a video is not stored here: it is a background_jobs result until saved (D650).

create table if not exists template_categories (
  id            uuid primary key default gen_random_uuid(),
  key           text not null unique check (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  name          text not null,
  active        boolean not null default false,
  product_types text[] not null default '{}',
  fields        jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array'),
  sort          int not null default 0,
  updated_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists template_categories_sort_idx on template_categories (sort);

create table if not exists template_concepts (
  id             uuid primary key default gen_random_uuid(),
  category_id    uuid not null references template_categories(id) on delete cascade,
  name           text not null,
  idea           text not null,
  clip_url       text,
  product_types  text[] not null default '{}',
  on_screen      text not null check (on_screen in ('person', 'hands', 'none')),
  sound          text not null default 'voice' check (sound in ('voice', 'music')),
  length_seconds int not null check (length_seconds between 5 and 60),
  beats          jsonb not null default '[]'::jsonb check (jsonb_typeof(beats) = 'array'),
  variables      jsonb not null default '[]'::jsonb check (jsonb_typeof(variables) = 'array'),
  active         boolean not null default true,
  sort           int not null default 0,
  updated_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (category_id, name)
);
create index if not exists template_concepts_category_sort_idx on template_concepts (category_id, sort);

-- The app reads and writes through the service-role client. No policies: default deny.
alter table template_categories enable row level security;
alter table template_concepts enable row level security;

-- ── Skin, seeded switched off. Re-running never overwrites a super admin's edits. ──
insert into template_categories (key, name, active, product_types, fields, sort)
values (
  'skin', 'Skin', false,
  array['Night cream', 'Face cream', 'Moisturiser', 'Serum', 'Sunscreen', 'Face wash', 'Face mask', 'Toner']::text[],
  $j$[
    {"key": "what_it_is", "name": "What it is", "hint": "One line: the product and its strength", "kind": "fixed"},
    {"key": "product_type", "name": "Product type", "hint": "One of the category's product types", "kind": "fixed"},
    {"key": "key_ingredient", "name": "Key ingredient", "hint": "The actives named on the pack", "kind": "fixed"},
    {"key": "routine_step", "name": "Routine step", "hint": "Morning or night, and where in the routine", "kind": "fixed"},
    {"key": "cant_claim", "name": "Can't claim", "hint": "Words and claims to avoid for this product", "kind": "fixed"},
    {"key": "where_to_buy", "name": "Where to buy", "hint": "The shop named in the outro", "kind": "fixed"},
    {"key": "concern", "name": "Concern", "hint": "Each skin concern it answers", "kind": "variable"},
    {"key": "skin_type", "name": "Skin type", "hint": "Each skin type it suits", "kind": "variable"},
    {"key": "moment_of_use", "name": "Moment of use", "hint": "When and where it is used, as a scene", "kind": "variable"},
    {"key": "visible_on_camera", "name": "Visible on camera", "hint": "What a 2–3 s shot can show", "kind": "variable"},
    {"key": "who", "name": "Who", "hint": "Kinds of person within the brand's audience", "kind": "variable"}
  ]$j$::jsonb,
  0
)
on conflict (key) do nothing;

-- No clip yet, so no time on any beat and no example value on any variable. An empty
-- product_types means the concept suits every type the category covers.
insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Night routine', 'The last step before bed, at the mirror.', array['Night cream', 'Face cream', 'Moisturiser', 'Serum']::text[], 'person', 'voice', 20,
  $j$[
    {"label": "HOOK", "shot": "close-up, the avatar at the mirror with the product", "at": null, "variables": ["moment_of_use", "who"]},
    {"label": "INTRO", "shot": "close crop of the concern on skin", "at": null, "variables": ["concern"]},
    {"label": "STORY", "shot": "product hero on the vanity", "at": null, "variables": []},
    {"label": "STEP", "shot": "macro, the scoop and the blend", "at": null, "variables": ["visible_on_camera"]},
    {"label": "PAYOFF", "shot": "face close-up, calm finish", "at": null, "variables": []},
    {"label": "OUTRO", "shot": "product and logo lockup", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "moment_of_use", "example": ""}, {"key": "who", "example": ""}, {"key": "concern", "example": ""}, {"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  0
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Texture close-up', 'Macro on the cream, the scoop, the blend.', '{}'::text[], 'hands', 'voice', 20,
  $j$[
    {"label": "HOOK", "shot": "macro, the lid opens", "at": null, "variables": []},
    {"label": "STEP", "shot": "scoop on a fingertip", "at": null, "variables": ["visible_on_camera"]},
    {"label": "BODY", "shot": "extreme macro of the texture", "at": null, "variables": ["visible_on_camera"]},
    {"label": "STEP", "shot": "blend on the back of the hand", "at": null, "variables": ["visible_on_camera"]},
    {"label": "PAYOFF", "shot": "skin finish, close", "at": null, "variables": ["visible_on_camera"]},
    {"label": "OUTRO", "shot": "product and logo lockup", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  1
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Mirror talk', 'To camera: the concern, the product, the feel.', '{}'::text[], 'person', 'voice', 20,
  $j$[
    {"label": "HOOK", "shot": "avatar to camera, the concern", "at": null, "variables": ["who", "concern"]},
    {"label": "INTRO", "shot": "close-up of the concern", "at": null, "variables": ["concern", "skin_type"]},
    {"label": "STORY", "shot": "product held to camera", "at": null, "variables": []},
    {"label": "STEP", "shot": "applies while talking", "at": null, "variables": ["visible_on_camera"]},
    {"label": "PAYOFF", "shot": "to camera, how it feels", "at": null, "variables": ["visible_on_camera"]},
    {"label": "OUTRO", "shot": "product, logo and where to buy", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "who", "example": ""}, {"key": "concern", "example": ""}, {"key": "skin_type", "example": ""}, {"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  2
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Ingredient spotlight', 'The key ingredient named and shown.', '{}'::text[], 'hands', 'voice', 20,
  $j$[
    {"label": "HOOK", "shot": "ingredient name over a macro", "at": null, "variables": ["concern"]},
    {"label": "INTRO", "shot": "the ingredient shown", "at": null, "variables": []},
    {"label": "STORY", "shot": "product hero", "at": null, "variables": []},
    {"label": "STEP", "shot": "texture macro", "at": null, "variables": ["visible_on_camera"]},
    {"label": "BODY", "shot": "hand applies", "at": null, "variables": ["visible_on_camera"]},
    {"label": "OUTRO", "shot": "product and logo lockup", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "concern", "example": ""}, {"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  3
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Morning routine', 'Getting ready, the step, out the door.', array['Sunscreen', 'Moisturiser', 'Face wash', 'Serum']::text[], 'person', 'voice', 20,
  $j$[
    {"label": "HOOK", "shot": "getting ready at the mirror", "at": null, "variables": ["moment_of_use", "who"]},
    {"label": "STEP", "shot": "applies", "at": null, "variables": ["concern"]},
    {"label": "BODY", "shot": "the finish in daylight", "at": null, "variables": ["visible_on_camera"]},
    {"label": "PAYOFF", "shot": "heading out the door", "at": null, "variables": ["moment_of_use"]},
    {"label": "OUTRO", "shot": "product and logo lockup", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "moment_of_use", "example": ""}, {"key": "who", "example": ""}, {"key": "concern", "example": ""}, {"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  4
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

insert into template_concepts (category_id, name, idea, product_types, on_screen, sound, length_seconds, beats, variables, sort)
select id, 'Product hero, no voice', 'Clean macro shots and a logo lockup.', '{}'::text[], 'hands', 'music', 20,
  $j$[
    {"label": "HOOK", "shot": "macro of the pack", "at": null, "variables": []},
    {"label": "INTRO", "shot": "a dollop on the back of a hand", "at": null, "variables": ["visible_on_camera"]},
    {"label": "STORY", "shot": "product centred, clean negative space", "at": null, "variables": []},
    {"label": "STEP", "shot": "hand blends it", "at": null, "variables": ["visible_on_camera"]},
    {"label": "BODY", "shot": "extreme macro of the surface", "at": null, "variables": ["visible_on_camera"]},
    {"label": "PAYOFF", "shot": "moisturised skin, close", "at": null, "variables": ["visible_on_camera"]},
    {"label": "OUTRO", "shot": "logo lockup", "at": null, "variables": []}
  ]$j$::jsonb,
  $j$[{"key": "visible_on_camera", "example": ""}]$j$::jsonb,
  5
from template_categories where key = 'skin'
on conflict (category_id, name) do nothing;

notify pgrst, 'reload schema';
