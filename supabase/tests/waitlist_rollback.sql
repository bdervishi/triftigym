-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0042: joining, confirming and leaving the waiting list, its limits, and the sales switch.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('b4211111-1111-4111-8111-111111111111','wl-admin@example.test',now(),'{}'),
 ('b4222222-2222-4222-8222-222222222222','wl-member@example.test',now(),'{}');
update public.profiles set role = 'platform_admin' where id = 'b4211111-1111-4111-8111-111111111111';
create function pg_temp.join_as(p_email text, p_ip text default 'ip', p_wish text default null) returns text language sql as $$
  select public.join_waitlist(p_email, '8004', p_wish, 'Reddit', 'v1', p_ip) $$;

do $$
declare v jsonb; t uuid; n integer;
begin
  delete from public.waitlist_entries;
  if pg_temp.join_as(' Kim@Example.test ', 'ip', '  Gym   Nord ') <> 'ok' then raise exception 'Join failed'; end if;
  if not exists (select 1 from public.waitlist_entries where email = 'kim@example.test' and wish = 'Gym Nord' and source = 'reddit' and confirmed_at is null) then raise exception 'Entry wrong'; end if;
  -- A second try right away changes the entry but sends no second mail.
  perform pg_temp.join_as('kim@example.test', 'ip', 'Gym Süd');
  select count(*) into n from public.waitlist_mails; if n <> 1 then raise exception 'Mail bombing: %', n; end if;
  v := public.claim_waitlist_mails(10);
  if jsonb_array_length(v) <> 1 or v #>> '{0,kind}' <> 'confirm' or v #>> '{0,email}' <> 'kim@example.test' then raise exception 'Claim wrong: %', v; end if;
  if public.claim_waitlist_mails(10) <> '[]' then raise exception 'Claimed twice'; end if;
  perform public.mark_waitlist_mail_sent((v #>> '{0,id}')::uuid);
  -- Never more than three a day.
  for i in 1..5 loop update public.waitlist_mails set created_at = created_at - interval '3 minutes'; perform pg_temp.join_as('kim@example.test', 'ip'); end loop;
  select count(*) into n from public.waitlist_mails; if n <> 3 then raise exception 'Mail limit: %', n; end if;

  t := (v #>> '{0,token}')::uuid;
  if public.confirm_waitlist(t) <> 'confirmed' or public.confirm_waitlist(t) <> 'already' or public.confirm_waitlist(gen_random_uuid()) <> 'not_found' then raise exception 'Confirm wrong'; end if;
  -- Once confirmed, open confirmation mails are dropped and a stranger changes nothing.
  v := public.claim_waitlist_mails(10);
  if jsonb_array_length(v) <> 1 or v #>> '{0,kind}' <> 'welcome' then raise exception 'Welcome wrong: %', v; end if;
  if pg_temp.join_as('kim@example.test', 'other', 'Fremd') <> 'ok' then raise exception 'Known address revealed'; end if;
  if not exists (select 1 from public.waitlist_entries where email = 'kim@example.test' and wish = 'Gym Süd' and confirmed_at is not null) then raise exception 'Confirmed entry changed'; end if;
  if public.claim_waitlist_mails(10) <> '[]' then raise exception 'Mail to a confirmed address'; end if;
  if not public.leave_waitlist(t) or public.leave_waitlist(t) then raise exception 'Leave wrong'; end if;
  if exists (select 1 from public.waitlist_entries) or exists (select 1 from public.waitlist_mails) then raise exception 'Leave left something behind'; end if;

  -- Ten tries an hour per connection.
  for i in 1..10 loop if pg_temp.join_as('a' || i || '@example.test', 'flood') <> 'ok' then raise exception 'Limit too early: %', i; end if; end loop;
  if pg_temp.join_as('a11@example.test', 'flood') <> 'too_many' then raise exception 'No limit'; end if;
  if pg_temp.join_as('b1@example.test', 'calm') <> 'ok' then raise exception 'Limit hits others'; end if;
  -- 150 mails a day, then nothing until tomorrow.
  insert into public.waitlist_mails (entry_id, kind, claimed_at, sent_at) select (select id from public.waitlist_entries where email = 'b1@example.test'), 'confirm', now(), now() from generate_series(1, 149);
  if jsonb_array_length(public.claim_waitlist_mails(50)) <> 1 or public.claim_waitlist_mails(50) <> '[]' then raise exception 'Daily cap wrong'; end if;
  -- Unconfirmed entries go after 14 days, attempts after one.
  update public.waitlist_entries set created_at = now() - interval '15 days' where email like 'a%';
  update public.waitlist_attempts set created_at = now() - interval '25 hours';
  perform public.claim_waitlist_mails(1);
  if exists (select 1 from public.waitlist_entries where email like 'a%') or exists (select 1 from public.waitlist_attempts) then raise exception 'Not cleaned up'; end if;

  delete from public.calculator_uses;
  perform public.count_calculator_use('reddit'); perform public.count_calculator_use('reddit'); perform public.count_calculator_use('<script>');
  if (select string_agg(source || uses, ',' order by source) from public.calculator_uses) <> 'direkt1,reddit2' then raise exception 'Counter wrong'; end if;
  for i in 1..60 loop perform public.count_calculator_use('x' || i); end loop;
  select count(*) into n from public.calculator_uses; if n <> 51 then raise exception 'Counter grows: %', n; end if;
end $$;

do $$
begin
  if (select sales_open from public.launch_settings) then raise exception 'Sales open after the migration'; end if;
  perform set_config('request.jwt.claim.sub', 'b4222222-2222-4222-8222-222222222222', true);
  begin perform public.admin_set_sales_open(true); raise exception 'Member opened the sale'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'b4211111-1111-4111-8111-111111111111', true);
  perform public.admin_set_sales_open(true); perform public.admin_set_sales_open(true);
  if not (select sales_open from public.launch_settings) or (select count(*) from public.audit_logs where action = 'sales.opened' and actor_id = 'b4211111-1111-4111-8111-111111111111') <> 1 then raise exception 'Switch wrong'; end if;
end $$;

-- What the browser roles can reach.
set local role authenticated;
do $$
begin
  if (select count(email) from public.waitlist_entries) <> 1 then raise exception 'Admin cannot read the list'; end if;
  begin perform token from public.waitlist_entries; raise exception 'Token readable'; exception when insufficient_privilege then null; end;
  begin perform public.join_waitlist('x@example.test','8000',null,null,'v1','x'); raise exception 'Join open to browsers'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub', 'b4222222-2222-4222-8222-222222222222', true);
  if exists (select email from public.waitlist_entries) or exists (select 1 from public.calculator_uses) then raise exception 'Member reads the list'; end if;
  if not (select sales_open from public.launch_settings) then raise exception 'Switch not readable'; end if;
end $$;
set local role anon;
do $$
begin
  perform sales_open from public.launch_settings;
  begin perform email from public.waitlist_entries; raise exception 'List public'; exception when insufficient_privilege then null; end;
  begin perform public.confirm_waitlist(gen_random_uuid()); raise exception 'Confirm open to browsers'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin raise notice 'waitlist_rollback: ok'; end $$;
rollback;
