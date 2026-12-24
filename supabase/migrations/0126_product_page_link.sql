-- 0126_product_page_link.sql
-- Add product reads the product's own page (D681–D685).
--
-- 1. A product keeps the link to its page and the background job that read it. One value each per
--    product, so they are columns, not a table. The page's words and pictures stay on that job's
--    row (background_jobs.result, kind 'product-page-read'), which is never deleted; what a reel
--    may say about the product lives in client_products.details, with every other answer.
-- 2. Skin stops asking "Can't claim" (D681), and three of its details may be suggested when
--    neither the page nor the pictures say (D683): Who, Moment of use, Visible on camera.
--
-- Re-runnable: the columns and the index are "if not exists", and Skin is rebuilt only while it
-- still has Can't claim, so a tick changed in Admin later is never put back.

alter table client_products
  add column if not exists page_url text,
  add column if not exists page_job_id uuid references background_jobs(id) on delete set null;

create index if not exists client_products_page_job_idx on client_products (page_job_id) where page_job_id is not null;

-- Skin's details, in the order they had, without Can't claim, each with its "suggest" key. No
-- other category is touched: a detail with no "suggest" key reads as false.
update template_categories c set
  fields = (select coalesce(jsonb_agg(f || jsonb_build_object('suggest', f->>'key' in ('who', 'moment_of_use', 'visible_on_camera')) order by ord), '[]'::jsonb)
            from jsonb_array_elements(c.fields) with ordinality as t(f, ord)
            where f->>'key' <> 'cant_claim')
where c.key = 'skin'
  and exists (select 1 from jsonb_array_elements(c.fields) as e(f) where f->>'key' = 'cant_claim');

notify pgrst, 'reload schema';
