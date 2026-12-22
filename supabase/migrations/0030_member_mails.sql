-- E-mails to members about their subscription: welcome, failed payment, cancellation, end.
-- A trigger notes what happened in member_mails (whichever Stripe event brought the change); the server picks the
-- notes up right after the webhook, or later through /api/cron/member-mails, and sends them through Resend.
-- The rows hold no address and no text; both are read or written when sending. Deleted accounts get nothing.
-- Safe to run more than once.

create table if not exists public.member_mails (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  membership_id uuid not null references public.memberships(id) on delete cascade,
  kind text not null check (kind in ('welcome', 'payment_failed', 'cancelled', 'ended')),
  dedupe_key text not null unique,
  ends_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  claimed_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz
);
create index if not exists member_mails_open_idx on public.member_mails(created_at) where sent_at is null;
alter table public.member_mails enable row level security;
revoke all on public.member_mails from anon, authenticated;

create or replace function public.note_member_mail()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_kind text;
  v_ends timestamptz;
  v_key text;
begin
  if new.stripe_subscription_id is null then return null; end if; -- e.g. a review account
  if new.status in ('active', 'trialing') and (tg_op = 'INSERT' or old.status = 'expired') then
    v_kind := 'welcome'; v_key := 'welcome:' || new.stripe_subscription_id;
  elsif tg_op = 'UPDATE' and new.status = 'past_due' and old.status in ('active', 'trialing') then
    v_kind := 'payment_failed';
  elsif tg_op = 'UPDATE' and new.status = 'cancelled' and old.status not in ('cancelled', 'expired') and old.cancel_at is null then
    v_kind := 'ended'; v_ends := new.cancelled_at;
  elsif tg_op = 'UPDATE' and new.cancel_at is not null and old.cancel_at is null and new.status in ('active', 'trialing', 'past_due', 'paused') then
    v_kind := 'cancelled'; v_ends := new.cancel_at;
  else
    return null;
  end if;
  insert into public.member_mails (user_id, membership_id, kind, dedupe_key, ends_at)
  values (new.user_id, new.id, v_kind, coalesce(v_key, v_kind || ':' || new.stripe_subscription_id || ':' || extract(epoch from now())), v_ends)
  on conflict (dedupe_key) do nothing;
  return null;
end;
$$;
drop trigger if exists memberships_note_mail on public.memberships;
create trigger memberships_note_mail after insert or update on public.memberships for each row execute function public.note_member_mail();

-- Hands out open mails once: a claimed mail is only offered again after ten minutes, at most five times and
-- never when it is older than two days (a late "payment failed" would only confuse).
create or replace function public.claim_member_mails(p_limit integer default 10)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_result jsonb;
begin
  with picked as (
    select mm.id from public.member_mails mm join public.profiles p on p.id = mm.user_id
    where mm.sent_at is null and mm.attempts < 5 and mm.created_at > now() - interval '2 days'
      and (mm.claimed_at is null or mm.claimed_at < now() - interval '10 minutes')
      and p.deleted_at is null and p.email like '%@%'
    order by mm.created_at limit greatest(1, least(coalesce(p_limit, 10), 50))
    for update of mm skip locked
  ), claimed as (
    update public.member_mails mm set claimed_at = now(), attempts = attempts + 1 from picked where mm.id = picked.id returning mm.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind, 'email', p.email, 'name', p.full_name, 'ends_at', c.ends_at,
      'plan', pl.name, 'price', pl.price, 'currency', pl.currency, 'reward', pl.reward_per_visit, 'minutes', pl.minimum_session_minutes,
      'renews_at', m.current_period_end) order by c.created_at), '[]'::jsonb)
    into v_result
  from claimed c join public.profiles p on p.id = c.user_id join public.memberships m on m.id = c.membership_id join public.membership_plans pl on pl.id = m.plan_id;
  return v_result;
end;
$$;

create or replace function public.mark_member_mail_sent(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.member_mails set sent_at = now() where id = p_id and sent_at is null;
$$;

revoke all on function public.note_member_mail() from public, anon, authenticated;
revoke all on function public.claim_member_mails(integer) from public, anon, authenticated;
revoke all on function public.mark_member_mail_sent(uuid) from public, anon, authenticated;
grant execute on function public.claim_member_mails(integer) to service_role;
grant execute on function public.mark_member_mail_sent(uuid) to service_role;
