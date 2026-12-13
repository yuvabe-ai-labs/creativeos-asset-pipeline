-- One more owner email (D601): free credits that ended with credits unused, on an agency with no
-- live plan. The hourly check finds it with the other two (0105), claims it here before it goes and
-- gives the claim back if the send fails. Safe to re-run.

-- When the owners were told this free grant has ended; once per grant. Also set when Yuvabe ends a
-- grant from Admin and the owners were emailed then.
alter table credit_grants add column if not exists ended_told_at timestamptz;

-- The free grants the check looks at: ended, not yet told.
create index if not exists credit_grants_free_ended_idx on credit_grants (ends_at)
  where kind = 'free' and ended_told_at is null;

-- As 0105, plus:
--   free_ended  a free grant that ended in the last p_ended_within with at least one credit unused,
--               not told yet, on an agency with no live plan and no other credits left to use (the
--               email asks it to pick a plan to keep making things). Its `grants` is that one grant,
--               so the email can say what was left on it.
-- An older call without p_ended_within keeps working (3 days).
drop function if exists billing_owner_emails_due(numeric, interval, integer);
create or replace function billing_owner_emails_due(p_low_share numeric, p_notice interval, p_limit integer,
                                                    p_ended_within interval default interval '3 days')
returns table (
  kind text,
  org_id uuid,
  agency text,
  owner_emails text[],
  grant_id uuid,
  grants jsonb,
  subscription_status text,
  current_period_end timestamptz,
  warned_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  with open_grants as (
    select g.org_id, g.id, g.kind, g.credits, g.used, greatest(g.credits - g.used, 0) as left_credits, g.ends_at,
           greatest(g.created_at, g.starts_at) as arrived_at
      from credit_grants g
      join organizations o on o.id = g.org_id and o.billing_mode = 'plans'
     where g.starts_at <= now() and g.ends_at > now()
  ),
  totals as (
    select og.org_id,
           sum(og.credits) as total,
           sum(og.left_credits) as left_credits,
           max(og.arrived_at) as arrived_at,
           jsonb_agg(jsonb_build_object('id', og.id, 'kind', og.kind, 'credits', og.credits, 'used', og.used,
                                        'left', og.left_credits, 'ends_at', og.ends_at)
                     order by og.ends_at) as grants
      from open_grants og
     group by og.org_id
  ),
  due as (
    select 'low_credits'::text as kind, t.org_id, null::uuid as grant_id, t.grants, o.low_credits_warned_at as warned_at,
           now() as sort_at
      from totals t
      join organizations o on o.id = t.org_id
     where t.total > 0 and t.left_credits > 0
       and (t.total - t.left_credits) / t.total >= p_low_share
       and (o.low_credits_warned_at is null or t.arrived_at > o.low_credits_warned_at)
    union all
    select 'free_ending'::text, g.org_id, g.id, t.grants, null::timestamptz, g.ends_at
      from credit_grants g
      join totals t on t.org_id = g.org_id
     where g.kind = 'free' and g.ending_warned_at is null
       and g.starts_at <= now() and g.ends_at > now() and g.ends_at <= now() + p_notice
       and g.ends_at - g.created_at >= p_notice
       and g.credits - g.used > 0
       and not exists (
         select 1 from billing_subscriptions s
          where s.org_id = g.org_id and s.status in ('active', 'cancelling', 'payment_due', 'scheduled')
       )
    union all
    select 'free_ended'::text, g.org_id, g.id,
           jsonb_build_array(jsonb_build_object('id', g.id, 'kind', g.kind, 'credits', g.credits, 'used', g.used,
                                                'left', greatest(g.credits - g.used, 0), 'ends_at', g.ends_at)),
           null::timestamptz, g.ends_at
      from credit_grants g
      join organizations o on o.id = g.org_id and o.billing_mode = 'plans'
     where g.kind = 'free' and g.ended_told_at is null
       and g.ends_at <= now() and g.ends_at > now() - p_ended_within
       and g.credits - g.used >= 1
       and not exists (
         select 1 from billing_subscriptions s
          where s.org_id = g.org_id and s.status in ('active', 'cancelling', 'payment_due', 'scheduled')
       )
       and not exists (
         select 1 from open_grants og
          where og.org_id = g.org_id and og.left_credits > 0
       )
  )
  select d.kind, d.org_id, o.name, owners.emails, d.grant_id, d.grants, live.status, live.current_period_end, d.warned_at
    from due d
    join organizations o on o.id = d.org_id
    cross join lateral (
      select array_agg(u.email::text order by u.email) as emails
        from org_memberships m
        join auth.users u on u.id = m.user_id
       where m.org_id = d.org_id and m.is_owner and u.email is not null
    ) owners
    left join lateral (
      select s.status, s.current_period_end
        from billing_subscriptions s
       where s.org_id = d.org_id and s.status not in ('ended', 'scheduled')
       limit 1
    ) live on true
   where owners.emails is not null
   order by d.sort_at
   limit p_limit;
$$;

-- Takes the free-credits-ended email for a grant, once. Returns the time it was taken, null when it
-- was already taken.
create or replace function claim_free_ended_email(p_grant_id uuid)
returns timestamptz
language sql
security definer
set search_path = public
as $$
  update credit_grants g
     set ended_told_at = now()
   where g.id = p_grant_id and g.kind = 'free' and g.ended_told_at is null
  returning g.ended_told_at;
$$;

-- The send failed: gives the grant's claim back, so the next run tries again.
create or replace function release_free_ended_email(p_grant_id uuid, p_claimed timestamptz)
returns void
language sql
security definer
set search_path = public
as $$
  update credit_grants g
     set ended_told_at = null
   where g.id = p_grant_id and g.ended_told_at = p_claimed;
$$;

revoke all on function billing_owner_emails_due(numeric, interval, integer, interval) from public, anon, authenticated;
grant execute on function billing_owner_emails_due(numeric, interval, integer, interval) to service_role;
revoke all on function claim_free_ended_email(uuid) from public, anon, authenticated;
grant execute on function claim_free_ended_email(uuid) to service_role;
revoke all on function release_free_ended_email(uuid, timestamptz) from public, anon, authenticated;
grant execute on function release_free_ended_email(uuid, timestamptz) to service_role;

notify pgrst, 'reload schema';
