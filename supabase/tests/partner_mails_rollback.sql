-- Run only against a disposable test database. All fixtures roll back.
-- Covers migration 0040: which step of a studio application leads to which e-mail, once each.
begin;
-- Stops everywhere except in the throw-away database of scripts/test-sql.sh.
do $guard$ begin if to_regnamespace('gymora_sqltest') is null then raise exception 'Testdatei: nicht in Supabase ausführen. Es wurde nichts geändert. Gesucht ist die Datei mit "mit_kontrolle" im Namen.'; end if; end $guard$;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('b4011111-1111-4111-8111-111111111111','pm-studio@example.test',now(),'{"full_name":"Studio Person"}'),
 ('b4022222-2222-4222-8222-222222222222','pm-admin@example.test',now(),'{}'),
 ('b4033333-3333-4333-8333-333333333333','pm-other@example.test',now(),'{}');
update public.profiles set role = 'platform_admin' where id = 'b4022222-2222-4222-8222-222222222222';

create function pg_temp.kinds(p_id uuid) returns text language sql as $$
  select coalesce(string_agg(kind, ',' order by kind), '') from public.partner_mails where application_id = p_id $$;
create function pg_temp.apply_as(p_user text, p_gym text) returns uuid language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user, true);
  return public.submit_partner_application(jsonb_build_object('gymName',p_gym,'companyName','PM GmbH','contactName','Studio Person','phone','+41445556677',
    'address','Teststrasse 1','city','Zürich','postalCode','8000','gymType','gym','consent',true));
end $$;

do $$
declare a uuid; b uuid; c uuid; v jsonb;
begin
  delete from public.partner_mails;
  a := pg_temp.apply_as('b4011111-1111-4111-8111-111111111111', 'PM Gym');
  perform pg_temp.apply_as('b4011111-1111-4111-8111-111111111111', 'PM Gym');
  if pg_temp.kinds(a) <> 'received,team' then raise exception 'Application mails wrong: %', pg_temp.kinds(a); end if;

  v := public.claim_partner_mails(10);
  if jsonb_array_length(v) <> 2 or v #>> '{0,email}' <> 'pm-studio@example.test' or v #>> '{0,gym}' <> 'PM Gym' or v #>> '{0,phone}' is null then raise exception 'Claim wrong: %', v; end if;
  if public.claim_partner_mails(10) <> '[]' then raise exception 'Claimed twice'; end if;
  perform public.mark_partner_mail_sent((v #>> '{0,id}')::uuid);
  update public.partner_mails set claimed_at = now() - interval '11 minutes';
  if jsonb_array_length(public.claim_partner_mails(10)) <> 1 then raise exception 'Retry wrong'; end if;
  update public.partner_mails set claimed_at = null, created_at = now() - interval '3 days';
  if public.claim_partner_mails(10) <> '[]' then raise exception 'Stale mail offered'; end if;

  -- Approved: one mail, also when the approval is repeated.
  perform set_config('request.jwt.claim.sub', 'b4022222-2222-4222-8222-222222222222', true);
  update public.partner_applications set status = 'reviewing' where id = a;
  if pg_temp.kinds(a) <> 'received,team' then raise exception 'Mail for the review: %', pg_temp.kinds(a); end if;
  perform public.approve_partner_application(a);
  perform public.approve_partner_application(a);
  v := public.claim_partner_mails(10);
  if jsonb_array_length(v) <> 1 or v #>> '{0,kind}' <> 'approved' then raise exception 'Approval mail wrong: %', v; end if;

  -- Rejected: nothing for the studio.
  b := pg_temp.apply_as('b4033333-3333-4333-8333-333333333333', 'PM Other');
  update public.partner_applications set status = 'rejected' where id = b;
  if pg_temp.kinds(b) <> 'received,team' then raise exception 'Mail for the rejection: %', pg_temp.kinds(b); end if;
  -- A deleted account gets nothing.
  update public.profiles set deleted_at = now() where id = 'b4033333-3333-4333-8333-333333333333';
  if public.claim_partner_mails(10) <> '[]' then raise exception 'Mail to a deleted account'; end if;

  -- Without an account the address is unconfirmed: only the team is told.
  insert into public.partner_applications(gym_name,contact_name,email,phone,city,gym_type,consent_version) values ('PM Form','Form Person','pm-form@example.test','+41440000000','Bern','gym','test') returning id into c;
  if pg_temp.kinds(c) <> 'team' then raise exception 'Mail to an unconfirmed address: %', pg_temp.kinds(c); end if;

  if has_function_privilege('authenticated','public.claim_partner_mails(integer)','execute') or has_table_privilege('authenticated','public.partner_mails','select') then raise exception 'Mails open to members'; end if;
  raise notice 'partner_mails_rollback: ok';
end $$;
rollback;
