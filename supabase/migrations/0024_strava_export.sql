-- Gymora training export, phase 5: optional export of completed trainings to the member's own Strava account.
-- The member connects Strava (OAuth, scope activity:write) with an explicit consent; the Gymora server then
-- creates one manual activity per completed training. Gymora reads nothing from Strava beyond what OAuth returns
-- (athlete id, tokens, granted scope). Tokens are stored encrypted by the server (lib/strava/crypto.ts) and are
-- never readable by members or studios; only the server with the service role key touches these tables.
-- Disconnecting, revoking access in Strava or deleting the account removes all Strava data at once.
-- Idempotent: safe to run again.

create table if not exists public.strava_connections (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  athlete_id bigint not null unique,
  scope text not null check (length(scope) <= 200),
  token_ciphertext text not null check (length(token_ciphertext) <= 4000),
  expires_at timestamptz not null,
  consent_version text not null check (length(consent_version) between 1 and 20),
  only_me boolean not null default false,
  connected_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text check (last_error is null or length(last_error) <= 200)
);

-- Which trainings went to Strava. Gymora's own data only: no Strava activity ids are kept.
-- pending = claimed by a running export; a claim that never finished is not retried, to avoid a double post.
create table if not exists public.strava_exports (
  user_id uuid not null references public.profiles(id) on delete cascade,
  checkin_id uuid not null references public.checkins(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'done')),
  claimed_at timestamptz not null default now(),
  exported_at timestamptz,
  primary key (user_id, checkin_id)
);

alter table public.strava_connections enable row level security;
alter table public.strava_exports enable row level security;
-- No policies: members and studios read their status only through strava_connection_status().
revoke all on public.strava_connections from anon, authenticated;
revoke all on public.strava_exports from anon, authenticated;

-- Camera coach sets of one member's completed trainings, cut to each training's time span (see 0023).
-- Internal: no consent check. Called by the functions below only.
create or replace function public.training_sets_of(p_user uuid, p_checkin_ids uuid[])
returns table (checkin_id uuid, exercise text, reps integer, started_at timestamptz, ended_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select k.id,
         s.exercise,
         s.reps,
         greatest(s.started_at, k.checked_in_at),
         least(e.set_end, k.checked_out_at)
    from checkins k
    join pose_sessions s
      on s.user_id = k.user_id
     and s.gym_id = k.gym_id
     and s.status in ('ended', 'expired')
     and s.reps > 0
    cross join lateral (
      select case when s.status = 'expired' then coalesce(s.last_update_at, s.ended_at) else s.ended_at end as set_end
    ) e
   where k.id = any(coalesce(p_checkin_ids, '{}'::uuid[]))
     and k.user_id = p_user
     and k.status = 'checked_out'::checkin_status
     and k.checked_out_at is not null
     and s.started_at < k.checked_out_at
     and e.set_end > k.checked_in_at
     and least(e.set_end, k.checked_out_at) > greatest(s.started_at, k.checked_in_at)
   order by k.id, 4, s.id;
$$;
revoke all on function public.training_sets_of(uuid, uuid[]) from public, anon, authenticated;

-- 0023's member function, now on the shared query. Same result, same checks.
create or replace function public.health_export_training_sets(p_checkin_ids uuid[])
returns table (checkin_id uuid, exercise text, reps integer, started_at timestamptz, ended_at timestamptz)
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
  if coalesce(cardinality(p_checkin_ids), 0) > 200 then raise exception 'too_many_trainings' using errcode = '22023'; end if;
  return query select * from training_sets_of(v_uid, p_checkin_ids);
end;
$$;

-- The member's own connection status, without tokens.
create or replace function public.strava_connection_status()
returns table (
  connected boolean,
  athlete_id bigint,
  only_me boolean,
  consent_version text,
  connected_at timestamptz,
  last_sync_at timestamptz,
  last_error text,
  exported integer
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
  return query
    select true, c.athlete_id, c.only_me, c.consent_version, c.connected_at, c.last_sync_at, c.last_error,
           (select count(*)::int from strava_exports x where x.user_id = v_uid and x.status = 'done')
      from strava_connections c
     where c.user_id = v_uid;
end;
$$;

-- Completed trainings of a connected member that have not gone to Strava yet, oldest first, with their sets.
-- Only trainings that ended after the connection: connecting does not flood the member's Strava feed with old ones.
create or replace function public.strava_pending_trainings(p_user uuid, p_limit integer default 20)
returns table (
  id uuid,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  gym_name text,
  gym_city text,
  sets jsonb
)
language sql
stable
security definer
set search_path = public
as $$
  with pending as (
    select k.id, k.checked_in_at, k.checked_out_at, g.name as gym_name, coalesce(l.city, g.city) as gym_city
      from strava_connections c
      join checkins k on k.user_id = c.user_id
      join gyms g on g.id = k.gym_id
      left join gym_locations l on l.id = k.location_id
     where c.user_id = p_user
       and k.status = 'checked_out'::checkin_status
       and k.checked_out_at is not null
       and k.checked_out_at >= c.connected_at
       and k.checked_out_at > k.checked_in_at
       and not exists (select 1 from strava_exports x where x.user_id = p_user and x.checkin_id = k.id)
     order by k.checked_out_at, k.id
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
  )
  select p.id, p.checked_in_at, p.checked_out_at, p.gym_name, p.gym_city,
         coalesce((
           select jsonb_agg(jsonb_build_object('exercise', s.exercise, 'reps', s.reps, 'started_at', s.started_at, 'ended_at', s.ended_at)
                            order by s.started_at)
             from training_sets_of(p_user, array[p.id]) s
         ), '[]'::jsonb)
    from pending p
   order by p.checked_out_at, p.id;
$$;

-- Claims a training for export. False if it is already claimed or exported (another run got it first).
create or replace function public.strava_claim_export(p_user uuid, p_checkin_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into strava_exports(user_id, checkin_id) values (p_user, p_checkin_id) on conflict do nothing;
  return found;
end;
$$;

-- Ends a claim: done after a successful post, released (deleted) when the post failed so the next run retries.
create or replace function public.strava_finish_export(p_user uuid, p_checkin_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_done then
    update strava_exports set status = 'done', exported_at = now()
     where user_id = p_user and checkin_id = p_checkin_id;
  else
    delete from strava_exports where user_id = p_user and checkin_id = p_checkin_id and status = 'pending';
  end if;
end;
$$;

-- Removes everything Gymora keeps about a member's Strava connection (disconnect, revoked access, account deletion).
create or replace function public.strava_forget(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_had boolean;
begin
  delete from strava_connections where user_id = p_user;
  v_had := found;
  delete from strava_exports where user_id = p_user;
  return v_had;
end;
$$;

revoke all on function public.strava_connection_status() from public, anon;
revoke all on function public.strava_pending_trainings(uuid, integer) from public, anon, authenticated;
revoke all on function public.strava_claim_export(uuid, uuid) from public, anon, authenticated;
revoke all on function public.strava_finish_export(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.strava_forget(uuid) from public, anon, authenticated;
grant execute on function public.strava_connection_status() to authenticated;
grant execute on function public.training_sets_of(uuid, uuid[]) to service_role;
grant execute on function public.strava_pending_trainings(uuid, integer) to service_role;
grant execute on function public.strava_claim_export(uuid, uuid) to service_role;
grant execute on function public.strava_finish_export(uuid, uuid, boolean) to service_role;
grant execute on function public.strava_forget(uuid) to service_role;
grant select, insert, update, delete on public.strava_connections to service_role;
grant select, insert, update, delete on public.strava_exports to service_role;
