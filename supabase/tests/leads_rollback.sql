-- Run only against a disposable test database. All fixtures roll back.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,raw_user_meta_data) values
 ('11111111-1111-4111-8111-111111111111','lead-admin@example.test','{}'),
 ('22222222-2222-4222-8222-222222222222','lead-member@example.test','{}');
update public.profiles set role='platform_admin' where id='11111111-1111-4111-8111-111111111111';
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
insert into public.acquisition_leads(id,name,city,source) values('33333333-3333-4333-8333-333333333333','Test Fitness','Zürich','google_maps');
do $$ begin
  if (select count(*) from public.acquisition_leads) <> 1 then raise exception 'Admin must see lead'; end if;
  if (select count(*) from public.audit_logs where action='lead.created') <> 1 then raise exception 'Missing audit entry'; end if;
  begin
    insert into public.acquisition_leads(name,city,source) values(' test fitness ','ZÜRICH','instagram');
    raise exception 'Duplicate was allowed';
  exception when unique_violation then null; end;
end $$;
update public.acquisition_leads set status='contacted',last_contacted_at=now(),next_follow_up=current_date+7 where id='33333333-3333-4333-8333-333333333333';
do $$ begin
  if not exists(select 1 from public.acquisition_leads where status='contacted' and last_contacted_at is not null and next_follow_up=current_date+7) then raise exception 'Contact not persisted'; end if;
  begin
    update public.acquisition_leads set created_by='22222222-2222-4222-8222-222222222222';
    raise exception 'Creator change was allowed';
  exception when insufficient_privilege then null; end;
end $$;
update public.acquisition_leads set status='do_not_contact';
do $$ begin
  begin
    update public.acquisition_leads set status='contacted',last_contacted_at=now()+interval '1 day';
    raise exception 'Blocked contact was allowed';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$ declare changes integer; begin
  if (select count(*) from public.acquisition_leads) <> 0 then raise exception 'Member can read leads'; end if;
  update public.acquisition_leads set status='won'; get diagnostics changes=row_count;
  if changes <> 0 then raise exception 'Member can update leads'; end if;
  begin
    insert into public.acquisition_leads(name,city,source) values('Member prospect','Bern','website');
    raise exception 'Member can insert leads';
  exception when insufficient_privilege then null; end;
end $$;
set local role anon;
do $$ begin
  begin
    perform 1 from public.acquisition_leads;
    raise exception 'Anonymous lead access allowed';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
