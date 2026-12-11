-- Trifti core schema. Money is stored as NUMERIC and only changed through immutable ledger rows.
create extension if not exists "pgcrypto";

create type public.app_role as enum ('platform_admin', 'gym_owner', 'gym_manager', 'member');
create type public.gym_status as enum ('pending', 'under_review', 'approved', 'rejected', 'suspended');
create type public.membership_status as enum ('active', 'trialing', 'past_due', 'paused', 'cancelled', 'expired');
create type public.checkin_status as enum ('checked_in', 'checked_out', 'invalid', 'cancelled');
create type public.fraud_status as enum ('clear', 'flagged', 'blocked', 'review');
create type public.reward_status as enum ('pending', 'available', 'reversed', 'cancelled', 'held');
create type public.wallet_transaction_type as enum ('reward', 'refund', 'adjustment', 'payout', 'reversal');
create type public.payout_status as enum ('pending', 'available', 'in_transit', 'paid', 'failed', 'cancelled');
create type public.review_status as enum ('open', 'reviewing', 'resolved', 'dismissed');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  avatar_url text,
  role public.app_role not null default 'member',
  locale text not null default 'en' check (locale in ('en', 'de', 'fr', 'it')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete set null,
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description text,
  address text,
  city text,
  postal_code text,
  country_code char(2) not null default 'CH',
  latitude numeric(9,6),
  longitude numeric(9,6),
  status public.gym_status not null default 'pending',
  stripe_connected_account_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.gym_locations (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  name text not null,
  address text not null,
  city text not null,
  country_code char(2) not null default 'CH',
  latitude numeric(9,6),
  longitude numeric(9,6),
  opening_hours jsonb not null default '{}'::jsonb,
  timezone text not null default 'Europe/Zurich',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.gym_staff (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.app_role not null check (role in ('gym_owner', 'gym_manager')),
  created_at timestamptz not null default now(),
  unique (gym_id, user_id)
);

create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  price numeric(12,2) not null check (price >= 0),
  currency char(3) not null default 'CHF',
  reward_per_visit numeric(12,2) not null check (reward_per_visit >= 0),
  max_reward numeric(12,2) not null check (max_reward >= 0),
  max_daily_reward integer not null default 1 check (max_daily_reward between 1 and 10),
  minimum_session_minutes integer not null default 45 check (minimum_session_minutes between 0 and 1440),
  reward_rules jsonb not null default '{}'::jsonb,
  stripe_price_id text unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_reward <= price)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id),
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status public.membership_status not null default 'active',
  current_period_start timestamptz,
  current_period_end timestamptz,
  started_at timestamptz not null default now(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index memberships_one_current_per_user on public.memberships(user_id) where status in ('active', 'trialing', 'past_due', 'paused');

create table public.gym_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id) on delete cascade,
  location_id uuid not null references public.gym_locations(id) on delete cascade,
  token_hash bytea not null unique,
  valid_from timestamptz not null default now(),
  valid_until timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (valid_until > valid_from)
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  idempotency_key uuid not null unique,
  user_id uuid not null references public.profiles(id) on delete cascade,
  gym_id uuid not null references public.gyms(id),
  location_id uuid not null references public.gym_locations(id),
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz,
  duration_minutes integer generated always as (case when checked_out_at is null then null else greatest(0, floor(extract(epoch from (checked_out_at - checked_in_at)) / 60))::integer end) stored,
  device_latitude numeric(9,6),
  device_longitude numeric(9,6),
  status public.checkin_status not null default 'checked_in',
  fraud_status public.fraud_status not null default 'clear',
  created_at timestamptz not null default now(),
  check (checked_out_at is null or checked_out_at >= checked_in_at)
);
create index checkins_user_day_idx on public.checkins(user_id, checked_in_at desc);
create index checkins_gym_day_idx on public.checkins(gym_id, checked_in_at desc);

create table public.rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  checkin_id uuid not null unique references public.checkins(id) on delete restrict,
  reward_date date not null default current_date,
  amount numeric(12,2) not null check (amount >= 0),
  currency char(3) not null default 'CHF',
  status public.reward_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index rewards_one_per_user_day on public.rewards(user_id, reward_date) where status in ('pending', 'available', 'held');
create index rewards_user_status_idx on public.rewards(user_id, status, created_at desc);

create table public.wallet_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  currency char(3) not null default 'CHF',
  created_at timestamptz not null default now(),
  unique(user_id, currency)
);

create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references public.wallet_accounts(id) on delete restrict,
  type public.wallet_transaction_type not null,
  amount numeric(12,2) not null check (amount <> 0),
  currency char(3) not null,
  status public.reward_status not null default 'available',
  reference_type text not null,
  reference_id uuid not null,
  description text not null,
  created_at timestamptz not null default now(),
  unique(reference_type, reference_id, type)
);
create index wallet_transactions_wallet_idx on public.wallet_transactions(wallet_id, created_at desc);

create table public.stripe_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  type text not null,
  processed_at timestamptz,
  payload_hash text not null,
  status text not null check (status in ('received', 'processed', 'failed')),
  created_at timestamptz not null default now()
);

create table public.gym_payouts (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms(id),
  period_start date not null,
  period_end date not null,
  gross_member_revenue numeric(12,2) not null default 0,
  rewards_amount numeric(12,2) not null default 0,
  platform_fee numeric(12,2) not null default 0,
  amount numeric(12,2) not null,
  currency char(3) not null default 'CHF',
  status public.payout_status not null default 'pending',
  stripe_transfer_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table public.fraud_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  checkin_id uuid references public.checkins(id) on delete set null,
  type text not null,
  severity text not null check (severity in ('low', 'medium', 'high')),
  status public.review_status not null default 'open',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null,
  title text not null,
  message text not null,
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.gamification_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  current_streak integer not null default 0,
  longest_streak integer not null default 0,
  total_workouts integer not null default 0,
  updated_at timestamptz not null default now()
);

create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end; $$;
create trigger profiles_set_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger gyms_set_updated_at before update on public.gyms for each row execute function public.set_updated_at();
create trigger locations_set_updated_at before update on public.gym_locations for each row execute function public.set_updated_at();
create trigger plans_set_updated_at before update on public.membership_plans for each row execute function public.set_updated_at();
create trigger memberships_set_updated_at before update on public.memberships for each row execute function public.set_updated_at();
create trigger rewards_set_updated_at before update on public.rewards for each row execute function public.set_updated_at();
create trigger payouts_set_updated_at before update on public.gym_payouts for each row execute function public.set_updated_at();
create trigger fraud_events_set_updated_at before update on public.fraud_events for each row execute function public.set_updated_at();

create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, coalesce(new.email, ''), coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'));
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();
