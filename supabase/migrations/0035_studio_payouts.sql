-- Monthly settlement with the partner studios from a shared pool.
-- Pool = pool_percent (60 %) of what member subscriptions brought in that month after reward deductions, refunds, VAT
-- and Stripe fees. Every valid visit pays visit_amount (CHF 5) while the pool lasts; otherwise all visits of the month
-- get the same smaller amount, rounded down to the Rappen. The platform therefore never owes more than it took in.
-- The server reads the money from Stripe and passes it in; visits are counted here. Nothing is transferred
-- automatically: an admin pays by bank transfer and marks the payout as paid. VAT of the studios is not handled here.
-- Safe to run more than once.

create table if not exists public.payout_settings (
  id boolean primary key default true check (id),
  pool_percent numeric(5,2) not null default 60 check (pool_percent between 0 and 100),
  visit_amount numeric(12,2) not null default 5 check (visit_amount >= 0),
  updated_at timestamptz not null default now()
);
insert into public.payout_settings (id) values (true) on conflict (id) do nothing;

create table if not exists public.payout_runs (
  id uuid primary key default gen_random_uuid(),
  month date not null unique check (extract(day from month) = 1),
  payments integer not null check (payments >= 0),
  collected numeric(12,2) not null,
  refunded numeric(12,2) not null,
  vat numeric(12,2) not null,
  fees numeric(12,2) not null,
  net numeric(12,2) not null,
  pool_percent numeric(5,2) not null,
  visit_amount numeric(12,2) not null,
  pool numeric(12,2) not null,
  visits integer not null,
  visit_rate numeric(12,2) not null,
  total numeric(12,2) not null,
  currency char(3) not null default 'CHF',
  closed_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (total <= pool)
);

-- Revenue figures are for the operator only; the server reads them with the service role.
alter table public.payout_settings enable row level security;
alter table public.payout_runs enable row level security;
revoke all on public.payout_settings, public.payout_runs from public, anon, authenticated;
grant select, insert, update, delete on public.payout_settings, public.payout_runs to service_role;

alter table public.gym_payouts add column if not exists run_id uuid references public.payout_runs(id);
alter table public.gym_payouts add column if not exists visits integer;
alter table public.gym_payouts add column if not exists visit_rate numeric(12,2);
alter table public.gym_payouts add column if not exists paid_at timestamptz;
create unique index if not exists gym_payouts_run_gym_idx on public.gym_payouts(run_id, gym_id);
alter table public.checkins add column if not exists payout_run_id uuid references public.payout_runs(id);
create index if not exists checkins_payout_run_idx on public.checkins(payout_run_id);

-- Visits that are still to be paid, up to the end of a month: checked out, long enough, not flagged, one per member
-- and Swiss calendar day, never test gyms or review accounts. A visit released late counts in the next open month.
create or replace function public.unpaid_studio_visits(p_until timestamptz)
returns table (checkin_id uuid, gym_id uuid) language sql stable security definer set search_path = public as $$
  select d.id, d.gym_id from (
    select distinct on (c.user_id, (c.checked_in_at at time zone 'Europe/Zurich')::date) c.id, c.gym_id, c.payout_run_id
    from public.checkins c join public.gyms g on g.id = c.gym_id
    where c.checked_in_at < p_until and c.status = 'checked_out' and c.fraud_status = 'clear' and not g.is_test
      and c.duration_minutes >= coalesce(c.minimum_session_minutes, 45)
      and not exists (select 1 from public.review_accounts r where r.user_id = c.user_id)
    order by c.user_id, (c.checked_in_at at time zone 'Europe/Zurich')::date, (c.payout_run_id is null), c.checked_in_at
  ) d where d.payout_run_id is null;
$$;

create or replace function public.require_platform_admin(p_admin uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where id = p_admin and role = 'platform_admin' and deleted_at is null) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
end;
$$;

