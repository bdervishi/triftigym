-- E-mails about studio applications: a note to the Gymora team and a confirmation to the studio when an application
-- arrives, and a mail to the studio when it is approved. A rejection sends nothing; that is told in person.
-- Works like member_mails (0030): a trigger notes what happened, the server sends it right away or, when that fails,
-- with the next run of /api/cron/member-mails. The rows hold no address and no text. Existing applications get no mail.
-- Safe to run more than once.

create table if not exists public.partner_mails (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.partner_applications(id) on delete cascade,
  kind text not null check (kind in ('team', 'received', 'approved')),
  created_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  unique (application_id, kind)
);
create index if not exists partner_mails_open_idx on public.partner_mails(created_at) where sent_at is null;
alter table public.partner_mails enable row level security;
revoke all on public.partner_mails from anon, authenticated;

create or replace function public.note_partner_mail()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.partner_mails (application_id, kind) values (new.id, 'team') on conflict do nothing;
    -- Only to a confirmed address: without an account anybody could have entered it.
    if new.applicant_id is not null then
      insert into public.partner_mails (application_id, kind) values (new.id, 'received') on conflict do nothing;
    end if;
  elsif new.status = 'accepted' and old.status <> 'accepted' and new.applicant_id is not null then
    insert into public.partner_mails (application_id, kind) values (new.id, 'approved') on conflict do nothing;
  end if;
  return null;
end;
$$;
drop trigger if exists partner_applications_note_mail on public.partner_applications;
create trigger partner_applications_note_mail after insert or update of status on public.partner_applications
  for each row execute function public.note_partner_mail();

-- Hands out open mails once: a claimed mail is only offered again after ten minutes, at most twelve times and
-- never when it is older than two days. Deleted accounts get nothing.
create or replace function public.claim_partner_mails(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  with picked as (
    select pm.id from public.partner_mails pm
      join public.partner_applications a on a.id = pm.application_id
      left join public.profiles p on p.id = a.applicant_id
    where pm.sent_at is null and pm.attempts < 12 and pm.created_at > now() - interval '2 days'
      and (pm.claimed_at is null or pm.claimed_at < now() - interval '10 minutes')
      and p.deleted_at is null and a.email like '%@%'
    order by pm.created_at limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update of pm skip locked
  ), claimed as (
    update public.partner_mails pm set claimed_at = now(), attempts = attempts + 1 from picked where pm.id = picked.id returning pm.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'email', a.email, 'contact', a.contact_name,
      'gym', a.gym_name, 'city', a.city, 'phone', a.phone) order by c.created_at, c.kind), '[]'::jsonb)
    into v_result
  from claimed c join public.partner_applications a on a.id = c.application_id;
  return v_result;
end;
$$;

create or replace function public.mark_partner_mail_sent(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.partner_mails set sent_at = now() where id = p_id and sent_at is null;
$$;

revoke all on function public.note_partner_mail() from public, anon, authenticated;
revoke all on function public.claim_partner_mails(integer) from public, anon, authenticated;
revoke all on function public.mark_partner_mail_sent(uuid) from public, anon, authenticated;
grant execute on function public.claim_partner_mails(integer) to service_role;
grant execute on function public.mark_partner_mail_sent(uuid) to service_role;
