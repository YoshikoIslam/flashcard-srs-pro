-- Flashcard SRS Pro: Supabase schema
-- Run the entire script in Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.user_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_key text not null,
  deck_name text not null,
  created_at timestamptz not null default now(),
  unique (user_id, deck_key)
);

create table if not exists public.user_flashcards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  deck_key text not null,
  question text not null,
  answer text not null,
  level integer not null default 0,
  score integer not null default 0,
  next_review date not null default current_date,
  pass_streak integer not null default 0,
  new_consecutive integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_flashcards_streaks_nonnegative check (pass_streak >= 0 and new_consecutive >= 0)
);

create index if not exists user_flashcards_owner_deck_idx
  on public.user_flashcards (user_id, deck_key);

alter table public.user_decks enable row level security;
alter table public.user_flashcards enable row level security;

-- Remove broad default access, then allow signed-in users to operate only on their own rows.
revoke all on table public.user_decks from anon, authenticated;
revoke all on table public.user_flashcards from anon, authenticated;
grant select, insert, update, delete on table public.user_decks to authenticated;
grant select, insert, update, delete on table public.user_flashcards to authenticated;

drop policy if exists "Users manage their own decks" on public.user_decks;
create policy "Users manage their own decks"
  on public.user_decks
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own flashcards" on public.user_flashcards;
create policy "Users manage their own flashcards"
  on public.user_flashcards
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- User SRS & app settings (one row per user)
create table if not exists public.user_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  winning_streak integer not null default 2 check (winning_streak >= 1 and winning_streak <= 10),
  new_streak integer not null default 2 check (new_streak >= 1 and new_streak <= 10),
  level_1_days integer not null default 1 check (level_1_days >= 0),
  level_2_days integer not null default 2 check (level_2_days >= 0),
  level_3_days integer not null default 5 check (level_3_days >= 0),
  level_4_days integer not null default 9 check (level_4_days >= 0),
  level_5_days integer not null default 14 check (level_5_days >= 0),
  level_6_days integer not null default 20 check (level_6_days >= 0),
  daily_challenge_limit integer not null default 100 check (daily_challenge_limit >= 1 and daily_challenge_limit <= 500),
  new_cards_limit integer not null default 5 check (new_cards_limit >= 0 and new_cards_limit <= 200),
  exploring_new_db_count integer not null default 3 check (exploring_new_db_count >= 1 and exploring_new_db_count <= 50),
  exploring_new_cards_per_db integer not null default 10 check (exploring_new_cards_per_db >= 1 and exploring_new_cards_per_db <= 100),
  exploring_mode text not null default 'top_dbs' check (exploring_mode in ('top_dbs', 'weighted')),
  exploring_weighted_limit integer not null default 30 check (exploring_weighted_limit >= 1 and exploring_weighted_limit <= 500),
  exploring_excluded_decks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_settings
  add column if not exists new_streak integer not null default 2 check (new_streak >= 1 and new_streak <= 10);

alter table public.user_settings
  add column if not exists daily_challenge_limit integer not null default 100 check (daily_challenge_limit >= 1 and daily_challenge_limit <= 500);

alter table public.user_settings
  add column if not exists new_cards_limit integer not null default 5 check (new_cards_limit >= 0 and new_cards_limit <= 200);

alter table public.user_settings
  add column if not exists exploring_new_db_count integer not null default 3 check (exploring_new_db_count >= 1 and exploring_new_db_count <= 50);

alter table public.user_settings
  add column if not exists exploring_new_cards_per_db integer not null default 10 check (exploring_new_cards_per_db >= 1 and exploring_new_cards_per_db <= 100);

alter table public.user_settings
  add column if not exists exploring_mode text not null default 'top_dbs' check (exploring_mode in ('top_dbs', 'weighted'));

alter table public.user_settings
  add column if not exists exploring_weighted_limit integer not null default 30 check (exploring_weighted_limit >= 1 and exploring_weighted_limit <= 500);

alter table public.user_settings
  add column if not exists exploring_excluded_decks jsonb not null default '[]'::jsonb;

alter table public.user_settings enable row level security;

revoke all on table public.user_settings from anon, authenticated;
grant select, insert, update, delete on table public.user_settings to authenticated;

drop policy if exists "Users manage their own settings" on public.user_settings;
create policy "Users manage their own settings"
  on public.user_settings
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Daily observation snapshots (one row per user per date)
create table if not exists public.daily_observation_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  log_date date not null,
  main_count integer not null default 0 check (main_count >= 0),
  due_count integer not null default 0 check (due_count >= 0),
  due_old_count integer check (due_old_count is null or due_old_count >= 0),
  passed_count integer not null default 0 check (passed_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, log_date)
);

alter table public.daily_observation_logs
  add column if not exists passed_count integer not null default 0 check (passed_count >= 0);

alter table public.daily_observation_logs
  add column if not exists due_old_count integer check (due_old_count is null or due_old_count >= 0);

create index if not exists daily_observation_logs_owner_date_idx
  on public.daily_observation_logs (user_id, log_date);

alter table public.daily_observation_logs enable row level security;

revoke all on table public.daily_observation_logs from anon, authenticated;
grant select, insert, update, delete on table public.daily_observation_logs to authenticated;

drop policy if exists "Users manage their own daily observation logs" on public.daily_observation_logs;
create policy "Users manage their own daily observation logs"
  on public.daily_observation_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Daily Challenge State (Stores daily 100-card selection and same-day progress per user)
create table if not exists public.daily_challenge_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  challenge_date date not null,
  selected_card_ids jsonb not null default '[]'::jsonb,
  completed_card_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_daily_challenge_state_user_date
  on public.daily_challenge_state (user_id, challenge_date desc);

alter table public.daily_challenge_state enable row level security;
revoke all on table public.daily_challenge_state from anon, authenticated;
grant select, insert, update, delete on table public.daily_challenge_state to authenticated;

drop policy if exists "Users manage their own daily challenge state" on public.daily_challenge_state;
create policy "Users manage their own daily challenge state"
  on public.daily_challenge_state
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 6. Exploring New State (Stores daily New-card selection across top Due(New) databases and same-day progress)
create table if not exists public.exploring_new_state (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  challenge_date date not null,
  selected_card_ids jsonb not null default '[]'::jsonb,
  completed_card_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_exploring_new_state_user_date
  on public.exploring_new_state (user_id, challenge_date desc);

alter table public.exploring_new_state enable row level security;
revoke all on table public.exploring_new_state from anon, authenticated;
grant select, insert, update, delete on table public.exploring_new_state to authenticated;

drop policy if exists "Users manage their own exploring new state" on public.exploring_new_state;
create policy "Users manage their own exploring new state"
  on public.exploring_new_state
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
