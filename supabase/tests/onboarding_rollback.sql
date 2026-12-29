-- Integration test on the linked DB. Every inserted row is rolled back.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
select set_config('request.jwt.claim.sub', (select id::text from public.profiles where role = 'platform_admin' and lower(email) = 'email@trifti.ch'), true);
set local role authenticated;
do $$
declare first_id uuid; second_id uuid; request_id uuid := gen_random_uuid();
begin
  first_id := public.admin_onboard_gym(request_id, 'ROLLBACK TEST Gym', 'Teststrasse 1', 'Zürich', '8000', 'Transient test, rolled back');
  second_id := public.admin_onboard_gym(request_id, 'ROLLBACK TEST Gym', 'Teststrasse 1', 'Zürich', '8000', 'Transient test, rolled back');
  assert first_id = second_id, 'Retry created another gym';
  assert (select count(*) = 1 from public.gym_locations where gym_id = first_id), 'Missing or duplicate location';
  assert (select status = 'under_review' from public.gyms where id = first_id), 'Gym prematurely public';
  assert (select count(*) = 1 from public.audit_logs where entity_id = first_id and action = 'gym.onboarded'), 'Missing audit trail';
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000099', true);
do $$
begin
  begin
    perform public.admin_onboard_gym(gen_random_uuid(), 'Forbidden Gym', 'Teststrasse 1', 'Zürich', '8000', '');
    raise exception 'Non-admin bypassed authorization';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
