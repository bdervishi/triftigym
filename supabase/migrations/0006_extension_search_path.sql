-- Supabase installs pgcrypto in extensions. Resolve digest in either schema.
alter function public.process_checkin(text, uuid, numeric, numeric) set search_path = public, extensions;
alter function public.issue_gym_qr_token(uuid, text, timestamptz) set search_path = public, extensions;
