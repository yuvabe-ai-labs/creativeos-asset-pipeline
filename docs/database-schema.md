# Database schema map

Generated from migrations up to **0137** (`supabase/migrations/0001_init.sql` … `0137_ai_gpt_6_3_astra_price.sql`; GPT-6.3 Astra's catalog and price rows 0136–0137 (D744) add rows only, no table or column; GPT-6 Luna's catalog and price rows 0110–0111 follow the canvas copilot's 0108–0109; the model catalog's 0076–0089 follow the copilot journey's 0067, billing's 0090–0100 follow the catalog, the admin agencies list's 0101 follows billing, and Admin's plans and payments reads 0102 follow it, then the plan price moves 0103, the price approvals 0104, the owner credit emails 0105, the owner's Usage page reads 0106, the free-credits-ended email 0107, and the multishot writer's picture cards 0112 (D619), then Nano Banana 3's catalog and price rows 0113–0114 (D628), then the fal video models' catalog and price rows 0115–0116 (D635), then GPT Image 2.6's catalog and price rows 0117–0118 (D641), then the reel templates' two tables 0119 (D657–D659), then GPT-6.2 Sol's catalog and price rows 0120–0121 (staging's D650), then the fal models' edit prices 0122 and HappyWan's frames and the edit limits 0123 (staging's D651), then the reel templates' shot-sheet shapes 0124 (D677–D679), and a brand's products 0125 (D668), which was written as 0120 and applied before 0124, then a product's page link 0126 (D681–D685), then a reel made from a template and its shots 0127 (D700, D701), then a reel's clips as versions 0128 (D711), then the order of a reel's shots 0129 (D721), then a reel's finished clips 0130 (D723, D730), then the check on a reel's captions 0131 (D732), then a reel's caption style and what each finish was made with 0132 (D734), then what was found in a reel's clip 0133 (D738), then a reel's cuts and the transitions ranked for them 0134 (D739), then the words of a reel's end card 0135 (D742)). Two files share the number 0062 (`0062_client_review_versions.sql` from staging and `0062_permission_based_access.sql`); they touch different tables and both are applied. 0063, 0064 and 0065 are pairs too: the permission work's `0063_close_views_and_count_resends`, `0064_lock_node_files_bucket`, `0065_client_scoped_reads`, and the copilot journey's `0063_client_market_status`, `0064_client_copilot_messages`, `0065_kb_review_writes` (then `0066_copilot_turn_traces`). A bare number below means the permission work's file; the copilot journey's are named in full.
It shows the state after every migration has run: later `alter`/`drop`/`create or replace` are folded in.

- **Access.** The code reads and writes through the service-role client (`createServerSupabase`, `src/lib/supabase/server.ts`), which bypasses RLS. The browser client is used only for Realtime on the tables marked *Realtime* below; their `org isolation` select policy is what lets it receive rows, and since 0065 it lets a person read only the rows of clients they may see (credit transactions: owners only).
- **Tenancy.** `org_id` is on the tables marked so. The others belong to an agency through `client_id → clients.org_id` (or `canvas_id → canvases.org_id`), and the code scopes by client.
- **RLS.** On for every table. "Service role only" means RLS on and no policies (default deny, 0017).
- **Keep it current.** A change that adds a migration updates this file in the same commit (and `docs/auth-production-migration.md`). `src/lib/db/schema-map.test.ts` fails when a table or view has no heading here, or when the "up to" number above is not the last migration.
- Columns list skips `created_at`/`updated_at` unless they mean something. `→` is a foreign key; `cascade` / `set null` is its `on delete`.

Contents: [Agencies & people](#agencies--people) · [Clients & brand KB](#clients--brand-kb) · [Canvases, nodes, versions](#canvases-nodes-versions) · [Scripts](#scripts) · [Generation & credits](#generation--credits) · [Review & sharing](#review--sharing) · [Avatars & voices](#avatars--voices) · [Market](#market) · [Admin & audit](#admin--audit) · [Media caches](#media-caches) · [Views](#views) · [Functions](#functions) · [Types, Realtime, storage](#types-realtime-storage) · [Known leftovers](#known-leftovers)

---

## Agencies & people

### organizations
An agency (tenant). *0012*
- `id` uuid PK · `name` text · `slug` text unique · `monthly_credit_limit` numeric (null = unlimited; ×1000 in 0019)
- `invite_window_start` timestamptz, `invite_window_count` int default 0: the 50-a-day invite send counter (0063, `take_invite_send`)
- `billing_mode` text check managed/plans (default managed) · `plan_type` text check standard/custom (default standard) (0091, D574)
- `low_credits_warned_at` timestamptz (0105, D596): when the owners were last emailed that credits are running low; credits arriving after it start a new credit period that can be warned again
- RLS: service role only.

### profiles
Display name per login. *0012*
- `user_id` uuid PK → auth.users cascade · `display_name` text
- RLS: service role only.

### org_memberships
A login's membership in one agency, with agency-level permissions. *0012, 0062*
- PK `(user_id, org_id)` · `user_id` → auth.users cascade · `org_id` → organizations cascade
- `org_role` text check owner/senior/designer (legacy, kept in step until dropped, D548) · `joined_at`
- `is_owner` bool · `permissions` text[] check ⊆ generate/approve/share/delete/invite · `access_given_at` (null = waiting) · `invited_by` → auth.users set null
- Unique: `org_memberships_one_org_per_user (user_id)` (one agency per login, D546) · `org_memberships_one_owner (org_id) where is_owner`
- Indexes: `org_id`, `invited_by`
- RLS: select `own membership` (`user_id = auth.uid()`, 0018); used by `auth_org_ids()`.
- Triggers: `org_memberships_last_owner` (0012, org_role based) · `org_memberships_cascade_permissions` (after update of permissions → every `membership_clients` row of the person) · `org_memberships_keep_owner` (constraint trigger, deferred: an agency can't lose its owner)

### membership_clients
Which clients a member is on, with the effective permissions there (many-to-many person ↔ client). *0062*
- PK `(user_id, org_id, client_id)` · `permissions` text[] check ⊆ the five · `added_by` → auth.users set null · `added_at`
- FK `(user_id, org_id)` → org_memberships cascade · FK `(client_id, org_id)` → clients(id, org_id) cascade (no cross-agency rows)
- Indexes: `client_id`, `added_by`
- RLS: service role only.
- Trigger `membership_clients_prepare` (before insert): refuses an owner, copies the person's agency-level permissions.

### org_invitations
An invite link, sent from inside a client (owner invites have no client). *0062*
- `id` uuid PK · `org_id` → organizations cascade · `client_id` uuid · `email` text · `as_owner` bool · `token` text unique · `invited_by` → auth.users set null · `expires_at` (now + 7 days) · `accepted_at` · `revoked_at`
- FK `(client_id, org_id)` → clients(id, org_id) cascade · check `(client_id is null) = as_owner`
- Unique (open = not accepted, not revoked): `(org_id, lower(email))` · `(org_id) where as_owner`
- Indexes: `(org_id, created_at)`, `client_id`, `invited_by`
- RLS: service role only. Resend replaces `token` and moves `created_at`.

---

## Clients & brand KB

### clients
A brand an agency works for. *0001* · org_id
- `id` uuid PK · `slug` text unique · `name` text · `logo_url` text · `kb_status` text check pending/in_review/ready · `active_kb_version_id` → client_kb_versions set null · `archived_at` · `website_url` · `drive_root_folder_id` text · `org_id` → organizations (not null) · `brand_details` jsonb default `{}` (0027)
- `market_status` text check pending/approved, default pending (clients that existed before it were set approved) (`0063_client_market_status`): market research approved unlocks Scripts
- Unique: `slug`; `clients_id_org_unique (id, org_id)` (target of the composite FKs, 0062)
- Indexes: `archived_at`, `org_id`
- RLS: service role only.

### client_kb_documents
Uploaded brand documents (pdf/docx/pptx/md/txt). *0002*
- `id` uuid PK · `client_id` → clients cascade · `filename` · `file_ext` · `storage_url` · `size_bytes` bigint
- Index: `client_id` · RLS: service role only.

### client_kb_versions
Each extracted Brand KB (full JSON). *0002*
- `id` uuid PK · `client_id` → clients cascade · `output` jsonb · `model_used` · `doc_ids_used` uuid[] · `fill_rate` float · `note`
- Index: `client_id` · RLS: service role only.
- Written field-by-field through `set_kb_field`, `set_kb_image_analysis`, `save_kb_output_keep_image_analysis`, and in batches through `patch_kb_fields` (`0065_kb_review_writes`).

### client_kb_jobs
A background KB build (research + extract). *0008* · org_id · *Realtime*
- `id` uuid PK · `client_id` → clients cascade · `status` client_kb_job_status · `phase_message` · `website_url` · `doc_ids_used` uuid[] · `trigger_run_id` · `version_id` → client_kb_versions set null · `error` · `org_id` → organizations (not null, 0014)
- Indexes: `(client_id, status)`, `org_id`, `version_id` (0063); unique `(client_id) where status` is live (one running job per client)
- RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065).

### client_brand_images
Brand images and videos: uploads plus imports from website/Instagram/Facebook. *0003, 0044–0046*
- `id` uuid PK · `client_id` → clients cascade · `filename` · `file_ext` · `storage_url` · `size_bytes`
- `source` check upload/website/instagram/facebook · `media_type` check image/video · `thumbnail_url` · `source_url` · `posted_at` · `source_ref` · `sort_at` generated `coalesce(posted_at, created_at)` · `width`, `height` int > 0
- Indexes: `client_id`; unique `(client_id, source_ref) where source_ref is not null`; `(client_id, sort_at desc, id desc) where source <> 'upload'`
- RLS: service role only.

### client_brand_image_cards
One AI analysis card per brand image. *0048, 0049*
- `image_id` uuid PK → client_brand_images cascade · `client_id` → clients cascade · `version` int · `model` · `format` text · `purpose` text · `card` jsonb
- Indexes: `(client_id, format)`, `(client_id, purpose)` · RLS: service role only.

### client_brand_assets
Brand kit files: logos, backgrounds, products. *0027_brand_kit*
- `id` uuid PK · `client_id` → clients cascade · `category` check logo/background/product · `name` · `storage_url` · `position` int
- Index: `(client_id, category)` · RLS: service role only.

### client_copilot_messages
The client-level copilot chat (the Brand KB / market research panel) and each canvas's copilot thread; `thread` is `onboarding` or `canvas`. *`0064_client_copilot_messages`, `0108_canvas_copilot_thread`, `0109_canvas_copilot_cleared`*
- `id` uuid PK · `seq` bigint identity · `client_id` → clients cascade · `thread` check onboarding/canvas · `canvas_id` uuid null → canvases cascade (0108) · check `client_copilot_messages_canvas_pair_check`: `(thread = 'canvas') = (canvas_id is not null)` · `role` check user/assistant · `content` · `card` jsonb · `attachments` jsonb default `[]` · `suggestions` jsonb default `[]` · `is_opening` bool · `created_by` → auth.users set null · `cleared_at` timestamptz null (0109: set by "Clear chat" on a canvas thread; a cleared row is never shown or read by the copilot, but is kept for evals, D609)
- Indexes: `(client_id, thread, seq)`; `(canvas_id, seq) where canvas_id is not null` (0108); unique `(client_id, thread, coalesce(canvas_id, zero-uuid)) where is_opening and cleared_at is null` (one live opening message per thread, per canvas; recreated in 0108 and 0109) · RLS: service role only.

### copilot_turn_traces
What each copilot turn sent, called and took, for debugging and evals; swept by age. *`0066_copilot_turn_traces`*
- `id` uuid PK · `client_id` → clients cascade · `thread` check onboarding/canvas · `canvas_id` uuid null → canvases cascade (0108) · check `copilot_turn_traces_canvas_pair_check`: `(thread = 'canvas') = (canvas_id is not null)` · `message_id` → client_copilot_messages set null · `created_by` → auth.users set null · `sent_text` · `tools`, `marks` text[] · `duration_ms` int · `trace` jsonb
- Indexes: `(client_id, created_at desc)`, `created_at`, `message_id`, `(canvas_id, created_at desc) where canvas_id is not null` (0108) · RLS: service role only.

---

## Canvases, nodes, versions

### canvases
A client's node canvas. *0001* · org_id
- `id` uuid PK · `client_id` → clients cascade · `slug` · `name` · `viewport` jsonb · `org_id` → organizations (not null, 0014)
- Edit lock (0010): `editing_session_id` uuid · `editing_name` · `editing_heartbeat_at` (see `acquire_canvas_lock`)
- `source_script_id` → client_scripts set null, unique where not null (0056: one canvas per script)
- Unique `(client_id, slug)` · Indexes: `client_id`, `org_id`
- RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065). `updated_at` is bumped by triggers on nodes, edges and node_versions.

