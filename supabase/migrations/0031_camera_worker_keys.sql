-- One key per studio for the camera worker, instead of one shared LIVE_FLOOR_INGEST_TOKEN for all studios.
-- A key only reports for cameras of its own studio. Only its SHA-256 is stored; the key itself is shown once.
-- Moving over without an outage: the shared token keeps working for a studio until that studio's own key has been
-- used for the first time. From then on the shared token is refused there. Once every studio has its own key,
-- remove LIVE_FLOOR_INGEST_TOKEN from the server.
-- Safe to run more than once.

create table if not exists public.camera_worker_keys (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  key_hash bytea not null unique,
  hint text not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists camera_worker_keys_gym_idx on public.camera_worker_keys(gym_id);
alter table public.camera_worker_keys enable row level security;
revoke all on public.camera_worker_keys from anon, authenticated;

-- Creates a key for a studio (its owner or an admin). At most five are active, enough to swap one per computer.
create or replace function public.create_camera_worker_key(p_gym_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_key text;
  v_row public.camera_worker_keys;
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from public.gyms where id = p_gym_id for update;
  if not found then raise exception 'gym_not_found' using errcode = 'P0002'; end if;
  if (select count(*) from public.camera_worker_keys where gym_id = p_gym_id and revoked_at is null) >= 5 then
    raise exception 'too_many_keys' using errcode = 'P0001';
  end if;
  v_key := 'gymcam_' || encode(gen_random_bytes(24), 'hex');
  insert into public.camera_worker_keys (gym_id, key_hash, hint, created_by)
  values (p_gym_id, digest(v_key, 'sha256'), right(v_key, 4), auth.uid()) returning * into v_row;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  values (auth.uid(), 'camera_key.created', 'gym', p_gym_id, jsonb_build_object('key_id', v_row.id, 'hint', v_row.hint));
  return jsonb_build_object('id', v_row.id, 'key', v_key, 'hint', v_row.hint, 'created_at', v_row.created_at);
end;
$$;

create or replace function public.list_camera_worker_keys(p_gym_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.can_edit_gym_profile(p_gym_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'hint', hint, 'created_at', created_at, 'last_used_at', last_used_at) order by created_at)
    from public.camera_worker_keys where gym_id = p_gym_id and revoked_at is null), '[]'::jsonb);
end;
$$;

create or replace function public.revoke_camera_worker_key(p_key_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_gym uuid;
begin
  select gym_id into v_gym from public.camera_worker_keys where id = p_key_id;
  if auth.uid() is null or v_gym is null or not public.can_edit_gym_profile(v_gym) then raise exception 'not_allowed' using errcode = '42501'; end if;
  update public.camera_worker_keys set revoked_at = now() where id = p_key_id and revoked_at is null;
  if found then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
    values (auth.uid(), 'camera_key.revoked', 'gym', v_gym, jsonb_build_object('key_id', p_key_id));
  end if;
end;
$$;

-- May this key report for this camera? p_key null = the server has already checked the shared token.
-- Answers ok, invalid (unknown or revoked key, or shared token no longer accepted) or wrong_gym.
create or replace function public.check_camera_worker(p_camera_id uuid, p_key text default null)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_gym uuid;
  v_row public.camera_worker_keys;
begin
  select gym_id into v_gym from public.gym_cameras where id = p_camera_id;
  if p_key is null then
    -- Also counts revoked keys: revoking must not bring the shared token back.
    return case when v_gym is not null and exists (select 1 from public.camera_worker_keys where gym_id = v_gym and last_used_at is not null) then 'invalid' else 'ok' end;
  end if;
  select * into v_row from public.camera_worker_keys where key_hash = digest(p_key, 'sha256') and revoked_at is null;
  if not found then return 'invalid'; end if;
  if v_gym is distinct from v_row.gym_id then return 'wrong_gym'; end if;
  if v_row.last_used_at is null or v_row.last_used_at < now() - interval '5 minutes' then
    update public.camera_worker_keys set last_used_at = now() where id = v_row.id;
  end if;
  return 'ok';
end;
$$;

revoke all on function public.create_camera_worker_key(uuid) from public, anon;
revoke all on function public.list_camera_worker_keys(uuid) from public, anon;
revoke all on function public.revoke_camera_worker_key(uuid) from public, anon;
revoke all on function public.check_camera_worker(uuid, text) from public, anon, authenticated;
grant execute on function public.create_camera_worker_key(uuid) to authenticated;
grant execute on function public.list_camera_worker_keys(uuid) to authenticated;
grant execute on function public.revoke_camera_worker_key(uuid) to authenticated;
grant execute on function public.check_camera_worker(uuid, text) to service_role;
