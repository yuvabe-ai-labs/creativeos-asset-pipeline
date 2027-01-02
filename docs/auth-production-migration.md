# Auth — Production Migration & Data Backfill

**Status: DONE. Applied to production 2026-07-30.** All 25 migrations (`0012`-`0025`)
were applied in order, `staging` was merged into `main` (PR #55) and deployed, the
`credits_charged does not exist` gap (app code deployed before Stage 3 migrations landed —
see note below) was caught and closed live, `developer@yuvabe.com` was bootstrapped as the
first production `super_admin`, and Step 8's behavioral checks all fired as expected.
Everything below is now a historical record of how it was done, kept for the next time this
procedure needs replaying (a new environment, a rebuild, etc.) — not a pending TODO.

**Post-migration, same session:** the pre-existing production data (30 clients, 49 canvases,
23 KB jobs, 576 generations) was moved out of the `yuvabe` seed org into a new org, **"Digital
Marketing Team"** (slug `digital-marketing`, owner `design@yuvabe.com`) — the real org this
data actually belongs to. `yuvabe` is now an empty org; `developer@yuvabe.com` remains its
`super_admin`/owner with cross-org visibility via `/admin` (D85). This move updated `org_id`
on all four tables that carry it (`clients`, `canvases`, `client_kb_jobs`, `generations`) via
direct SQL, since **no UI/API for moving a client between orgs exists in the app** — org
creation only happens via the dialog on `/admin` (`NewOrgDialog` → `createOrgAction` →
`createOrgWithOwner`, `src/lib/db/organizations.ts:265-319`), which never touches `clients`.
If this need recurs, that gap is worth closing with a real feature rather than repeating raw
SQL. Historical `credit_transactions` rows were deliberately **not** moved (append-only
ledger — moving them would rewrite financial history); the new org starts with a clean
credit-usage history, `yuvabe`'s historical charts still cover the pre-move period correctly.

**One real gotcha hit during the migration, worth remembering for next time:** merging all of
`staging` into `main` in one shot deploys Stage 1 + 2 + 3 app code together, but this doc's
migrations are applied in the same staged order they shipped to staging. Between finishing
Step 6 (`0017`/`0018`) and starting Stage 3's migrations, the **already-deployed** app code
(which includes Stage 3's credit-system UI/API) 500'd with `column generations.credits_charged
does not exist` — because the DB was still only caught up to Stage 2. Fixed by immediately
applying `0019`-`0025`. If replaying this doc against a fresh environment where staging's
Stage 1/2/3 code all merges to main in one PR (as opposed to the original incremental
staging rollout), apply **all** migrations through `0025` before/with the app deploy, not
just Steps 1-6 — the app no longer has a version that only expects Stage 1/2's schema.

Also hit: after creating new objects (e.g. `stuck_reservations`), PostgREST's schema cache
didn't pick them up until an explicit `notify pgrst, 'reload schema';` (or dashboard Settings
→ API → "Reload schema cache") — a `PGRST205 Could not find the table` error on a table/view
that verifiably exists in `information_schema` means this, not a real migration failure.

---

**Original pre-migration reference material follows, unchanged, for historical context:**

---

## Do this check now, independent of when you actually migrate

This isn't part of the auth rollout — it's a pre-existing gap, and production may have had
it the whole time, unrelated to any of this session's work. Worth 30 seconds today rather
than waiting for a full production cutover.

```sql
select table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and grantee in ('anon', 'authenticated')
order by table_name, grantee, privilege_type;
```

If this returns rows for `anon` (unauthenticated — no login required) on tables like
`clients`, `nodes`, `node_versions`, `edges`, or anything else holding real data, that means
**anyone with the public anon key can currently read/write/delete that data directly via
Supabase's REST API**, independent of whatever app code is or isn't deployed. Found and
fixed on staging as **D88** (see Step 5 below) — if production shows the same grants, the
fix there is identical and can be applied on its own, today, without waiting for the rest of
this migration sequence.

---

## Stage 1 & 2 — auth foundation + RLS backstop

Seven migrations, applied **in order** (each depends on the previous one's schema):

| # | File | What it does |
|---|---|---|
| 1 | `0012_auth_multi_tenancy.sql` | Creates `organizations`, `profiles`, `org_memberships`, last-owner trigger, one-org-per-user index, seeds the Yuvabe org |
| 2 | `0013_clients_org_id.sql` | Data migration: `clients.org_id`, backfilled, locked `not null` |
| 3 | `0014_rls_backstop.sql` | `org_id` + RLS on `canvases`, `client_kb_jobs`, `generations` (org-scoped policy, no super_admin bypass — D85) |
| 4 | `0015_drop_anon_read_generations.sql` | Drops a pre-existing public-read policy on `generations` — **verify it exists in production first** (Step 4b), don't assume |
| 5 | `0016_generations_client_output.sql` | `generations.client_id` + `output_snapshot`, nullable, not backfilled |
| 6 | `0017_default_deny_rls.sql` | RLS, zero policies, on the 10 remaining tables (D88) |
| 7 | `0018_org_memberships_self_read.sql` | One narrow policy on `org_memberships` — without it, 0017 breaks the Generation Tray (see its own comment header for why) |

Plus one manual, non-SQL step: bootstrapping the first production super_admin (mirrors
`docs/auth-bootstrap.md`, but against production — do **not** reuse the staging test
credentials).

**Also required, same window: the app code, not just the DB.** Migrations 0014/0016 add
`not null`/new columns that the *old* pre-auth app code doesn't populate on insert — this
broke canvas creation, KB builds, and every generation type on staging the moment `0014`
alone was applied, before the matching app-code fix (commit `62877cf`) was deployed. Deploy
the app code containing that fix in the same window as these migrations, not before, not
days after. See the ordering note near the bottom.

---

## Step 1 — Apply migration 0012 to production

Supabase dashboard → **production** project → SQL editor → paste the full contents of
`supabase/migrations/0012_auth_multi_tenancy.sql` → Run.

Verify (run separately):

```sql
select table_name from information_schema.tables
  where table_schema = 'public'
    and table_name in ('organizations','profiles','org_memberships')
  order by table_name;
-- expect 3 rows

select indexname from pg_indexes
  where tablename = 'org_memberships'
    and indexname = 'org_memberships_one_org_per_user';
-- expect 1 row

select tgname from pg_trigger where tgname = 'org_memberships_last_owner';
-- expect 1 row

select slug, monthly_credit_limit from organizations where slug = 'yuvabe';
-- expect: yuvabe | null
```

## Step 2 — Migration 0013 (the clients data migration)

Record the pre-flight count first:
```sql
select count(*) as clients_before from clients;
```
**Write this number down** — production's real client count (staging had 28; production is
a different number).

Paste the full contents of `supabase/migrations/0013_clients_org_id.sql` into the SQL editor
and run.

Expected: "Success." If instead you see
`Aborting data migration: N client row(s) have no org_id after backfill` — **stop**, do not
proceed, and investigate before retrying (should be impossible with only one org existing at
migration time, same as it was on staging).

Verify:
```sql
select count(*) as unbackfilled from clients where org_id is null;
-- expect 0

select count(*) as clients_after,
       count(*) filter (where org_id = (select id from organizations where slug='yuvabe')) as under_yuvabe
  from clients;
-- expect clients_after == clients_before AND under_yuvabe == clients_after

select c.slug, count(cv.id) as canvases
  from clients c left join canvases cv on cv.client_id = c.id
  group by c.slug order by canvases desc limit 5;
-- sanity check: canvas counts per client look normal, nothing zeroed out
```

## Step 3 — Migration 0014 (RLS backstop on canvases/client_kb_jobs/generations)

Record pre-flight counts:
```sql
select
  (select count(*) from canvases) as canvases_before,
  (select count(*) from client_kb_jobs) as kb_jobs_before,
  (select count(*) from generations) as generations_before;
```

Paste `supabase/migrations/0014_rls_backstop.sql` and run.

Verify:
```sql
select
  (select count(*) from canvases) as canvases_after,
  (select count(*) from client_kb_jobs) as kb_jobs_after,
  (select count(*) from generations) as generations_after;
-- compare against pre-flight — must match exactly

select
  (select count(*) from canvases where org_id is null) as canvases_null,
  (select count(*) from client_kb_jobs where org_id is null) as kb_jobs_null,
  (select count(*) from generations where org_id is null) as generations_null;
-- expect all three 0

select tablename, rowsecurity from pg_tables
  where tablename in ('canvases', 'client_kb_jobs', 'generations');
-- expect rowsecurity = true for all three
```

> ⚠️ **Do not stop here without also deploying the matching app code.** The moment this
> migration locks `org_id` to `not null`, any *old* app code creating a canvas, KB job, or
> generation will fail immediately (not a cross-org bug — a plain "the app is broken for
> everyone" bug). This is exactly what happened on staging. Deploy commit `62877cf` (or
> later) in the same window.

## Step 4 — Migration 0015 (drop the stale public-read policy — verify first)

**Check whether production has the same leftover policy before assuming it does:**
```sql
select policyname, roles, qual from pg_policies where tablename = 'generations';
```
If you see a policy named `anon_read_generations` with `qual = true`, production has the
same pre-auth leftover staging did — apply `0015_drop_anon_read_generations.sql` to remove
it. If that policy isn't there, `0015`'s `drop policy if exists` is a safe no-op either way —
apply it regardless for consistency with the migration sequence.

Verify after:
```sql
select policyname, roles, qual from pg_policies where tablename = 'generations';
-- expect exactly one row: "org isolation"
```

## Step 5 — Migration 0016 (client_id + output_snapshot)

Paste `supabase/migrations/0016_generations_client_output.sql` and run. Nullable columns,
no backfill, no guard — nothing to verify beyond "Success," though you can confirm the
columns exist:
```sql
select column_name from information_schema.columns
  where table_name = 'generations' and column_name in ('client_id', 'output_snapshot');
-- expect 2 rows
```

## Step 6 — Migrations 0017 + 0018 (default-deny RLS on everything else)

**This is the fix for the exposure checked at the very top of this doc.** Apply both in
order — `0017` then `0018` — do not apply `0017` alone and stop, or the Generation Tray
(and any other `generations`/`canvases`/`client_kb_jobs` read) will silently break for
everyone, the same way it did on staging (see `0018`'s own file comment for the exact
mechanism).

Paste `supabase/migrations/0017_default_deny_rls.sql`, run, then immediately paste
`supabase/migrations/0018_org_memberships_self_read.sql`, run.

Verify:
```sql
select tablename, policyname, roles, qual from pg_policies order by tablename;
-- expect exactly 4 policies total: "org isolation" on canvases/client_kb_jobs/generations,
-- and "own membership" on org_memberships (user_id = auth.uid())

select tablename, rowsecurity from pg_tables
  where tablename in ('clients','nodes','node_versions','edges','organizations','profiles',
                       'org_memberships','client_brand_images','client_kb_documents',
                       'client_kb_versions');
-- expect rowsecurity = true on all 10
```

Then, from the actual application (not the SQL editor), confirm the Generation Tray and KB
status still update live for a real signed-in user — this is the one thing that broke on
staging and the SQL checks alone won't catch a regression here.

## Step 7 — Bootstrap the first production super_admin

Same two-part process as `docs/auth-bootstrap.md`, against **production**, with a **real**
Yuvabe operator email/password (not the staging test account):

1. Supabase dashboard → **production** project → Authentication → Add user → real operator
   email + password, **Auto Confirm User** on. Copy the new user's UUID.
2. SQL editor, with the real UUID substituted:
   ```sql
   update auth.users
     set raw_app_meta_data = raw_app_meta_data || '{"platform_role":"super_admin"}'::jsonb
     where id = '<USER_UUID>';

   insert into profiles (user_id, display_name)
     values ('<USER_UUID>', '<Operator Display Name>');

   insert into org_memberships (user_id, org_id, org_role)
     values ('<USER_UUID>', (select id from organizations where slug = 'yuvabe'), 'owner');
   ```
3. Verify:
   ```sql
   select u.email, u.raw_app_meta_data->>'platform_role' as platform_role,
          p.display_name, m.org_role
     from auth.users u
     join profiles p on p.user_id = u.id
     join org_memberships m on m.user_id = u.id
     where u.id = '<USER_UUID>';
   -- expect: email | super_admin | <name> | owner
   ```

## Step 8 — Behavioral checks (recommended, matches what staging confirmed)

```sql
-- last-owner delete blocked
delete from org_memberships
  where org_id = (select id from organizations where slug = 'yuvabe');
-- expect ERROR: Cannot remove the last owner of an organization

-- last-owner demote blocked
update org_memberships set org_role = 'designer'
  where org_id = (select id from organizations where slug = 'yuvabe');
-- expect ERROR: Cannot demote the last owner of an organization

-- one-org-per-user blocked (throwaway org, cleaned up after)
insert into organizations (name, slug) values ('Throwaway', 'throwaway-check');
insert into org_memberships (user_id, org_id, org_role)
  values ('<USER_UUID>', (select id from organizations where slug='throwaway-check'), 'owner');
-- expect ERROR: duplicate key value violates unique constraint "org_memberships_one_org_per_user"

delete from organizations where slug = 'throwaway-check';
```

---

## Stage 3 — Credit System (migrations 0019–0025)

Shipped to staging 2026-07-24 through 2026-07-26 (sub-plans 3A–3G, all complete — see
`docs/superpowers/plans/2026-07-24-credit-system-index.md`). Unlike Stage 1/2, none of these
lock an existing column to `not null`, so there's no mutual-breakage window — but the
**ordering is still one-directional**: apply these migrations before deploying app code that
calls `reserve_credits` or reads the new tables/views/functions, since that code will 500 on
a missing table/function otherwise. Old (pre-credit-system) app code is unaffected either way
— it never references these objects.

| # | File | What it does |
|---|---|---|
| 8 | `0019_credit_transactions.sql` | Renames `generations.credits_consumed` → `cost_usd` (was always raw USD, mislabeled); adds `generations.credits_charged` (nullable); creates the `credit_transactions` ledger table + RLS + `org_credit_usage` view; one-time ×1000 conversion of any existing `organizations.monthly_credit_limit` (USD → credits) |
| 9 | `0020_reserve_credits.sql` | `reserve_credits(p_org_id, p_generation_id, p_amount)` RPC — row-locked check-and-insert against the org's monthly cap |
| 10 | `0021_stuck_reservations.sql` | `stuck_reservations` view — anti-join for the reconciliation sweep (generations stuck `running`, or `failed` with a refund that itself failed) |
| 11 | `0022_credit_transactions_realtime.sql` | Adds `credit_transactions` to the `supabase_realtime` publication — powers the header's live "used this month" figure |
| 12 | `0023_org_credit_breakdowns.sql` | `org_monthly_credit_history`, `org_credit_breakdown_by_type`, `org_credit_breakdown_by_model` — parameterized functions for the admin usage trend chart |
| 13 | `0024_fix_monthly_history_zero_fill.sql` | Replaces `org_monthly_credit_history` — the 0023 version only returned months with at least one transaction; this zero-fills the full N-month series via `generate_series` + `LEFT JOIN` |
| 14 | `0025_credit_history_day_year.sql` | Adds `org_daily_credit_history` (trailing 30 days) and `org_yearly_credit_history` (trailing 5 years) — same zero-fill pattern as the fixed monthly one, for the admin chart's Day/Month/Year granularity switcher |

### Step 9 — Migration 0019 (ledger table + rename + one-time conversion)

Record the pre-flight state first:
```sql
select count(*) as generations_before from generations;
select slug, monthly_credit_limit from organizations order by slug;
-- write down monthly_credit_limit for every org — 0019 multiplies each non-null value by
-- 1000 in place (USD-typed values become credit-typed), and this is your only pre-flight
-- record of the old numbers
```

Paste `supabase/migrations/0019_credit_transactions.sql` and run.

Verify:
```sql
select column_name from information_schema.columns
  where table_name = 'generations' and column_name in ('cost_usd', 'credits_charged');
-- expect 2 rows (cost_usd is the renamed column, credits_charged is new)

select table_name from information_schema.tables
  where table_schema = 'public' and table_name = 'credit_transactions';
-- expect 1 row

select tablename, rowsecurity from pg_tables where tablename = 'credit_transactions';
-- expect rowsecurity = true

select policyname, roles, qual from pg_policies where tablename = 'credit_transactions';
-- expect exactly one row: "org isolation"

select slug, monthly_credit_limit from organizations order by slug;
-- compare against the pre-flight numbers — every non-null value should now be exactly 1000x
```

### Step 10 — Migrations 0020–0023 (RPC + views + realtime + breakdowns)

These are all additive (new functions/views, a publication membership change) — no
backfill, no lock, nothing to break. Paste and run each in order:
`0020_reserve_credits.sql`, `0021_stuck_reservations.sql`,
`0022_credit_transactions_realtime.sql`, `0023_org_credit_breakdowns.sql`.

Verify:
```sql
select routine_name from information_schema.routines
  where routine_schema = 'public'
    and routine_name in ('reserve_credits', 'org_monthly_credit_history',
                          'org_credit_breakdown_by_type', 'org_credit_breakdown_by_model');
-- expect 4 rows

select table_name from information_schema.views
  where table_schema = 'public' and table_name = 'stuck_reservations';
-- expect 1 row

select tablename from pg_publication_tables
  where pubname = 'supabase_realtime' and tablename = 'credit_transactions';
-- expect 1 row
```

### Step 11 — Migrations 0024 + 0025 (chart zero-fill + day/year granularity)

Paste and run in order: `0024_fix_monthly_history_zero_fill.sql`,
`0025_credit_history_day_year.sql`. Both just `create or replace` a function each — no data
to verify beyond confirming they exist:
```sql
select routine_name from information_schema.routines
  where routine_schema = 'public'
    and routine_name in ('org_monthly_credit_history', 'org_daily_credit_history',
                          'org_yearly_credit_history');
-- expect 3 rows
```

Then, from the actual application, confirm the admin org-detail page's usage trend chart
renders with the Day/Month/Year dropdown and the header shows a live credits-used figure —
same "SQL checks alone won't catch a UI regression" caveat as Step 6.

### Also required, same window as Stage 3's app code

`reconcile-stuck-generations.ts` (the 15-minute Trigger.dev scheduled task reading
`stuck_reservations`) needs to actually be registered/deployed on Trigger.dev's platform —
pushing the code to git does not by itself activate a scheduled task there. Verify it's live
in the Trigger.dev dashboard for the production project, not just present in the repo.

---

## Deployment ordering — read before doing this for real

**Apply Steps 1–6 and deploy the matching app code in the same maintenance window, not far
apart.** Two concrete reasons this bit staging, not just a formality:

1. Once `0013`/`0014` lock `org_id` to `not null` on `clients`/`canvases`/`client_kb_jobs`/
   `generations`, the **old** pre-auth app code doesn't set those columns on insert — every
   "create a new X" action breaks immediately for everyone, not just across orgs. Deploy
   commit `62877cf` (or later) in the same window as Step 3.
2. `0017` alone (without `0018` immediately after) breaks the Generation Tray for everyone,
   including same-org reads — the fix is in the very next migration, but there's a real
   window of breakage if you stop between them.

This doc covers the **database side only** — actually deploying the application code to
production (whatever that mechanism turns out to be; nothing CI/CD-related exists in this
repo yet) is a separate step this doc doesn't own.

## Not covered here (by design)

- Onboarding real agencies into production — that happens through the "New agency" dialog on
  `/admin` once the app is live in production and you can log in as the bootstrapped
  super_admin, not via SQL.
- Migration CI automation — still parked (`2026-07-21-migration-ci-automation.md`). Until
  that's built, this doc's manual dashboard steps are the only way to apply migrations to
  production, same as staging.
- Stage 4 (impersonation) — built on `feat/impersonation-stage4`, migration `0027_impersonation.sql`
  not yet applied to production. Before deploying Stage 4's app code: (1) apply
  `supabase/migrations/0027_impersonation.sql` via the Supabase dashboard SQL editor, same
  process as every other migration in this doc; (2) set `IMPERSONATION_COOKIE_SECRET` in
  production's environment (generate with
  `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` — a missing value
  fails closed, so this can technically be deployed without it, but impersonation will silently
  be unavailable until it's set).
- `0028_credit_transactions_generation_set_null.sql` — fixes a gap between `0007`
  (`generations.node_id` cascades on node delete) and `0019` (`credit_transactions.generation_id`
  added later with no `ON DELETE` action, defaulting to `RESTRICT`). In production today,
  deleting any node with a billed generation will hit the same `23503` foreign key violation
  seen in staging (autosave retries the delete forever). Apply before/with the next production
  migration sweep, same dashboard SQL editor process as every other migration in this doc — no
  app code depends on it, so it can go out on its own ahead of a full deploy.

## Migration 0030 — approval workflow (2026-08-21)

`supabase/migrations/0030_approval_workflow.sql`. Paste into the Supabase SQL editor → Run.
Same manual dashboard process as every other migration in this doc.

Adds to `node_versions`: `org_id` (backfilled 3-hop node→canvas→client→org, plus a
BEFORE INSERT trigger to keep it true), an `(org_id, approval_status)` index, an
`org isolation` SELECT policy, membership of the `supabase_realtime` publication, and the
`operator_user_id` / `approved_by_user_id` user references.

**Why the policy matters:** `0017` enabled RLS on `node_versions` with zero policies
(default-deny). Realtime delivers `postgres_changes` rows *through* RLS, so the internal
approval workflow's live updates would silently receive nothing without it — the same
failure mode `0018` had to fix for the Generation Tray. This is not a backstop; the feature
does not work without it.

**Why a trigger rather than filling `org_id` in `insertVersion()`:** there are eleven
insert call sites today and more will follow. A path that forgot the column would produce
versions invisible to every pending count and every subscription — a failure that presents
as "the queue is quietly wrong" rather than as an error.

**Safe to re-run.** `create policy` and `alter publication` are not idempotent on their own,
so both are guarded (`drop policy if exists`, and a `pg_publication_tables` existence check).

**Verify after running:**

```sql
-- expect 0 — every version should carry an org
select count(*) from node_versions where org_id is null;

-- expect 1 row
select policyname from pg_policies
 where tablename = 'node_versions' and policyname = 'org isolation';

-- expect 1 row
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and tablename = 'node_versions';
```

Application code that depends on this: `setVersionApprovalAction` (reads `org_id`, writes
`approved_by_user_id`) and every `insertVersion()` call site (writes `operator_user_id`).
Deploying that code before this migration produces `column ... does not exist` errors.

## Migration 0031 — review queue derivation (2026-08-21)

`supabase/migrations/0031_review_queue.sql`. Paste into the Supabase SQL editor → Run.
**Apply after 0030** — the view selects `node_versions.org_id` and `operator_user_id`,
both of which 0030 creates.

Adds the `review_queue_items` view (nodes joined to their ACTIVE version, assets only) and
`org_review_counts(p_org_id)`, which returns per-client and per-canvas pending counts in a
single call rather than one query per row (PRD §8's free-tier constraint — the client list
renders for every org member on every visit).

Both statements are `create or replace`, so this is safe to re-run.

**Verify after running:**

```sql
-- the view resolves; zero rows is correct on a quiet org
select count(*) from review_queue_items where approval_status = 'pending';

-- R5.5 as a query: the per-canvas rows must sum to the per-client totals
select client_id, sum(pending) from org_review_counts('<org-uuid>') group by client_id;
```

## Migration 0034 — `node_versions.updated_at` (2026-08-31)

`supabase/migrations/0034_node_versions_updated_at.sql`. Paste into the Supabase SQL editor → Run.

> **0032 and 0033 are not documented here.** They shipped to staging without an entry in this
> file. Confirm both have been applied to production before running 0034 — 0034 itself does not
> depend on them, but the app code being deployed alongside it does.

Adds one column: `updated_at timestamptz not null default now()`. The default backfills every
existing row to the run time, which is intended — nothing reads this as history.

It exists so restoring a version emits a Realtime event (D202). The active-version pointer lives
on `nodes`, but the on-canvas approval badge, the senior's queue counts and the maker's inbox all
subscribe to `node_versions`; `setActiveVersion` now bumps this column on the newly-active row so
those surfaces hear about a restore. `node_versions` is already in the `supabase_realtime`
publication (migration 0030), so there is nothing further to enable.

**Deploy ordering:** apply this BEFORE the app code. `setActiveVersion` writes the column on every
restore; without it, that write fails and restores stop emitting the event (the restore itself
still succeeds — the write is best-effort — so the symptom is silently stale badges, not an error).

**Verify after running:**

```sql
-- column exists, non-null on every row
select count(*) as rows, count(updated_at) as with_timestamp from node_versions;

-- after restoring a version in the UI, its row should show a fresh timestamp
select id, updated_at from node_versions
where node_id = '<node-uuid>' order by updated_at desc limit 3;
```

## Migration 0040 — `moodboard_items` Realtime (2026-09-21)

`supabase/migrations/0040_moodboard_items_realtime.sql`. Paste into the Supabase SQL editor → Run.
Same manual dashboard process as every other migration in this doc.

Adds to `moodboard_items`: `org_id` (backfilled 2-hop item→moodboard→client→org, plus a
BEFORE INSERT trigger to keep it true), an `org_id` index, an `org isolation` SELECT policy,
and membership of the `supabase_realtime` publication. This is what lets the Market board
hear the `archive-reference` task finish (D276).

**Why the policy matters:** `0026` enabled RLS on `moodboard_items` with zero policies
(default-deny). Realtime delivers `postgres_changes` rows *through* RLS, so the board's
subscription would silently receive nothing without it — the same failure `0018` fixed for
the Generation Tray and `0030` pre-empted for approvals. Writes still go through the
service role and are unaffected.

**Safe to re-run.** `add column if not exists`, `drop policy if exists`, `drop trigger if
exists`, and a `pg_publication_tables` existence check guard every non-idempotent statement.

**Ordering:** apply before deploying the app code. The app tolerates the migration landing
first (nothing reads `org_id` directly); it does not tolerate the reverse — the subscription
is silent until the policy and publication exist.

**Verify after running:**

```sql
-- expect 0 — every item should carry an org
select count(*) from moodboard_items where org_id is null;

-- expect 1 row
select policyname from pg_policies
 where tablename = 'moodboard_items' and policyname = 'org isolation';

-- expect 1 row
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and tablename = 'moodboard_items';
```

Application code that depends on this: `src/lib/realtime/org-market-updates.ts` (filters on
`org_id`) and `src/hooks/use-market-updates.ts`.

## Migration 0041 — `client_avatars` (2026-09-30)

`supabase/migrations/0041_client_avatars.sql`. Paste into the Supabase SQL editor → Run.
Same manual dashboard process as every other migration in this doc.

Creates `client_avatars` (D287, D288): one row per avatar, owned by a client, with its front
image and profile sheet as JSON that records each image's source. RLS is enabled with zero
policies (default-deny, as `0027`); the app reads and writes through the service role. The table
also records likeness consent (D289) — who confirmed and when — for an uploaded front image.

**Purely additive** — one new table, no existing table altered, no backfill.

**Not safe to re-run:** `create table` fails if the table exists. That failure is harmless.

**Ordering:** apply before deploying the app code. The Avatars page fails with
`relation "client_avatars" does not exist` until it lands.

**Verify after running:**

```sql
-- expect 1 row, rowsecurity = true
select relname, relrowsecurity from pg_class where relname = 'client_avatars';

-- expect 0 rows (no policies by design)
select policyname from pg_policies where tablename = 'client_avatars';

-- expect 2 rows
select column_name from information_schema.columns
where table_name = 'client_avatars' and column_name like 'likeness%';
```

## Migration 0042 — a generation can belong to an avatar (2026-09-30)

`supabase/migrations/0042_generations_avatar.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0041** (`client_avatars`).

Makes `generations.node_id` nullable, adds `avatar_id` (cascade) with an index, and adds a
check that every row has a node or an avatar (D291). This is what lets Avatar Studio images use
the existing credit ledger.

**Existing rows are untouched** — each already has a `node_id`, so the check passes.

**Safe to re-run.** `add column if not exists`, `create index if not exists`, and the constraint
is dropped before it is added.

**Ordering:** apply before deploying the app code. Until it lands, generating in the Avatar
Studio fails with `null value in column "node_id"`.

**Verify after running:**

```sql
-- expect: is_nullable = YES
select is_nullable from information_schema.columns
where table_name = 'generations' and column_name = 'node_id';

-- expect 1 row
select conname from pg_constraint where conname = 'generations_owner_check';

-- expect 0 — no row is owned by nothing
select count(*) from generations where node_id is null and avatar_id is null;
```

## Migration 0043 — `client_voices` (2026-09-30)

`supabase/migrations/0043_client_voices.sql`. Paste into the Supabase SQL editor → Run.

Creates `client_voices` (D292): which ElevenLabs account voices belong to which client — one
row per voice cloned for the client or saved from the Voice Library for it. One ElevenLabs
account serves every client, so this is what keeps one client's clone out of another's picker.
RLS is enabled with zero policies (default-deny, as `0041`).

**Purely additive** — one new table, no existing table altered, no backfill. Voices already on
the ElevenLabs account (anything picked in Change voice before this, or cloned by hand) are not
recorded for any client and do not appear under "This client" in the Avatar Studio; Change voice
on Video Gen still lists the whole account and is unaffected.

**Not safe to re-run:** `create table` fails if the table exists. That failure is harmless.

**Ordering:** apply before deploying the app code. Until it lands, the Avatar Studio's voice
picker fails to load with `relation "client_voices" does not exist`.

**Verify after running:**

```sql
-- expect 1 row, rowsecurity = true
select relname, relrowsecurity from pg_class where relname = 'client_voices';

-- expect 1 row: the (client_id, elevenlabs_voice_id) uniqueness
select conname from pg_constraint
where conrelid = 'client_voices'::regclass and contype = 'u';
```

## Migration 0044 — `background_jobs` + Brand Images sources (2026-10-05)

`supabase/migrations/0044_background_jobs_and_brand_image_sources.sql`. Paste into the Supabase
SQL editor → Run.

Two parts:

- **`client_brand_images` gains six columns** (D303): `source` (`upload | website | instagram |
  facebook`, default `upload`), `media_type` (`image | video`, default `image`), `thumbnail_url`,
  `source_url`, `posted_at`, `source_ref`, plus a partial unique index on
  `(client_id, source_ref)`. Every existing row becomes `source = 'upload'`, `media_type = 'image'`
  through the defaults — which is what they are.
- **`background_jobs`** (D306): the generic lifecycle table for long-running jobs, first used by
  the brand asset import (D302). RLS enabled with zero policies (default-deny, as `0041`).

**Not safe to re-run:** `add column` / `create table` fail if they exist. That failure is harmless.

**Ordering:** apply **before** deploying the app code. The KB page and KB builds read
`client_brand_images.source`; until the column exists they fail with
`column client_brand_images.source does not exist`.

**Also required, same window:** `APIFY_TOKEN` must be set in the **Trigger.dev** production
environment (the `asset-import` task calls Apify directly), and the `asset-import` task must be
deployed with the rest of `trigger/`.

**Verify after running:**

```sql
-- expect 0 — every existing image is an upload
select count(*) from client_brand_images where source <> 'upload';

-- expect 2 rows: client_brand_images_source_ref_idx, background_jobs_one_live_idx
select indexname from pg_indexes
where indexname in ('client_brand_images_source_ref_idx', 'background_jobs_one_live_idx');

-- expect 1 row, rowsecurity = true; and 0 policies
select relname, relrowsecurity from pg_class where relname = 'background_jobs';
select policyname from pg_policies where tablename = 'background_jobs';
```

## Migration 0045 — `client_brand_images.sort_at` (2026-10-05)

`supabase/migrations/0045_brand_images_sort_at.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0044.**

Adds a stored generated column `sort_at = coalesce(posted_at, created_at)` and the partial index
`client_brand_images_imported_page_idx` the Brand assets grid pages on (keyset pagination, newest
post first). Existing rows fill themselves.

**Not safe to re-run:** `add column` fails if it exists. That failure is harmless.

**Ordering:** apply before deploying the app code. Until it lands, the Brand assets tab shows
"Couldn't load the brand assets" (`column client_brand_images.sort_at does not exist`).

**Verify after running:**

```sql
-- expect 0 — every row has a sort key
select count(*) from client_brand_images where sort_at is null;

-- expect 1 row
select indexname from pg_indexes where indexname = 'client_brand_images_imported_page_idx';
```

## Migration 0046 — `client_brand_images.width` / `height` (2026-10-05)

`supabase/migrations/0046_brand_images_dimensions.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0044.**

Adds nullable `width` and `height` (positive integers): each imported asset's displayed pixel size,
recorded at import so the Brand assets masonry knows every tile's aspect ratio before the image
loads. Existing rows stay null; the browser measures those.

**Not safe to re-run:** `add column` fails if it exists. That failure is harmless.

**Ordering:** apply **before** deploying the `asset-import` Trigger task. The task writes these
columns; until they exist **every imported asset fails to save** (the import reports them as
failed and the job still succeeds with 0 new).

**Verify after running:**

```sql
-- expect 2 rows
select column_name from information_schema.columns
where table_name = 'client_brand_images' and column_name in ('width', 'height');
```

## Migration 0048 — `client_brand_image_cards` + `set_kb_image_analysis` (2026-10-07)

`supabase/migrations/0048_brand_image_cards.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0044.**

Creates `client_brand_image_cards` (one card per brand image, cascades with the image and the client)
and the function `set_kb_image_analysis(p_version_id, p_value)`, which replaces only the
`image_analysis` section of a KB version's output (D312). RLS enabled with zero policies
(default-deny, as `0041`).

**Not safe to re-run:** `create table` fails if it exists (harmless); the function uses
`create or replace`.

**Ordering:** apply **before** deploying the app code and the `image-analysis` Trigger task. Until it
lands, image analysis runs fail ("The image analysis didn't finish") and the tab shows no result.

**Also required, same window:** `GOOGLE_GENAI_API_KEY` must be set in the **Trigger.dev** environment
(the `image-analysis` task calls Gemini), and the task must be deployed with the rest of `trigger/`.

**Verify after running:**

```sql
-- expect 1 row, rowsecurity = true; and 0 policies
select relname, relrowsecurity from pg_class where relname = 'client_brand_image_cards';
select policyname from pg_policies where tablename = 'client_brand_image_cards';

-- expect 1 row
select proname from pg_proc where proname = 'set_kb_image_analysis';
```

## Migration 0049 — image cards on two axes, format + purpose (2026-10-07)

`supabase/migrations/0049_brand_image_cards_two_axis.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0048.**

Renames `client_brand_image_cards.category` → `format`, adds `purpose`, and indexes both by client
(D314).

**Not safe to re-run:** the rename fails once applied (harmless).

**Ordering:** apply **before** deploying the app code and the `image-analysis` Trigger task: the new
code writes `format` and `purpose`, so every card save fails until it lands.

**Verify after running:**

```sql
-- expect 2 rows: format, purpose (and no category)
select column_name from information_schema.columns
where table_name = 'client_brand_image_cards' and column_name in ('category', 'format', 'purpose');
```

## Migration 0050 — KB writes that keep Image Analysis (2026-10-07)

`supabase/migrations/0050_kb_safe_writes.sql`. Paste into the Supabase SQL editor → Run.
**Depends on 0048.**

Adds two functions (D318): `save_kb_output_keep_image_analysis(p_version_id, p_output)` (the review
screen's Save: every section but Image Analysis) and `set_kb_field(p_version_id, p_path, p_value)`
(one field, for field re-analysis). Neither touches existing data.

**Safe to re-run:** both use `create or replace`.

**Ordering:** apply **before** deploying the app code: until it lands, saving the KB review screen
and re-analysing a single field fail.

**Verify after running:**

```sql
-- expect 2 rows
select proname from pg_proc where proname in ('save_kb_output_keep_image_analysis', 'set_kb_field');
```

## Migration 0055 — stuck-reservation sweep waits 50 minutes (2026-10-10)

`supabase/migrations/0055_stuck_reservations_threshold.sql`. Paste into the Supabase SQL editor → Run.

Moves the `stuck_reservations` view's threshold from 15 to 50 minutes, to follow the
`video-generate` task's `maxDuration` going from 600s to 2400s (Seedance and Kling poll for up to
30 minutes). No data changes.

**Safe to re-run:** `create or replace view`.

**Ordering:** apply **before or with** the deploy that raises `maxDuration` (both Trigger.dev and
the app). Deploying the new limit first leaves a window where the 15-minute sweep fails and refunds
jobs that are still running, and their finished videos are then dropped.

**Verify after running:**

```sql
-- expect the definition to contain '00:50:00'
select pg_get_viewdef('stuck_reservations');
```

## Async image generation (D366) — no migration, but deploy order and env matter (2026-10-13)

Image Gen and Composite now start a generation and return; the provider call runs in the new
`image-generate` Trigger.dev task, which reports back through the generation webhook. No schema
change.

**Ordering:**

1. **Fail old stuck image rows (pre-deploy, once).** An image row left `running` from before this
   deploy would otherwise show its node as generating and refuse new starts until it ages out.
   Run in the Supabase SQL editor:

   ```sql
   update generations
   set status = 'failed',
       error = 'The generation failed. Please try again.',
       updated_at = now()
   where type = 'image'
     and status = 'running'
     and created_at < now() - interval '1 hour';
   ```

   Any reservation still held by those rows is refunded by the `stuck_reservations` sweep as usual.
   **Safe to re-run.**

2. **Deploy the Trigger.dev tasks before the app**: `image-generate` (new) and `video-generate`
   (its retry rule changed), with the rest of `trigger/`. The app triggers `image-generate` by id; if
   the app ships first, every image start fails with "Couldn't start the generation."

3. **Set the image provider keys in both Trigger.dev projects' env** (staging and production), not
   only in Vercel: the provider calls now run inside the task. `OPENAI_API_KEY` (GPT Image),
   `GOOGLE_GENAI_API_KEY` (Gemini) and `BYTEPLUS_API_KEY` (Seedream), alongside the
   `APP_URL` and `TRIGGER_WEBHOOK_SECRET` the webhook already needs.

4. Then deploy the app.

**Verify after deploying:**

```sql
-- expect 0: no image row running for more than an hour
select count(*) from generations
where type = 'image' and status = 'running' and created_at < now() - interval '1 hour';
```

## Dubbing node (D374–D377) — no migration, but deploy order and env matter (2026-10-15)

New generation types `dub` and `lipsync` (`generations.type` is free text; no schema change) and
two Trigger.dev tasks, `video-dub` and `video-lip-sync`.

**Ordering:**

1. **Set the keys in both Trigger.dev projects' env** (staging and production) **and in Vercel**:
   `SARVAM_API_KEY`, `FAL_KEY`. The routes refuse with "Dubbing isn't set up yet." without them.
2. **Deploy the Trigger.dev tasks before the app** (`npm run deploy:trigger`). The app triggers
   `video-dub` / `video-lip-sync` by id; app first means every start fails and is refunded.
3. Then deploy the app.

**Verify after deploying:**

```sql
-- expect 0: no dub or lip sync running for more than 20 minutes (runs give up at 12)
select count(*) from generations
where type in ('dub', 'lipsync') and status = 'running' and created_at < now() - interval '20 minutes';
```

## Migrations 0059 + 0060 — Rough Cut Editor and Auto captions (D388–D401, 2026-10-22)

`supabase/migrations/0059_rough_cut_editor.sql` (the edit, media facts, the generation lock) and
`supabase/migrations/0060_media_transcripts.sql` (stored transcripts, one row per file). Paste each
into the Supabase SQL editor → Run, in order.

New generation type `transcribe` and job kind `editor-transcribe` (both free text; no schema change
beyond the new table). New Trigger.dev tasks: `editor-export` and `editor-transcribe`.

**Safe to re-run:** 0060 uses `create table if not exists`.

**Ordering:**

1. Apply 0059, then 0060.
2. **Set `ELEVEN_LABS_API_KEY` in both Trigger.dev projects' env** (staging and production) **and in
   Vercel**. The transcribe route refuses with "Captions aren't set up yet." without it.
3. **Deploy the Trigger.dev tasks before the app** (`npm run deploy:trigger`). The app triggers
   `editor-transcribe` by id; app first means every start fails and is refunded.
4. Then deploy the app.

**Verify after running:**

```sql
-- expect the table to exist and RLS on
select relrowsecurity from pg_class where relname = 'media_transcripts';
-- expect 0: no captions run stuck for more than 20 minutes
select count(*) from generations
where type = 'transcribe' and status = 'running' and created_at < now() - interval '20 minutes';
```

## Migration 0062 — five permissions, one owner, client members (D538–D547, 2026-11-13)

`supabase/migrations/0062_permission_based_access.sql`. Never applied before 13 Nov 2026, so it
was rewritten in place; the 11 Nov presets version is not applied anywhere and never will be.
Paste into the Supabase SQL editor → Run.

What it adds:
- `org_memberships`: `is_owner` (one per agency, unique index `org_memberships_one_owner`),
  `permissions text[]` (only `generate, approve, share, delete, invite`), `access_given_at`
  (null = signed up, waiting for the owner), `invited_by`. There is no View or Edit permission.
- `membership_clients`: one row per client a person is on, with that client's permissions.
  Having the row is what lets the person see the client; an empty set means they can only look.
  A new row copies the person's agency set; the owner never has rows.
- `org_invitations`: member invites carry the client; the owner invite (`as_owner`) has none.
  The link's token is stored as issued (unique index), so Copy link shows the same link; single
  use, 7 days, server-only (RLS on, no policies). Resend replaces the token; Cancel revokes.
  One open invite per email per agency (unique index on `org_id, lower(email)`) and one open
  owner invite per agency. The app also refuses an email with an open invite in another agency
  (one agency per person). That lookup, by email across agencies, has no index: the table is
  small. An index on `lower(email)` where the invite is open can be added in a later migration.
- Triggers: `org_memberships_cascade_permissions` (an agency-level change reaches every client
  row as what was added and removed), `org_memberships_keep_owner` (deferred: an agency that has
  an owner always keeps one), `membership_clients_prepare` (no owner rows; copies the set).
- Functions (service role only): `get_membership_access`, `transfer_agency_owner`,
  `create_agency_with_owner_invite`, `accept_invitation`, `list_agency_people`,
  `find_user_by_email`; `auth_org_ids()` behind the eight "org isolation" policies.
- `nodes_keep_canvas` / `edges_keep_canvas`: a canvas save can't move another canvas's node or
  join nodes across canvases (a refused row fails the save with `check_violation`).
- `org_review_counts_for_types(uuid, text[])` (nothing calls it; 0063 drops it) and `admin_action`
  in the audit log's event types.

**Day one (runs once):** in each agency the earliest-joined `org_role = 'owner'` membership becomes
the owner. Everyone else gets Generate, Approve, Share and Delete, access given, and a row with
those four on every existing client, so nobody loses access. Nobody gets Invite (only Yuvabe adds
people today). The backfill is skipped if any membership already has access given, so a re-run
never hands waiting people those four.

**Before applying, list agencies with more than one owner** (the earliest stays owner; the others
become members with Generate, Approve, Share and Delete):

```sql
select o.name, count(*) as owners, array_agg(p.display_name order by m.joined_at) as by_join_date
  from org_memberships m
  join organizations o on o.id = m.org_id
  left join profiles p on p.user_id = m.user_id
 where m.org_role = 'owner'
 group by o.id, o.name
having count(*) > 1;
```

**`org_role` stays** and is unread by the new code. New code keeps it in step (`owner` for the
owner, `designer` for a member who joins; `transfer_agency_owner` sets the new owner to `owner`
and the previous one to `senior`) so 0012's `org_memberships_last_owner` trigger agrees. A later
migration drops `org_role` and that trigger once production runs the new code. Don't create
agencies, members or clients with the old code between applying 0062 and deploying the new code:
the old admin screens don't set `is_owner`, and a client the old code creates gets no
`membership_clients` rows, so only the owner sees it until people are added on its Members page.

**If 0062 was applied before commit `0e63955b`** (13 Nov 2026, the switch from six permissions to
five): that version stored `view` and `edit`, and its check constraints refuse `invite`. It must be
re-applied from the current file, which replaces the functions (`transfer_agency_owner`, the
cascade and the rest). Re-applying alone is not enough: both check constraints are guarded
(`if not exists`, `create table if not exists`) and the backfill is skipped once anyone has access
given, so the old constraints and the stored `view` and `edit` would stay. Run this first, then
re-apply the current file:

```sql
begin;
-- the cascade trigger also removes them from each person's client rows; the second update is a backstop
update org_memberships set permissions = array_remove(array_remove(permissions, 'view'), 'edit')
 where permissions && array['view','edit'];
update membership_clients set permissions = array_remove(array_remove(permissions, 'view'), 'edit')
 where permissions && array['view','edit'];
alter table org_memberships drop constraint org_memberships_permissions_known;
alter table membership_clients drop constraint membership_clients_permissions_known;
alter table membership_clients add constraint membership_clients_permissions_known
  check (permissions <@ array['generate','approve','share','delete','invite']::text[]);
commit;
-- re-applying 0062 then adds org_memberships_permissions_known back with the five.
-- expect 0 for both afterwards
select count(*) from org_memberships where permissions && array['view','edit'];
select count(*) from membership_clients where permissions && array['view','edit'];
```

**Ordering** (merging deploys on this repo: Vercel is git-integrated):

1. Run the multi-owner query above and note the result.
2. Apply 0062 (staging before any staging deploy of this branch, production before the merge to
   `main`).
3. Run the checks below.
4. Then deploy the code. Deployed before 0062, `get_membership_access` is missing and every
   signed-in request fails.

**Environment, each environment (Vercel), before the people screens are used (spec §6.7, §9):**

- `APP_URL`: the environment's public address. Invite links and every email's button use it.
  Without it an invite link is the path alone (`/invite/…`): it is shown to copy, works when
  opened on the same site, and is not emailed. The signed-up and access-ready emails are skipped.
  Invites and actions still succeed either way.
- `RESEND_API_KEY` and `EMAIL_FROM`, where `EMAIL_FROM` is an address on a sending domain verified
  in Resend (each environment's key must be allowed to send from it). Without either, nothing is
  emailed; invites are still created and the link is shown to copy. The verified domain is
  `creativeos.yuvabe.com` (Resend, verified 18 Nov 2026); the sender is
  `EMAIL_FROM="CreativeOS <noreply@creativeos.yuvabe.com>"`. Checked end to end on 18 Nov: an
  invite to Resend's test address `delivered@resend.dev` was sent and delivered.

**The invite page is outside the session check.** `src/proxy.ts` excludes `/invite/*`: the token is
the capability, and someone invited has no account yet. The proxy also sets an `x-pathname` header
(always overwritten) that the root layout reads to send a person waiting for access to
`/onboarding` from any page.

**Known limitation: Google Drive is one account for the whole platform.** The Drive picker returns
that account's read-only access token, and the Drive file, folder and import routes use the same
login. They need only Generate on any client, so anyone with Generate on one client, in any agency,
can open every file that account can see, including folders other agencies use (D539).

**Old admin screens are gone with this code:** no temporary passwords, no role select. A new agency
is "Add an agency" (name, owner email and monthly credit limit, Unlimited unless one is set); the
owner signs up from the emailed link. An agency with
no owner shows Resend while its owner invite is open, otherwise "Invite an owner". People are
managed on the agency page's People and Clients tabs; Make owner is only there. Every change made
from Admin is in the audit log as `admin_action`.

**Check by hand in the app on staging after deploying:**

1. Add an agency with an email you can read; open the link and sign up; you land on an empty client
   list as owner.
2. As that owner, create a client, open Members, invite someone new; sign up from that link in a
   private window; you see "You're being onboarded". Type another address (say `/clients`) or
   click any link: you stay on onboarding.
3. The owner gets the signed-up email (with "Give them permissions on the Team page."); the header
   shows Team 1. Give access with no permissions picked; the person gets the access-ready email,
   reloads and sees the client and its work, the canvas read-only, AI buttons disabled with the
   reason; Team shows them as "Can look".
4. Edit them on Team to Generate, Approve, Share, Delete and Invite: on their next request the
   canvas is editable and Generate works. Remove Generate again: their next request is refused;
   their buttons follow on focus.
5. With Invite, that person opens the client's Members page from the Members button: they see the
   list with no Remove, Resend, Cancel or Set permissions, and no Copy link on open invites. They
   invite someone new; that person signs up and waits (Signed up on Team). The owner and the
   inviter each get the signed-up email; only the owner's has the Team page line. The Members page
   of a client they are on without Invite, or not on, is the 404 page.
6. Resend an open invite twice within a minute: the second is refused with "That invite was just
   sent. Try again in a minute."; the first link stops working. Invite, from a second agency, an
   email that has an open invite in the first: refused with "This email already belongs to another
   agency."
7. In `impersonation_audit_log`, the agency's `admin_action` rows list each change from Admin.

```sql
-- expect the admin actions from step 1 and any Admin changes
select event_type, detail, occurred_at from impersonation_audit_log
 where target_org_id = '<agency>' and event_type = 'admin_action' order by occurred_at;
-- open invites past 7 days that were never used (the app refuses them; informational)
select count(*) from org_invitations where accepted_at is null and revoked_at is null and expires_at < now();
```

**Verify after running:**

```sql
-- expect one owner per agency that had one
select org_id, count(*) from org_memberships where is_owner group by org_id having count(*) <> 1;
-- expect 0: every non-owner has access given and exactly generate, approve, share, delete
select count(*) from org_memberships
 where not is_owner
   and (access_given_at is null or permissions <> array['generate','approve','share','delete']);
-- expect 0: every non-owner is on every client of their agency
select count(*) from org_memberships m join clients c on c.org_id = m.org_id
 where not m.is_owner
   and not exists (select 1 from membership_clients mc
                    where mc.user_id = m.user_id and mc.org_id = m.org_id and mc.client_id = c.id);
-- expect 0: no owner has client rows
select count(*) from membership_clients mc join org_memberships m using (user_id, org_id) where m.is_owner;
-- expect one row for a member, with a clients array
select * from get_membership_access('<a member user id>');
-- expect 0: no edge joins nodes on another canvas
select count(*) from edges e
  join nodes s on s.id = e.source_node_id
  join nodes t on t.id = e.target_node_id
 where s.canvas_id <> e.canvas_id or t.canvas_id <> e.canvas_id;
```

**Check by hand on staging (spec §11), in a transaction you roll back:**

```sql
begin;
-- cascade: remove generate at agency level; every client row of that person loses it
update org_memberships set permissions = array['approve','share','delete']
 where user_id = '<member>' and org_id = '<agency>';
select client_id, permissions from membership_clients where user_id = '<member>';
-- owner protection: refused with "The agency owner can't be removed." at commit
delete from org_memberships where org_id = '<agency>' and is_owner;
rollback;
```

## Migration 0063 — views off the public API, every invite send counted, foreign keys indexed (D539, D549, 2026-11-16)

`supabase/migrations/0063_close_views_and_count_resends.sql`. Apply after 0062, in the same window
(staging before the staging deploy of this branch, production before the merge to `main`). Safe to
re-run. Paste into the Supabase SQL editor → Run.

What it does:
- `review_queue_items`, `org_credit_usage` and `stuck_reservations` were plain views: anyone with
  the anon key from the browser bundle could read every agency's review queue (client and canvas
  names, outputs, notes), credit spend and stuck reservations, because a view runs with its
  owner's rights. Only the server reads them, with the service role (`src/lib/db/review.ts`,
  `src/lib/db/organizations.ts` `getOrgCreditUsage`, `trigger/reconcile-stuck-generations.ts`), so
  0063 revokes them from `anon` and `authenticated` and also sets `security_invoker`, so a later
  re-grant would read through the tables' own RLS. No read in the app changes.
- `org_review_counts(uuid)` (0031, the pending counts, called only by the server) is closed to
  `public`, `anon` and `authenticated` the same way. `org_review_counts_for_types` (0062, never
  called) is dropped.
- `organizations.invite_window_start` and `invite_window_count`: each agency's invite counter. No
  new table. `take_invite_send(p_org_id, p_limit)` (service role only) takes one send in a single
  update on the agency's row: it starts a new window when there is none or the last one began
  more than 24 hours ago, otherwise adds one while the count is under the limit, and answers false
  at the limit. The app calls it right before a new member invite, Admin's Invite an owner and every
  Resend, so Resend now counts (before, resending an invite didn't add to the count). Add an agency
  doesn't call it: the agency is new. The window is fixed (24 hours from its first send), not
  rolling. The one-a-minute Resend gap still reads the invite's own sent time. Counters start at 0,
  so every agency starts with a fresh window.
- Indexes for twelve foreign keys that had none: `background_jobs.org_id`,
  `node_version_decisions.org_id`, `canvas_reviews.canvas_id`, `script_panel_takes.client_id`,
  `script_panel_picks.take_id`, `script_reviews.client_id`, `script_review_comments.version_id`
  and `parent_id`, `client_script_messages.client_id`, `client_kb_jobs.version_id`,
  `nodes.active_version_id`, `editor_edits.org_id`. All small tables, so `create index` (not
  `concurrently`, which the SQL editor can't run in a transaction) takes a moment.

**Ordering:** apply 0063, then deploy the code. Deployed before 0063, `take_invite_send` is missing
and every invite and Resend fails with "Something went wrong". Applied before the code, nothing
breaks: the old code keeps counting invitation rows.

**Verify after running:**

```sql
-- expect security_invoker=true on all three
select relname, reloptions from pg_class
 where relname in ('review_queue_items', 'org_credit_usage', 'stuck_reservations');
-- expect no rows: anon and authenticated hold nothing on the views or org_review_counts
select table_name, grantee, privilege_type from information_schema.role_table_grants
 where table_name in ('review_queue_items', 'org_credit_usage', 'stuck_reservations')
   and grantee in ('anon', 'authenticated');
select has_function_privilege('anon', 'org_review_counts(uuid)', 'execute');  -- expect false
-- expect 0: the function is gone
select count(*) from pg_proc where proname = 'org_review_counts_for_types';
-- expect false for both: the counter function is the service role's only
select has_function_privilege('anon', 'take_invite_send(uuid, int)', 'execute'),
       has_function_privilege('authenticated', 'take_invite_send(uuid, int)', 'execute');
-- expect 12 rows
select indexname from pg_indexes where indexname in (
  'background_jobs_org_id_idx', 'node_version_decisions_org_id_idx', 'canvas_reviews_canvas_id_idx',
  'script_panel_takes_client_id_idx', 'script_panel_picks_take_id_idx', 'script_reviews_client_id_idx',
  'script_review_comments_version_id_idx', 'script_review_comments_parent_id_idx',
  'client_script_messages_client_id_idx', 'client_kb_jobs_version_id_idx',
  'nodes_active_version_id_idx', 'editor_edits_org_id_idx');
```

**Check from outside, with the anon key** (from `NEXT_PUBLIC_SUPABASE_ANON_KEY`), for each view:

```sh
curl "<SUPABASE_URL>/rest/v1/review_queue_items?limit=1" -H "apikey: <anon key>"
curl "<SUPABASE_URL>/rest/v1/org_credit_usage?limit=1" -H "apikey: <anon key>"
curl "<SUPABASE_URL>/rest/v1/stuck_reservations?limit=1" -H "apikey: <anon key>"
```

Expect a 401 with `permission denied for view …` (code `42501`) or an empty `[]`. Rows coming back
means the revoke didn't apply. Then in the app: the client list's review counts, a canvas's review
drawer and badges, the review inbox and the header's credits still show as before.

**Check resends are counted, on staging,** with an agency you can test on:

```sql
-- note the count, Resend one open invite in the app (Team or a client's Members page), run again:
-- it goes up by one. A new invite adds one too.
select invite_window_start, invite_window_count from organizations where id = '<agency>';
```

A second Resend within a minute is refused with "That invite was just sent." and adds nothing (the
gap is checked before a send is taken). At 50 sends
in the window, both a new invite and a Resend are refused with "You've sent 50 invites today. Try
again tomorrow." To try that without sending 50 emails, in a transaction you roll back:

```sql
begin;
update organizations set invite_window_start = now(), invite_window_count = 50 where id = '<agency>';
select take_invite_send('<agency>', 50);  -- expect false
update organizations set invite_window_start = now() - interval '25 hours' where id = '<agency>';
select take_invite_send('<agency>', 50);  -- expect true: a new window, count 1
select invite_window_count from organizations where id = '<agency>';  -- expect 1
rollback;
```


## Migration 0064 — node-files uploads and deletes for the service role only (2026-11-16)

Apply after 0063 (any order with the code: nothing in the app writes to this bucket).

- The `node-files` storage bucket (0004) had insert and delete policies on `storage.objects` that
  checked only the bucket, with no role, so the anon key could upload files into it or delete
  files from it. Nothing in the app writes to that bucket any more (uploads go to Google Cloud
  Storage through `src/lib/storage/`); the only call left is the server deleting an old
  supabase.co file in `removeObject`, with the service role, which isn't affected by policies.
  0064 drops both policies and adds none, so only the service role can write. `Public read
  node-files` and the bucket's public setting stay as they were: old rows can still show files by
  their public URL.

It is its own migration so that, if this project refuses `drop policy` on `storage.objects`
("must be owner of table objects"), 0063 is unaffected. In that case delete the two policies by
hand: Supabase dashboard → Storage → Policies → `node-files` → delete "Authenticated insert
node-files" and "Authenticated delete node-files".

**Verify after running:**

```sql
-- expect one row, "Public read node-files" (SELECT): the insert and delete policies are gone
select policyname, cmd from pg_policies
 where schemaname = 'storage' and tablename = 'objects' and policyname like '%node-files%';
```

**Check node-files from outside, with the anon key:**

```sh
curl -X POST "<SUPABASE_URL>/storage/v1/object/node-files/test.txt" \
  -H "apikey: <anon key>" -H "Authorization: Bearer <anon key>" --data "x"
```

Expect a 400 or 403 (`new row violates row-level security policy`). A 200 means the insert policy
is still there; if it does go through, delete `test.txt` in the dashboard. Then in the app, open a
canvas with File nodes and images made before the move to Google Cloud Storage (if there are any):
they still display.

## Two migrations numbered 0062 (2026-11-18)

Staging's `0062_client_review_versions.sql` (client review versions, D495–D499) and this branch's
`0062_permission_based_access.sql` were written at the same time and share the number. They touch
different tables, so either can run first, and both are already applied on the development
database. Neither is renamed, because both have been applied. On production, run both before 0063.

## Migration 0065 — the browser's direct reads follow the client list (D550, 2026-11-18)

Apply after 0064, in any order with the code: the app reads these tables through the service role,
which policies don't affect, and the browser only uses them for Realtime.

- Eight tables could be read by anyone in an agency through the public API with their own sign-in
  (`org isolation` checked only the agency). The permission tests of 17 November showed a member,
  and someone still waiting for access, reading the canvases and brand kit jobs of a client they
  are not on.
- `auth_client_ids()` lists the clients a person may see: every client of an agency they own, and
  the clients they are on once the owner has given access. `canvases`, `client_kb_jobs`,
  `generations`, `node_versions`, `node_version_decisions`, `node_version_annotations` and
  `moodboard_items` now need the row's client in that list, besides the agency. Rows without a
  client id find it through small definer lookups (`node_client_id` and the like), each a
  primary-key read.
- `credit_transactions` is readable by the agency's owner only (credits are owner-only in the app).
- No tables, no columns, no data changes.

**Verify after running:**

```sql
-- expect 8 rows; each qual mentions auth_client_ids except credit_transactions (is_owner)
select tablename, qual from pg_policies
 where schemaname = 'public' and policyname = 'org isolation'
 order by tablename;

-- expect 6 rows, all security definer
select proname, prosecdef from pg_proc
 where proname in ('auth_client_ids', 'node_client_id', 'version_client_id',
                   'decision_client_id', 'moodboard_client_id', 'generation_client_id');
```

**Check in the app:** as an owner, open a canvas and run a generation: the version appears without a
reload (Realtime on `node_versions` and `generations`), and the profile menu's credits update. As a
member on one client, start a brand kit build there: its progress still updates. The permission
tests' "Round the app" set (`node bypass.mjs` in the test folder) should now pass every case.

**Rollback** (puts back the agency-only reads of 0062):

```sql
do $$
declare t text;
begin
  foreach t in array array['canvases', 'client_kb_jobs', 'generations', 'node_versions',
    'node_version_decisions', 'node_version_annotations', 'moodboard_items', 'credit_transactions'] loop
    execute format('drop policy if exists "org isolation" on %I', t);
    execute format('create policy "org isolation" on %I for select using (org_id in (select auth_org_ids()))', t);
  end loop;
end $$;
drop function if exists generation_client_id(uuid, uuid, uuid);
drop function if exists decision_client_id(uuid);
drop function if exists version_client_id(uuid);
drop function if exists moodboard_client_id(uuid);
drop function if exists node_client_id(uuid);
drop function if exists auth_client_ids();
notify pgrst, 'reload schema';
```

## Migration 0067 — the market agent's reading of a reference (D530, 2026-11-24)

`0067_market_item_readings.sql` adds one nullable column, `moodboard_items.reading jsonb`: the market
research agent's reading of a post (hook, format, pacing, on-screen text, setting, occasion), so a
post is read once. Safe to re-run (`add column if not exists`) and safe in any order with the code:
the code treats a missing reading as unread. No data to backfill, no policy change (the column is
covered by the existing `moodboard_items` read policy from 0065).

**Check:** `select column_name from information_schema.columns where table_name = 'moodboard_items' and column_name = 'reading';` returns one row.

**Rollback:** `alter table public.moodboard_items drop column if exists reading;`

## Owed: the copilot journey's migrations 0063–0066 (2026-11-24)

These are on the staging database and have no entry here yet. Each needs its own section before
production: `0063_client_market_status` (clients.market_status; existing clients start approved),
`0064_client_copilot_messages` (the onboarding thread table), `0065_kb_review_writes` (two KB review
functions, no table change), `0066_copilot_turn_traces` (turn traces, kept 30 days by a daily task).

## Migrations 0076 + 0077 — AI model catalog (D552–D556, 2026-11-21)

`supabase/migrations/0076_ai_model_catalog.sql` (the `ai_models` and `ai_model_prices` tables, the
price guard, three `generations` columns) and `supabase/migrations/0077_ai_models_seed.sql` (today's
image and video models as rows). Paste each into the Supabase SQL editor → Run, in order.

Nothing reads the catalog yet (Plan 1b switches the readers), so no deploy order applies.

**Safe to re-run:** 0076 uses `if not exists` / `create or replace` / `drop trigger if exists`;
0077 inserts with `on conflict (id) do nothing`.

**Verify after running:**

```sql
-- expect both true
select relname, relrowsecurity from pg_class where relname in ('ai_models', 'ai_model_prices');
-- expect the three new columns
select column_name from information_schema.columns
where table_name = 'generations' and column_name in ('model_price_id', 'provider_bill', 'record_only');
-- expect two rows: live 16, retired 4 (20 models; retired are gpt-image-1 and the three Veo models)
select status, count(*) from ai_models group by status;
```

## Migration 0078 — model prices (D557, 2026-11-22)

`supabase/migrations/0078_ai_model_prices_seed.sql`: one price row per image and video model from
1 Jan 2026, and a second row for Omni 1.1 at 1.2 rates from 3 Dec 2026 08:00 UTC. Paste into the
Supabase SQL editor → Run.

**Ordering:** 0076, 0077 and 0078 must all be on an environment **before** the Plan 2a code is
deployed there. That code refuses to start a video or image run whose model has no price row, so
deploying it first stops every video and image generation.

**Safe to re-run:** `on conflict (model_id, effective_from) do nothing`.

**Verify after running:**

```sql
-- expect 21
select count(*) from ai_model_prices;
-- expect two rows for Omni 1.1: 2026-01-01 and 2026-12-03 08:00
select effective_from from ai_model_prices where model_id = 'gemini:gemini-omni-1.1-flash' order by 1;
-- expect an error: "ai_model_prices rows are never edited"
update ai_model_prices set note = note where model_id = 'gemini:gemini-omni-1.2-flash';
```

## Migrations 0079 + 0080 — service prices and provider bills (D558–D559, 2026-11-22)

`supabase/migrations/0079_ai_service_models.sql` (five service models in `ai_models`) and
`supabase/migrations/0080_ai_service_prices.sql` (their prices, plus a dated row per Kling model
that adds the price per Kling unit). Paste each into the Supabase SQL editor → Run, in order,
after 0076–0078.

**Ordering:** apply both **before** the 2b code deploys to an environment. Without them every dub,
lip sync, voice change, auto-captions run and prompt run is refused with "This model has no price
set, so it can't run right now."

**Safe to re-run:** both insert with `on conflict … do nothing`.

**Verify after running:**

```sql
-- expect 5
select count(*) from ai_models where kind in ('dub','lipsync','voice','transcribe','text');
-- expect 8 (5 service rows + 3 Kling unit rows), counted by the note 0080 writes
select count(*) from ai_model_prices where note in ('Seeded from the code prices (D558).', 'Adds the price per Kling unit (D558).');
```

## Migration 0081 — record-only generations need no owner (D560, 2026-11-23)

`supabase/migrations/0081_generations_record_only_owner.sql`. Paste into the Supabase SQL editor → Run, after 0080.
Apply **before** the 2b-ii code deploys; without it every record-only insert fails (logged, not shown, and the cost is lost).
**Safe to re-run:** drops and re-adds the constraint.

```sql
-- expect: CHECK (((node_id IS NOT NULL) OR (avatar_id IS NOT NULL) OR (script_id IS NOT NULL) OR record_only))
select pg_get_constraintdef(oid) from pg_constraint where conname = 'generations_owner_check';
```

## Migrations 0082 + 0083 — text and scrape models and prices (D560, 2026-11-23)

`supabase/migrations/0082_ai_text_models.sql` (five text models and the Apify scrape model in `ai_models`) and
`supabase/migrations/0083_ai_text_prices.sql` (their published prices). Paste each into the Supabase SQL editor → Run, in order, after 0081.
Apply **before** the 2b-ii code deploys; without them the free features' provider calls are recorded with no cost.

**Safe to re-run:** both insert with `on conflict … do nothing`.

**Verify after running:**

```sql
-- expect 7 (6 here + the prompt model from 0079)
select count(*) from ai_models where kind in ('text','scrape');
-- expect 7
select count(*) from ai_model_prices where note in ('Published rate (D560).', 'Published rate after the introductory price (D560).', 'Apify reports each run''s cost in USD (D560).');
```

## Migration 0084 — each image and video model names its own adapter (D561, 2026-11-23)

`supabase/migrations/0084_ai_models_adapters.sql`. Paste into the Supabase SQL editor → Run, after 0083.
Apply **before** the 1b-i code deploys to Vercel and Trigger.dev. Without it every image and video row still has a
family key (`image:openai`, `video:kling`, …) and no provider model name, so no adapter resolves and every image
and video run is refused with "This model isn't available. Pick another."
**Deploy:** until 0084 is applied, every image and video run is refused, and a voice preview reserves credits and then fails and refunds.
It sets `adapter_key` and `provider_model_id` and re-writes label, params, rules and capabilities from the code.
It never touches `status`, `replaced_by` or `sort_order`.
**Safe to re-run:** an `update … where id = …`; running it again writes the same values.

```sql
-- expect the two numbers to be equal: every image and video row has its own adapter key
select count(*), count(distinct adapter_key) from ai_models where kind in ('image','video');
-- expect 0: no family key and no missing provider model name left
select count(*) from ai_models
where kind in ('image','video')
  and (adapter_key in ('image:openai','image:gemini','image:seedream','video:kling','video:seedance','video:gemini','video:veo')
       or provider_model_id is null);
-- expect video:gemini-omni-1.2-flash / gemini-omni-1.2-flash, video:seedance-2-5 / dreamina-seedance-2-5-260628
select id, adapter_key, provider_model_id from ai_models
where id in ('gemini:gemini-omni-1.2-flash', 'seedance:seedance-2-5');
```

## Migration 0085 — per-model month stats for the admin (D570, 2026-11-23)

`supabase/migrations/0085_ai_model_month_stats.sql`. Paste into the Supabase SQL editor → Run, after 0084.
Apply **before** Plan 4 deploys to Vercel. Both admin model pages (the models list and a model's page) error without the function; nothing else uses it.
It adds one index (`generations_created_at_idx`) and one read-only function (`ai_model_month_stats`) that returns, per model, the runs, provider cost, credits and unpriced runs in a date range.
It changes no data.
The index is built without `concurrently`, so it locks writes to `generations` while it builds. On a large `generations` table apply it at a quiet time, or first run `create index concurrently if not exists generations_created_at_idx on generations (created_at);` by hand (the migration's `if not exists` then skips it).
**Safe to re-run:** `create index if not exists` and `create or replace function`.

```sql
-- expect 1 row
select count(*) from pg_proc where proname = 'ai_model_month_stats';
-- expect rows for models used this month (or none on a fresh database), never an error
select * from ai_model_month_stats(date_trunc('month', now()), now() + interval '1 day') limit 5;
```

## Migration 0086 — credit settings in the database (D571, 2026-11-24)

`supabase/migrations/0086_credit_settings.sql`. Paste into the Supabase SQL editor → Run, after 0085.
Apply **before** Plan 5a deploys to Vercel. Without the `credit_settings` table the model catalog read fails, and every paid run is refused.
It adds the `credit_settings` table (the margin and the rounding step that turn a run's cost into credits, as dated rows), a guard so a row is never edited and one that has started is never deleted, and one starting row: no margin, round up to the next 5 credits, from 2026-01-01. That is exactly how credits work today, so nothing changes until an admin adds a row.
**Safe to re-run:** `create table if not exists`, `create or replace function`, `drop trigger if exists`, and the starting row is skipped if it is there.

**Ordering:** apply before deploying the app code **and** the Trigger.dev tasks. Without it every client page shows "Could not load the models.", paid runs are refused, and runs that finish can't be settled.

```sql
-- expect 1 row: margin 0, step 5, from 2026-01-01
select effective_from, margin_percent, round_step from credit_settings order by effective_from;
-- expect an error: rows are never edited
update credit_settings set round_step = 1;
```

## Migration 0087 — credit settings can't be cancelled at the last minute (D571, 2026-11-24)

`supabase/migrations/0087_credit_settings_lead.sql`. Paste into the Supabase SQL editor → Run, after 0086.
Apply with Plan 5a, before the super admin adds or cancels a credit setting. It replaces the guard function so a row can't be deleted in the 2 minutes before it starts (other servers keep the old catalog for up to a minute). The app also refuses it, and says so; this is the database's own check.
**Safe to re-run:** `create or replace function`; the trigger from 0086 is unchanged.
**Ordering:** apply before deploying the app code. If it lands later, only the database's check is missing; the app's check still works.

```sql
-- expect 1 row: true
select prosrc like '%interval ''2 minutes''%' as has_lead from pg_proc where proname = 'credit_settings_guard';
```

## Migration 0088 — replace, reorder and agencies affected for the model admin; a 2-minute lead for prices (D572, 2026-11-24)

`supabase/migrations/0088_admin_price_ops.sql`. Paste into the Supabase SQL editor → Run, after 0087.
Apply before the plan 5b code deploys. It does five things:
- `ai_model_prices_guard` (the 0076 trigger function) now refuses to delete a price in the 2 minutes before it starts, as 0087 does for credit settings. Other servers keep the old catalog for up to a minute, so a run may already be using that row. The app refuses the same window, and a new price set to start within 2 minutes is moved out to 2 minutes; a price that starts now is still allowed.
- `replace_ai_model_price` deletes a price that starts more than 2 minutes from now and adds its replacement in one transaction. A price that has started, starts within 2 minutes, or belongs to another model is refused and nothing changes; so is a replacement that starts in the past.
- `reorder_ai_models` writes the order of one kind's models in one statement and records who changed each row (`updated_by`, `updated_at`). The list must name every model of that kind once.
- `ai_model_month_runs_by_org` returns this month's runs, cost and credits per agency per model, in one grouped query.
- Execute on the three new functions and on 0085's `ai_model_month_stats` is taken away from public, anon and authenticated and granted to the service role only.

**Safe to re-run:** `create or replace function` throughout, `drop function if exists` for a two-argument `reorder_ai_models` that never shipped, and the revokes and grants repeat harmlessly. No table changes.
**Ordering:** apply before deploying the 5b code. If it lands later, replacing a price and reordering models fail with "Could not save. Try again." until it is applied. The models list, a model's page and the Credits page still open, but their agencies-affected lists show no agencies (the failed read is logged as `modelRunsByAgency failed`). The price lead is then enforced by the app only.

```sql
-- expect 4 rows, each with service_role_can = true and anon_can = false and authenticated_can = false
select p.proname,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_can,
       has_function_privilege('anon', p.oid, 'execute') as anon_can,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('replace_ai_model_price', 'reorder_ai_models', 'ai_model_month_runs_by_org', 'ai_model_month_stats')
order by p.proname;
-- expect 1 row: true (the price guard has the 2-minute lead)
select prosrc like '%interval ''2 minutes''%' as has_lead from pg_proc where proname = 'ai_model_prices_guard';
-- expect 1 row: p_kind text, p_ids text[], p_updated_by uuid
select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'reorder_ai_models';
-- expect 1 row: a number, no error (the grouped query runs)
select count(*) from ai_model_month_runs_by_org(date_trunc('month', now()), now());
```

## Migration 0089 — replace a scheduled credit settings change (D572, 2026-11-24)

`supabase/migrations/0089_replace_credit_settings.sql`. Paste into the Supabase SQL editor → Run, after 0088.
Apply before the plan 5b code deploys. It does two things:
- `replace_credit_settings` deletes a credit settings change that starts more than 2 minutes from now and adds the new settings in one transaction. The Credits page uses it when new settings start on the same IST day as a scheduled change. A change that has started, or starts within 2 minutes, is refused and nothing changes; so are new settings that start in the past. The table's own checks (margin 0 to 200, step 1, 5 or 10, one change per start) still apply.
- Execute on it is taken away from public, anon and authenticated and granted to the service role only.

**Safe to re-run:** `create or replace function`; the revoke and grant repeat harmlessly. No table changes.
**Ordering:** apply before deploying the 5b code. If it lands later, saving new credit settings over a scheduled change fails with "Could not save. Try again." until it is applied, and so does the toast's Undo after such a replace (it puts the earlier change back with a second replace). Adding, cancelling and undoing other credit settings changes work.

```sql
-- expect 1 row: service_role_can = true, anon_can = false, authenticated_can = false
select p.proname,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_can,
       has_function_privilege('anon', p.oid, 'execute') as anon_can,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'replace_credit_settings';
-- expect 1 row: p_cancel_id uuid, p_effective_from timestamp with time zone, p_margin_percent numeric, p_round_step integer, p_note text, p_created_by uuid
select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'replace_credit_settings';
-- expect 1 row: true (a row inside the 2-minute lead is refused)
select prosrc like '%interval ''2 minutes''%' as has_lead from pg_proc where proname = 'replace_credit_settings';
```

## Migration 0090 — billing_payments (D573, 2026-11-19)

Apply after 0089, in any order with the code: nothing reads the table until the test page is on.

**Renumbered 2026-11-25.** The billing migrations were 0066–0076 on the Razorpay branch and became
0090–0100 when it took in staging, whose copilot and model catalog migrations already use 0066, 0067
and 0076. Each file's SQL is unchanged. A database that ran them under the old numbers (dev) needs
nothing more; an environment that has not run them applies 0090–0100 in order, after 0089.

- Adds the `billing_payments` table (one row per Razorpay order; owners of the agency can read their
  own rows, only the server writes) and the `record_razorpay_payment` function, which the Razorpay
  webhook calls to mark an order paid and add its credits once.
- Safe to apply: a new table and a new function only. No existing table, column or row changes.
- It can go to production even though the test page stays off there (`RAZORPAY_TEST_PAGE` is set
  only on a developer's machine and the dev deployment): with no orders, the table stays empty.

**Verify after running:**

```sql
-- expect one row: billing_payments, RLS on
select relname, relrowsecurity from pg_class where relname = 'billing_payments';

-- expect one row, security definer
select proname, prosecdef from pg_proc where proname = 'record_razorpay_payment';
```

**Rollback:**

```sql
drop function if exists record_razorpay_payment(text, text);
drop table if exists billing_payments;
notify pgrst, 'reload schema';
```

Dropping the table and function leaves any `adjustment` rows already written in `credit_transactions`, so the credits stay granted. To remove them too, run this for the affected org(s):

```sql
delete from credit_transactions
where type = 'adjustment' and generation_id is null and org_id = '<org id>';
```

## Migration 0091 — credit_grants (D574, 2026-11-20)

Apply after 0090 and **before** the release that calls the new functions. The code before that
release still calls `reserve_credits`, which 0091 leaves in place (0092 drops it).

- Adds `billing_mode` (default `managed`) and `plan_type` (default `standard`) to `organizations`.
  Every existing agency becomes managed and behaves as before.
- Adds `credit_grants` (a paying agency's credits, each with an end date; owners can read their
  own), `credit_grant_uses` and `billing_log` (server only).
- Adds `reserve_credits_v2`, `settle_credits`, `refund_credits` and `credit_balance` (service role
  only). From the release, every run's hold and settlement goes through them.
- Adds Admin's billing changes (`admin_set_billing_mode`, `admin_grant_credits`,
  `admin_take_back_credits`, `admin_set_grant_end`), each writing its `billing_log` row in the same
  transaction. The agency page's Billing tab reads grants and the log, so the page needs 0091.
- Safe to apply: new columns with defaults, new tables, new functions. No existing row changes.

**Verify after running:**

```sql
-- expect three rows, RLS on
select relname, relrowsecurity from pg_class
 where relname in ('credit_grants', 'credit_grant_uses', 'billing_log');

-- expect eight rows, security definer
select proname, prosecdef from pg_proc
 where proname in ('reserve_credits_v2', 'settle_credits', 'refund_credits', 'credit_balance',
                   'admin_set_billing_mode', 'admin_grant_credits', 'admin_take_back_credits', 'admin_set_grant_end');

-- expect every agency managed
select billing_mode, count(*) from organizations group by 1;
```

**Check on staging after the release** (spec `2026-11-20-credit-grants-design.md`, "Checking the
SQL"): set one test agency to `billing_mode = 'plans'`, write grants by hand, and run the seven
cases there (no grants; one free grant; free plus plan; refund; repeated settle; free ended; a
managed agency with a limit). Then set the test agency back to `managed` and delete its grants.

Then in Admin (piece 2): add a paying agency with free credits (the invite email has the free
credits line); on its Billing tab take some back, move the end date, end them now, add credits,
switch to managed and back. The billing log shows each change with its reason.

**Rollback** (only with the code from before the release deployed, since the release calls the
new functions):

```sql
drop function if exists admin_set_grant_end(uuid, timestamptz, uuid, text);
drop function if exists admin_take_back_credits(uuid, numeric, uuid, text);
drop function if exists admin_grant_credits(uuid, text, numeric, timestamptz, uuid, text);
drop function if exists admin_set_billing_mode(uuid, text, uuid, text);
drop function if exists credit_balance(uuid);
drop function if exists refund_credits(uuid, uuid);
drop function if exists settle_credits(uuid, uuid, numeric);
drop function if exists reserve_credits_v2(uuid, uuid, numeric);
drop table if exists billing_log;
drop table if exists credit_grant_uses;
drop table if exists credit_grants;
alter table organizations drop column if exists plan_type, drop column if exists billing_mode;
notify pgrst, 'reload schema';
```

## Migration 0092 — billing catalog (D577, 2026-11-21)

Apply after 0091, in any order with the code: nothing reads these tables until piece 3.

- Adds the catalog and billing tables: `billing_products` (plans and top-up packs; a custom plan
  has an agency), `billing_prices` (fixed once written, one per interval and currency),
  `billing_settings` (planning rate and margins over time, seeded with one row),
  `billing_discounts`, `billing_accounts` (GSTIN, Razorpay customer), `billing_subscriptions`
  (one live per agency) and `razorpay_events` (each webhook once).
- `billing_payments` gains what each payment was charged with (kind, price, subscription,
  discount, currency, discount, tax, total, rate, invoice); existing rows become `kind = 'test'`.
  Its status also allows `failed` and `refunded`.
- `credit_grants` gains `price_id` and `subscription_id`.
- Safe to apply: new tables, nullable columns or columns with defaults, a wider status check.

**Verify after running:**

```sql
-- expect seven rows, RLS on
select relname, relrowsecurity from pg_class
 where relname in ('billing_products', 'billing_prices', 'billing_settings', 'billing_discounts',
                   'billing_accounts', 'billing_subscriptions', 'razorpay_events');

-- expect one row: 100
select inr_per_usd from billing_settings;

-- a price can't change: the update must fail
insert into billing_products (kind, name) values ('plan', 'Check') returning id;
insert into billing_prices (product_id, amount_minor, interval_months, credits, credits_every_months)
values ('<product id>', 1000000, 1, 100000, 1) returning id;
update billing_prices set amount_minor = 1 where id = '<price id>';
delete from billing_products where name = 'Check';
```

**Rollback:**

```sql
drop index if exists credit_grants_subscription_id_idx;
drop index if exists credit_grants_price_id_idx;
alter table credit_grants drop column if exists subscription_id, drop column if exists price_id;
alter table billing_payments drop constraint if exists billing_payments_status_check;
alter table billing_payments add constraint billing_payments_status_check check (status in ('created', 'paid'));
alter table billing_payments
  drop column if exists razorpay_invoice_id, drop column if exists inr_per_usd,
  drop column if exists total_minor, drop column if exists tax_minor,
  drop column if exists discount_minor, drop column if exists currency,
  drop column if exists discount_id, drop column if exists subscription_id,
  drop column if exists price_id, drop column if exists kind;
drop table if exists razorpay_events;
drop table if exists billing_subscriptions;
drop table if exists billing_accounts;
drop table if exists billing_discounts;
drop table if exists billing_settings;
drop table if exists billing_prices;
drop function if exists billing_prices_fixed();
drop table if exists billing_products;
notify pgrst, 'reload schema';
```

## Migration 0093 — Admin writes the catalog (D578, 2026-11-21)

Apply after 0092 and **before** the release with Admin's Plans and prices page (the page calls
`billing_price_subscriber_counts`).

- `billing_log.org_id` becomes nullable: catalog and settings changes are logged with no agency.
- Adds a `billing_settings` row: ₹100 to the dollar, plan margin 20%, top-up margin 25%, minimum
  margin 15%. The margins are examples until the real prices are set.
- Adds `admin_save_billing_settings`, `admin_save_product`, `admin_add_price`,
  `admin_set_price_active` (each logs in the same transaction) and
  `billing_price_subscriber_counts`. Service role only.
- Safe to apply: one relaxed column, one inserted row, new functions.

**Verify after running:**

```sql
-- expect 15
select min_margin_pct from billing_settings order by effective_from desc limit 1;

-- expect five rows, security definer
select proname, prosecdef from pg_proc
 where proname in ('admin_save_billing_settings', 'admin_save_product', 'admin_add_price',
                   'admin_set_price_active', 'billing_price_subscriber_counts');
```

**Check in Admin after the release:** Plans and prices opens with the settings; add a plan and a
monthly price (the margin shows; a price below 15% shows the warning); add a top-up pack and a
price; give the plan a new price (the old one shows Hidden); hide and show a price.

**Rollback:**

```sql
drop function if exists billing_price_subscriber_counts();
drop function if exists admin_set_price_active(uuid, boolean, uuid);
drop function if exists admin_add_price(uuid, bigint, bigint, integer, numeric, integer, integer, uuid, uuid, text);
drop function if exists admin_save_product(uuid, text, text, text, integer, boolean, uuid);
drop function if exists admin_save_billing_settings(numeric, numeric, numeric, numeric, uuid, text);
delete from billing_settings where min_margin_pct = 15 and created_by is null;
delete from billing_log where org_id is null;
alter table billing_log alter column org_id set not null;
notify pgrst, 'reload schema';
```

## Migration 0094 — one-step plan save (D579, 2026-11-21)

Apply after 0093 and **before** the release with the redesigned Plans and prices page (adding or
editing a plan calls `admin_save_offer`).

- Adds `admin_save_offer`: adds a plan or top-up pack with its price, or edits it. A changed
  amount or credits becomes a new price; the old one is hidden and its live subscriptions move to
  the new one from their next payment. Logged in the same transaction. Service role only.
- Safe to apply: one new function.

**Verify after running:**

```sql
-- expect one row, security definer
select proname, prosecdef from pg_proc where proname = 'admin_save_offer';
```

**Rollback:**

```sql
drop function if exists admin_save_offer(uuid, text, text, text, boolean, bigint, numeric, integer, uuid, text);
notify pgrst, 'reload schema';
```

## Migration 0095 — monthly plans (D580, 2026-11-21)

Apply after 0094, then release. It replaces `reserve_credits_v2` (same arguments) with one more
refusal, `payment_due`. Code from before the release would treat that answer as unknown and fail
the run, but no agency has a subscription before the release, so it can't occur.

- Adds `record_subscription_charge` (Razorpay's `subscription.charged`: records the payment once,
  sets the paid period and the plan charged, writes the month's plan grant) and
  `set_subscription_status` (the other subscription events). Service role only.
- `reserve_credits_v2` refuses a paying agency whose plan payment is due, before its credits.
- Safe to apply: new functions and a replaced one with the same behaviour for every agency today.

**Razorpay setup for this release:** in the Razorpay Dashboard (test mode), the webhook must send
`subscription.activated`, `subscription.charged`, `subscription.pending`,
`subscription.halted`, `subscription.cancelled`, `subscription.completed`,
`subscription.resumed` and `order.paid`.

**Verify after running:**

```sql
-- expect two rows, security definer
select proname, prosecdef from pg_proc
 where proname in ('record_subscription_charge', 'set_subscription_status');
```

**Check after the release (test mode):** on `/billing-test` as the owner of a paying agency,
subscribe to a plan with a test card; after the webhook, Admin's Billing tab shows the plan as
Active with its renewal date and a Plan grant. Cancel shows Cancelled and the end date.

**Rollback:** re-run the `reserve_credits_v2` definition from 0091, then:

```sql
drop function if exists set_subscription_status(text, text, timestamptz, timestamptz);
drop function if exists record_subscription_charge(text, text, text, text, bigint, timestamptz, timestamptz);
notify pgrst, 'reload schema';
```

## Migration 0096 — top-ups (D581, 2026-11-21)

Apply after 0095, in any order with the code: it replaces `record_razorpay_payment` (same
arguments). A test payment behaves exactly as before; a top-up payment (only made by the new code)
writes a top-up grant.

- A paid top-up writes a `topup` grant ending when the plan's paid month ends (or after the
  price's `valid_days`); if the plan has no paid month left, the credits last 30 days.
- Safe to apply: one replaced function, unchanged for every payment that exists today.

**Verify after running:**

```sql
-- expect the new body: it mentions 'topup'
select position('topup' in prosrc) > 0 from pg_proc where proname = 'record_razorpay_payment';
```

**Check after the release (test mode):** with an active plan on `/billing-test`, buy a top-up
pack; after the webhook, Admin's Billing tab lists a Top-up grant ending with the plan month.

**Rollback:** re-run the `record_razorpay_payment` definition from 0090.

## Migration 0097 — who used what (D583, 2026-11-21)

Apply after 0096 and before the release with "Who used what" on Billing.

- Adds the index `generations (org_id, created_at)` and `org_credit_usage_by` (credits charged in a
  period per member, client or canvas; service role only, read-only).
- Safe to apply: an index and a read-only function. On a large `generations` table the index build
  locks writes to it briefly; apply at a quiet time, or build it with `create index concurrently`
  by hand first (the migration's `if not exists` then skips it).

**Verify after running:**

```sql
select indexname from pg_indexes where indexname = 'generations_org_id_created_at_idx';
select proname, prosecdef from pg_proc where proname = 'org_credit_usage_by';
```

**Rollback:**

```sql
drop function if exists org_credit_usage_by(uuid, timestamptz, timestamptz, text);
drop index if exists generations_org_id_created_at_idx;
notify pgrst, 'reload schema';
```

## Migration 0098 — failed payment rules (D585, 2026-11-21)

Apply after 0097, in any order with the code (the code before it never reads the new column).

- Adds `billing_subscriptions.payment_due_since` (indexed where set).
- Replaces `set_subscription_status` and `record_subscription_charge` (same arguments) with
  forward-only rules: an ended plan stays ended; a late payment-due for a period already paid is
  ignored; an older charge found late is recorded without moving the paid period back.
- Safe to apply: a nullable column, a partial index, two replaced functions.

**Trigger.dev:** the release adds two scheduled tasks, `reconcile-billing-orders` (hourly) and
`reconcile-billing-plans` (nightly, 02:00 India time). They need `RAZORPAY_KEY_ID` and
`RAZORPAY_KEY_SECRET` in the Trigger.dev environment, as the app has.

**Verify after running:**

```sql
select column_name from information_schema.columns
 where table_name = 'billing_subscriptions' and column_name = 'payment_due_since';
```

**Rollback:** re-run the two function definitions from 0095, then:

```sql
drop index if exists billing_subscriptions_payment_due_since_idx;
alter table billing_subscriptions drop column if exists payment_due_since;
notify pgrst, 'reload schema';
```

## Migration 0099 — live credits after a payment (D586, 2026-11-21)

Apply after 0098, in any order with the code.

- Adds `credit_grants` and `billing_subscriptions` to the `supabase_realtime` publication, so an
  owner's popover and workspace bar update when credits arrive or the plan changes. Owners receive
  the rows through the "owners read" policies; members receive nothing.
- Safe to apply: re-runnable; no table or row changes.

**Verify after running:**

```sql
-- expect two rows
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and tablename in ('credit_grants', 'billing_subscriptions');
```

**Rollback:**

```sql
alter publication supabase_realtime drop table credit_grants, billing_subscriptions;
```

## Migration 0100 — billing history a page at a time (D588, 2026-11-23)

Apply after 0099, before or with the code (the paged lists work without it, only slower).

- Adds indexes for the paged billing lists: an agency's billing log and payments newest first,
  Admin › Payments across agencies, and plans renewing or ending soon.
- Drops `billing_log_org_id_idx` and `billing_payments_org_id_idx`; the new indexes lead with
  `org_id` and serve the same lookups.
- Safe to apply: re-runnable; no table or row changes.

**Verify after running:**

```sql
-- expect four rows
select indexname from pg_indexes
 where indexname in ('billing_log_org_id_created_at_idx', 'billing_payments_org_id_created_at_idx',
                     'billing_payments_listed_created_at_idx', 'billing_subscriptions_status_period_end_idx');
```

**Rollback:**

```sql
create index if not exists billing_log_org_id_idx on billing_log (org_id);
create index if not exists billing_payments_org_id_idx on billing_payments (org_id);
drop index if exists billing_log_org_id_created_at_idx, billing_payments_org_id_created_at_idx,
  billing_payments_listed_created_at_idx, billing_subscriptions_status_period_end_idx;
```

## Migration 0101 — the admin agencies list (D590, 2026-11-26)

Apply after 0100, before or with the code. The page works without it: owner emails, people counts
and last activity show as "—" until it is applied, and the server log says
`[admin] could not read agency activity`.

- Adds `admin_agency_activity()`: for every agency, the owner's login email, how many people it has
  and when it last ran anything. One read for the whole Admin › Agencies list. Service role only.
- Safe to apply: re-runnable (`create or replace`); no table or row changes.

**Verify after running:**

```sql
-- expect one row per agency; last_run_at null for an agency that never ran
select * from admin_agency_activity() limit 5;
-- expect false, false
select has_function_privilege('anon', 'admin_agency_activity()', 'execute'),
       has_function_privilege('authenticated', 'admin_agency_activity()', 'execute');
```

**Rollback:**

```sql
drop function if exists admin_agency_activity();
notify pgrst, 'reload schema';
```

## Migration 0102 — Admin plans and payments (D592, 2026-11-26)

Apply after 0101, **before** the code: Admin › Plans and prices and Admin › Payments call the two
new functions on every load and show "Couldn't load" until they exist.

- Adds `admin_offer_health(p_since)`: every price's running plans (active, cancelling, payment due),
  what the active ones pay each month before GST, and the payments for it since `p_since`. One
  grouped read for the Plans page and the Payments line "a month from plans". Service role only.
- Adds `admin_payment_totals(p_from, p_to, p_query)`: payments by status for a date range and an
  agency search, for the Payments tabs and totals. Service role only.
- Adds `billing_payments_admin_created_at_idx` (`created_at desc` where kind <> test) and drops
  0100's `billing_payments_listed_created_at_idx`, which left out started checkouts ("Not finished"
  is now a tab).
- Safe to apply: re-runnable (`create or replace`, `if not exists`, `if exists`); no table or row
  changes.

**Verify after running:**

```sql
-- expect one row per price with a running plan or a payment this month
select * from admin_offer_health(date_trunc('month', now())) limit 5;
-- expect one row per status that has payments this month
select * from admin_payment_totals(date_trunc('month', now()), null, null);
-- expect billing_payments_admin_created_at_idx only
select indexname from pg_indexes
 where indexname in ('billing_payments_admin_created_at_idx', 'billing_payments_listed_created_at_idx');
-- expect false, false, false, false
select has_function_privilege('anon', 'admin_offer_health(timestamptz)', 'execute'),
       has_function_privilege('authenticated', 'admin_offer_health(timestamptz)', 'execute'),
       has_function_privilege('anon', 'admin_payment_totals(timestamptz, timestamptz, text)', 'execute'),
       has_function_privilege('authenticated', 'admin_payment_totals(timestamptz, timestamptz, text)', 'execute');
```

**Rollback:**

```sql
create index if not exists billing_payments_listed_created_at_idx on billing_payments (created_at desc)
  where status <> 'created' and kind <> 'test';
drop index if exists billing_payments_admin_created_at_idx;
drop function if exists admin_offer_health(timestamptz);
drop function if exists admin_payment_totals(timestamptz, timestamptz, text);
notify pgrst, 'reload schema';
```

## Migration 0103 — plan price moves (D593, 2026-11-26)

Apply after 0102, **before** the code: Admin › Plans and prices calls `admin_price_moves()` on every
load, and Billing reads the two new columns.

- Adds `billing_subscriptions.next_price_scheduled_at` (when Razorpay agreed to charge the next
  price from the next renewal) and `next_price_refused` (upi / emandate / other: why it can't move),
  with a check on the refusal and a partial index on the moves not set up yet.
- Adds trigger `billing_subscriptions_next_price_reset`: a new `next_price_id` (or none, as a renewal
  clears it) clears both unless the same update sets them.
- Replaces `admin_save_offer`: a changed price moves plans that are created, active or payment due
  (no longer cancelled ones), resets their answer, and counts only active and payment due in
  `moved_count`. An owner's own choice is still left alone.
- Adds `record_plan_move(subscription, price, refused)` (saves Razorpay's answer once, logs
  `plan_move` on the agency) and `admin_price_moves()` (the moves grouped for Admin). Service role
  only.
- Safe to apply: re-runnable (`if not exists`, guarded constraint, `create or replace`, `drop trigger
  if exists`). Existing rows get null in both columns, so every plan already marked by 0094 shows as
  "not set up yet" until the nightly check (or the next price change) sets it up on Razorpay.

**Then deploy the Trigger.dev tasks** (`npx trigger.dev deploy`, staging and production): the new
`move-plan-price` task, and `reconcile-billing-plans`, which now also sets up moves left waiting. The
task sends the owner email, so `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` must be set in the
Trigger.dev environment as well as Razorpay's keys.

**Verify after running:**

```sql
-- expect two rows
select column_name from information_schema.columns
 where table_name = 'billing_subscriptions' and column_name in ('next_price_scheduled_at', 'next_price_refused');
-- expect one row per (price, next price, state) with a running plan marked to move
select * from admin_price_moves();
-- expect the trigger
select tgname from pg_trigger where tgname = 'billing_subscriptions_next_price_reset';
-- expect false, false, false, false
select has_function_privilege('anon', 'record_plan_move(uuid, uuid, text)', 'execute'),
       has_function_privilege('authenticated', 'record_plan_move(uuid, uuid, text)', 'execute'),
       has_function_privilege('anon', 'admin_price_moves()', 'execute'),
       has_function_privilege('authenticated', 'admin_price_moves()', 'execute');
```

**Rollback** (then re-apply 0094 to restore its `admin_save_offer`):

```sql
drop function if exists admin_price_moves();
drop function if exists record_plan_move(uuid, uuid, text);
drop trigger if exists billing_subscriptions_next_price_reset on billing_subscriptions;
drop function if exists billing_subscriptions_next_price_reset();
drop index if exists billing_subscriptions_pending_move_idx;
alter table billing_subscriptions drop constraint if exists billing_subscriptions_next_price_refused_check;
alter table billing_subscriptions drop column if exists next_price_refused;
alter table billing_subscriptions drop column if exists next_price_scheduled_at;
notify pgrst, 'reload schema';
```

## Migration 0104 — price approvals (D595, 2026-11-26)

Apply after 0103, **before** the code: Billing reads the four new columns, the approve route inserts
a `scheduled` row (refused by the old status check), and Admin › Plans and prices reads
`admin_price_moves()`'s new columns.

- Adds `billing_subscriptions.ends_unless_approved_at`, `approval_reminded_at`, `approved_at` and
  `starts_at`, and the `scheduled` status (an approval subscription at a new price, waiting beside
  the live plan until it starts).
- Replaces the "one live plan" unique index so it leaves out `scheduled`, and adds one allowing at
  most one `scheduled` row per agency, plus a partial index on `ends_unless_approved_at`.
- Replaces `record_plan_move` (a UPI or mandate refusal gets an end date: the first renewal at least
  7 days away), `set_subscription_status` and `record_subscription_charge` (an approval that starts
  becomes the plan and ends the one it replaces), `admin_save_offer` (also marks `scheduled` rows on a
  replaced price) and the 0103 reset trigger function (also clears the reminder). Drops and recreates
  `admin_price_moves()` (new return columns `first_end`, `last_end`).
- Adds `record_price_approval(text)`, `billing_end_replaced_subscription(uuid, uuid)` and trigger
  `billing_subscriptions_on_end` (logs `price_not_approved`, ends unfinished approvals).
- Clears `next_price_refused` on plans 0103 refused as UPI or bank mandate, so the next run asks
  their owners (with the email and a fair end date) instead of leaving them on the old price.
- Safe to apply: re-runnable (`if not exists`, `drop … if exists`, `create or replace`). The index is
  dropped and recreated inside the same migration; no existing row is `scheduled`, so it cannot fail.

**Then deploy the Trigger.dev tasks** (`npx trigger.dev deploy`, staging and production):
`move-plan-price` (asks for approval after a UPI or mandate refusal and stops a final cycle at once)
and `reconcile-billing-plans` (stops old subscriptions in their final cycle, sends the 3-day
reminder, and checks approval subscriptions against Razorpay).

**And in each Razorpay webhook** (test mode for dev and staging, live mode for production), turn on
`subscription.authenticated`, so the list in "Razorpay setup" below becomes 9 events. Without it an
approval is only seen by the nightly check.

**Verify after running:**

```sql
-- expect four rows
select column_name from information_schema.columns
 where table_name = 'billing_subscriptions'
   and column_name in ('ends_unless_approved_at', 'approval_reminded_at', 'approved_at', 'starts_at');
-- expect the two unique indexes with their new conditions
select indexname, indexdef from pg_indexes
 where indexname in ('billing_subscriptions_one_live_idx', 'billing_subscriptions_one_scheduled_idx');
-- expect the trigger
select tgname from pg_trigger where tgname = 'billing_subscriptions_on_end';
-- expect zero: every 0103 UPI or mandate refusal is waiting to be asked again
select count(*) from billing_subscriptions
 where next_price_refused in ('upi', 'emandate') and ends_unless_approved_at is null and status in ('active', 'payment_due');
-- expect false, false
select has_function_privilege('anon', 'record_price_approval(text)', 'execute'),
       has_function_privilege('authenticated', 'record_price_approval(text)', 'execute');
select * from admin_price_moves();
```

**Rollback** (only while no row is `scheduled`; end them first. Then re-apply 0103 for
`record_plan_move`, `admin_save_offer`, `admin_price_moves` and the reset trigger function, and 0098
for `set_subscription_status` and `record_subscription_charge`):

```sql
update billing_subscriptions set status = 'ended', ended_at = coalesce(ended_at, now()) where status = 'scheduled';
drop trigger if exists billing_subscriptions_on_end on billing_subscriptions;
drop function if exists billing_subscriptions_on_end();
drop function if exists record_price_approval(text);
drop function if exists billing_end_replaced_subscription(uuid, uuid);
drop function if exists admin_price_moves();
drop index if exists billing_subscriptions_ends_unless_approved_idx;
drop index if exists billing_subscriptions_one_scheduled_idx;
drop index if exists billing_subscriptions_one_live_idx;
create unique index billing_subscriptions_one_live_idx on billing_subscriptions (org_id) where status <> 'ended';
alter table billing_subscriptions drop constraint if exists billing_subscriptions_status_check;
alter table billing_subscriptions add constraint billing_subscriptions_status_check
  check (status in ('created', 'active', 'payment_due', 'cancelling', 'ended'));
alter table billing_subscriptions drop column if exists starts_at;
alter table billing_subscriptions drop column if exists approved_at;
alter table billing_subscriptions drop column if exists approval_reminded_at;
alter table billing_subscriptions drop column if exists ends_unless_approved_at;
notify pgrst, 'reload schema';
```

## Migration 0105 — owner credit emails (D596, 2026-11-27)

Apply after 0104, **before** the code: the hourly task calls `billing_owner_emails_due` and the claim
functions, which don't exist until then (each run would log a failure and send nothing).

- Adds `organizations.low_credits_warned_at` (when the owners were last told credits are running low;
  credits that arrive after it start a new credit period) and `credit_grants.ending_warned_at` (a free
  grant told it ends in 3 days, once per grant), plus a partial index on free grants not yet told.
- Adds `billing_owner_emails_due(numeric, interval, integer)`: everything due now for every paying
  agency in one read, with the open grants, the live plan and the owners' login emails.
- Adds `claim_low_credits_email(uuid, timestamptz)`, `release_low_credits_email(uuid, timestamptz,
  timestamptz)`, `claim_free_ending_email(uuid)` and `release_free_ending_email(uuid, timestamptz)`:
  each send is taken once before it goes and given back if it fails.
- Safe to apply: re-runnable (`if not exists`, `create or replace`), new nullable columns only, no
  existing row changes. Nothing is backfilled: on the first run, agencies already at 80% or more and
  free grants already within 3 days of their end get their email once.

**Then deploy the Trigger.dev tasks** (`npx trigger.dev deploy`, staging and production):
`reconcile-billing-orders` (hourly) now sends the emails. It needs `RESEND_API_KEY`, `EMAIL_FROM` and
`APP_URL` in each Trigger.dev environment (already required by the approval emails); without the
email settings nothing is sent and each run tries again.

**Verify after running:**

```sql
-- expect two rows
select table_name, column_name from information_schema.columns
 where (table_name, column_name) in (('organizations', 'low_credits_warned_at'), ('credit_grants', 'ending_warned_at'));
-- expect the index
select indexname from pg_indexes where indexname = 'credit_grants_free_ending_idx';
-- expect false, false
select has_function_privilege('anon', 'billing_owner_emails_due(numeric, interval, integer)', 'execute'),
       has_function_privilege('authenticated', 'claim_low_credits_email(uuid, timestamptz)', 'execute');
-- what the next hourly run would look at (read-only; the code still applies Billing's "low" rule)
select kind, agency, owner_emails, grant_id from billing_owner_emails_due(0.8, '72 hours', 200);
```

**Rollback** (deploy the previous `reconcile-billing-orders` first):

```sql
drop function if exists release_free_ending_email(uuid, timestamptz);
drop function if exists claim_free_ending_email(uuid);
drop function if exists release_low_credits_email(uuid, timestamptz, timestamptz);
drop function if exists claim_low_credits_email(uuid, timestamptz);
drop function if exists billing_owner_emails_due(numeric, interval, integer);
drop index if exists credit_grants_free_ending_idx;
alter table credit_grants drop column if exists ending_warned_at;
alter table organizations drop column if exists low_credits_warned_at;
notify pgrst, 'reload schema';
```

## Migration 0106 — the owner's Usage page reads (D597, 2026-11-27)

Apply after 0105, **before** the code: the Usage page (`/billing`) and its two routes
(`/api/billing/usage`, `/api/billing/usage/runs`) call `org_usage_overview` and `org_usage_runs`,
which don't exist until then (the page would show its error state).

- Adds `org_usage_overview(uuid, timestamptz, timestamptz, timestamptz)`: everything the page shows
  for a month in one read, from the ledger's `consumption` rows: credits by India day and run type,
  by model, member, client and canvas (named), the month before in all, and the last 7 days and the
  7 before for the pace. A charge whose run was deleted later comes back as `removed`.
- Adds `org_usage_runs(uuid, timestamptz, timestamptz, text, text, text[], integer, integer)`: one
  group's runs from the same rows, newest first, with who made each and on which canvas and client.
- Both are read-only, `security definer`, service role only. No new index: they filter
  `credit_transactions` by `(org_id, created_at)`, which 0019 indexed, and join by primary keys.
- `org_credit_usage_by` (0097) stays but nothing in the app calls it after this release.
- Safe to apply: `create or replace` only, nothing written.

**Verify after running:**

```sql
-- expect two rows, both true
select proname, prosecdef from pg_proc where proname in ('org_usage_overview', 'org_usage_runs');
-- expect false, false
select has_function_privilege('anon', 'org_usage_overview(uuid, timestamptz, timestamptz, timestamptz)', 'execute'),
       has_function_privilege('authenticated', 'org_usage_runs(uuid, timestamptz, timestamptz, text, text, text[], integer, integer)', 'execute');
-- one agency's month: the 'day' rows add up to the same total as the 'member' rows (read-only)
select section, sum(credits) from org_usage_overview('<org id>', date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata', now() + interval '1 day', now() - interval '2 months')
 where section in ('day', 'member', 'model') group by section;
```

**Rollback** (deploy the previous page first):

```sql
drop function if exists org_usage_runs(uuid, timestamptz, timestamptz, text, text, text[], integer, integer);
drop function if exists org_usage_overview(uuid, timestamptz, timestamptz, timestamptz);
notify pgrst, 'reload schema';
```

## Migration 0107 — free credits ended email (D601, 2026-12-01)

Apply after 0106, **before** the code and the Trigger.dev deploy: the hourly `reconcile-billing-orders`
claims the new email with `claim_free_ended_email`, and Admin's End now writes `ended_told_at`.
The code from before keeps working on 0107 (the due read's new argument has a default).

- Adds `credit_grants.ended_told_at` (nullable) and a partial index on `ends_at` for free grants not
  yet told.
- Replaces `billing_owner_emails_due` (dropped and created again, one more argument
  `p_ended_within interval default '3 days'`). It also finds `free_ended`: a free grant that ended in
  the last 3 days with a credit or more unused, not told, on an agency with no live plan and no other
  credits left to use.
- Adds `claim_free_ended_email(uuid)` and `release_free_ended_email(uuid, timestamptz)`, as 0105's pair.
- All three `security definer`, service role only.
- Safe to apply: re-runnable, a new nullable column, no existing row changes. Nothing is backfilled:
  on the first run, free grants that ended in the 3 days before get their email once.

**Then deploy the Trigger.dev tasks** (`npx trigger.dev deploy`, staging and production). The emails
need `RESEND_API_KEY`, `EMAIL_FROM` and `APP_URL` in each Trigger.dev environment. Staging's
project had none of the first two until 1 Dec 2026 (every owner email failed with
"not configured"); check production's before relying on them. Admin's credit-change emails go from
the app, with the app's own email settings.

**Verify after running:**

```sql
-- expect one row: ended_told_at
select column_name from information_schema.columns where table_name = 'credit_grants' and column_name = 'ended_told_at';
-- expect three rows, all true
select proname, prosecdef from pg_proc where proname in ('billing_owner_emails_due', 'claim_free_ended_email', 'release_free_ended_email');
-- expect false
select has_function_privilege('anon', 'billing_owner_emails_due(numeric, interval, integer, interval)', 'execute');
-- read-only: what the next hourly run would send
select kind, agency, grant_id from billing_owner_emails_due(0.8, interval '72 hours', 200);
```

**Rollback** (deploy the previous code and tasks first, then re-run 0105 to restore its due read):

```sql
drop function if exists release_free_ended_email(uuid, timestamptz);
drop function if exists claim_free_ended_email(uuid);
drop function if exists billing_owner_emails_due(numeric, interval, integer, interval);
drop index if exists credit_grants_free_ended_idx;
alter table credit_grants drop column if exists ended_told_at;
notify pgrst, 'reload schema';
-- then run supabase/migrations/0105_owner_credit_emails.sql again
```

## Razorpay setup for each environment (D589, 2026-11-23) — no migration

Razorpay keeps test mode and live mode apart: each has its own keys, webhooks and webhook secrets.
Production uses live mode; dev and staging share test mode. Every environment calls the same route,
`/api/webhooks/razorpay`.

| Environment | Razorpay mode | Keys | `RAZORPAY_LIVE` | Webhook |
|---|---|---|---|---|
| Local | Test | `rzp_test_…` | not set | Only while testing, through a tunnel (Razorpay needs https, never localhost); delete it afterwards |
| Dev | Test | `rzp_test_…` | not set | Dev address + `/api/webhooks/razorpay` |
| Staging | Test | `rzp_test_…` | not set | Staging address + `/api/webhooks/razorpay` |
| Production | Live | `rzp_live_…` | `1` | Production address + `/api/webhooks/razorpay` (the only live webhook) |

**Settings in each environment:**

- App (Vercel): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (that
  environment's own webhook secret), and `RAZORPAY_LIVE=1` in production only. `RAZORPAY_TEST_PAGE=1`
  stays on local and dev only.
- Trigger.dev, the same environment: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and
  `RAZORPAY_LIVE=1` in production only (the hourly and nightly checks call Razorpay).
- A key that doesn't match `RAZORPAY_LIVE` is refused: top-ups, plans and the checks stop with a
  plain error ("Could not start the payment.", "Could not start the plan.") and the log names the
  setting. Fix the setting, not the code.

**Each webhook in the Razorpay Dashboard** (Account & Settings › Webhooks, in the right mode):

- The environment's address, its own secret (generated, not reused across environments), and an
  alert email that reaches the team.
- These 9 events: `order.paid`, `subscription.authenticated` (0104, D595), `subscription.activated`,
  `subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.cancelled`,
  `subscription.completed`, `subscription.resumed`.

**Expected behaviour:**

- Both test-mode webhooks receive every test-mode event, so dev gets staging's payments and the other
  way round. Each answers 200 and ignores an order or plan it doesn't have; the only trace is a row in
  `razorpay_events`.
- Razorpay sends an event again until it gets a 2xx, for up to 24 hours, then turns the webhook off
  and emails the alert address. After fixing the cause, turn the webhook back on in the Dashboard;
  the hourly top-up check and the nightly plan check record the payments missed meanwhile.

**Check before the first live payment:**

- Vercel's deployment protection, if on for staging or production, must let
  `/api/webhooks/razorpay` through, or every event is refused before it reaches the route.
- Send a test event from the Dashboard's webhook page and confirm a new row in `razorpay_events`
  with `processed_at` set.

**After copying the production database into staging:** the copy holds live-mode Razorpay ids
that test mode doesn't have, so subscribing fails and the nightly check errors on every plan.
Run this on **staging only**, right after the copy:

```sql
-- staging only: drop the live-mode Razorpay ids copied from production
update billing_prices set razorpay_plan_id = null where razorpay_plan_id is not null;
update billing_accounts set razorpay_customer_id = null where razorpay_customer_id is not null;
update billing_subscriptions
   set status = 'ended', ended_at = coalesce(ended_at, now()), razorpay_subscription_id = null
 where razorpay_subscription_id is not null;
update billing_payments set status = 'failed' where status = 'created';
```

Copied agencies on a plan then show no plan on staging; their credit grants and payment history stay.
Staging makes its own test-mode Razorpay plans the first time someone subscribes.

**Verify:**

```sql
-- expect 0
select count(*) from billing_prices where razorpay_plan_id is not null;
select count(*) from billing_subscriptions where razorpay_subscription_id is not null;


## Migration 0108 — a copilot thread for each canvas (D602, 2026-11-27)

`supabase/migrations/0108_canvas_copilot_thread.sql`. Paste into the Supabase SQL editor → Run, after 0107.
**Renumbered 2026-12-01:** this file was `0090_canvas_copilot_thread.sql` while the work was local, and was applied to the staging database under that name on 2026-11-28. Billing took 0090–0107 on the remote first. The SQL is unchanged, so a database that already has `canvas_id` on `client_copilot_messages` needs nothing more from this file (it is not safe to re-run).
Apply before the canvas copilot code deploys. It does three things:
- `client_copilot_messages` and `copilot_turn_traces` each gain a nullable `canvas_id` (a foreign key to `canvases`, deleted with the canvas). The `thread` check now allows `onboarding` and `canvas`, and a `*_canvas_pair_check` makes a canvas thread always carry a `canvas_id` and an onboarding thread never.
- Two partial indexes read one canvas's thread and turns: `client_copilot_messages_canvas_idx` and `copilot_turn_traces_canvas_idx`.
- The unique opening index on `client_copilot_messages` is dropped and recreated with the canvas in the key, so each canvas gets its own opening message.

**Safe to re-run:** no. The `add column` and `add constraint` statements fail the second time. Run it once.
**Ordering:** apply before deploying the canvas copilot code. Existing rows are all onboarding with a null `canvas_id`, so the new checks hold for them.

```sql
-- expect 2 rows (client_copilot_messages, copilot_turn_traces), both uuid, nullable
select table_name, data_type, is_nullable from information_schema.columns
where table_schema = 'public' and column_name = 'canvas_id'
  and table_name in ('client_copilot_messages', 'copilot_turn_traces');
-- expect 2 rows: the two canvas_pair_check constraints
select conname from pg_constraint where conname like '%canvas_pair_check';
-- expect 3 rows: the two canvas indexes and the recreated opening index
select indexname from pg_indexes
where indexname in ('client_copilot_messages_canvas_idx', 'copilot_turn_traces_canvas_idx', 'client_copilot_messages_opening_idx');
```

## Migration 0109 — clearing a canvas's copilot chat keeps the rows (D609, 2026-12-01)

`supabase/migrations/0109_canvas_copilot_cleared.sql`. Paste into the Supabase SQL editor → Run, after 0108. (It was `0091_canvas_copilot_cleared.sql` while the work was local; the SQL is unchanged and safe to re-run.)
**Apply before the code deploys:** every read of a canvas thread filters on the new column, so the copilot fails without it. It does two things:
- `client_copilot_messages` gains a nullable `cleared_at`. "Clear chat" sets it on every message of a canvas's thread instead of deleting them: cleared messages are hidden from people and from the copilot, and kept for evals.
- The unique opening index is recreated with `and cleared_at is null`, so a cleared opening never blocks the fresh one stored on the next turn.

**Safe to re-run:** yes (`if not exists`, `drop … if exists`).
**Ordering:** after 0108, before the code. Existing rows get `cleared_at` null, so nothing changes until someone clears a chat.
**Rollback:** `drop index client_copilot_messages_opening_idx;` then recreate it as in 0108 (`where is_opening`), then `alter table client_copilot_messages drop column cleared_at;`. If any chat has been cleared, rollback first needs the cleared openings removed: the 0108 index would see two openings for that canvas.

```sql
-- expect 1 row: cleared_at, timestamp with time zone, nullable
select column_name, data_type, is_nullable from information_schema.columns
where table_schema = 'public' and table_name = 'client_copilot_messages' and column_name = 'cleared_at';
-- expect the index definition to end in: WHERE (is_opening AND (cleared_at IS NULL))
select indexdef from pg_indexes where indexname = 'client_copilot_messages_opening_idx';
```

## Migrations 0110–0111 — GPT-6 Luna in the model catalog (D618, 2026-12-07)

`supabase/migrations/0110_ai_luna_model.sql`, then `supabase/migrations/0111_ai_luna_price.sql`. Paste each into the Supabase SQL editor → Run, after 0109. Both are generated from `src/lib/ai-models/text-models.ts` and `src/lib/ai-models/seeds/text-price-rows.ts`; a test fails if a file and its builder differ.
- 0110 adds the `ai_models` row `openai:gpt-6-luna` (kind `text`, live), the model the multishot plan writer runs on since D615.
- 0111 adds its price row: $0.10 input, $0.01 cached input, $0.50 output per million tokens, effective 2026-01-01.

**Apply before the code deploys:** without them a multishot run still runs and is charged the flat prompt price, but records no token cost (the writer's model has no row).
**Safe to re-run:** yes (`on conflict … do nothing`).
**Ordering:** 0110 before 0111 (the price row references the model).
**Rollback:** the price row cannot be deleted (its date has passed, and the 0088 guard refuses it), so retire the model instead: `update ai_models set status = 'retired' where id = 'openai:gpt-6-luna';`. Moving the writer off Luna is a code change (`MULTISHOT_AUTHORING_MODEL`).

```sql
-- expect 1 row: openai:gpt-6-luna, text, live
select id, kind, status from ai_models where id = 'openai:gpt-6-luna';
-- expect 1 row: lines input_token 1e-07, cached_input_token 1e-08, text_output_token 5e-07
select effective_from, lines from ai_model_prices where model_id = 'openai:gpt-6-luna';
```

## Migration 0112 — picture names and descriptions (D619, 2026-12-08)

`supabase/migrations/0112_media_cards.sql`. Paste into the Supabase SQL editor → Run, after 0111. Adds the `media_cards` cache table (one row per picture URL). Nothing reads it until the multishot writer change ships; an empty table is valid.

**Apply before the code deploys:** without the table every multishot write pays a vision call for every uncached picture, every time. Reads and saves fail quietly, so nothing is ever cached.

**Verify:** `select count(*) from media_cards;` returns 0 right after applying, and `select relrowsecurity from pg_class where relname = 'media_cards';` returns true.

**Rollback:** `drop table if exists media_cards;` (the writer then writes a card for every picture again on first use).

## Migrations 0113–0114 — Nano Banana 3 in the model catalog (D628, 2026-12-11)

`supabase/migrations/0113_ai_nano_banana_3_model.sql`, then `supabase/migrations/0114_ai_nano_banana_3_price.sql`. Paste each into the Supabase SQL editor → Run, after 0112. Both are generated from `src/lib/ai-models/seeds/nano-banana-3.ts`; a test fails if a file and its builder differ.
- 0113 adds the `ai_models` row `gemini:gemini-nano-banana-3` (kind `image`, live, adapter `image:gemini-nano-banana-3`, provider model `gemini-nano-banana-3`), with 14 aspect ratios at 1K/2K/4K. It lands last in the image picker (sort order 11); reorder it from Admin if wanted.
- 0114 adds its price row: $0.0336 / $0.0504 / $0.113 per 1K / 2K / 4K image, $1.50 per million input tokens, $30 per million image output tokens, $7.50 per million text and thinking tokens, effective 2026-12-08.

**Apply after the code deploys:** the row names the adapter `image:gemini-nano-banana-3`, which only the new build has. Applied first, the model shows in the picker but its runs fail until the deploy lands.
**Safe to re-run:** yes (`on conflict … do nothing`).
**Ordering:** 0113 before 0114 (the price row references the model).
**Rollback:** the price row cannot be deleted (its date has passed, and the 0088 guard refuses it), so retire the model instead: `update ai_models set status = 'retired' where id = 'gemini:gemini-nano-banana-3';`.

```sql
-- expect 1 row: gemini:gemini-nano-banana-3, image, live, image:gemini-nano-banana-3, gemini-nano-banana-3
select id, kind, status, adapter_key, provider_model_id from ai_models where id = 'gemini:gemini-nano-banana-3';
-- expect 1 row: effective 2026-12-08, 8 lines (3 output_image by size, 5 token meters)
select effective_from, jsonb_array_length(lines) from ai_model_prices where model_id = 'gemini:gemini-nano-banana-3';
```

## Migrations 0115–0116 — Kling 4.0, HappyWan, HappyWan Prime and H3 Max in the model catalog (D635, 2026-12-12)

`supabase/migrations/0115_ai_fal_video_models.sql`, then `supabase/migrations/0116_ai_fal_video_prices.sql`. Paste each into the Supabase SQL editor → Run, after 0114. Both are generated from `src/lib/ai-models/seeds/fal-video-models.ts`; a test fails if a file and its builder differ.
- 0115 adds four live `video` rows, all run on fal (`FAL_KEY` must be set, as for Kling):
  - `kling:kling-4-0`: adapter `video:kling-4-0`, provider model `kling/v4/reference-to-video`, sort order 9.
  - `alibaba:happy-wan`: adapter `video:happy-wan`, provider model `alibaba/happy-wan/reference-to-video`, sort order 10.
  - `alibaba:happy-wan-prime`: adapter `video:happy-wan-prime`, provider model `alibaba/happy-wan/prime/reference-to-video`, sort order 11.
  - `minimax:h3-max`: adapter `video:h3-max`, provider model `minimax/h3-max/reference-to-video`, sort order 12.
  They land last in the video picker; reorder or hide them from Admin if wanted.
- 0116 adds their fal list prices, effective 2026-12-12, per second by resolution:
  - Kling 4.0: $0.157 / $0.235 / $0.549 at 720p / 1080p / 4k.
  - HappyWan: $0.05 / $0.10 / $0.20 at 480p / 720p / 1080p.
  - HappyWan Prime: $0.068 / $0.14 / $0.28 at 480p / 720p / 1080p.
  - H3 Max: $0.05 / $0.08 / $0.16 at 480p / 768p / 1080p, plus $0.02 per 1,000 reference tokens past the 4,096 each request includes.

**Apply after the code deploys:** the rows name adapters only the new build has. Applied first, the models show in the picker but their runs fail until the deploy lands.
**Safe to re-run:** yes (`on conflict … do nothing`).
**Ordering:** 0115 before 0116 (the price rows reference the models).
**Rollback:** the price rows cannot be deleted once their date has passed (the 0088 guard refuses it), so retire the models instead: `update ai_models set status = 'retired' where id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime', 'minimax:h3-max');`.

```sql
-- expect 4 rows, all video and live, with the adapters and provider models above
select id, kind, status, adapter_key, provider_model_id from ai_models
where id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime', 'minimax:h3-max') order by sort_order;
-- expect 4 rows effective 2026-12-12: 3 lines each, 4 for minimax:h3-max
select model_id, effective_from, jsonb_array_length(lines) from ai_model_prices
where model_id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime', 'minimax:h3-max');
```

## Migrations 0117–0118 — GPT Image 2.6 Sunburst and Flare in the model catalog (D641, 2026-12-13)

`supabase/migrations/0117_ai_gpt_image_2_6_models.sql`, then `supabase/migrations/0118_ai_gpt_image_2_6_prices.sql`. Paste each into the Supabase SQL editor → Run, after 0116. Both are generated from `src/lib/ai-models/seeds/gpt-image-2-6.ts`; a test fails if a file and its builder differ.
- 0117 adds the `ai_models` rows `openai:gpt-image-2.6-sunburst` and `openai:gpt-image-2.6-flare` (kind `image`, live, adapters `image:gpt-image-2.6-sunburst` / `image:gpt-image-2.6-flare`). Same settings as GPT Image 2.5, plus a Complexity option (low / medium / high, default high). They land last in the image picker (sort order 12 and 13); reorder them from Admin if wanted.
- 0118 adds their price rows, effective 2026-11-04: $5 text input, $8 image input, $30 image output per million tokens, and a per-image price for each quality and size from OpenAI's calculator (for example $0.0247 low, $0.0435 medium, $0.0527 high at 1024×1024).

**Apply after the code deploys:** the rows name adapters only the new build has. Applied first, the models show in the picker but their runs fail until the deploy lands.
**Safe to re-run:** yes (`on conflict … do nothing`).
**Ordering:** 0117 before 0118 (the price rows reference the models).
**Rollback:** the price rows cannot be deleted (their date has passed, and the 0088 guard refuses it), so retire the models instead: `update ai_models set status = 'retired' where id in ('openai:gpt-image-2.6-sunburst', 'openai:gpt-image-2.6-flare');`.

```sql
-- expect 2 rows: both image, live, with their own adapter and provider model
select id, kind, status, adapter_key, provider_model_id from ai_models where id like 'openai:gpt-image-2.6-%';
-- expect 2 rows: effective 2026-11-04, 18 lines each (15 output_image by quality and size, 3 token meters)
select model_id, effective_from, jsonb_array_length(lines) from ai_model_prices where model_id like 'openai:gpt-image-2.6-%';
```

## Migrations 0122–0123 — HappyWan start and end frames, and video editing on Kling 4.0, HappyWan and HappyWan Prime (D651, 2026-12-17)

`supabase/migrations/0122_ai_fal_video_edit_prices.sql`, then `supabase/migrations/0123_ai_fal_video_frames_edit.sql`. Paste each into the Supabase SQL editor → Run, after 0116 (they need its models). 0120 and 0121 are GPT-6.2 Sol's and do not matter to these two. Both are generated from `src/lib/ai-models/seeds/fal-video-frames-edit.ts`; a test fails if a file and its builder differ.
- 0122 adds one price row per model, effective 2026-12-17: the generation prices as they were, plus a price per second of video edited (`edit_second`), which covers the source and the result:
  - Kling 4.0: $0.188 / $0.282 / $0.658 at 720p / 1080p / 4k.
  - HappyWan: $0.10 / $0.20 / $0.40 at 480p / 720p / 1080p.
  - HappyWan Prime: $0.1088 / $0.224 / $0.448 at 480p / 720p / 1080p.
- 0123 updates `rules` and `capabilities` on the three rows: HappyWan and HappyWan Prime take a start and end frame (not together with reference images), and all three can edit a take. Names, status, order and parameters are untouched.

**Apply after the code deploys, both of them.** The previous build does not know the `edit_second` meter and would refuse the new price rows, and it refuses a frame on HappyWan. Until they are applied, the new build works as before: no frames on HappyWan and Omni only in Edit video.
**If a price was changed from Admin since 0116:** 0122's rows are dated 2026-12-17 and carry the 0116 prices. Check the first query before applying.
**Safe to re-run:** yes.
**Ordering:** 0122 before 0123, so a model never offers editing without a price.
**Rollback:** take the edit and frame settings off the rows (the price rows cannot be deleted once their date has passed, and do nothing without them):
`update ai_models set capabilities = capabilities - 'videoEdit' where id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime'); update ai_models set rules = '[]'::jsonb, capabilities = jsonb_set(jsonb_set(capabilities, '{imageInputs,startFrame}', 'false'), '{imageInputs,endFrame}', 'false') where id in ('alibaba:happy-wan', 'alibaba:happy-wan-prime');`

```sql
-- before applying: expect 3 rows, all effective 2026-12-12
select model_id, effective_from, lines from ai_model_prices
where model_id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime') order by model_id, effective_from;
-- after 0122: expect 3 rows of 6 lines each
select model_id, jsonb_array_length(lines) from ai_model_prices
where effective_from = '2026-12-17T00:00:00Z' and model_id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime');
-- after 0123: expect 3 rows, start_frame true and can_edit true on each
select id, capabilities #> '{imageInputs,startFrame}' as start_frame, capabilities ? 'videoEdit' as can_edit from ai_models
where id in ('kling:kling-4-0', 'alibaba:happy-wan', 'alibaba:happy-wan-prime');
## Migrations 0120–0121 — GPT-6.2 Sol in the model catalog (D650, 2026-12-16)

`supabase/migrations/0120_ai_gpt_6_2_sol_model.sql`, then `supabase/migrations/0121_ai_gpt_6_2_sol_price.sql`. Paste each into the Supabase SQL editor → Run, after 0118 (0119 belongs to another branch and is not needed first). Both are generated from `src/lib/ai-models/text-models.ts` and `src/lib/ai-models/seeds/text-price-rows.ts`; a test fails if a file and its builder differ.
- 0120 adds the `ai_models` row `openai:gpt-6.2-sol` (kind `text`, live), the model website research and the market brand search run on.
- 0121 adds its price row: $2 input, $0.10 cached input, $10 output per million tokens, effective 2026-01-01.

**Apply before the code deploys if possible, but do not hold the hotfix for it:** without them the brand build works, and its website research is recorded with no cost.
**The fix is live once the Trigger.dev tasks are deployed:** the brand build and the market brand search run there. The production workflow deploys them on a merge to `main`.
**Safe to re-run:** yes (`on conflict … do nothing`).
**Ordering:** 0120 before 0121 (the price row references the model).
**Rollback:** the price row cannot be deleted (its date has passed, and the 0088 guard refuses it), so retire the model instead: `update ai_models set status = 'retired' where id = 'openai:gpt-6.2-sol';`. The code cannot go back to gpt-5: OpenAI no longer serves it.

```sql
-- expect 1 row: openai:gpt-6.2-sol, text, live
select id, kind, status from ai_models where id = 'openai:gpt-6.2-sol';
-- expect 1 row: lines input_token 2e-06, cached_input_token 1e-07, text_output_token 1e-05
select effective_from, lines from ai_model_prices where model_id = 'openai:gpt-6.2-sol';
```

---

## Migration 0119 — reel templates (D657–D659, 2026-12-16)

`supabase/migrations/0119_reel_templates.sql`. Paste into the Supabase SQL editor → Run, after 0118. Adds `template_categories` and `template_concepts`, and seeds the Skin category (switched off) with its 11 fields and 6 concepts. Re-running it never overwrites what a super admin has edited.

**Apply before the code deploys:** Admin › Templates reads both tables on load and shows an error page without them. Nothing else in the app reads them yet.

**Also needed:** a Trigger.dev deploy, for the new `template-concept-draft` task that reads a concept's video. Without it, "Add a concept from a video" fails with a sentence and the form can still be filled in by hand.

**Verify:**

```sql
-- expect 1 row: skin, false, 8, 11
select key, active, cardinality(product_types), jsonb_array_length(fields) from template_categories;
-- expect 6 rows, each 20 s with no clip; beats 6, 6, 6, 6, 5, 7 in sort order
select name, length_seconds, clip_url, jsonb_array_length(beats), jsonb_array_length(variables) from template_concepts order by sort;
-- expect true, true
select relrowsecurity from pg_class where relname in ('template_categories', 'template_concepts');
```

**Rollback:** `drop table if exists template_concepts, template_categories;` (Admin › Templates then shows its error page; nothing else is affected).

---

## Migration 0135 — the words of a reel's end card (D742, 2027-01-02)

`supabase/migrations/0135_reel_end_card.sql`. Paste into the Supabase SQL editor → Run, after 0134. `template_reels` gains one column, `end_card`. No status changes, no index, no row is rewritten: every earlier reel reads as having no words yet, and every earlier finish keeps its file until it is finished again. Re-running it changes nothing.

**Apply before the code deploys, in this order: 0135, then the worker, then the website.** The new code reads this column by name wherever it reads a whole reel, so without it the board and the finish fail. The old code runs unchanged with the column there, so applying 0135 early is safe.

**Verify:**

```sql
-- expect 1
select count(*) from information_schema.columns where table_name = 'template_reels' and column_name = 'end_card';
-- expect 0 (nothing is written until the new code runs)
select count(*) from template_reels where end_card is not null;
```

**Rollback:** with the earlier code deployed first: `alter table template_reels drop column if exists end_card;`. Every finished reel stays as it is; the written and corrected end card words are lost, and they are written again the next time a reel is finished.

---

## Migration 0134 — a reel's cuts and the transitions ranked for them (D739, 2027-01-01)

`supabase/migrations/0134_reel_finish_transitions.sql`. Paste into the Supabase SQL editor → Run, after 0133. `reel_clip_finishes` gains one column, `transitions`. No status changes, no index, no row is rewritten: every earlier finish reads as not measured, and keeps its file until it is finished again. Re-running it changes nothing.

**Apply before the code deploys, in this order: 0134, then the worker, then the website.** The new code reads this column by name in the finish run and in the board's preview. Without it a new clip's finish ends failed before it is listened to (so nothing is paid twice) and the preview shows its error line. The board's polled list does not read the column. The old code runs unchanged with the column there, so applying 0134 early is safe.

**Verify:**

```sql
-- expect 19
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes';
-- expect 1
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes' and column_name = 'transitions';
```

**Rollback:** with the earlier code deployed first: `alter table reel_clip_finishes drop column if exists transitions;`. Every finished reel stays as it is; the kept cuts and rankings are lost, and a clip's cuts are measured and ranked again the next time it is finished.

---

## Migration 0133 — what was found in a reel's clip (D738, 2027-01-01)

`supabase/migrations/0133_reel_finish_look.sql`. Paste into the Supabase SQL editor → Run, after 0132. `reel_clip_finishes` gains one column, `look`. No status changes, no index, no row is rewritten: every earlier finish reads as not looked at, and keeps its captions where they are until it is finished again. Re-running it changes nothing.

**Apply before the code deploys, in this order: 0133, then the worker, then the website.** The new code reads this column by name in the finish run and in the board's preview. Without it a new clip's finish ends failed before it is listened to (so nothing is paid twice) and the preview shows its error line. The board's polled list does not read the column. The old code runs unchanged with the column there, so applying 0133 early is safe.

**Verify:**

```sql
-- expect 18
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes';
-- expect 1
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes' and column_name = 'look';
```

**Rollback:** with the earlier code deployed first: `alter table reel_clip_finishes drop column if exists look;`. Every finished reel stays as it is; what was found in each clip is lost, and a clip is looked at again the next time it is finished.

---

## Migration 0132 — a reel's caption style, and what each finish was made with (D734, 2026-12-31)

`supabase/migrations/0132_reel_finish_styles.sql`. Paste into the Supabase SQL editor → Run, after 0131. `template_reels` gains one column, `finish_settings`; `reel_clip_finishes` gains two, `made_with` and `stressed`. No status changes, no row is rewritten: every reel reads as Highlight until a style is picked, and every earlier finish as made in Highlight. Re-running it changes nothing.

**Apply before the code deploys, in this order: 0132, then the worker, then the website.** The new code reads these columns by name. Without them every read of a reel fails outright: the board, the Reels list and the Trigger.dev tasks that read a reel all error, and a new clip's finish ends failed before it is listened to, so nothing is paid twice. The old code runs unchanged with the columns there, so applying 0132 early is safe.

**Verify:**

```sql
-- expect 17
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes';
-- expect 2
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes' and column_name in ('made_with', 'stressed');
-- expect 1
select count(*) from information_schema.columns where table_name = 'template_reels' and column_name = 'finish_settings';
```

**Rollback:** with the earlier code deployed first: `alter table reel_clip_finishes drop column if exists made_with, drop column if exists stressed; alter table template_reels drop column if exists finish_settings;`. Every finished reel stays as it is; the chosen styles and the kept rankings are lost, and a reel finished again goes back to the plain look.

---

## Migration 0131 — the check on a reel's captions (D732, 2026-12-30)

`supabase/migrations/0131_reel_finish_check.sql`. Paste into the Supabase SQL editor → Run, after 0130. `reel_clip_finishes` gains three columns: `faults`, `notes`, `trimmed`. No status changes, no other table, no row is rewritten. Re-running it changes nothing.

**Apply before the code deploys, in this order: 0131, then the worker, then the website.** The new code reads these columns by name. Without them every read of a reel fails outright (a missing column is not the "table missing" case the read forgives): the board, the Reels list and the Trigger.dev tasks that read a reel all error, and a new clip's finish ends failed before it is listened to, so nothing is paid twice. The old code runs unchanged with the columns there, so applying 0131 early is safe.

**Verify:**

```sql
-- expect 15
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes';
-- expect 3
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes' and column_name in ('faults', 'notes', 'trimmed');
```

**Rollback:** with the earlier code deployed first: `alter table reel_clip_finishes drop column if exists faults, drop column if exists notes, drop column if exists trimmed;`. Every finished reel stays as it is; only what the check found is lost.

---

## Migration 0130 — a reel's finished clips (D723, D730, 2026-12-30)

`supabase/migrations/0130_reel_clip_finishes.sql`. Paste into the Supabase SQL editor → Run, after 0129. One new table, `reel_clip_finishes`: a row per clip version of a reel, holding the finish's state, its lines, the heard words and the finished file's address. Row level security on, no policy: the server reads it with the service role. No existing table or row changes. Re-running it changes nothing.

**Apply before the code deploys:** without it a made clip is still kept and charged as before, but it is never finished, and the board and the Reels list show every reel as they did before this (the read of this table fails quietly and is logged).

**Verify:**

```sql
-- expect 12
select count(*) from information_schema.columns where table_name = 'reel_clip_finishes';
-- expect true
select relrowsecurity from pg_class where relname = 'reel_clip_finishes';
-- expect 0
select count(*) from pg_policies where tablename = 'reel_clip_finishes';
```

**Rollback:** with the earlier code deployed first: `drop table if exists reel_clip_finishes;`. Every clip stays as it was made; only the finished files' addresses are lost (the files stay in storage).

---

## Migration 0129 — the order of a reel's shots (D721, 2026-12-27)

`supabase/migrations/0129_reel_shot_order.sql`. Paste into the Supabase SQL editor → Run, after 0128. No table or column changes. Adds one function, `set_template_reel_shots(uuid, uuid[], uuid)`, service role only: it sets a reel's shots to the ids given, in that order, and deletes only the one shot it is told to. It refuses a change that does not name every other shot of the reel, so a shot added at the same moment is never lost. Adding, removing and moving a shot on a board each use it. No existing row changes. Re-running it changes nothing.

**Apply before the code deploys:** without it, adding, removing and moving a shot fail with a sentence. Nothing else on the board is affected.

**Verify:**

```sql
-- expect 1 row, prosecdef false
select proname, prosecdef from pg_proc where proname = 'set_template_reel_shots';
-- expect false, false, true
select has_function_privilege('anon', 'set_template_reel_shots(uuid, uuid[], uuid)', 'execute'),
       has_function_privilege('authenticated', 'set_template_reel_shots(uuid, uuid[], uuid)', 'execute'),
       has_function_privilege('service_role', 'set_template_reel_shots(uuid, uuid[], uuid)', 'execute');
```

**Rollback:** with the earlier code deployed first: `drop function if exists set_template_reel_shots(uuid, uuid[], uuid);`. Nothing is lost: shots already added, removed or moved stay as they are.

---

## Migration 0128 — a reel's clips are versions (D711, 2026-12-22)

`supabase/migrations/0128_reel_clip_versions.sql`. Paste into the Supabase SQL editor → Run, after 0127. No new table. `node_versions` gains `reel_id` (to `template_reels`, cascade), `node_id` may now be null, and a check says a version has exactly one of the two; an index on `(reel_id, created_at)`. `set_node_version_org_id` also finds the agency through the reel. `generations` gains a unique index that allows one video being made per reel, and the service-role function `template_reel_latest_video(uuid[])` reads each reel's newest video run. No policy changes: the browser never reads a reel's version. No existing row changes. Re-running it changes nothing.

**Apply before the code deploys:** a reel's board reads its clips and its video runs, so the Reels list and the board fail with an error without it.

**Verify:**

```sql
-- expect 0
select count(*) from node_versions where node_id is null and reel_id is null;
-- expect 1 row: the check names node_id and reel_id
select pg_get_constraintdef(oid) from pg_constraint where conname = 'node_versions_one_owner';
-- expect 1 row: node_id is_nullable YES
select column_name, is_nullable from information_schema.columns where table_name = 'node_versions' and column_name = 'node_id';
-- expect 2 rows
select indexname from pg_indexes where indexname in ('node_versions_reel_idx', 'generations_one_reel_video_running') order by indexname;
-- expect 1 row, prosecdef true
select proname, prosecdef from pg_proc where proname = 'template_reel_latest_video';
-- expect false, false, true
select has_function_privilege('anon', 'template_reel_latest_video(uuid[])', 'execute'),
       has_function_privilege('authenticated', 'template_reel_latest_video(uuid[])', 'execute'),
       has_function_privilege('service_role', 'template_reel_latest_video(uuid[])', 'execute');
```

**Rollback:** with the earlier code deployed first: `drop function if exists template_reel_latest_video(uuid[]); drop index if exists generations_one_reel_video_running; drop index if exists node_versions_reel_idx; alter table node_versions drop constraint if exists node_versions_one_owner; update generations set version_id = null where version_id in (select id from node_versions where reel_id is not null); delete from node_versions where reel_id is not null; alter table node_versions drop column if exists reel_id; alter table node_versions alter column node_id set not null;` then restore 0030's `set_node_version_org_id` (the body that finds the agency through `nodes`, `canvases` and `clients` only). Deleting the reels' versions loses every finished clip; `generations.version_id` has no on-delete action, which is why those values are set to null first.

---

## Migration 0127 — a reel made from a template and its shots (D700, D701, 2026-12-22)

`supabase/migrations/0127_template_reels.sql`. Paste into the Supabase SQL editor → Run, after 0126. Adds two tables, `template_reels` and `template_reel_shots`, both service role only, and lets a credit charge belong to a reel: `generations` gains `reel_id` with an index, and `generations_owner_check` is re-made to accept it. Adds one function, `template_reel_credits(uuid[])`, service role only, which sums what each reel has been charged. No existing row changes. Re-running it changes nothing.

**Apply before the code deploys:** the Scripts page and the home page read `template_reels` for their Reels tab, so both fail with an error without it.

**Also needed:** a Trigger.dev deploy, for the new `template-reel-ideas` and `template-reel-board` tasks. Without them Write ideas and Next fail with a sentence.

**Verify:**

```sql
-- expect 2 rows
select tablename from pg_tables where tablename in ('template_reels', 'template_reel_shots') order by tablename;
-- expect 2 rows, both true
select relname, relrowsecurity from pg_class where relname in ('template_reels', 'template_reel_shots') order by relname;
-- expect 0 rows (no policies: service role only)
select policyname from pg_policies where tablename in ('template_reels', 'template_reel_shots');
-- expect 1 row: reel_id uuid
select column_name, data_type from information_schema.columns where table_name = 'generations' and column_name = 'reel_id';
-- expect the check to name reel_id
select pg_get_constraintdef(oid) from pg_constraint where conname = 'generations_owner_check';
-- expect 1 row: run_token uuid
select column_name, data_type from information_schema.columns where table_name = 'template_reels' and column_name = 'run_token';
-- expect 1 row, prosecdef true
select proname, prosecdef from pg_proc where proname = 'template_reel_credits';
-- expect false, false, true
select has_function_privilege('anon', 'template_reel_credits(uuid[])', 'execute'),
       has_function_privilege('authenticated', 'template_reel_credits(uuid[])', 'execute'),
       has_function_privilege('service_role', 'template_reel_credits(uuid[])', 'execute');
```

**Rollback:** with the earlier code deployed first: `drop function if exists template_reel_credits(uuid[]); alter table generations drop constraint if exists generations_owner_check; alter table generations add constraint generations_owner_check check (node_id is not null or avatar_id is not null or script_id is not null or record_only); drop index if exists generations_reel_id_idx; alter table generations drop column if exists reel_id; drop table if exists template_reel_shots; drop table if exists template_reels;`. Dropping `reel_id` loses which reel each sketch's charge belonged to; the charges themselves stay in `credit_transactions`. If any generation is owned only by a reel, delete or re-own those rows before the old check is added back.

---

## Migration 0126 — a product's page link (D681–D685, 2026-12-22)

`supabase/migrations/0126_product_page_link.sql`. Paste into the Supabase SQL editor → Run, after 0125 (and 0124). Adds `page_url` and `page_job_id` to `client_products`, with an index on `page_job_id`. Rebuilds Skin's details: Can't claim goes, and Who, Moment of use and Visible on camera may be suggested when they are not found. No other category changes. No table is added. Re-running it changes nothing: Skin is rebuilt only while it still has Can't claim, so a tick changed in Admin afterwards is kept.

**Apply before the code deploys:** every read of a product selects the two new columns, so Add product and Choose an existing product fail with an error without them.

**Also needed:** a Trigger.dev deploy, for the new `product-page-read` task that does Get pictures, and a working `APIFY_TOKEN` in the app's and Trigger.dev's environment. Without them Get pictures fails with a sentence and pictures can still be uploaded.

**Verify:**

```sql
-- expect 2 rows: page_job_id uuid, page_url text
select column_name, data_type from information_schema.columns
where table_name = 'client_products' and column_name in ('page_url', 'page_job_id') order by column_name;
-- expect 1 row
select indexname from pg_indexes where tablename = 'client_products' and indexname = 'client_products_page_job_idx';
-- expect 8, 0, 3
select jsonb_array_length(fields),
       (select count(*) from jsonb_array_elements(fields) f where f->>'key' = 'cant_claim'),
       (select count(*) from jsonb_array_elements(fields) f where (f->>'suggest')::boolean)
from template_categories where key = 'skin';
```

**Rollback:** `drop index if exists client_products_page_job_idx; alter table client_products drop column if exists page_job_id, drop column if exists page_url;` with the earlier code deployed first. The change to Skin's details is not rolled back: Can't claim can be added again in Admin › Templates, and products keep their old answers to it.

---

## Migration 0125 — the brand's products (D668, 2026-12-17)

`supabase/migrations/0125_client_products.sql`. Paste into the Supabase SQL editor → Run, after 0119 and before 0124. It was written as 0120 and renamed 0125 when the branch met staging, whose 0120 is GPT-6.2 Sol; its place in the order did not change, and it does not depend on 0124 or 0124 on it. Adds `client_products`: a product a brand sells, with its pictures and details as jsonb on the row. Nothing is seeded. Re-running it changes nothing.

**Apply before the code deploys:** Add product and Choose an existing product read and write this table, and fail with an error without it. Nothing else in the app reads it.

**Also needed:** a Trigger.dev deploy, for the new task that does Fill in details. Without it, Fill in details fails with a sentence and the product can still be looked at.

**Verify:**

```sql
-- expect 0 (no products yet)
select count(*) from client_products;
-- expect true
select relrowsecurity from pg_class where relname = 'client_products';
-- expect 4 rows: client_products_category_idx, client_products_client_name_idx, client_products_org_idx, client_products_pkey
select indexname from pg_indexes where tablename = 'client_products' order by indexname;
```

**Rollback:** `drop table if exists client_products;` (Add product then shows an error; nothing else is affected).

---

## Migration 0124 — the reel templates' shot sheet (D677–D679, 2026-12-18)

`supabase/migrations/0124_reel_templates_shot_sheet.sql`. Paste into the Supabase SQL editor → Run, after 0119. origin/staging holds 0120–0123 (unrelated AI-model migrations), which is why this one is 0124.

Adds `rules` to `template_categories` and `camera_story`, `feel`, `left_out` and `source` to `template_concepts`, rewrites each category's details (`kind` becomes `changes`; Skin drops Skin type and Routine step and gets its five rules) and drops `template_concepts.variables`. **It deletes every concept and switches every category off.** Re-running it after that changes nothing.

**Apply after 0119 and before this code is deployed:** the new code reads the new columns and the new shape of `fields`, and fails without them.

Until 0124 is applied, Admin › Templates and Add product show the app's error page, because the code reads the new columns.

**Also needed:** a Trigger.dev deploy, for the new `template-clip-pull` task that gets and measures a concept's video.

**Verify:**

```sql
-- expect skin, false, 9, 5
select key, active, jsonb_array_length(fields), cardinality(rules) from template_categories;
-- expect 0
select count(*) from template_concepts;
```

**Rollback:** not possible for the deleted concepts, and that was decided (D676). The videos of deleted concepts stay in storage, unused.
