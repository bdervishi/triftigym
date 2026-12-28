-- Waiting list for the start in Zurich, an anonymous counter for the cost calculator, and the switch that pauses the
-- sale of new subscriptions while there is no partner studio. Sales are paused after this migration; running
-- subscriptions are not touched. Everything on the list is written by the server only (service role).
-- Safe to run more than once: a switch that was turned on stays on.

create table if not exists public.launch_settings (
  id boolean primary key default true check (id),
  sales_open boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.launch_settings (id) values (true) on conflict do nothing;
alter table public.launch_settings enable row level security;
revoke all on public.launch_settings from public, anon, authenticated;
grant select on public.launch_settings to anon, authenticated, service_role;
drop policy if exists launch_settings_read on public.launch_settings;
create policy launch_settings_read on public.launch_settings for select using (true);

create or replace function public.admin_set_sales_open(p_open boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  if p_open is null then raise exception 'value_required' using errcode = '22023'; end if;
  update public.launch_settings set sales_open = p_open, updated_at = now() where id and sales_open <> p_open;
  if found then
    insert into public.audit_logs (actor_id, action, entity_type, metadata)
    values (auth.uid(), case when p_open then 'sales.opened' else 'sales.paused' end, 'launch_settings', '{}'::jsonb);
  end if;
end;
$$;

-- One row per address. The token opens the confirmation and the unsubscribe page; it is never shown in the portal.
create table if not exists public.waitlist_entries (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email like '%_@_%' and length(email) <= 254),
  postal_code text not null check (postal_code ~ '^[1-9][0-9]{3}$'),
  wish text check (length(wish) between 1 and 120),
  source text not null default 'direkt' check (source ~ '^[a-z0-9-]{1,40}$'),
  consent_version text not null,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create index if not exists waitlist_entries_created_idx on public.waitlist_entries(created_at desc);
alter table public.waitlist_entries enable row level security;
revoke all on public.waitlist_entries from public, anon, authenticated;
grant select (id, email, postal_code, wish, source, created_at, confirmed_at) on public.waitlist_entries to authenticated;
drop policy if exists waitlist_admin_read on public.waitlist_entries;
create policy waitlist_admin_read on public.waitlist_entries for select to authenticated using (public.is_platform_admin());

create table if not exists public.waitlist_mails (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.waitlist_entries(id) on delete cascade,
  kind text not null check (kind in ('confirm', 'welcome')),
  created_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz
);
create index if not exists waitlist_mails_entry_idx on public.waitlist_mails(entry_id);
create index if not exists waitlist_mails_open_idx on public.waitlist_mails(created_at) where sent_at is null;
alter table public.waitlist_mails enable row level security;
revoke all on public.waitlist_mails from public, anon, authenticated;

-- Only a keyed hash of the IP address that changes every day, kept for one day.
create table if not exists public.waitlist_attempts (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);
create index if not exists waitlist_attempts_idx on public.waitlist_attempts(ip_hash, created_at);
alter table public.waitlist_attempts enable row level security;
revoke all on public.waitlist_attempts from public, anon, authenticated;

-- How often the calculator was used, per day and origin. No personal data.
create table if not exists public.calculator_uses (
  day date not null,
  source text not null check (source ~ '^[a-z0-9-]{1,40}$'),
  uses integer not null default 0,
  primary key (day, source)
);
alter table public.calculator_uses enable row level security;
revoke all on public.calculator_uses from public, anon, authenticated;
grant select on public.calculator_uses to authenticated;
drop policy if exists calculator_uses_admin_read on public.calculator_uses;
create policy calculator_uses_admin_read on public.calculator_uses for select to authenticated using (public.is_platform_admin());

create or replace function public.waitlist_source(p_source text)
returns text language sql immutable set search_path = public as $$
  select case when lower(btrim(p_source)) ~ '^[a-z0-9-]{1,40}$' then lower(btrim(p_source)) else 'direkt' end;
$$;

-- 'ok' whatever is already known about the address, so nobody can find out who is on the list.
-- An address that is already confirmed is left alone: a stranger must not change it.
create or replace function public.join_waitlist(p_email text, p_postal_code text, p_wish text, p_source text, p_consent_version text, p_ip_hash text)
returns text language plpgsql security definer set search_path = public as $$
declare v_entry public.waitlist_entries; v_email text := lower(btrim(p_email)); v_wish text := nullif(btrim(regexp_replace(coalesce(p_wish, ''), '\s+', ' ', 'g')), '');
begin
  perform pg_advisory_xact_lock(hashtextextended('waitlist:' || p_ip_hash, 0));
  if (select count(*) from public.waitlist_attempts where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 10
    or (select count(*) from public.waitlist_entries where confirmed_at is null and created_at > now() - interval '1 hour') >= 300 then return 'too_many'; end if;
  insert into public.waitlist_attempts (ip_hash) values (p_ip_hash);

  insert into public.waitlist_entries (email, postal_code, wish, source, consent_version)
  values (v_email, btrim(p_postal_code), v_wish, public.waitlist_source(p_source), p_consent_version)
  on conflict (email) do update set postal_code = excluded.postal_code, wish = coalesce(excluded.wish, waitlist_entries.wish), consent_version = excluded.consent_version, created_at = now()
    where waitlist_entries.confirmed_at is null
  returning * into v_entry;
  if v_entry.id is null then return 'ok'; end if;
  -- At most three confirmation mails a day and one every two minutes for the same address.
  if (select count(*) from public.waitlist_mails where entry_id = v_entry.id and created_at > now() - interval '1 day') < 3
    and not exists (select 1 from public.waitlist_mails where entry_id = v_entry.id and created_at > now() - interval '2 minutes') then
    insert into public.waitlist_mails (entry_id, kind) values (v_entry.id, 'confirm');
  end if;
  return 'ok';
end;
$$;

create or replace function public.confirm_waitlist(p_token uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_entry public.waitlist_entries;
begin
  select * into v_entry from public.waitlist_entries where token = p_token for update;
  if not found then return 'not_found'; end if;
  if v_entry.confirmed_at is not null then return 'already'; end if;
  update public.waitlist_entries set confirmed_at = now() where id = v_entry.id;
  insert into public.waitlist_mails (entry_id, kind) values (v_entry.id, 'welcome');
  return 'confirmed';
end;
$$;

-- Leaving deletes the entry with everything that belongs to it.
create or replace function public.leave_waitlist(p_token uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from public.waitlist_entries where token = p_token;
  return found;
end;
$$;

-- Hands out open mails like claim_partner_mails (0040), but at most 150 a day, so a flood on the public form cannot use
-- up the mail quota that members and studios depend on. Also clears away what is no longer needed.
create or replace function public.claim_waitlist_mails(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb; v_left integer;
begin
  delete from public.waitlist_entries where confirmed_at is null and created_at < now() - interval '14 days';
  delete from public.waitlist_attempts where created_at < now() - interval '1 day';
  perform pg_advisory_xact_lock(hashtextextended('waitlist-mails', 0));
  select 150 - count(*) into v_left from public.waitlist_mails where claimed_at > now() - interval '1 day';
  if v_left <= 0 then return '[]'::jsonb; end if;
  with picked as (
    select m.id from public.waitlist_mails m join public.waitlist_entries e on e.id = m.entry_id
    where m.sent_at is null and m.attempts < 12 and m.created_at > now() - interval '2 days'
      and (m.claimed_at is null or m.claimed_at < now() - interval '10 minutes')
      and (m.kind = 'welcome') = (e.confirmed_at is not null)
    order by m.created_at limit least(v_left, greatest(1, least(coalesce(p_limit, 10), 50)))
    for update of m skip locked
  ), claimed as (
    update public.waitlist_mails m set claimed_at = now(), attempts = attempts + 1 from picked where m.id = picked.id returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'email', e.email, 'token', e.token) order by c.created_at), '[]'::jsonb)
    into v_result
  from claimed c join public.waitlist_entries e on e.id = c.entry_id;
  return v_result;
end;
$$;

create or replace function public.mark_waitlist_mail_sent(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.waitlist_mails set sent_at = now() where id = p_id and sent_at is null;
$$;

create or replace function public.count_calculator_use(p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare v_day date := (now() at time zone 'Europe/Zurich')::date; v_source text := public.waitlist_source(p_source);
begin
  -- Made-up origins cannot fill the table.
  if (select count(*) from public.calculator_uses where day = v_day) >= 50 and not exists (select 1 from public.calculator_uses where day = v_day and source = v_source) then v_source := 'andere'; end if;
  insert into public.calculator_uses (day, source, uses) values (v_day, v_source, 1)
  on conflict (day, source) do update set uses = calculator_uses.uses + 1;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_set_sales_open(boolean)', 'waitlist_source(text)', 'join_waitlist(text,text,text,text,text,text)', 'confirm_waitlist(uuid)', 'leave_waitlist(uuid)',
    'claim_waitlist_mails(integer)', 'mark_waitlist_mail_sent(uuid)', 'count_calculator_use(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to %s', f, case when f like 'admin%' then 'authenticated' else 'service_role' end);
  end loop;
end $$;
