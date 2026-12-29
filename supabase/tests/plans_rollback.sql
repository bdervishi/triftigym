begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
select set_config('request.jwt.claim.sub', (select id::text from public.profiles where role = 'platform_admin' and lower(email) = 'email@trifti.ch'), true);
set local role authenticated;
do $$
declare plan_id uuid := gen_random_uuid(); stamp timestamptz;
begin
  perform public.admin_save_plan(plan_id,'ROLLBACK Test',150,5,150,45,'CHF',true,null);
  select updated_at into stamp from public.membership_plans where id = plan_id;
  perform public.admin_save_plan(plan_id,'ROLLBACK Test',150,4,120,50,'CHF',true,stamp);
  assert (select reward_per_visit = 4 and max_reward = 120 and minimum_session_minutes = 50 from public.membership_plans where id = plan_id), 'Plan not persisted';
  begin
    perform public.admin_save_plan(plan_id,'ROLLBACK Test',150,4,120,50,'CHF',true,null);
    raise exception 'Stale write accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.admin_save_plan(gen_random_uuid(),'Invalid',150,5,151,45,'CHF',true,null);
    raise exception 'Invalid budget accepted';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',true);
do $$ begin
  begin
    perform public.admin_save_plan(gen_random_uuid(),'Forbidden',150,5,150,45,'CHF',true,null);
    raise exception 'Non-admin accepted';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
