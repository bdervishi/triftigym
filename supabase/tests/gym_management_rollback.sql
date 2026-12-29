-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0028: studio profile editing, admin status changes, owner assignment.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('a9111111-1111-4111-8111-111111111111','gm-admin@example.test','{}'),
 ('a9222222-2222-4222-8222-222222222222','gm-owner@example.test','{}'),
 ('a9333333-3333-4333-8333-333333333333','gm-manager@example.test','{}'),
 ('a9444444-4444-4444-8444-444444444444','gm-member@example.test','{}'),
 ('a9555555-5555-4555-8555-555555555555','gm-newowner@example.test','{}');
update public.profiles set role='platform_admin' where id='a9111111-1111-4111-8111-111111111111';
update public.profiles set role='gym_owner' where id='a9222222-2222-4222-8222-222222222222';
update public.profiles set role='gym_manager' where id='a9333333-3333-4333-8333-333333333333';
insert into public.gyms(id,owner_id,name,slug,address,city,postal_code,status) values
 ('a9666666-6666-4666-8666-666666666666','a9222222-2222-4222-8222-222222222222','GM Studio','gm-studio','Alte Strasse 1','Zürich','8001','approved'),
 ('a9777777-7777-4777-8777-777777777777',null,'GM Admin Gym','gm-admin-gym','Weg 2','Bern','3000','under_review');
insert into public.gym_locations(gym_id,name,address,city) values ('a9666666-6666-4666-8666-666666666666','Hauptstandort','Alte Strasse 1','Zürich');
insert into public.gym_staff(gym_id,user_id,role) values
 ('a9666666-6666-4666-8666-666666666666','a9222222-2222-4222-8222-222222222222','gym_owner'),
 ('a9666666-6666-4666-8666-666666666666','a9333333-3333-4333-8333-333333333333','gym_manager');

do $$ begin
  if not public.valid_opening_hours('{"mon":"06:00-22:00","sat":"08:00-12:00, 14:00-24:00"}') then raise exception 'Valid hours refused'; end if;
  if public.valid_opening_hours('{"mon":"6-22"}') or public.valid_opening_hours('{"xyz":"06:00-22:00"}') or public.valid_opening_hours('{"mon":5}') or public.valid_opening_hours('[]') then raise exception 'Invalid hours accepted'; end if;
end $$;

-- Owner edits the profile and the main location.
set local role authenticated;
set local request.jwt.claim.sub='a9222222-2222-4222-8222-222222222222';
do $$ declare v jsonb; begin
  v := public.update_gym_profile('a9666666-6666-4666-8666-666666666666', jsonb_build_object(
    'description','Kraft und Cardio.','address','Neue Strasse 5','postal_code','8004','city','Zürich','phone','+41 44 123 45 67','website','https://gm-studio.example',
    'opening_hours', jsonb_build_object('mon','06:00-22:00','sun','09:00-18:00')));
  if (select address from public.gyms where id='a9666666-6666-4666-8666-666666666666') <> 'Neue Strasse 5' then raise exception 'Gym not updated'; end if;
  if (select opening_hours->>'sun' from public.gym_locations where id=(v->>'location_id')::uuid) <> '09:00-18:00' then raise exception 'Opening hours not stored'; end if;
  begin
    perform public.update_gym_profile('a9666666-6666-4666-8666-666666666666', jsonb_build_object('address','Neue Strasse 5','postal_code','80','city','Zürich'));
    raise exception 'Bad postal code accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.update_gym_profile('a9666666-6666-4666-8666-666666666666', jsonb_build_object('address','Neue Strasse 5','postal_code','8004','city','Zürich','website','http://insecure.example'));
    raise exception 'http website accepted';
  exception when invalid_parameter_value then null; end;
  -- The owner may not edit another gym, nor change the status.
  begin perform public.update_gym_profile('a9777777-7777-4777-8777-777777777777', '{}'); raise exception 'Foreign gym edited';
  exception when insufficient_privilege then null; end;
  begin perform public.admin_set_gym_status('a9666666-6666-4666-8666-666666666666','suspended','Test'); raise exception 'Owner changed status';
  exception when insufficient_privilege then null; end;
  -- Direct table updates stay closed for gym staff.
  update public.gyms set status='suspended' where id='a9666666-6666-4666-8666-666666666666';
  if (select status from public.gyms where id='a9666666-6666-4666-8666-666666666666') <> 'approved' then raise exception 'Owner changed status directly'; end if;