-- Settings, closed months and the month that comes next. Months are closed one after the other, starting with the
-- first subscription or visit, so no payment and no visit is left out.
create or replace function public.payout_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_next date;
begin
  select (max(month) + interval '1 month')::date into v_next from public.payout_runs;
  if v_next is null then
    select date_trunc('month', least(
      (select min(started_at) from public.memberships where stripe_subscription_id is not null),
      (select min(c.checked_in_at) from public.unpaid_studio_visits('infinity') v join public.checkins c on c.id = v.checkin_id)
    ) at time zone 'Europe/Zurich')::date into v_next;
  end if;
  return jsonb_build_object(
    'settings', (select jsonb_build_object('pool_percent', pool_percent, 'visit_amount', visit_amount) from public.payout_settings),
    'next', case when v_next is not null and v_next::timestamp at time zone 'Europe/Zurich' <= now() then jsonb_build_object('month', v_next,
      'from', extract(epoch from v_next::timestamp at time zone 'Europe/Zurich')::bigint,
      'to', extract(epoch from (v_next + interval '1 month') at time zone 'Europe/Zurich')::bigint,
      'complete', (v_next + interval '1 month') at time zone 'Europe/Zurich' <= now()) end,
    'runs', coalesce((select jsonb_agg(to_jsonb(r) - 'closed_by' || jsonb_build_object('paid', (select count(*) from public.gym_payouts p where p.run_id = r.id and p.status = 'paid'))
      order by r.month desc) from public.payout_runs r), '[]'::jsonb));
end;
$$;

-- The calculation, used for the preview and for closing. p_money comes from Stripe, in Rappen.
create or replace function public.payout_calculation(p_month date, p_money jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.payout_settings;
  v_collected bigint := (p_money ->> 'collected')::bigint;
  v_refunded bigint := (p_money ->> 'refunded')::bigint;
  v_vat bigint := (p_money ->> 'vat')::bigint;
  v_fees bigint := (p_money ->> 'fees')::bigint;
  v_net bigint;
  v_pool bigint;
  v_visits integer;
  v_rate bigint;
  v_gyms jsonb;
begin
  if p_month is null or extract(day from p_month) <> 1 or v_collected is null or v_refunded is null or v_vat is null or v_fees is null
    or (p_money ->> 'payments')::integer is null then raise exception 'invalid_input' using errcode = '22023'; end if;
  select * into s from public.payout_settings;
  v_net := v_collected - v_refunded - v_vat - v_fees;
  v_pool := floor(greatest(v_net, 0) * s.pool_percent / 100);
  select coalesce(sum(n), 0)::integer, coalesce(jsonb_agg(jsonb_build_object('gym_id', gym_id, 'name', name, 'visits', n) order by n desc, name), '[]'::jsonb)
    into v_visits, v_gyms
  from (select v.gym_id, g.name, count(*) as n from public.unpaid_studio_visits((p_month + interval '1 month') at time zone 'Europe/Zurich') v
        join public.gyms g on g.id = v.gym_id group by v.gym_id, g.name) q;
  v_rate := case when v_visits = 0 then (s.visit_amount * 100)::bigint else least((s.visit_amount * 100)::bigint, v_pool / v_visits) end;
  return jsonb_build_object('month', p_month, 'payments', (p_money ->> 'payments')::integer, 'collected', v_collected / 100.0, 'refunded', v_refunded / 100.0,
    'vat', v_vat / 100.0, 'fees', v_fees / 100.0, 'net', v_net / 100.0, 'pool_percent', s.pool_percent, 'visit_amount', s.visit_amount,
    'pool', v_pool / 100.0, 'visits', v_visits, 'visit_rate', v_rate / 100.0, 'total', v_rate * v_visits / 100.0, 'gyms', v_gyms);
end;
$$;

-- Fixes a finished month: stores the figures, creates one payout per studio and marks the visits as settled.
-- p_expected_total is what the admin saw; if visits or payments changed meanwhile, nothing is stored.
create or replace function public.close_payout_month(p_admin uuid, p_month date, p_money jsonb, p_expected_total numeric)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_next jsonb;
  c jsonb;
  v_run uuid;
begin
  perform public.require_platform_admin(p_admin);
  perform pg_advisory_xact_lock(hashtextextended('studio_payouts', 0));
  -- Settings and visits stay as they are until the end of this transaction.
  perform 1 from public.payout_settings for update;
  lock table public.checkins in share row exclusive mode;
  v_next := public.payout_overview() -> 'next';
  if v_next is null or (v_next ->> 'month')::date is distinct from p_month then raise exception 'not_the_next_month'; end if;
  if not (v_next ->> 'complete')::boolean then raise exception 'month_not_over'; end if;
  c := public.payout_calculation(p_month, p_money);
  if (c ->> 'total')::numeric is distinct from p_expected_total then raise exception 'figures_changed'; end if;

  insert into public.payout_runs (month, payments, collected, refunded, vat, fees, net, pool_percent, visit_amount, pool, visits, visit_rate, total, closed_by)
  values (p_month, (c ->> 'payments')::integer, (c ->> 'collected')::numeric, (c ->> 'refunded')::numeric, (c ->> 'vat')::numeric, (c ->> 'fees')::numeric,
    (c ->> 'net')::numeric, (c ->> 'pool_percent')::numeric, (c ->> 'visit_amount')::numeric, (c ->> 'pool')::numeric, (c ->> 'visits')::integer,
    (c ->> 'visit_rate')::numeric, (c ->> 'total')::numeric, p_admin) returning id into v_run;
  insert into public.gym_payouts (gym_id, period_start, period_end, amount, currency, status, run_id, visits, visit_rate)
  select (g ->> 'gym_id')::uuid, p_month, (p_month + interval '1 month' - interval '1 day')::date, (g ->> 'visits')::integer * (c ->> 'visit_rate')::numeric, 'CHF',
    'pending', v_run, (g ->> 'visits')::integer, (c ->> 'visit_rate')::numeric
  from jsonb_array_elements(c -> 'gyms') g;
  update public.checkins set payout_run_id = v_run
  where id in (select checkin_id from public.unpaid_studio_visits((p_month + interval '1 month') at time zone 'Europe/Zurich'));
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_admin, 'payout.month_closed', 'payout_run', v_run, jsonb_build_object('month', p_month, 'visits', c -> 'visits', 'visit_rate', c -> 'visit_rate', 'total', c -> 'total'));
  return v_run;
