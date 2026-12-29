-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0045: counting page views, and deleting an entry as an admin only.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('b4511111-1111-4111-8111-111111111111','wc-admin@example.test',now(),'{}'),
 ('b4522222-2222-4222-8222-222222222222','wc-member@example.test',now(),'{}');
update public.profiles set role = 'platform_admin' where id = 'b4511111-1111-4111-8111-111111111111';
do $$
declare v_id uuid; n integer;
begin
  delete from public.waitlist_visits; delete from public.waitlist_entries;
  perform public.count_waitlist_visit('Reddit'); perform public.count_waitlist_visit('reddit'); perform public.count_waitlist_visit('<x>');
  if (select visits from public.waitlist_visits where source = 'reddit') <> 2 or (select visits from public.waitlist_visits where source = 'direkt') <> 1 then raise exception 'Count wrong'; end if;
  for n in 1..60 loop perform public.count_waitlist_visit('q' || n); end loop;
  if (select count(*) from public.waitlist_visits) <> 51 or (select visits from public.waitlist_visits where source = 'andere') is null then raise exception 'Origins not limited'; end if;

  insert into public.waitlist_entries (email, postal_code, consent_version) values ('weg@example.test', '8004', 'v1') returning id into v_id;
  insert into public.waitlist_mails (entry_id, kind) values (v_id, 'confirm');
  perform set_config('request.jwt.claim.sub', 'b4522222-2222-4222-8222-222222222222', true);
  begin perform public.admin_delete_waitlist_entry(v_id); raise exception 'Member deleted'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'b4511111-1111-4111-8111-111111111111', true);
  if not public.admin_delete_waitlist_entry(v_id) or public.admin_delete_waitlist_entry(v_id) then raise exception 'Delete wrong'; end if;
  if exists (select 1 from public.waitlist_entries) or exists (select 1 from public.waitlist_mails where entry_id = v_id) then raise exception 'Something left'; end if;
  if (select count(*) from public.audit_logs where action = 'waitlist.entry_deleted' and metadata = '{}'::jsonb and entity_id is null) <> 1 then raise exception 'Log wrong'; end if;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'b4522222-2222-4222-8222-222222222222', true);
do $$ begin
  if exists (select 1 from public.waitlist_visits) then raise exception 'Member reads views'; end if;
  begin perform public.count_waitlist_visit('x'); raise exception 'Browser counts directly'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
  begin perform public.admin_delete_waitlist_entry(gen_random_uuid()); raise exception 'Anon may delete'; exception when insufficient_privilege then null; end;
end $$;
rollback;