end $$;

-- A manager sees the studio but may not edit its profile.
set local request.jwt.claim.sub='a9333333-3333-4333-8333-333333333333';
do $$ begin
  begin perform public.update_gym_profile('a9666666-6666-4666-8666-666666666666', jsonb_build_object('address','X Strasse 1','postal_code','8004','city','Zürich')); raise exception 'Manager edited profile';
  exception when insufficient_privilege then null; end;
end $$;

-- Admin: status changes with rules, owner assignment.
set local request.jwt.claim.sub='a9111111-1111-4111-8111-111111111111';
do $$ begin
  begin perform public.admin_set_gym_status('a9666666-6666-4666-8666-666666666666','suspended',''); raise exception 'Suspension without reason';
  exception when invalid_parameter_value then null; end;
  perform public.admin_set_gym_status('a9666666-6666-4666-8666-666666666666','suspended','Vertrag ruht');
  if (select status from public.gyms where id='a9666666-6666-4666-8666-666666666666') <> 'suspended' then raise exception 'Not suspended'; end if;
  perform public.admin_set_gym_status('a9666666-6666-4666-8666-666666666666','approved');
  -- Admin-created gym without location cannot be approved; with owner and location it can.
  begin perform public.admin_set_gym_status('a9777777-7777-4777-8777-777777777777','approved'); raise exception 'Approved without location';
  exception when raise_exception then if sqlerrm <> 'location_required' then raise; end if; end;
  begin perform public.admin_set_gym_status('a9777777-7777-4777-8777-777777777777','suspended','x y z'); raise exception 'Suspended an unapproved gym';
  exception when raise_exception then if sqlerrm <> 'status_change_not_allowed' then raise; end if; end;
  perform public.admin_assign_gym_owner('a9777777-7777-4777-8777-777777777777',' GM-NewOwner@example.test ');
  if (select role from public.profiles where id='a9555555-5555-4555-8555-555555555555') <> 'gym_owner' then raise exception 'Role not set'; end if;
  if (select owner_id from public.gyms where id='a9777777-7777-4777-8777-777777777777') <> 'a9555555-5555-4555-8555-555555555555' then raise exception 'Owner not set'; end if;
  begin perform public.admin_assign_gym_owner('a9777777-7777-4777-8777-777777777777','nobody@example.test'); raise exception 'Unknown account assigned';
  exception when no_data_found then null; end;
  if (select count(*) from public.audit_logs where entity_id in ('a9666666-6666-4666-8666-666666666666','a9777777-7777-4777-8777-777777777777') and action in ('gym.status_changed','gym.owner_assigned','gym.profile_updated')) < 4 then raise exception 'Audit entries missing'; end if;
end $$;

-- The new owner edits the admin-created gym; the update creates its main location; then the admin approves it.
set local request.jwt.claim.sub='a9555555-5555-4555-8555-555555555555';
do $$ begin perform public.update_gym_profile('a9777777-7777-4777-8777-777777777777', '{"address":"Weg 2","postal_code":"3000","city":"Bern","opening_hours":{}}'); end $$;
set local request.jwt.claim.sub='a9111111-1111-4111-8111-111111111111';
do $$ begin perform public.admin_set_gym_status('a9777777-7777-4777-8777-777777777777','approved'); end $$;

-- Members cannot call any of it.
set local request.jwt.claim.sub='a9444444-4444-4444-8444-444444444444';
do $$ begin
  begin perform public.admin_assign_gym_owner('a9777777-7777-4777-8777-777777777777','gm-member@example.test'); raise exception 'Member assigned owner';
  exception when insufficient_privilege then null; end;
  begin perform public.update_gym_profile('a9666666-6666-4666-8666-666666666666', '{}'); raise exception 'Member edited gym';
  exception when insufficient_privilege then null; end;
  raise notice 'gym_management_rollback: ok';
end $$;
rollback;