end;
$$;

-- Takes back the latest month while nothing of it has been paid, e.g. after correcting the settings.
create or replace function public.reopen_payout_month(p_admin uuid, p_month date)
returns void language plpgsql security definer set search_path = public as $$
declare v_run public.payout_runs;
begin
  perform public.require_platform_admin(p_admin);
  perform pg_advisory_xact_lock(hashtextextended('studio_payouts', 0));
  select * into v_run from public.payout_runs order by month desc limit 1;
  if v_run.month is distinct from p_month then raise exception 'not_the_latest_month'; end if;
  if exists (select 1 from public.gym_payouts where run_id = v_run.id and status = 'paid') then raise exception 'already_paid'; end if;
  update public.checkins set payout_run_id = null where payout_run_id = v_run.id;
  delete from public.gym_payouts where run_id = v_run.id;
  delete from public.payout_runs where id = v_run.id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_admin, 'payout.month_reopened', 'payout_run', v_run.id, jsonb_build_object('month', p_month, 'total', v_run.total));
end;
$$;

create or replace function public.set_gym_payout_paid(p_admin uuid, p_payout uuid, p_paid boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_platform_admin(p_admin);
  perform pg_advisory_xact_lock(hashtextextended('studio_payouts', 0));
  update public.gym_payouts set status = (case when p_paid then 'paid' else 'pending' end)::public.payout_status, paid_at = case when p_paid then now() end
  where id = p_payout and run_id is not null and status = (case when p_paid then 'pending' else 'paid' end)::public.payout_status;
  if not found then raise exception 'payout_not_open' using errcode = 'P0002'; end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_admin, case when p_paid then 'payout.paid' else 'payout.paid_undone' end, 'gym_payout', p_payout, '{}');
end;
$$;

create or replace function public.set_payout_settings(p_admin uuid, p_pool_percent numeric, p_visit_amount numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_old public.payout_settings;
begin
  perform public.require_platform_admin(p_admin);
  if p_pool_percent is null or p_pool_percent not between 0 and 100 or p_visit_amount is null or p_visit_amount not between 0 and 1000
    or round(p_visit_amount, 2) <> p_visit_amount then raise exception 'invalid_input' using errcode = '22023'; end if;
  select * into v_old from public.payout_settings for update;
  update public.payout_settings set pool_percent = p_pool_percent, visit_amount = p_visit_amount, updated_at = now() where id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (p_admin, 'payout.settings_changed', 'payout_settings', null, jsonb_build_object('before', to_jsonb(v_old), 'pool_percent', p_pool_percent, 'visit_amount', p_visit_amount));
end;
$$;

do $$ declare f text; begin
  foreach f in array array['unpaid_studio_visits(timestamptz)', 'require_platform_admin(uuid)', 'payout_overview()', 'payout_calculation(date, jsonb)',
    'close_payout_month(uuid, date, jsonb, numeric)', 'reopen_payout_month(uuid, date)', 'set_gym_payout_paid(uuid, uuid, boolean)', 'set_payout_settings(uuid, numeric, numeric)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