### nodes
A node on a canvas; `type` is the node kind (`image-gen`, `video-gen`, `editor`, `dubbing`, …). *0001*
- `id` uuid PK · `canvas_id` → canvases cascade · `type` text · `position` jsonb · `data` jsonb · `active_version_id` → node_versions set null
- Indexes: `canvas_id`, `active_version_id` (0063) · RLS: service role only.
- Triggers: `nodes_touch_canvas` · `nodes_keep_canvas` (a node can't move to another canvas, 0062)

### node_versions
Each run/output of a node, with its approval state. *0001* · org_id · *Realtime*
- `id` uuid PK · `node_id` → nodes cascade (nullable, 0128) · `reel_id` → template_reels cascade (*0128*) · `inputs_used`, `params_used` jsonb · `model_used` · `output` jsonb · `generated_output` jsonb (0005) · `error`
- Legacy text: `decision`, `note`, `operator` (fallback maker name), `approved_by` (never read)
- Approval (0009/0030/0032): `approval_status` check pending/approved/changes_requested · `approved_at` · `approved_by_user_id`, `operator_user_id` → auth.users set null · `approved_seen_at`
- `org_id` → organizations (nullable; filled by trigger) · `updated_at` (0034)
- Owner (D711, 0128): a version belongs to a node or to a reel, never both and never neither (`node_versions_one_owner`, `num_nonnulls(node_id, reel_id) = 1`). A reel's version is a finished video clip: `output` is the video address, `params_used.durationSeconds` its length, and `inputs_used.clip` what it was made from. A clip being made or failed is not a version: it is the reel's video row in `generations`.
- Indexes: `node_id`, `(org_id, approval_status)`, `operator_user_id where not null`, `(reel_id, created_at) where reel_id is not null` (0128)
- RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065). `node_client_id(null)` is null, so the browser never reads a reel's version, by a query or over Realtime: a reel's versions are read on the server only. The approval queue joins through `nodes.active_version_id`, so it never lists one.
- Triggers: `node_versions_touch_canvas` (a version with no node changes no canvas) · `node_versions_set_org_id` (before insert; finds the agency through the node, or through the reel, 0128)

