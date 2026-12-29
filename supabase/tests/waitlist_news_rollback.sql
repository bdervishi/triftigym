-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0043: test before release, one message in 30 days, daily share, stopping, and who may do it.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('b4311111-1111-4111-8111-111111111111','wn-admin@example.test',now(),'{}'),
 ('b4322222-2222-4222-8222-222222222222','wn-member@example.test',now(),'{}');
update public.profiles set role = 'platform_admin' where id = 'b4311111-1111-4111-8111-111111111111';
create function pg_temp.refused(p_id uuid, p_subject text, p_body text) returns text language plpgsql as $$
begin perform public.admin_release_waitlist_news(p_id, p_subject, p_body); return 'released'; exception when others then return sqlerrm; end $$;

do $$
declare a uuid; b text := 'Ein Studio in Zürich ist dabei.'; v jsonb; n integer;
begin
  delete from public.waitlist_entries; delete from public.waitlist_news;
  perform set_config('request.jwt.claim.sub', 'b4322222-2222-4222-8222-222222222222', true);
  begin perform public.admin_save_waitlist_news('Es geht los', b); raise exception 'Member wrote'; exception when insufficient_privilege then null; end;
  begin perform public.admin_waitlist_news(); raise exception 'Member read'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'b4311111-1111-4111-8111-111111111111', true);

  a := public.admin_save_waitlist_news(' Es geht los ', b);
  if pg_temp.refused(a, 'Es geht los', b) <> 'news_not_tested' then raise exception 'Released untested'; end if;
  perform public.admin_mark_waitlist_news_tested(a, 'Es geht los', b);
  if pg_temp.refused(a, 'Es geht los!', b) <> 'news_not_tested' then raise exception 'Released another text'; end if;
  if pg_temp.refused(a, 'Es geht los', b) <> 'news_no_recipients' then raise exception 'Released to nobody'; end if;
  -- Saving the same text keeps the test, a new one needs another.
  if public.admin_save_waitlist_news('Es geht los', b) <> a or (public.admin_waitlist_news() #>> '{draft,testedAt}') is null then raise exception 'Test lost'; end if;
  perform public.admin_save_waitlist_news('Es geht bald los', b);
  if (public.admin_waitlist_news() #>> '{draft,testedAt}') is not null then raise exception 'Changed text counts as tested'; end if;
  perform public.admin_mark_waitlist_news_tested(a, 'Es geht los', b);
  if (public.admin_waitlist_news() #>> '{draft,testedAt}') is not null then raise exception 'Test of an older text counts'; end if;
  perform public.admin_mark_waitlist_news_tested(a, 'Es geht bald los', b);

  insert into public.waitlist_entries (email, postal_code, consent_version, confirmed_at) select 'n' || i || '@example.test', '8004', 'v1', now() from generate_series(1, 120) i;
  insert into public.waitlist_entries (email, postal_code, consent_version) values ('open@example.test', '8004', 'v1');
  if public.admin_release_waitlist_news(a, 'Es geht bald los', b) <> 120 then raise exception 'Wrong recipients'; end if;
  if exists (select 1 from public.waitlist_mails m join public.waitlist_entries e on e.id = m.entry_id where e.confirmed_at is null) then raise exception 'Unconfirmed address included'; end if;

  -- A confirmation goes before the message; messages stop at 100 a day, confirmations do not.
  insert into public.waitlist_mails (entry_id, kind) select id, 'confirm' from public.waitlist_entries where email = 'open@example.test';
  v := public.claim_waitlist_mails(1);
  if v #>> '{0,kind}' <> 'confirm' then raise exception 'Confirmation has to wait: %', v; end if;
  v := public.claim_waitlist_mails(50);
  if jsonb_array_length(v) <> 50 or v #>> '{0,kind}' <> 'news' or v #>> '{0,subject}' <> 'Es geht bald los' or v #>> '{0,body}' <> b then raise exception 'News claim wrong'; end if;
  update public.waitlist_mails set sent_at = now() where claimed_at is not null;
  if jsonb_array_length(public.claim_waitlist_mails(50)) <> 50 or public.claim_waitlist_mails(50) <> '[]' then raise exception 'Daily share wrong'; end if;
  insert into public.waitlist_mails (entry_id, kind) select id, 'confirm' from public.waitlist_entries where email = 'open@example.test';
  if jsonb_array_length(public.claim_waitlist_mails(50)) <> 1 then raise exception 'News blocks confirmations'; end if;

  -- Leaving takes the open message along.
  delete from public.waitlist_entries where id = (select entry_id from public.waitlist_mails where kind = 'news' and claimed_at is null limit 1);
  v := public.admin_waitlist_news();
  if (v #>> '{sent,0,open}')::integer <> 69 or (v #>> '{sent,0,recipients}')::integer <> 120 or v ->> 'nextAllowed' is null or v -> 'draft' <> 'null'::jsonb then raise exception 'Overview wrong: %', v - 'sent'; end if;

  -- Stopping holds back what nobody has claimed.
  if public.admin_stop_waitlist_news(a) <> 19 or public.admin_stop_waitlist_news(a) <> 0 then raise exception 'Stop wrong'; end if;
  a := public.admin_save_waitlist_news('Noch eine', b); perform public.admin_mark_waitlist_news_tested(a, 'Noch eine', b);
  if pg_temp.refused(a, 'Noch eine', b) <> 'news_too_soon' then raise exception 'Two messages in a month'; end if;
  update public.waitlist_news set released_at = now() - interval '31 days' where released_at is not null;
  if pg_temp.refused(a, 'Noch eine', b) <> 'released' then raise exception 'Blocked after a month'; end if;
  -- A message that was stopped before anyone got it does not use up the month.
  n := (select recipients from public.waitlist_news where id = a);
  if public.admin_stop_waitlist_news(a) <> n then raise exception 'Stop kept something'; end if;
  if (public.admin_waitlist_news() ->> 'nextAllowed') is not null then raise exception 'Stopped message counts'; end if;
  if (select count(*) from public.audit_logs where action like 'waitlist.news_%') <> 4 then raise exception 'Audit wrong'; end if;
end $$;
set local role authenticated;
do $$ begin
  begin perform 1 from public.waitlist_news; raise exception 'Table open'; exception when insufficient_privilege then null; end;
  begin perform public.claim_waitlist_mails(1); raise exception 'Claim open'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin raise notice 'waitlist_news_rollback: ok'; end $$;
rollback;
