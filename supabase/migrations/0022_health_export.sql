-- Gymora training export to Apple Health and Health Connect, phase 1: consent and the data source.
-- Export runs in one direction only: the coming Gymora app for iPhone and Android writes the member's own
-- completed trainings into Apple Health or Health Connect on the device. Gymora reads nothing back.
-- This migration stores the member's consent and lists completed trainings for the app, only with consent.
-- Idempotent: safe to run again.

create table if not exists public.health_export_consents (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  granted_at timestamptz not null default now()
);

alter table public.health_export_consents enable row level security;
drop policy if exists health_export_consents_own on public.health_export_consents;
create policy health_export_consents_own on public.health_export_consents for select to authenticated using (user_id = auth.uid());
-- Writes only through the functions below.
revoke insert, update, delete, truncate on public.health_export_consents from anon, authenticated;

create or replace function public.grant_health_export_consent(p_version text)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_version is null or length(p_version) not between 1 and 20 then raise exception 'invalid_version' using errcode = '22023'; end if;
  insert into health_export_consents(user_id, version, granted_at) values (auth.uid(), p_version, now())
    on conflict (user_id) do update set version = excluded.version, granted_at = excluded.granted_at
    returning granted_at into v_at;
  return v_at;
end;
$$;

-- Revoking stops the export at once. Trainings already written stay in Apple Health or Health Connect
-- until the member deletes them there: Gymora cannot reach into the device.
create or replace function public.revoke_health_export_consent()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from health_export_consents where user_id = auth.uid();
end;
$$;

-- Completed trainings of the calling member, oldest first, from p_since (inclusive) on.
-- Only check-ins with status checked_out: open, cancelled and invalid ones are never exported.
-- p_since is inclusive so that two trainings ending at the same moment are not lost between pages;
-- the app skips ids it has already written.
create or replace function public.health_export_trainings(p_since timestamptz default null, p_limit integer default 100)
returns table (
  id uuid,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  duration_minutes integer,
  gym_name text,
  gym_city text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if not exists (select 1 from health_export_consents c where c.user_id = v_uid) then
    raise exception 'consent_required' using errcode = '42501';
  end if;
  return query
    select k.id, k.checked_in_at, k.checked_out_at, k.duration_minutes, g.name, coalesce(l.city, g.city)
      from checkins k
      join gyms g on g.id = k.gym_id
      left join gym_locations l on l.id = k.location_id
     where k.user_id = v_uid
       and k.status = 'checked_out'::checkin_status
       and k.checked_out_at is not null
       and (p_since is null or k.checked_out_at >= p_since)
     order by k.checked_out_at, k.id
     limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$$;

revoke all on function public.grant_health_export_consent(text) from public, anon;
revoke all on function public.revoke_health_export_consent() from public, anon;
revoke all on function public.health_export_trainings(timestamptz, integer) from public, anon;
grant execute on function public.grant_health_export_consent(text) to authenticated;
grant execute on function public.revoke_health_export_consent() to authenticated;
grant execute on function public.health_export_trainings(timestamptz, integer) to authenticated;
