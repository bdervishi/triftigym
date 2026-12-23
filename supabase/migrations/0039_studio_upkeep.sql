-- Regular tidying for the studios, run by the database timer (0036) every 5 minutes.
-- 1) Forgotten check-ins expire after 5 hours for everyone. Until now that only happened at the member's next visit:
--    studios saw them as "training right now" and the member's reward stayed reserved.
-- 2) Used-up check-in codes are deleted one day after they ran out. Every display creates one per minute.
-- Safe to run more than once.

create or replace function public.tidy_studio_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_expired integer; v_codes integer;
begin
  v_expired := public.expire_stale_checkins();
  delete from public.gym_qr_tokens where valid_until < now() - interval '1 day';
  get diagnostics v_codes = row_count;
  return jsonb_build_object('expired_checkins', v_expired, 'deleted_codes', v_codes);
end;
$$;
revoke all on function public.tidy_studio_data() from public, anon, authenticated, service_role;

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
  -- Tidying up must never stop the calls.
  begin
    perform public.tidy_studio_data();
  exception when others then raise warning 'app timer: studio data not tidied (%)', sqlerrm;
  end;
  begin
    delete from cron.job_run_details d using cron.job j
      where j.jobid = d.jobid and j.jobname = 'gymora-app-timer' and d.end_time < now() - interval '7 days';
  exception when others then raise warning 'app timer: run history not cleaned (%)', sqlerrm;
  end;
  return v_sent;
end;
$$;
revoke all on function public.run_app_timer() from public, anon, authenticated, service_role;
