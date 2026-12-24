-- A brand's products (D668, D669).
-- Spec: docs/superpowers/specs/2026-12-17-template-reels-add-product-design.md
--
-- client_products: a product a brand sells, reused by every reel made from a template. It belongs to
-- one category (template_categories) and the category is never changed once the product exists,
-- because every detail on it is one of that category's fields; the product type can be changed.
-- Its pictures and its details are jsonb on the row because they are loaded, ordered and saved
-- together with the product, as a category's fields are (D657):
--   pictures: [{ "url": string }] in display order.
--   details:  { "fixed":    { [fieldKey]: { "value", "source", "found" } },
--               "variable": { [fieldKey]: { "values": [{ "value", "source" }], "removed": [string] } },
--               "own":      { "name": bool, "productType": bool } }
--             where source is "pictures" | "brand_kb" | "you" | null.
-- Two products of one brand cannot share a name (case ignored).

create table if not exists client_products (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references organizations(id),
  client_id    uuid not null,
  category_id  uuid not null references template_categories(id) on delete restrict,
  name         text not null,
  product_type text not null,
  pictures     jsonb not null default '[]'::jsonb check (jsonb_typeof(pictures) = 'array'),
  details      jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_by   uuid references auth.users(id) on delete set null,
  updated_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- A product can only belong to a client of its own agency (clients has unique (id, org_id), 0062).
  foreign key (client_id, org_id) references clients (id, org_id) on delete cascade
);

create unique index if not exists client_products_client_name_idx on client_products (client_id, lower(name));
create index if not exists client_products_category_idx on client_products (category_id);
create index if not exists client_products_org_idx on client_products (org_id);

-- The app reads and writes through the service-role client. No policies: default deny.
alter table client_products enable row level security;

notify pgrst, 'reload schema';
