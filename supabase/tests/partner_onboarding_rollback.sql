-- No email is sent. All synthetic accounts and application data are rolled back.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$
declare u uuid := gen_random_uuid(); a uuid; again uuid; g uuid; admin_id uuid;
begin
  select id into admin_id from public.profiles where role='platform_admin' and lower(email)='email@trifti.ch';
  assert admin_id is not null, 'Test requires existing administrator';
  insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
    values(u,'rollback-'||u::text||'@example.invalid',now(),'{"full_name":"Rollback Test"}'::jsonb);
  perform set_config('request.jwt.claim.sub',u::text,true);
  a := public.submit_partner_application('{"gymName":"Rollback Gym","companyName":"Rollback GmbH","contactName":"Test Person","phone":"+41445556677","address":"Teststrasse 1","city":"Zürich","postalCode":"8000","gymType":"gym","consent":true}');
  again := public.submit_partner_application('{"gymName":"Rollback Gym","companyName":"Rollback GmbH","contactName":"Test Person","phone":"+41445556677","address":"Teststrasse 1","city":"Zürich","postalCode":"8000","gymType":"gym","consent":true}');
  assert a=again, 'Duplicate application created';
  assert (select role='member' from public.profiles where id=u), 'Premature role elevation';
  begin
    perform public.approve_partner_application(a);
    raise exception 'Applicant approved own application';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  g := public.approve_partner_application(a);
  assert g=public.approve_partner_application(a), 'Duplicate gym on approval retry';
  assert (select status='approved' and owner_id=u from public.gyms where id=g), 'Gym not assigned';
  assert (select count(*)=1 from public.gym_locations where gym_id=g), 'Location missing';
  assert (select role='gym_owner' from public.profiles where id=u), 'Owner role missing';
  assert (select count(*)=1 from public.gym_staff where gym_id=g and user_id=u), 'Staff relation missing';
  assert (select status='accepted' and gym_id=g from public.partner_applications where id=a), 'Application not completed';
end $$;
rollback;
