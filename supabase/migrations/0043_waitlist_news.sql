-- One message to everybody on the waiting list: write a draft, send a test to yourself, release it. The database keeps
-- to what people agreed to: only confirmed addresses, and at most one message in 30 days.
-- Safe to run more than once.

create table if not exists public.waitlist_news (
  id uuid primary key default gen_random_uuid(),
  subject text not null check (length(btrim(subject)) between 3 and 120 and subject !~ '[\r\n]'),
  body text not null check (length(btrim(body)) between 20 and 5000),
  created_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  tested_at timestamptz,
  released_at timestamptz,
  stopped_at timestamptz,
  recipients integer not null default 0
);
-- There is one draft at a time.
create unique index if not exists waitlist_news_draft_idx on public.waitlist_news((true)) where released_at is null;
alter table public.waitlist_news enable row level security;
revoke all on public.waitlist_news from public, anon, authenticated;

alter table public.waitlist_mails add column if not exists news_id uuid references public.waitlist_news(id) on delete cascade;
alter table public.waitlist_mails drop constraint if exists waitlist_mails_kind_check;
alter table public.waitlist_mails add constraint waitlist_mails_kind_check check (kind in ('confirm', 'welcome', 'news') and (kind = 'news') = (news_id is not null));
create unique index if not exists waitlist_mails_news_idx on public.waitlist_mails(news_id, entry_id) where news_id is not null;

-- Saves the draft. A changed text has to be tested again.
create or replace function public.admin_save_waitlist_news(p_subject text, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  insert into public.waitlist_news (subject, body, created_by) values (btrim(p_subject), btrim(p_body), auth.uid())
  on conflict ((true)) where released_at is null do update set subject = excluded.subject, body = excluded.body, created_by = excluded.created_by, updated_at = now(),
    tested_at = case when (waitlist_news.subject, waitlist_news.body) = (excluded.subject, excluded.body) then waitlist_news.tested_at end
  returning id into v_id;
  return v_id;
end;
$$;

-- Only counts for the text that was mailed, not for one saved in another window meanwhile.
create or replace function public.admin_mark_waitlist_news_tested(p_id uuid, p_subject text, p_body text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  update public.waitlist_news set tested_at = now() where id = p_id and released_at is null and (subject, body) = (btrim(p_subject), btrim(p_body));
end;
$$;

-- Releases exactly the text that was tested, to everybody who is confirmed now. Returns the number of people.
create or replace function public.admin_release_waitlist_news(p_id uuid, p_subject text, p_body text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_news public.waitlist_news; v_count integer;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('waitlist-news', 0));
  select * into v_news from public.waitlist_news where id = p_id and released_at is null for update;
  if not found then raise exception 'news_not_found' using errcode = 'P0001'; end if;
  if v_news.tested_at is null or (v_news.subject, v_news.body) <> (btrim(p_subject), btrim(p_body)) then raise exception 'news_not_tested' using errcode = 'P0001'; end if;
  if exists (select 1 from public.waitlist_news where released_at > now() - interval '30 days' and recipients > 0) then raise exception 'news_too_soon' using errcode = 'P0001'; end if;
  insert into public.waitlist_mails (entry_id, kind, news_id) select id, 'news', p_id from public.waitlist_entries where confirmed_at is not null;
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'news_no_recipients' using errcode = 'P0001'; end if;
  update public.waitlist_news set released_at = now(), recipients = v_count where id = p_id;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'waitlist.news_released', 'waitlist_news', p_id, jsonb_build_object('recipients', v_count));
  return v_count;
end;
$$;

-- Holds back everything that has not gone out yet. Returns how many people do not get the message.
create or replace function public.admin_stop_waitlist_news(p_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer;
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended('waitlist-mails', 0));
  delete from public.waitlist_mails where news_id = p_id and sent_at is null and (claimed_at is null or claimed_at < now() - interval '10 minutes');
  get diagnostics v_count = row_count;
  if v_count > 0 then
    update public.waitlist_news set stopped_at = now(), recipients = greatest(0, recipients - v_count) where id = p_id;
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'waitlist.news_stopped', 'waitlist_news', p_id, jsonb_build_object('held_back', v_count));
  end if;
  return v_count;
