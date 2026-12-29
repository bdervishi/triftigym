-- Run only against a disposable test database. All fixtures roll back.
-- Training export: only with consent, only the caller's own completed trainings, oldest first,
-- revoking stops the export at once, nobody else can read or write a member's consent.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
do $$ begin
  if to_regclass('public.health_export_consents') is null then
    raise exception 'Migration 0022_health_export.sql is not applied: table health_export_consents missing';
  end if;
end $$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a1111111-1111-4111-8111-111111111111','hx-lena@example.test','{}'),
 ('a2222222-2222-4222-8222-222222222222','hx-noah@example.test','{}');
insert into public.gyms(id,name,slug,status,city) values ('a3111111-1111-4111-8111-111111111111','HX Studio','hx-studio','approved','Aarau');
insert into public.gym_locations(id,gym_id,name,address,city) values
 ('a4111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','HX Standort','Bahnhofstrasse 1','Zürich');
insert into public.checkins(id,idempotency_key,user_id,gym_id,location_id,checked_in_at,checked_out_at,status) values
 -- Lena: two completed trainings ending at the same moment, one older one, one open, one cancelled
 ('a5000001-0000-4000-8000-000000000001',gen_random_uuid(),'a1111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-10 17:00+00','2026-12-10 18:00+00','checked_out'),
 ('a5000002-0000-4000-8000-000000000002',gen_random_uuid(),'a1111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-12 06:00+00','2026-12-12 07:00+00','checked_out'),
 ('a5000003-0000-4000-8000-000000000003',gen_random_uuid(),'a1111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-12 06:30+00','2026-12-12 07:00+00','checked_out'),
 ('a5000004-0000-4000-8000-000000000004',gen_random_uuid(),'a1111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-13 06:00+00',null,'checked_in'),
 ('a5000005-0000-4000-8000-000000000005',gen_random_uuid(),'a1111111-1111-4111-8111-111111111111','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-01 06:00+00',null,'cancelled'),
 -- Noah: one completed training
 ('a5000006-0000-4000-8000-000000000006',gen_random_uuid(),'a2222222-2222-4222-8222-222222222222','a3111111-1111-4111-8111-111111111111','a4111111-1111-4111-8111-111111111111','2026-12-11 17:00+00','2026-12-11 18:00+00','checked_out');

set local role anon;
do $$ begin
  begin
    perform public.grant_health_export_consent('2026-12');
    raise exception 'anon could grant consent';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.health_export_trainings(null, 10);
    raise exception 'anon could list trainings';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
do $$ declare n integer; first_id uuid; begin
  begin
    perform * from public.health_export_trainings(null, 10);
    raise exception 'trainings listed without consent';
  exception when insufficient_privilege then
    if sqlerrm <> 'consent_required' then raise; end if;
  end;
  begin
    insert into public.health_export_consents(user_id, version) values (auth.uid(), '2026-12');
    raise exception 'direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.grant_health_export_consent('');
    raise exception 'empty version accepted';
  exception when invalid_parameter_value then null; end;
  perform public.grant_health_export_consent('2026-12');
  if (select version from public.health_export_consents where user_id = auth.uid()) <> '2026-12' then raise exception 'consent not stored'; end if;

  -- Only her own completed trainings, oldest first; open and cancelled ones are left out.
  select count(*) into n from public.health_export_trainings(null, 10);
  if n <> 3 then raise exception 'expected 3 completed trainings, got %', n; end if;
  select id into first_id from public.health_export_trainings(null, 10) limit 1;
  if first_id <> 'a5000001-0000-4000-8000-000000000001' then raise exception 'oldest training not first'; end if;
  if exists (select 1 from public.health_export_trainings(null, 10) where id = 'a5000006-0000-4000-8000-000000000006') then raise exception 'other member''s training exported'; end if;
  if (select gym_city from public.health_export_trainings(null, 1)) <> 'Zürich' then raise exception 'location city not used'; end if;
  if (select duration_minutes from public.health_export_trainings(null, 1)) <> 60 then raise exception 'duration wrong'; end if;

  -- since is inclusive: both trainings ending at 07:00 come back, the older one does not.
  select count(*) into n from public.health_export_trainings('2026-12-12 07:00+00', 10);
  if n <> 2 then raise exception 'inclusive since expected 2, got %', n; end if;
  -- limit is clamped to 1..200
  select count(*) into n from public.health_export_trainings(null, 0);
  if n <> 1 then raise exception 'limit 0 not clamped to 1, got %', n; end if;
end $$;

-- Another member sees neither her consent nor her trainings.
set local request.jwt.claim.sub='a2222222-2222-4222-8222-222222222222';
do $$ begin
  if exists (select 1 from public.health_export_consents) then raise exception 'other member sees consent'; end if;
  begin
    perform * from public.health_export_trainings(null, 10);
    raise exception 'member without consent listed trainings';
  exception when insufficient_privilege then null; end;
end $$;

-- Revoking stops the export at once.
set local request.jwt.claim.sub='a1111111-1111-4111-8111-111111111111';
do $$ begin
  perform public.revoke_health_export_consent();
  if exists (select 1 from public.health_export_consents where user_id = auth.uid()) then raise exception 'consent not removed'; end if;
  begin
    perform * from public.health_export_trainings(null, 10);
    raise exception 'trainings listed after revoking';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
select 'health_export_rollback: ok' as result;
