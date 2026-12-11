-- Private application inbox. Public clients must never read applicant contact data.
create table public.partner_applications (
  id uuid primary key default gen_random_uuid(),
  gym_name text not null check (char_length(gym_name) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 120),
  email text not null unique,
  phone text not null,
  city text not null,
  gym_type text not null check (gym_type in ('gym', 'studio', 'functional', 'other')),
  message text not null default '',
  status text not null default 'new' check (status in ('new', 'reviewing', 'accepted', 'rejected')),
  consent_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.partner_applications enable row level security;
create policy partner_applications_admin_read on public.partner_applications for select to authenticated using (public.is_platform_admin());
create policy partner_applications_admin_update on public.partner_applications for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create trigger partner_applications_updated before update on public.partner_applications for each row execute function public.set_updated_at();

-- SECURITY DEFINER functions default to PUBLIC EXECUTE in PostgreSQL.
-- Payment mutations are exclusively available to the signed webhook service.
revoke all on function public.sync_stripe_subscription(text,jsonb) from public, anon, authenticated;
revoke all on function public.mark_failed_invoice(text,jsonb) from public, anon, authenticated;
grant execute on function public.sync_stripe_subscription(text,jsonb) to service_role;
grant execute on function public.mark_failed_invoice(text,jsonb) to service_role;
revoke all on function public.process_checkin(text,uuid,numeric,numeric) from public, anon;
revoke all on function public.complete_checkin(uuid) from public, anon;
revoke all on function public.issue_gym_qr_token(uuid,text,timestamptz) from public, anon;

-- Staff cannot appoint themselves or others to a different tenant.
drop policy gym_staff_manage on public.gym_staff;
create policy gym_staff_admin_manage on public.gym_staff for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
-- Approval and payout-account fields are operator controlled until a dedicated
-- restricted profile-editing RPC is introduced.
drop policy gyms_manage on public.gyms;
create policy gyms_admin_update on public.gyms for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
