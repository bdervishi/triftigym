-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0036: the database calls the app with one-time codes. pg_cron and pg_net are replaced by stand-ins.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
create schema if not exists net;
create schema if not exists cron;
create table net.sent(url text, headers jsonb, timeout_ms integer);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 1000)
  returns bigint language sql as $$ insert into net.sent values (url, headers, timeout_milliseconds); select 1::bigint $$;
create table cron.job(jobid bigint, jobname text);
create table cron.job_run_details(jobid bigint, end_time timestamptz);
insert into cron.job values (1, 'gymora-app-timer'), (2, 'other');
insert into cron.job_run_details values (1, now() - interval '8 days'), (1, now()), (2, now() - interval '8 days');

do $$ begin
  if public.run_app_timer() <> 0 or exists (select 1 from net.sent) then raise exception 'Timer ran before it was started'; end if;
  begin perform public.start_app_timer('http://www.example.ch'); raise exception 'accepted'; exception when others then
    if sqlerrm not like 'Bitte die Adresse%' then raise exception 'Unencrypted address: %', sqlerrm; end if; end;
end $$;
insert into public.app_timer(app_url) values ('https://www.example.ch');
insert into public.app_timer_calls(job, code_hash, sent_at) values ('member-mails', '\x01', now() - interval '8 days');

do $$
declare v_camera text; v_mail text; v jsonb;
begin
  if public.run_app_timer() <> 2 then raise exception 'Not both jobs called'; end if;
  if (select array_agg(url order by url) from net.sent) <> array['https://www.example.ch/api/cron/camera-health', 'https://www.example.ch/api/cron/member-mails']
    or exists (select 1 from net.sent where timeout_ms < 30000) then raise exception 'Wrong requests'; end if;
  select headers->>'X-Gymora-Timer' into v_camera from net.sent where url like '%camera-health';
  select headers->>'X-Gymora-Timer' into v_mail from net.sent where url like '%member-mails';
  if v_camera = v_mail or exists (select 1 from public.app_timer_calls where encode(code_hash, 'escape') like '%' || v_camera || '%') then raise exception 'Code reused or stored'; end if;
  if exists (select 1 from public.app_timer_calls where sent_at < now() - interval '7 days') then raise exception 'Old calls kept'; end if;
  if (select count(*) from cron.job_run_details where jobid = 1) <> 1 or (select count(*) from cron.job_run_details where jobid = 2) <> 1 then raise exception 'Wrong run history cleaned'; end if;

  if public.claim_app_timer_call('member-mails', v_camera) then raise exception 'Code accepted for another job'; end if;
  if not public.claim_app_timer_call('camera-health', v_camera) then raise exception 'Valid code refused'; end if;
  if public.claim_app_timer_call('camera-health', v_camera) then raise exception 'Code accepted twice'; end if;
  update public.app_timer_calls set sent_at = now() - interval '11 minutes' where job = 'member-mails';
  if public.claim_app_timer_call('member-mails', v_mail) then raise exception 'Old code accepted'; end if;
  if public.claim_app_timer_call('member-mails', null) or public.claim_app_timer_call(null, v_mail) or public.claim_app_timer_call('member-mails', 'x') then raise exception 'Nonsense accepted'; end if;

  v := public.app_timer_status();
  if (v->'jobs'->'camera-health'->>'received_last_hour')::int <> 1 or (v->'jobs'->'member-mails'->>'received_last_hour')::int <> 0
    or (v->'jobs'->'member-mails'->>'sent_last_hour')::int <> 1 then raise exception 'Wrong status: %', v; end if;

  if has_function_privilege('anon', 'public.claim_app_timer_call(text,text)', 'execute') or has_function_privilege('authenticated', 'public.start_app_timer(text)', 'execute')
    or has_function_privilege('service_role', 'public.run_app_timer()', 'execute') or has_table_privilege('authenticated', 'public.app_timer_calls', 'select')
    or not has_function_privilege('service_role', 'public.claim_app_timer_call(text,text)', 'execute') then raise exception 'Wrong permissions'; end if;
  raise notice 'app_timer_rollback: ok';
end $$;
rollback;