### edges
A connection between two nodes on the same canvas. *0001*
- `id` uuid PK · `canvas_id` → canvases cascade · `source_node_id`, `target_node_id` → nodes cascade · `source_handle`, `target_handle`
- Indexes: `canvas_id`, `source_node_id`, `target_node_id` (0059) · RLS: service role only.
- Triggers: `edges_touch_canvas` · `edges_keep_canvas` (both ends on the edge's canvas, 0062)

### editor_edits
The Rough Cut Editor document for an editor node. *0059* · org_id
- `node_id` uuid PK → nodes cascade · `canvas_id` → canvases cascade · `org_id` → organizations (filled by trigger) · `doc` jsonb
- Indexes: `canvas_id`, `org_id` (0063) · RLS: service role only. Trigger `editor_edits_set_org_id`.

---

## Scripts

### client_scripts
A video script moving through generate → visualise → in_review → approved. *0051, 0052*
- `id` uuid PK · `client_id` → clients cascade · `stage` check generate/visualise/in_review/approved · `doc` jsonb (null only in generate) · `brief`, `notes` jsonb · `doc_version` int · `approved_at` · `archived_at` · `created_by` → auth.users set null
- Index: `(client_id, archived_at, stage)` · RLS: service role only.

### client_script_messages
The script chat (user and assistant turns). *0052, 0061*
- `id` uuid PK · `seq` bigint identity · `script_id` → client_scripts cascade · `client_id` → clients cascade · `role` check user/assistant · `content` · `card` jsonb · `suggestions` jsonb (the reply's chips: a list of strings, or `{ chips, answers }` when it also offers answers by open item, D613; read by `rowToMessage`) · `created_by` → auth.users set null
- Indexes: `(script_id, seq)`, `client_id` (0063) · RLS: service role only.

### script_panel_takes
Each storyboard panel image drawn for a shot. *0053*
- `id` uuid PK · `client_id` → clients cascade · `script_id` → client_scripts cascade · `shot_id` text · `generation_id` → generations set null · `status` check running/succeeded/failed · `url` · `width`, `height` · `prompt` · `prompt_edited` bool · `shot_key` · `faces` jsonb · `error` · `created_by`
- Indexes: `(script_id, shot_id, created_at desc)`, `client_id` (0063) · RLS: service role only.

### script_panel_picks
The chosen take per shot. *0053*
- PK `(script_id, shot_id)` · `script_id` → client_scripts cascade · `take_id` → script_panel_takes cascade · `picked_at`
- Index: `take_id` (0063) · RLS: service role only.

---

## Generation & credits

### generations
One AI generation job (image/video/prompt/…), owned by a node, an avatar, a script or a template reel. *0007* · org_id · *Realtime*
- `id` uuid PK · `node_id` → nodes cascade (nullable, 0042) · `avatar_id` → client_avatars cascade · `script_id` → client_scripts cascade · `reel_id` → template_reels cascade (*0127*: a rough sketch's charge belongs to its reel) · check at least one of the four
- `type` · `status` (running/succeeded/failed) · `provider_job_id` · `model_used` · `params_snapshot`, `inputs_snapshot`, `tokens_used`, `meta` jsonb · `error`
- `cost_usd` numeric (renamed from credits_consumed, 0019) · `credits_charged` numeric · `output_snapshot` text (0016)
- `version_id` → node_versions (no on delete action) · `user_id` uuid (no FK) · `org_id` → organizations (not null) · `client_id` → clients (no on delete action, 0016)
- `model_price_id` → ai_model_prices (the price row the run used) · `provider_bill` jsonb (what the provider says it billed) · `record_only` bool: a free feature's provider call, cost recorded, no credits charged (0076). The owner check also passes for a record-only row with no node, avatar or script (0081).
- Indexes: `node_id`, `status`, `version_id`, `org_id`, `client_id`, `avatar_id`, `script_id`, `model_price_id`, `(org_id, record_only, created_at)` (0076), `created_at` (0085), `(org_id, created_at)` (0097), `reel_id` (0127), unique `(reel_id) where reel_id is not null and type = 'video' and status = 'running'` as `generations_one_reel_video_running` (0128: one clip being made per reel)
- A reel's video run keeps in `inputs_snapshot`: `prompt` (the prompt the video model is sent), `referenceUrls`, `clip` (what it was made from), and for a Seedance clip (D744) `steps`, a list of `{key: prompt|clip, result}` the board reads while the clip is made, and `rewrite` `{model, skill, outcome: used|refused|failed, reason, builderPrompt, seconds, usage}`: the record of the prompt's rewrite, with the builder's own prompt. `rewrite` is read on the server only. All of it is copied to the clip's version as `inputs_used`. A rewrite's own cost is a separate record-only row of type `clip_prompt`.
- RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065).

### credit_transactions
The credit ledger: reservation, consumption, refund, adjustment. *0019* · org_id · *Realtime*
- `id` uuid PK · `org_id` → organizations · `generation_id` → generations set null (nullable, 0028) · `amount` numeric · `type` check
- Indexes: `org_id`, `generation_id`, `(org_id, created_at)`
- RLS: select owners of the agency only (0065). Written by `reserve_credits_v2`, `settle_credits`, `refund_credits` (0091) and the server.

### billing_payments
One row per Razorpay payment: the test top-up (D573), then plans, renewals and top-ups (0092). *0090, 0092* · org_id
- `id` uuid PK · `org_id` → organizations cascade · `razorpay_order_id` text unique · `razorpay_payment_id` text unique (set when paid) · `amount_paise` integer > 0 (before discount and tax) · `credits` integer > 0 · `status` check created/paid/failed/refunded (default created) · `created_by` → auth.users set null · `created_at` · `paid_at`
- 0092: `kind` check test/plan/renewal/topup (default test) · `price_id` → billing_prices set null · `subscription_id` → billing_subscriptions set null · `discount_id` → billing_discounts set null · `currency` (default INR) · `discount_minor`, `tax_minor` (default 0) · `total_minor` · `inr_per_usd` (the rate in force) · `razorpay_invoice_id`
- Indexes: `(org_id, created_at desc)` (0100), `created_at desc` where kind <> test (0102; replaces 0100's index that also left out status created), `price_id`, `subscription_id`, `discount_id`
- RLS: select `owners read`, owners of the agency only. Written by the server (service role) and `record_razorpay_payment`.

### credit_grants
A paying agency’s credits: each grant ends (free credits, a plan month, a top-up, credits Yuvabe added). Used first-ending first (D574). *0091* · org_id · *Realtime* (0099)
- `id` uuid PK · `org_id` → organizations cascade · `kind` check free/plan/topup/admin · `credits` numeric >= 0 · `used` numeric default 0 (running total of its `credit_grant_uses`) · `starts_at` default now() · `ends_at` (> starts_at) · `payment_id` → billing_payments set null · `price_id` → billing_prices set null, `subscription_id` → billing_subscriptions set null (0092) · `created_by` → auth.users set null · `reason` · `ending_warned_at` (0105, D596; on a free grant: when the owners were emailed it ends in 3 days, once per grant; cleared when Yuvabe moves the end, D601) · `ended_told_at` (0107, D601; on a free grant: when the owners were emailed it ended, by the hourly check or by Yuvabe's End now)
- Indexes: `(org_id, ends_at)`, `payment_id`, `price_id`, `subscription_id`, `ends_at` where free and `ending_warned_at` is null (0105), `ends_at` where free and `ended_told_at` is null (0107)
- RLS: select `owners read`, owners of the agency only. Written only by the server and the 0091 functions.

### credit_grant_uses
How much of each grant a run holds, then used once settled. *0091*
- `generation_id` → generations cascade · `grant_id` → credit_grants cascade · `credits` numeric >= 0 · PK `(generation_id, grant_id)`
- Indexes: `grant_id`
- RLS: service role only.

### billing_log
Every billing change Yuvabe makes: to an agency, or to the catalog and settings (no agency, 0093). *0091, 0093* · org_id
- `id` uuid PK · `org_id` → organizations cascade (nullable since 0093) · `actor_id` → auth.users set null · `action` text · `before`, `after` jsonb · `reason`
- Indexes: `(org_id, created_at desc)` (0100)
- RLS: service role only.

### billing_products
What is sold: a plan or a top-up pack. `org_id` set = a custom plan only that agency sees (D577). *0092*
- `id` uuid PK · `kind` check plan/topup · `name` · `description` · `org_id` → organizations cascade (nullable) · `features` jsonb default {} · `sort` · `active`
- Indexes: `(kind, active)`, `org_id`
- RLS: service role only.

### billing_prices
How a product is paid for. Fixed once written (trigger `billing_prices_fixed`): a change is a new row. *0092*
- `id` uuid PK · `product_id` → billing_products cascade · `currency` (default INR) · `amount_minor` bigint > 0 (before tax) · `list_amount_minor` (for "save X%", >= amount) · `interval_months` 1–36 (null: top-up) · `credits` numeric > 0 (per drop, or per pack) · `credits_every_months` (plans; divides the interval) · `valid_days` (top-ups; null: ends with the plan period) · `razorpay_plan_id` unique · `active`
- Indexes: `(product_id, active)`
- RLS: service role only.

### billing_settings
Pricing inputs over time; the latest row with `effective_from <= now()` is in force. Seeded with ₹100, 1%, 20%, 10% (0092), then ₹100, 20%, 25%, 15% (0093, D578). *0092*
- `id` uuid PK · `inr_per_usd` > 0 · `plan_margin_pct` · `topup_margin_pct` · `min_margin_pct` · `effective_from` · `created_by` → auth.users set null · `note`
- Indexes: `effective_from`
- RLS: service role only.

### billing_discounts
Discount codes, and discounts Yuvabe applies to one agency (no code). *0092*
- `id` uuid PK · `code` unique (nullable) · `percent_off` (0–100] or `amount_off_minor` (exactly one) · `currency` · `product_id` → billing_products cascade · `price_id` → billing_prices cascade · `org_id` → organizations cascade · `cycles` · `max_redemptions` · `redeemed_count` · `starts_at` · `ends_at` · `active` · `created_by` → auth.users set null
- Indexes: `org_id`, `product_id`, `price_id`
- RLS: service role only.

### billing_accounts
An agency’s billing details for Razorpay and GST invoices. *0092*
- `org_id` uuid PK → organizations cascade · `razorpay_customer_id` unique · `legal_name` · `gstin` (15 characters) · `billing_email` · `address` jsonb
- RLS: select `owners read`, owners of the agency only.

### billing_subscriptions
An agency’s plan. One live subscription per agency, and at most one `scheduled` beside it: a subscription at a new price the owner approved (or is approving), which becomes the plan on its first charge (0104, D595). *0092* · org_id · *Realtime* (0099)
- `id` uuid PK · `org_id` → organizations cascade · `price_id` → billing_prices · `next_price_id` → billing_prices (change from the next payment) · `discount_id` → billing_discounts set null · `discount_cycles_left` · `status` check created/scheduled/active/payment_due/cancelling/ended (scheduled 0104) · `current_period_start`, `current_period_end` · `next_credit_at` (next credit drop) · `cancel_at_period_end` · `razorpay_subscription_id` unique · `ended_at` · `payment_due_since` (0098; set when a payment first becomes due, cleared when paid) · `next_price_scheduled_at` (0103; when Razorpay agreed to charge `next_price_id` from the next renewal; null: not set up yet) · `next_price_refused` (0103; check upi/emandate/other: why Razorpay can't move it, so it keeps its price). Both only mean something while `next_price_id` is set; trigger `billing_subscriptions_next_price_reset` clears them when `next_price_id` changes unless the same update sets them (D593) · `ends_unless_approved_at` (0104; on a plan refused as UPI or bank mandate: the renewal it ends at unless the new price is approved, the first at least 7 days after it was asked; kept after approval) · `approval_reminded_at` (0104; the 3-day reminder, once per ask; the reset trigger clears it too) · `approved_at` (0104; on a scheduled row: when the owner authorised it) · `starts_at` (0104; on a scheduled row: its first charge, null for at once). Trigger `billing_subscriptions_on_end` (after a plan with an end date ends): without an approved subscription, ends the unfinished ones and logs `price_not_approved` (D595)
- Indexes: unique `org_id` where status not ended or scheduled (0104), unique `org_id` where scheduled (0104), `ends_unless_approved_at` where set and not ended (0104), `org_id`, `status`, `next_credit_at`, `price_id`, `next_price_id`, `discount_id`, `payment_due_since` where set (0098), `(status, current_period_end)` (0100), `updated_at` where a move is not set up yet (next_price_id set, not scheduled, not refused, not ended; 0103)
- RLS: select `owners read`, owners of the agency only.

### razorpay_events
Every Razorpay webhook, stored once by its event id. *0092*
- `event_id` text PK · `type` · `payload` jsonb · `received_at` · `processed_at` · `error`
- Indexes: `received_at` where not processed
- RLS: service role only.

### ai_models
Every AI model the app runs, one row per model: kind, label, status, its adapter and parameters. *0076* (seeded 0077, 0079, 0082, 0110, 0113, 0115, 0117; adapters 0084; HappyWan frames and video editing 0123) · platform-wide
Every AI model the app runs, one row per model: kind, label, status, its adapter and parameters. *0076* (seeded 0077, 0079, 0082, 0110, 0113, 0115, 0117, 0120; adapters 0084) · platform-wide
- `id` text PK (`provider:model`) · `provider` · `kind` check image/video/edit/voice/dub/lipsync/transcribe/text/scrape · `label` · `picker_label` · `provider_label` · `description`
- `status` check draft/live/hidden/retired · `replaced_by` → ai_models (not itself) · `sort_order` int · `adapter_key` · `provider_model_id` · `params`, `rules` jsonb arrays · `capabilities` jsonb object · `updated_by` → auth.users set null
- Indexes: `replaced_by`
- RLS: service role only.

### ai_model_prices
A model's price, as dated rows that are never edited; a run uses the row with the latest `effective_from` at or before its start. *0076* (seeded 0078, 0080, 0083, 0111, 0114, 0116, 0118, 0122) · platform-wide
A model's price, as dated rows that are never edited; a run uses the row with the latest `effective_from` at or before its start. *0076* (seeded 0078, 0080, 0083, 0111, 0114, 0116, 0118, 0121) · platform-wide
- `id` uuid PK · `model_id` → ai_models · `effective_from` timestamptz · `lines` jsonb (non-empty array) · `estimate` jsonb object · `source_url` · `note` · `created_by` → auth.users set null
- Unique `(model_id, effective_from)` (also serves lookups by model)
- Trigger `ai_model_prices_guard`: no update; a row may be deleted only before it starts, and not in its last 2 minutes (0088).
- RLS: service role only.

### credit_settings
How a run's cost becomes credits (margin and rounding step), as dated rows that are never edited. *0086* · platform-wide
- `id` uuid PK · `effective_from` timestamptz unique · `margin_percent` numeric(5,2) check 0–200 · `round_step` int check 1/5/10 · `note` · `created_by` → auth.users set null
- Trigger `credit_settings_guard`: no update; a row may be deleted only before it starts, and not in its last 2 minutes (0087).
- RLS: service role only. Seeded with one row from 2026-01-01 (no margin, round to 5).

### background_jobs
Generic background job rows (kind + input/result), one live job per `lock_key`. *0044* · org_id
- `id` uuid PK · `org_id` → organizations · `client_id` → clients cascade · `kind` · `status` check queued/running/succeeded/failed · `phase_message` · `input`, `result` jsonb · `error` · `lock_key` · `trigger_run_id` · `created_by` → auth.users set null · `started_at` · `finished_at`
- Indexes: `(client_id, kind, created_at desc)`, `org_id` (0063); unique `(lock_key)` where queued/running
- RLS: service role only.

---

## Review & sharing

### node_version_decisions
Every approve / request-changes decision on a version (history; the version keeps the latest). *0033* · org_id
- `id` uuid PK · `version_id` → node_versions cascade · `org_id` → organizations · `status` check approved/changes_requested · `note` · `decided_by_user_id` → auth.users set null · `decided_at`
- Indexes: `(version_id, decided_at desc)`, `org_id` (0063) · RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065).

### node_version_annotations
Painted marks attached to a decision (image or video frame). *0035–0037* · org_id
- `id` uuid PK · `decision_id` → node_version_decisions cascade · `org_id` → organizations · `seq` int · `kind` check image/video-frame · `timecode_ms` (video only) · `mask_path` · `note` · `bounds` jsonb · `frame_path` (unused since D249, always null)
- Unique `(decision_id, seq)` · RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065).

### canvas_reviews
A share link for one video node, for client comments. *0047* · org_id
- `id` uuid PK · `canvas_id` → canvases cascade · `node_id` → nodes cascade, unique · `org_id` → organizations (filled by trigger) · `video_path` (nullable since `0062_client_review_versions`; the cut lives on the version, kept unread for one release) · `share_token` unique · `created_by` uuid (no FK)
- Index: `canvas_id` (0063) · RLS: service role only. Trigger `canvas_reviews_set_org_id`.
- One Client review node per canvas from `0062_client_review_versions` (D495): trigger `refuse_second_client_review_node` on `nodes` refuses a new second one; canvases that already had several keep them.

### canvas_review_versions
Each uploaded cut of a client review, with its own link, comments and download switch (D495–D499). *`0062_client_review_versions`*
- `id` uuid PK · `review_id` → canvas_reviews cascade · `version_no` ≥ 1 · `video_path` · `title` (1–200, null = the node's title) · `allow_download` bool default true · `legacy_link` bool (a v1 moved from a pre-version review keeps its old link) · `created_by` uuid · `created_at`
- Unique `(review_id, version_no)` · RLS: service role only.

### canvas_review_comments
Timecoded comments on a canvas review. *0047*
- `id` uuid PK · `review_id` → canvas_reviews cascade · `version_id` → canvas_review_versions cascade, not null (`0062_client_review_versions`) · `author_name` (1–60) · `body` (1–2000) · `timecode_ms` ≥ 0 · `edited_by_name`
- Indexes: `(review_id, created_at)`, `(version_id, created_at)` · RLS: service role only.

### script_reviews
A script's share link (one per script). *0054*
- `id` uuid PK · `script_id` → client_scripts cascade, unique · `client_id` → clients cascade · `share_token` unique · `created_by` → auth.users set null
- Index: `client_id` (0063) · RLS: service role only.

### script_review_versions
Each shared snapshot of a script (numbered). *0054*
- `id` uuid PK · `review_id` → script_reviews cascade · `number` ≥ 1 · `scope` check script/avatars/panels · `doc`, `visuals` jsonb · `shared_by` → auth.users set null
- Unique `(review_id, number)` · RLS: service role only.

### script_review_comments
Threaded comments on a part of a shared script version. *0054*
- `id` uuid PK · `review_id` → script_reviews cascade · `version_id` → script_review_versions cascade · `part_kind` check context/shot/panel/cast/view · `part_id` · `part_view` front/left/right/back · `parent_id` → self cascade · `author_kind` client/team · `author_name` · `author_user_id` → auth.users set null · `body` · `edited_by_name` · `resolved_at` · `resolved_by_name`
- Checks tie `part_id` to non-context and `part_view` to `view`
- Indexes: `(review_id, created_at)`, `version_id`, `parent_id` (0063) · RLS: service role only.

### script_review_events
The script's review timeline (moved to review, shared, approved, …). *0054*
- `id` uuid PK · `script_id` → client_scripts cascade · `kind` check moved_to_review/moved_back/shared/approved/reopened · `version_number` · `actor_kind` client/team · `actor_name` · `detail` jsonb
- Index: `(script_id, created_at)` · RLS: service role only.

---

## Avatars & voices

### client_avatars
A brand's avatar (character): likeness, sheet, voice. *0041, 0053*
- `id` uuid PK · `client_id` → clients cascade · `name` · `story` · `person_type` generic/specific · `likeness_consent_by` → auth.users set null · `likeness_consent_at` · `front`, `sheet`, `sheet_views`, `voice`, `voice_sample` jsonb · `sheet_stale` bool · `status` draft/ready · `archived_at` · `created_by`
- Index: `(client_id, archived_at)` · RLS: service role only.

### client_voices
Voices saved to a client (library or clone). *0043*
- `id` uuid PK · `client_id` → clients cascade · `elevenlabs_voice_id` · `name` · `source` library/clone · `created_by`
- Unique `(client_id, elevenlabs_voice_id)` · Index: `elevenlabs_voice_id` · RLS: service role only.

---

## Market

### moodboards
A client's board; `custom` boards plus one `direct` and one `adjacent` system board. *0026, 0034*
- `id` uuid PK · `client_id` → clients cascade · `name` · `board_type` custom/direct/adjacent
- Index: `client_id`; unique `(client_id, board_type) where board_type <> 'custom'` · RLS: service role only.

### moodboard_items
An image/video/link on a board, with its archived copy. *0026, 0034, 0039, 0040, 0067* · org_id · *Realtime*
- `id` uuid PK · `moodboard_id` → moodboards cascade · `image_url` · `source_url` · `position` · `added_at` · `kind` check image/gif/video/youtube/instagram/tiktok/link/pinterest · `note` · `added_by` → auth.users set null · `thumbnail_url`
- Archive: `media_url` · `media_bytes` · `media_type` · `archive_status` pending/downloading/ready/failed/skipped · `archive_error` · `archive_attempts` · `archive_started_at` · `archived_at`
- `reading` jsonb, null until read: the market agent's reading of the post (hook, format, pacing, on-screen text, setting, occasion, summary, `from` media/thumbnail), so a post is read once (D530, 0067)
- `org_id` → organizations (filled by trigger)
- Indexes: `moodboard_id`, `org_id`, `archive_status` where pending/failed/downloading
- RLS: select `org isolation`, limited to the reader's clients (`auth_client_ids()`, 0065). Trigger `moodboard_items_set_org_id`.

### signals
A named market signal grouping board items. *0034_market_signals*
- `id` uuid PK · `client_id` → clients cascade · `name` · `tags` text[] · `description` · `created_by` → auth.users set null
- Index: `client_id` · RLS: service role only.

### signal_items
Items in a signal (many-to-many signal ↔ moodboard item). *0034_market_signals*
- PK `(signal_id, item_id)` · `signal_id` → signals cascade · `item_id` → moodboard_items cascade · `position`
- Index: `item_id` · RLS: service role only.

### tracked_handles
Instagram handles a client follows for performance. *0038*
- `id` uuid PK · `client_id` → clients cascade · `platform` (instagram only) · `handle` · `added_at`
- Unique `(client_id, platform, handle)` · Index `(client_id, added_at)` · RLS: service role only.

### account_snapshots
Follower/post counts per handle over time. *0038*
- `id` uuid PK · `client_id` → clients cascade · `platform` · `handle` · `followers_count`, `follows_count`, `posts_count` · `raw` jsonb · `captured_at`
- Index `(client_id, platform, handle, captured_at desc)` · RLS: service role only.

### tracked_posts
Posts seen on tracked handles, with their latest counts. *0038*
- `id` uuid PK · `client_id` → clients cascade · `platform` · `handle` · `short_code` · `post_type` image/video/carousel · `caption` · `post_url` · `likes_count` (null = hidden) · `comments_count` · `video_view_count` · `posted_at` · `thumbnail_url` · `first_seen_at` · `last_seen_at`
- Unique `(client_id, platform, short_code)` · Index `(client_id, handle, posted_at desc)` · RLS: service role only.

---

## Admin & audit

### impersonation_audit_log
Super-admin sessions and actions taken in an agency (also Admin changes). *0027_impersonation, 0062*
- `id` uuid PK · `operator_id` → auth.users · `target_org_id` → organizations · `event_type` check session_started/elevated_mode_entered/write_action/session_ended/admin_action · `detail` jsonb · `occurred_at`
- Indexes: `operator_id`, `target_org_id` · RLS: service role only.

---

## Media caches

Global caches keyed by media URL, with no client or agency on the row.

### media_facts
Measured duration and stream facts of a media URL. *0059*
- `url` text PK · `duration_seconds` · `video` jsonb `{fps, frames, width, height}` · `audio` jsonb `{channels, sampleRate}` · `measured_at`
- RLS: service role only.

### media_transcripts
Word-level transcript of a media URL (Auto captions). *0060*
- `url` text PK · `language` · `words` jsonb · `engine` · `model` · `duration_seconds`
- RLS: service role only.

### media_cards
A picture's kind, short name and one-line description, written once by a model looking at it, for the multishot writer's picture labels (D619). *0112*
- `url` text PK · `kind` check person/product/place/storyboard/logo/style/scene · `name` · `about` · `model`
- RLS: service role only.

---

## Templates

Platform-wide setup for reels made from a template (D657–D659): no agency or client on a row. Edited only in Admin › Templates.

### template_categories
A kind of product (Skin first) and what it asks about every product. *0119, reshaped 0124, 0126* · platform-wide
- `id` · `key` unique, `^[a-z][a-z0-9_]{0,39}$` · `name` · `active` (default false: off while it is set up) · `product_types` text[] · `sort` · `updated_by` → auth.users (set null)
- `fields` jsonb array, in order: `{key, name, hint, changes, suggest}`, the product details the category asks about. `changes` is true when the detail gives each idea its own angle (D671, D674). `suggest` (*0126*, D683) is true when the app may suggest an answer that neither the product's page nor its pictures give; a detail without the key reads as false. 0126 also takes Can't claim out of Skin (D681). A detail's `key` never changes once saved: products store answers under it.
- `rules` text[] (*0124*): short rules true of every reel in the category, no limit the page mentions; the app refuses more than 100 as a safety stop (D671, D677).
- Index: `(sort)`. RLS: service role only.

### template_concepts
A format of reel within a category, a shot sheet read from one video and saved by a super admin (D658, D670). *0119, reshaped 0124* · platform-wide
- `id` · `category_id` → template_categories (cascade) · `name` (unique per category) · `idea` · `clip_url` (null until a video is added) · `product_types` text[] (empty = every type the category covers) · `on_screen` check person/hands/none · `sound` check voice/music · `length_seconds` 5–60 (the example clip's length; reels are about 20 s whatever it says, D663) · `active` · `sort` · `updated_by`
- `beats` jsonb array, the shot sheet, one object per shot with these keys: `label, at, job, happens, begins, camera, light, framing, movement, product, sample`. `at` is seconds into the clip, or null. `happens` is what is seen in the shot, written without the sample's product; every reel does the same with its own. It is absent on a concept saved before it existed (read as empty) and needs no migration: the column has no key check. `begins`, `camera` and `light` are kept in every reel; `framing`, `movement` and `product` are filmed again for each product (D670).
- *0124* adds `camera_story` and `feel` (text, read from the video), `left_out` text[] (what the reading did not put in the sheet) and `source` jsonb `{url, by, title, description}` or null for an upload (the pin's or Instagram reel's own words are stored, marked Not used, D678, D741; a reel has no `title`). The old `variables` column is gone.
- Index: `(category_id, sort)`. RLS: service role only.
- A draft read from a video is not stored here: it is the `result` of a `background_jobs` row (`kind` `template-concept-draft`) until someone saves it. Getting and measuring a concept's video is a background job of kind `template-clip-pull` (D679); its `input` is `{pinUrl}`, `{instagramUrl}` (D741) or `{clipUrl}`.

### client_products
A product a brand sells, reused by every reel made from a template (D668). *0125, 0126* · org_id
- `id` · `org_id` → organizations · `client_id` · `category_id` → template_categories (restrict; the category is never changed once the product exists) · `name` (unique per client, case ignored) · `product_type` (one of the category's; can be changed) · `created_by`, `updated_by` → auth.users (set null)
- Composite FK `(client_id, org_id)` → clients `(id, org_id)` (cascade): a product can only belong to a client of its own agency.
- `pictures` jsonb array, in order: `{url}`. `details` jsonb object: `fixed` (field key → `{value, source, found}`), `variable` (field key → `{values: [{value, source}], removed}`), `own` (`{name, productType}`: whether the person set them), `maySay` (`{values: [{value, source}], removed}`: what a reel may say about the product, D684). `source` is page, pictures, suggested, you or null; brand_kb is only on products saved before D681.
- `page_url` text and `page_job_id` → background_jobs (set null) (*0126*, D685): the product page the person gave, and the job that read it. Both null for a product made from pictures alone. The page's words and its pictures are the `result` (`{url, title, text, pictures: [{url, gallery}]}`) of that `background_jobs` row, `kind` `product-page-read`; the pictures there are this app's stored copies, and the words never go to the browser. Once the product is stored, that list is cut to the pictures a product uses and the rest are removed from storage (D686).
- Indexes: unique `(client_id, lower(name))`, `(category_id)`, `(org_id)`, `(page_job_id)` where not null. RLS: service role only.

### template_reels
A reel made from a template: one ticked idea of one product, started when Next is pressed (D701). *0127* · org_id
- `id` · `org_id` → organizations · `client_id`, composite FK `(client_id, org_id)` → clients `(id, org_id)` (cascade) · `batch_id` uuid: the reels started together share it and open as one page of up to three boards · `position`: the order they were ticked in · `product_id` → client_products (no `on delete` action, like the app's other product links: a product is archived, never deleted) · `concept_id` → template_concepts (set null) · `created_by`, `removed_by` → auth.users (set null)
- Kept as they were at Next, so a later change to the product or the concept never changes a reel already started: `product_name`, `concept_name`, `on_screen` check person/hands/none, `sound` check voice/music, `pictures` jsonb array `{url}`.
- `idea` jsonb object: `{id, title, angle: [{key, name, value}], place, story}`. `id` is the ticked idea's own id: Next is refused when a live reel already holds one of the ids sent, so a second press never starts and charges the same boards twice.
- `status` check writing/drawing/ready/failed (default writing) · `error` · `trigger_run_id` · `run_token` uuid: written new each time the reel is started or claimed for a redraw; a background run draws only while it holds the reel's current token, so a run that starts late, after the reel was tried again, does nothing and charges nothing · `updated_at` is written with every change of status: a reel left writing or drawing for 15 minutes reads as failed (its task's own limit), so it can be tried again or removed.
- `finish_settings` jsonb object (*0132*, D734): how this reel is finished, `{captionStyle, transitions, endCard, useName}`: `captionStyle` none/highlight/karaoke/slam/editorial; `transitions` the kinds that may play over cuts (D739); `endCard` none/over/card/full and `useName` boolean, the logo was skipped and the brand's name is drawn in its place (D742). A key left out reads as its default (highlight; flash, leak, zoom, dip; over; false), so `{}` means nothing was chosen yet. Written the moment a person picks a setting; the video file changes only on Finish again.
- `end_card` jsonb object (*0135*, D742): the words of the reel's end card, `{line, button, where}`. Null until written. Asked once per reel and kept; a person's correction replaces it.
- `removed_at`: a reel is never deleted by the app. Removing sets it, so the `generations` rows that record what its sketches cost are kept; every read skips a removed reel. A reel can't be removed while it is writing or drawing.
- Indexes: `(client_id, created_at desc)` and `(org_id, created_at desc)` where not removed, `(batch_id)`, `(product_id)`, `(concept_id)`, `(created_by)`, `(removed_by)`. RLS: service role only.
- The ideas a person ticks from are not stored here: they are the `result` (`{productId, conceptId, ideas}`) of a `background_jobs` row, `kind` `template-reel-ideas`, read back by id when Next is pressed.

### template_reel_shots
One shot of a template reel: its words and its rough sketch. A row per shot, so two sketches finishing together never overwrite each other (D701). *0127* · org_id
- `id` · `org_id` → organizations · `reel_id` → template_reels (cascade) · `position` · unique `(reel_id, position)`
- `details` jsonb object, the shot's words: `{label, job, begins, camera, light, happens, framing, movement, product, seconds, sound, line, speaker}`. `label`, `job`, `begins`, `camera` and `light` are the concept's; `seconds` is 0 until the script is written.
- `sketch_status` check none/drawing/ready/failed (default none) · `sketch_url` · `sketch_error` · `sketch_started_at` (a sketch left drawing for 10 minutes reads as failed) · `generation_id` → generations (set null): the run that drew it.
- Indexes: `(reel_id)`, `(generation_id)`, `(org_id)`. RLS: service role only.

### reel_clip_finishes
A reel's clip, finished: captions and transitions (and later an end card) laid over one made clip (D723, D730). One row per clip version; the clip itself stays in `node_versions.output` and is never changed. A table of its own because a finish has its own life and holds what is worked out once per clip. *0130* · org_id
- `id` · `org_id` → organizations · `reel_id` → template_reels (cascade) · `version_id` → node_versions (cascade), unique: one finish per clip
- `status` check working/done/failed (default working). A row left working for 35 minutes reads as failed.
- `faults` jsonb list `[{key, text}]`, `key` not-in-script: what the captions say that the script does not, for a person to approve taking out; empty once taken out · `notes` jsonb list `[{key, text}]`, `key` too-brief/taken-out/too-wide/no-place/transitions/no-voice/end-card: only said under the clip · `trimmed` boolean: a person approved, and this finish was made without those words (`words` itself is untouched) (all *0131*, D732). Since D733 the words are left out without asking: `faults` is written empty and `trimmed` is never set; both stay for reels finished before it.
- `steps` jsonb list, the lines shown while it works: `[{key, result}]`, `key` listen/check/stress/place/transitions/end/render, `result` null while that step runs.
- `words` jsonb list of `{text, start, end}`: what was heard in the clip. Null until listened; `[]` is a clip with no voice. Kept so listening is paid for once per clip.
- `output`: the finished file's address. Null with `status` done means nothing was laid over: no voice, captions off, or nothing to lay over the clip (no caption drawn and every cut plain).
- `made_with` jsonb object (*0132*, D734): the settings the finished file was made with, same shape as `template_reels.finish_settings`, and under `end` what the file's end card was made with (D742): `{state: "made", words: {line, button, where}, mark: "logo"|"name", unusable?: true}` (`unusable`: the brand has a logo that could not be used, so its name was drawn) or `{state: "waiting"|"no-words"|"off"|"failed"}` (`waiting`: the brand had no logo; `no-words`: the words could not be written; `off`: the look was None; `failed`: the end card itself could not be made, never current, so Finish again is offered); a finish with no `end` was made before end cards. Null on a finish made before caption styles, which reads as highlight · `stressed` jsonb list of word indexes (*0132*): the clip's caption words ranked for stress by a model, most important first. Null until ranked, `[]` when ranked and none. Asked once per clip and kept, like `words`; code picks one a line from it.
- `look` jsonb object (*0133*, D738): where the clip cuts and what is in it, `{cuts, frames}`: `cuts` a list of seconds, `frames` a list of `{t, found}` for a frame every half second, `found` a list of `{kind, x, y, w, h}` with `kind` face/label/product, in pixels of a 1080 x 1920 frame. Found by a model, cleaned by code. Null until the clip has been looked at, and after a look that failed. Asked once per clip and kept, like `words`; code places each shot's captions from it. Never in the board's polled list.
- `transitions` jsonb object (*0134*, D739): the clip's cuts and a model's ranking of transitions for them, `{cuts, shots, ranked, order}`: `cuts` a list of seconds, `shots` how many shots the script the clip was made from has, `ranked` per cut the transitions that suit it best first (`flash`/`leak`/`zoom`/`whip`/`dip`; an empty list is a plain cut; null is not asked yet; a cut past the script's last shot change is not put to the model and holds all five, D740), `order` the cut indexes, most important first. Null until the clip's cuts are measured. Asked once per clip and kept, like `words`; code picks each cut's transition from it, so a tile press asks nothing. Never whole in the board's polled list: that reads only its first cut and that cut's ranking, to know whether transitions were ever chosen (D740).
- `error`: the plain line a person reads · `run_token`: the run that owns the row; a newer start replaces it and the older run then writes nothing.
- Indexes: `(reel_id)`, `(org_id)`, unique `(version_id)`. RLS: service role only.

---

## Views

All three are service role only since 0063 (revoked from anon and authenticated, `security_invoker = true`). Before 0063 they were readable with the anon key across agencies.

### review_queue_items
Active image/video versions with their client, canvas and approval fields. *0031, redefined 0032*
- Joins `nodes` (type in image-gen, video-gen) → active `node_versions` → `canvases` → `clients`.
- Columns: org_id, client_id/name/slug, canvas_id/name/slug, node_id, node_type, node_title (`data->>'title'`), version_id, output, approval_status, note, operator_user_id, operator, created_at, approved_at, approved_by_user_id, approved_seen_at
- Read by `src/lib/db/review.ts` and `org_review_counts`.

### org_credit_usage
Credits used this UTC month per agency (`sum(amount)` of credit_transactions). *0019*
- Read by `getOrgCreditUsage` (`src/lib/db/organizations.ts`).
- Every ledger row, so it includes the holds of runs still running, by UTC month; the managed limit check in `reserve_credits_v2` sums the same way. The owner's Usage page counts settled charges by India month instead (`org_usage_overview`, D597), so the two can differ by the holds in flight and the 5½ hours either side of the 1st.

### stuck_reservations
Reservations older than 50 minutes with no consumption or refund. *0021, redefined 0028, 0055*
- Columns: generation_id, org_id · Read by `trigger/reconcile-stuck-generations.ts`.

---

## Functions

"Invoker" functions keep Postgres's default execute grant, but run with the caller's rights, so for anon/authenticated the tables' RLS stops any write. The 0062/0063 functions are `security definer set search_path = public` and executable by `service_role` only unless noted.

### RPCs (called with `.rpc`)
| Function | Args → returns | Rights | Migration |
|---|---|---|---|
| `acquire_canvas_lock` | canvas_id, session_id, name, stale_seconds → bool | invoker | 0010 |
| `reserve_credits` | org_id, generation_id, amount → bool (locks the org row, checks the monthly limit, inserts a reservation); replaced by `reserve_credits_v2`, dropped in 0092 | invoker | 0020 |
| `org_monthly_credit_history` | org_id, months=6 → (month, credits_used), zero-filled | invoker | 0023, 0024 |
| `org_daily_credit_history` | org_id, days=30 → (day, credits_used) | invoker | 0025 |
| `org_yearly_credit_history` | org_id, years=5 → (year, credits_used) | invoker | 0025 |
| `org_credit_breakdown_by_type` | org_id, month_start, month_end → (type, credits) | invoker | 0023 |
| `org_credit_breakdown_by_model` | org_id, month_start, month_end → (model, credits) | invoker | 0023 |
| `org_review_counts` | org_id → (client_id, canvas_id, pending) | invoker; service role only (0063) | 0031 |
| `set_kb_image_analysis` | version_id, value → void | invoker | 0048 |
| `save_kb_output_keep_image_analysis` | version_id, output → void | invoker | 0050 |
| `set_kb_field` | version_id, path text[], value → void | invoker | 0050 |
| `patch_kb_fields` | version_id, patches jsonb `[{path, patch}]`, only_unreviewed=false → int applied (locks the version row; merges each patch into its field) | invoker | `0065_kb_review_writes` |
| `kb_unreviewed_fields` | version_id → text[] (`section.field` still `needs_review`, in review order) | invoker | `0065_kb_review_writes` |
| `script_review_move` | script_id, client_id, from, to, kind, actor_name → bool | invoker | 0054 |
| `script_review_share` | review_id, expected_latest, scope, doc, visuals, changes, shared_by, actor_name → jsonb | invoker | 0054 |
| `script_review_approve` | review_id, version_number, actor_name → text (any scope since 0058) | invoker | 0054, 0058 |
| `delete_client_script` | client_id, script_id → text (`deleted`/`not_found`/`has_canvas`/`shared`/`drawing`) | invoker | 0057 |
| `editor_generation_lock` | node_id → text (`editor`/`dub`/null) | invoker | 0059 |
| `get_membership_access` | user_id → (org_id, org_name, is_owner, access_given_at, permissions, clients jsonb) | definer, service role | 0062 |
| `transfer_agency_owner` | org_id, new_owner → void | definer, service role | 0062 |
| `create_agency_with_owner_invite` | name, slug, owner_email, token, by → uuid | definer, service role | 0062 |
| `accept_invitation` | token, user_id, display_name → (org_id, client_id, as_owner, invited_by) | definer, service role | 0062 |
| `list_agency_people` | org_id → people rows (name, email, status, permissions, invited client, client_ids) | definer, service role | 0062 |
| `find_user_by_email` | email → (user_id, org_id) | definer, service role | 0062 |
| `take_invite_send` | org_id, limit → bool | definer, service role | 0063 |
| `ai_model_month_stats` | from, to → (model_id, runs, cost_usd, credits, unpriced) | invoker; service role only (0088) | 0085 |
| `replace_ai_model_price` | cancel_id, model_id, effective_from, lines, estimate, source_url, note, created_by → uuid (deletes a future price row and inserts its replacement, or neither) | invoker; service role only | 0088 |
| `reorder_ai_models` | kind, ids text[], updated_by → void (writes `sort_order` for every model of the kind) | invoker; service role only | 0088 |
| `ai_model_month_runs_by_org` | from, to → (model_id, org_id, org_name, runs, cost_usd, credits) | invoker; service role only | 0088 |
| `replace_credit_settings` | cancel_id, effective_from, margin_percent, round_step, note, created_by → uuid (as `replace_ai_model_price`, for credit settings) | invoker; service role only | 0089 |
| `record_razorpay_payment` | order_id, payment_id → bool (locks the order, marks it paid once; a top-up writes a `topup` grant ending with the plan month, a test payment a negative `adjustment`; false when missing or already paid) | definer, service role | 0090, 0096 |
| `reserve_credits_v2` | org_id, generation_id, amount → text (`ok`/`limit`/`used_up`/`free_ended`/`no_credits`/`payment_due`; managed: monthly limit; paying: refused while a plan payment is due (0095), else holds from grants, first-ending first) | definer, service role | 0091, 0095 |
| `record_subscription_charge` | razorpay subscription, plan, payment, order, total, period start, end → bool (records the payment once and writes its month's `plan` grant; only the latest period's charge moves the plan forward and clears a due payment) (0104: an approval's first charge makes it the plan, ending the one it replaces, and marks it approved) | definer, service role | 0095, 0098, 0104 |
| `set_subscription_status` | razorpay subscription, status, period start, end → bool (forward only: an ended plan stays ended, a late payment-due for a paid period is ignored; keeps `payment_due_since`; 0104: a scheduled row only starts, active or payment due, ending the plan it replaces, or ends) | definer, service role | 0095, 0098, 0104 |
| `settle_credits` | org_id, generation_id, actual → bool (refund + consumption rows; moves the cost onto the held grants; false when already settled) | definer, service role | 0091 |
| `refund_credits` | org_id, generation_id → bool (refund row; gives held credits back to their grants; false when already settled) | definer, service role | 0091 |
| `credit_balance` | org_id → (grant_id, kind, credits, used, left_credits, ends_at) for open grants | definer, service role | 0091 |
| `org_credit_usage_by` | org_id, from, to, by (member/client/canvas) → (key, credits, runs): credits charged in the period per group, runs off a canvas under a null key. Sums `generations.credits_charged`, so it misses charges whose run was deleted; the Usage page reads `org_usage_overview` instead (D597) and nothing in the app calls it now | definer, service role | 0097 |
| `org_usage_overview` | org_id, from, to, prev_from → (section, key, name, detail, removed, credits, runs): everything the owner's Usage page shows for a period in one read, from the ledger's `consumption` rows (credit_transactions, joined to generations, nodes, profiles, clients, canvases): `day` (India day × run type), `model`, `member`, `client`, `canvas` (with its client), `previous` (prev_from to from, in all) and `pace` (`last7`/`prev7` from now). A charge whose generation was deleted (0028) comes back `removed` with a null key, so every section adds up to the same total (D597) | definer, service role | 0106 |
| `org_usage_runs` | org_id, from, to, by (member/client/canvas/model/kind), key, types[], offset, limit → (id, type, model, credits, created_at, member_name, client_name, canvas_name, total): one group's charged runs from the same ledger rows, newest first, at most 100 a page, with the group's count on every row; `kind` filters by `types` | definer, service role | 0106 |
| `admin_set_billing_mode` | org_id, mode, actor, reason → bool (false when missing or unchanged; logs) | definer, service role | 0091 |
| `admin_grant_credits` | org_id, kind (free/admin), credits, ends_at, actor, reason → grant id (null when the agency is missing; logs) | definer, service role | 0091 |
| `admin_take_back_credits` | grant_id, credits, actor, reason → text (`ok`/`not_found`/`too_many`; never more than is left; logs) | definer, service role | 0091 |
| `admin_save_billing_settings` | inr_per_usd, plan/topup/min margin, actor, note → uuid (a new settings row; logs) | definer, service role | 0093 |
| `admin_save_product` | id (null adds), kind, name, description, sort, active, actor → uuid (logs) | definer, service role | 0093 |
| `admin_add_price` | product_id, amount, list amount, interval, credits, cadence, valid_days, replaces, actor, reason → (new_price_id, moved_count) (replacing hides the old price and moves live subscriptions to the new one from the next payment; logs) | definer, service role | 0093 |
| `admin_set_price_active` | price_id, active, actor → bool (logs) | definer, service role | 0093 |
| `admin_save_offer` | product_id (null adds), kind, name, description, active, amount, credits, interval, actor, reason → (product_id, price_changed, moved_count) (a plan or pack and its price in one step; a changed price is a new row replacing the old: plans on the old price that are created, scheduled (0104), active or payment due move to it from their next renewal, a cancelled one or an owner's own choice is left; moved_count counts active and payment due; logs) | definer, service role | 0094, 0103, 0104 |
| `billing_price_subscriber_counts` | → (price_id, subscribers) live subscriptions per price | definer, service role | 0093 |
| `admin_set_grant_end` | grant_id, ends_at, actor, reason → text (`ok`/`not_found`; kept after the start; logs) | definer, service role | 0091 |
| `admin_agency_activity` | → (org_id, owner_email, member_count, last_run_at) for every agency: the owner's login email, its memberships, its newest generation (null: never ran). Admin › Agencies (D590) | definer, service role | 0101 |
| `record_plan_move` | subscription, price, refused (null: scheduled) → bool: saves Razorpay's answer for a plan's move to that price once, only while it still moves there, and logs `plan_move` on the agency (D593); a UPI or mandate refusal sets `ends_unless_approved_at` (D595) | definer, service role | 0103, 0104 |
| `record_price_approval` | razorpay subscription → bool: an approval subscription was authorised; once: sets `approved_at`, clears the live plan's `next_price_id`, logs `price_approved` (D595) | definer, service role | 0104 |
| `billing_owner_emails_due` | low share, notice interval, limit, ended-within interval (default 3 days, 0107) → (kind low_credits/free_ending/free_ended, org_id, agency, owner_emails, grant_id, grants, subscription_status, current_period_end, warned_at): every owner credit email due now for paying agencies in one read: low share or more of the open credits used and not told since the newest open credits arrived, or a free grant with credits left ending within the notice (given at least that long before), not told, with no live plan; or (0107) a free grant that ended within the interval with a credit or more unused, not told, with no live plan and no other credits left to use (its `grants` is that grant); with the open grants, the live plan and the owners' login emails (no owner: left out). Hourly check (D596, D601) | definer, service role | 0105, 0107 |
| `claim_low_credits_email` / `release_low_credits_email` | org, seen (→ timestamptz claimed or null) / org, claimed, previous → void: takes the low-credits email once (sets `low_credits_warned_at` only while it is as read); gives it back after a failed send | definer, service role | 0105 |
| `claim_free_ending_email` / `release_free_ending_email` | grant (→ timestamptz claimed or null) / grant, claimed → void: the same for a free grant's `ending_warned_at` | definer, service role | 0105 |
| `claim_free_ended_email` / `release_free_ended_email` | grant (→ timestamptz claimed or null) / grant, claimed → void: the same for a free grant's `ended_told_at` | definer, service role | 0107 |
| `billing_end_replaced_subscription` | org, subscription to keep → void: ends the agency's live plan when its approved subscription starts | definer, service role | 0104 |
| `admin_price_moves` | → (price_id, next_price_id, state scheduled/waiting/refused, refused, agencies, first_renewal, last_renewal, first_end, last_end, orgs) running plans (active, payment due, and cancelling ones still asked to approve) marked to move, grouped; orgs names the refused ones with their end date. Admin › Plans and prices (D593, D595) | definer, service role | 0103, 0104 |
| `admin_offer_health` | since → (price_id, agencies, active, ending, due, monthly_minor, paid_count, paid_minor) per price: running plans (active, cancelling, payment due; never created or ended), what the active ones pay a month before GST, and paid payments since then with GST. Admin › Plans and prices and Payments (D592) | definer, service role | 0102 |
| `admin_payment_totals` | from, to, query → (status, payments, total_minor) payments by status started in [from, to) (null: no bound), for agencies whose name contains the query (caller escapes it); test top-ups left out. Admin › Payments tabs (D592) | definer, service role | 0102 |
| `template_reel_credits` | reel_ids uuid[] → (reel_id, credits): what each reel has really been charged, its succeeded generations summed in the database so the answer is one row per reel (a plain read of `generations` is cut at the API's row limit) | definer, service_role only | 0127 |
| `template_reel_latest_video` | reel_ids uuid[] → (id, reel_id, status, error, model_used, params_snapshot, inputs_snapshot, version_id, created_at): each reel's newest video run, one row per reel so the API's row limit never cuts it | definer, service_role only | 0128 |
| `set_template_reel_shots` | reel_id, ids uuid[], remove uuid → void: sets the reel's shots to these ids in this order (positions 0..n-1) and deletes only `remove` (or none); refuses an empty list, a repeat, an id that is not a shot of this reel, a `remove` that is in the list, and a change that leaves out a shot of the reel it does not delete (a shot added at the same moment). Add, remove and move a shot are each one call (D721) | invoker; service role only | 0129 |

### Used by RLS
- `auth_org_ids()` → setof uuid: the caller's agencies. Definer; executable by `authenticated` and `service_role` (0062).
- `auth_client_ids()` → setof uuid: the clients the caller may see: every client of an agency they own, and the clients they are on once access is given (0065). Every `org isolation` policy is `org_id in (select auth_org_ids()) and <the row's client> in (select auth_client_ids())`; `credit_transactions` instead needs an owner membership of the row's agency.
- `node_client_id(node)`, `version_client_id(version)`, `decision_client_id(decision)`, `moodboard_client_id(moodboard)`, `generation_client_id(node, avatar, script)` → uuid: the client a row belongs to, for rows that hold no client id (0065). Definer (the parent tables are closed to the browser), primary-key reads; executable by `authenticated` and `service_role`.

### Trigger functions
| Function | Trigger(s) | Migration |
|---|---|---|
| `touch_canvas_updated_at` | `nodes_touch_canvas`, `edges_touch_canvas` | 0008 |
| `touch_canvas_via_node` | `node_versions_touch_canvas` | 0008 |
| `enforce_last_owner` | `org_memberships_last_owner` (org_role) | 0012 |
| `set_node_version_org_id` | `node_versions_set_org_id` | 0030, 0128 (through the reel too) |
| `set_moodboard_item_org_id` | `moodboard_items_set_org_id` | 0040 |
| `set_canvas_review_org_id` | `canvas_reviews_set_org_id` | 0047 |
| `set_editor_edit_org_id` | `editor_edits_set_org_id` | 0059 |
| `cascade_membership_permissions` (definer) | `org_memberships_cascade_permissions` | 0062 |
| `enforce_agency_keeps_owner` (definer) | `org_memberships_keep_owner` (deferred constraint trigger) | 0062 |
| `prepare_membership_client` (definer) | `membership_clients_prepare` | 0062 |
| `keep_node_on_its_canvas` | `nodes_keep_canvas` | 0062 |
| `keep_edge_on_its_canvas` (definer) | `edges_keep_canvas` | 0062 |
| `ai_model_prices_guard` | `ai_model_prices_guard` | 0076, 0088 |
| `credit_settings_guard` | `credit_settings_guard` | 0086, 0087 |
| `billing_subscriptions_next_price_reset` | `billing_subscriptions_next_price_reset` (before update of next_price_id; also clears `approval_reminded_at` from 0104) | 0103, 0104 |
| `billing_subscriptions_on_end` | `billing_subscriptions_on_end` (after update of status to ended, D595) | 0104 |

Dropped: `org_review_counts_for_types` (created 0062, dropped 0063).

---

## Types, Realtime, storage

- **Enum** `client_kb_job_status`: queued, researching, extracting, finalizing, succeeded, failed (0008).
- **Realtime publication** `supabase_realtime`: `client_kb_jobs` (0008), `generations` (0014), `credit_transactions` (0022), `node_versions` (0030), `moodboard_items` (0040), `credit_grants` and `billing_subscriptions` (0099; owners only, through their `owners read` policies). One channel per screen, filtered client-side (performance rule 3).
- **Storage bucket** `node-files` (public, 0004), legacy: nothing in the app uploads to it any more. Its `storage.objects` policies: `Public read node-files` (select, checks only `bucket_id`) stays, because old rows can still hold its public URLs. The insert and delete policies checked only `bucket_id` with no role, so the anon key could upload and delete; 0064 drops both, so writes are service role only (the one left is `removeObject` deleting an old supabase.co URL, `src/lib/storage/index.ts`). Every other file lives in Google Cloud Storage (`src/lib/storage/gcs.ts`), outside the migrations.

## Known leftovers

Kept on purpose for now; don't build on them.

- Legacy columns: `node_versions.approved_by` (never read), `node_versions.operator` (still the fallback maker name) and `decision` (read by eval), `node_version_annotations.frame_path` (always null since D249), `org_memberships.org_role` with its `org_memberships_last_owner` trigger (until the drop in D548).
- `generations.version_id` → node_versions and `generations.client_id` → clients have no `on delete` action (the default, no action); left as they are. `generations.user_id` and `canvas_reviews.created_by` have no FK.
- `node_versions.org_id` and `moodboard_items.org_id` are nullable and filled by trigger.
- `NODE_FILE_BUCKET` (`src/lib/nodes/file-constants.ts`) names the legacy bucket and has no reader.