end;
$$;

create or replace function public.admin_waitlist_news()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then raise exception 'Administrator required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'confirmed', (select count(*) from public.waitlist_entries where confirmed_at is not null),
    'nextAllowed', (select max(released_at) + interval '30 days' from public.waitlist_news where released_at > now() - interval '30 days' and recipients > 0),
    'draft', (select jsonb_build_object('id', id, 'subject', subject, 'body', body, 'testedAt', tested_at) from public.waitlist_news where released_at is null),
    'sent', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'subject', n.subject, 'body', n.body, 'releasedAt', n.released_at, 'stoppedAt', n.stopped_at, 'recipients', n.recipients,
        'open', (select count(*) from public.waitlist_mails m where m.news_id = n.id and m.sent_at is null and m.attempts < 48),
        'failed', (select count(*) from public.waitlist_mails m where m.news_id = n.id and m.sent_at is null and m.attempts >= 48)) order by n.released_at desc), '[]'::jsonb)
      from (select * from public.waitlist_news where released_at is not null order by released_at desc limit 12) n));
end;
$$;

-- As in 0042, now with messages: confirmations go first, messages use at most 100 of the 150 mails a day.
create or replace function public.claim_waitlist_mails(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb; v_left integer; v_news_left integer; v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
begin
  delete from public.waitlist_entries where confirmed_at is null and created_at < now() - interval '14 days';
  delete from public.waitlist_attempts where created_at < now() - interval '1 day';
  perform pg_advisory_xact_lock(hashtextextended('waitlist-mails', 0));
  select 150 - count(*), 100 - count(*) filter (where kind = 'news') into v_left, v_news_left from public.waitlist_mails where claimed_at > now() - interval '1 day';
  if v_left <= 0 then return '[]'::jsonb; end if;
  v_limit := least(v_left, v_limit);
  with first as (
    select m.id from public.waitlist_mails m join public.waitlist_entries e on e.id = m.entry_id
    where m.kind <> 'news' and m.sent_at is null and m.attempts < 12 and m.created_at > now() - interval '2 days'
      and (m.claimed_at is null or m.claimed_at < now() - interval '10 minutes')
      and (m.kind = 'welcome') = (e.confirmed_at is not null)
    order by m.created_at limit v_limit
    for update of m skip locked
  ), news as (
    -- Tried again every hour for two days, for example when the daily quota of the mail service is used up.
    select m.id from public.waitlist_mails m
    where m.kind = 'news' and m.sent_at is null and m.attempts < 48 and (m.claimed_at is null or m.claimed_at < now() - interval '1 hour')
    order by m.attempts, m.created_at limit greatest(0, least(v_news_left, v_limit - (select count(*) from first)))
    for update of m skip locked
  ), claimed as (
    update public.waitlist_mails m set claimed_at = now(), attempts = attempts + 1 where m.id in (select id from first union all select id from news) returning m.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'email', e.email, 'token', e.token, 'subject', n.subject, 'body', n.body) order by c.created_at), '[]'::jsonb)
    into v_result
  from claimed c join public.waitlist_entries e on e.id = c.entry_id left join public.waitlist_news n on n.id = c.news_id;
  return v_result;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['admin_save_waitlist_news(text,text)', 'admin_mark_waitlist_news_tested(uuid,text,text)', 'admin_release_waitlist_news(uuid,text,text)', 'admin_stop_waitlist_news(uuid)', 'admin_waitlist_news()', 'claim_waitlist_mails(integer)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to %s', f, case when f like 'admin%' then 'authenticated' else 'service_role' end);
  end loop;
end $$;
