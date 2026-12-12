-- Members need the camera heartbeat to tell live device states from stale ones.
-- Without it, /api/live-floor reports every device as offline for members.
-- Exposes only enabled cameras of approved gyms; the table holds no stream URLs or credentials.
-- Idempotent: safe if it was already applied manually in the SQL editor before `supabase db push`.
drop policy if exists gym_cameras_member_read on public.gym_cameras;
create policy gym_cameras_member_read on public.gym_cameras for select to authenticated using (
  enabled and exists (select 1 from public.gyms g where g.id = gym_cameras.gym_id and g.status = 'approved')
);
