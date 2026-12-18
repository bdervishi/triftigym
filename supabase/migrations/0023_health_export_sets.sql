-- Gymora training export, phase 4: sets from the camera coach become segments of the exported training.
-- A set counts if the member ran it in the same gym during the training (check-in to check-out) and the camera
-- counted at least one repetition. Only exercise, repetitions and time span leave the database: no form hints.
-- The export still needs the member's export consent (0022); the sets themselves exist only with the
-- camera coach consent (0019), and revoking that one deletes them.
-- Idempotent: safe to run again.

-- A check-out ends a set that is still running, so the training's sets are final once it can be exported.
create or replace function public.end_pose_sessions_on_checkout()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update pose_sessions
     set status = 'ended', ended_at = coalesce(new.checked_out_at, now())
   where user_id = new.user_id and status = 'active';
  return new;
end;
$$;
revoke all on function public.end_pose_sessions_on_checkout() from public, anon, authenticated;

drop trigger if exists checkins_end_pose_sessions on public.checkins;
create trigger checkins_end_pose_sessions
  after update of status on public.checkins
  for each row
  when (new.status = 'checked_out'::checkin_status and old.status is distinct from new.status)
  execute function public.end_pose_sessions_on_checkout();

-- Sets of the calling member's completed trainings, for at most 200 trainings at a time.
-- Each set is cut to the training's time span, so Apple Health and Health Connect accept it as a segment.
-- A set that ran out (expired) ends at its last counted movement, not when it was closed.
create or replace function public.health_export_training_sets(p_checkin_ids uuid[])
returns table (
  checkin_id uuid,
  exercise text,
  reps integer,
  started_at timestamptz,
  ended_at timestamptz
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
  if coalesce(cardinality(p_checkin_ids), 0) > 200 then raise exception 'too_many_trainings' using errcode = '22023'; end if;
  return query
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
       and k.user_id = v_uid
       and k.status = 'checked_out'::checkin_status
       and k.checked_out_at is not null
       and s.started_at < k.checked_out_at
       and e.set_end > k.checked_in_at
       and least(e.set_end, k.checked_out_at) > greatest(s.started_at, k.checked_in_at)
     order by k.id, 4, s.id;
end;
$$;

revoke all on function public.health_export_training_sets(uuid[]) from public, anon;
grant execute on function public.health_export_training_sets(uuid[]) to authenticated;
