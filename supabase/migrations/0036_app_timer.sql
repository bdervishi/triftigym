-- Reliable timer for the regular jobs of the app (camera alarm, open member mails, lapsing balances).
-- GitHub starts scheduled workflows hours late, so the database calls the app itself every 5 minutes
-- (pg_cron + pg_net). No shared secret has to be copied: every call carries a one-time code that the app hands
-- back to claim_app_timer_call(); only the SHA-256 of a code is stored, it works once and for 10 minutes.
-- This migration only installs the functions. Start it once per project, in the SQL editor:
--   select public.start_app_timer('https://<production-domain>');
--   select public.app_timer_status();   -- a few minutes later; stop with select public.stop_app_timer();
-- Safe to run more than once.

create table if not exists public.app_timer (
  id boolean primary key default true check (id),
  app_url text not null check (app_url ~ '^https://[a-z0-9.-]+$'),
  started_at timestamptz not null default now()
);
create table if not exists public.app_timer_calls (
  id bigint generated always as identity primary key,
  job text not null check (job in ('camera-health', 'member-mails')),
  code_hash bytea not null unique,
  sent_at timestamptz not null default now(),
  received_at timestamptz
);
create index if not exists app_timer_calls_sent_idx on public.app_timer_calls(sent_at);
alter table public.app_timer enable row level security;
alter table public.app_timer_calls enable row level security;
revoke all on public.app_timer, public.app_timer_calls from public, anon, authenticated;

-- Called by pg_cron. pg_net sends the requests after this transaction has been committed.
create or replace function public.run_app_timer()
returns integer language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text;
  v_job text;
  v_code text;
  v_sent integer := 0;
begin
  select app_url into v_url from public.app_timer where id;
  if v_url is null then return 0; end if;
  foreach v_job in array array['camera-health', 'member-mails'] loop
    v_code := encode(gen_random_bytes(24), 'hex');
    insert into public.app_timer_calls (job, code_hash) values (v_job, digest(v_code, 'sha256'));
    perform net.http_post(
      url := v_url || '/api/cron/' || v_job,
      headers := jsonb_build_object('Content-Type', 'application/json', 'X-Gymora-Timer', v_code),
      timeout_milliseconds := 55000);
    v_sent := v_sent + 1;
  end loop;
  delete from public.app_timer_calls where sent_at < now() - interval '7 days';
  begin -- Tidying up must never stop the calls.
    delete from cron.job_run_details d using cron.job j
      where j.jobid = d.jobid and j.jobname = 'gymora-app-timer' and d.end_time < now() - interval '7 days';
  exception when others then raise warning 'app timer: run history not cleaned (%)', sqlerrm;
  end;
  return v_sent;
end;
$$;

-- The app asks whether a request really came from the timer. True once per code.
create or replace function public.claim_app_timer_call(p_job text, p_code text)
returns boolean language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_job is null or coalesce(p_code, '') !~ '^[0-9a-f]{48}$' then return false; end if;
  update public.app_timer_calls set received_at = now()
  where code_hash = digest(p_code, 'sha256') and job = p_job and received_at is null and sent_at > now() - interval '10 minutes';
  return found;
end;
$$;

create or replace function public.start_app_timer(p_app_url text)
returns text language plpgsql security definer set search_path = public as $$
declare v_url text := rtrim(lower(trim(coalesce(p_app_url, ''))), '/');
begin
  if v_url !~ '^https://[a-z0-9.-]+$' then raise exception 'Bitte die Adresse der App angeben, z. B. https://www.example.ch'; end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net with schema extensions; -- its functions are in the schema net
  insert into public.app_timer (app_url) values (v_url) on conflict (id) do update set app_url = excluded.app_url, started_at = now();
  perform cron.schedule('gymora-app-timer', '*/5 * * * *', 'select public.run_app_timer()');
  return 'gestartet: alle 5 Minuten an ' || v_url;
end;
$$;

create or replace function public.stop_app_timer()
returns text language plpgsql security definer set search_path = public as $$
begin
  delete from public.app_timer where id;
  perform cron.unschedule(jobid) from cron.job where jobname = 'gymora-app-timer';
  return 'gestoppt';
end;
$$;

-- sent = calls made by the database, received = calls the app has accepted.
create or replace function public.app_timer_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'app_url', (select app_url from public.app_timer where id),
    'jobs', (select jsonb_object_agg(j.job, (select jsonb_build_object(
        'last_sent', max(c.sent_at), 'last_received', max(c.received_at),
        'sent_last_hour', count(*) filter (where c.sent_at > now() - interval '1 hour'),
        'received_last_hour', count(*) filter (where c.received_at is not null and c.sent_at > now() - interval '1 hour'))
      from public.app_timer_calls c where c.job = j.job))
      from (values ('camera-health'), ('member-mails')) j(job)));
$$;

-- Only the database owner (SQL editor, pg_cron) starts, stops and runs the timer; the server may only claim calls.
revoke all on function public.run_app_timer(), public.start_app_timer(text), public.stop_app_timer(), public.app_timer_status(),
  public.claim_app_timer_call(text, text) from public, anon, authenticated, service_role;
grant execute on function public.claim_app_timer_call(text, text) to service_role;
