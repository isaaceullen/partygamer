-- Party Gamer: estrutura das tabelas.
-- Regra de ouro: o navegador não lê nem grava tabelas. Tudo passa por funções (RPC).

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- Schema interno: não é exposto pela API do Supabase.
create schema if not exists app;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 40),
  color smallint not null default 0 check (color between 0 and 7),
  host_id uuid references auth.users (id) on delete set null,
  invite_code text not null unique,
  entries_blocked boolean not null default false,
  approval_required boolean not null default false,
  members_can_manage_games boolean not null default true,
  max_members smallint not null default 16 check (max_members between 2 and 32),
  defaults jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index rooms_host_idx on public.rooms (host_id);

-- Hash do código de recuperação. Separado para nunca ser devolvido por engano.
create table public.room_secrets (
  room_id uuid primary key references public.rooms (id) on delete cascade,
  recovery_hash text not null
);

create table public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  nickname text not null check (char_length(nickname) between 2 and 20),
  status text not null default 'active' check (status in ('active', 'pending', 'left', 'banned')),
  claim_member_id uuid references public.room_members (id) on delete cascade,
  joined_at timestamptz not null default now()
);
create unique index room_members_user_uidx on public.room_members (room_id, user_id);
create unique index room_members_nick_uidx on public.room_members (room_id, lower(nickname)) where status = 'active';
create index room_members_user_idx on public.room_members (user_id);

-- Catálogo da Steam (somente nome e AppID), preenchido pelo servidor.
create table public.steam_apps (
  appid integer primary key,
  name text not null,
  last_modified bigint not null default 0
);
create index steam_apps_name_idx on public.steam_apps using gin (name extensions.gin_trgm_ops);

-- Cache de detalhes da loja Steam, preenchido pelo servidor.
create table public.game_details (
  appid integer primary key,
  data jsonb not null,
  fetched_at timestamptz not null default now()
);

create table public.room_games (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  steam_appid integer,
  name text not null check (char_length(name) between 1 and 120),
  platform text not null default 'steam'
    check (platform in ('steam', 'epic', 'xbox', 'ea', 'ubisoft', 'battlenet', 'gog', 'outros')),
  max_players smallint check (max_players between 1 and 1000),
  is_free boolean,
  added_by uuid references public.room_members (id) on delete set null,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index room_games_appid_uidx on public.room_games (room_id, steam_appid) where steam_appid is not null;
create index room_games_room_idx on public.room_games (room_id);

create table public.steam_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  steam_id text not null,
  persona text,
  status text not null check (status in ('ok', 'private', 'error')),
  game_count integer not null default 0,
  synced_at timestamptz not null default now()
);

create table public.library_games (
  user_id uuid not null references auth.users (id) on delete cascade,
  appid integer not null,
  primary key (user_id, appid)
);

-- Declaração manual: "tenho" ou "não tenho".
create table public.declared_ownership (
  user_id uuid not null references auth.users (id) on delete cascade,
  room_game_id uuid not null references public.room_games (id) on delete cascade,
  owns boolean not null,
  primary key (user_id, room_game_id)
);

create table public.favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  room_game_id uuid not null references public.room_games (id) on delete cascade,
  primary key (user_id, room_game_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  status text not null default 'lobby' check (status in ('lobby', 'voting', 'finished', 'cancelled')),
  mode text not null check (mode in ('classic', 'wheel', 'battle', 'match', 'chaos')),
  config jsonb not null,
  result jsonb not null default '{}'::jsonb,
  winner_candidate_id uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create unique index sessions_one_open_uidx on public.sessions (room_id) where status in ('lobby', 'voting');
create index sessions_room_idx on public.sessions (room_id, created_at desc);

create table public.session_participants (
  session_id uuid not null references public.sessions (id) on delete cascade,
  member_id uuid not null references public.room_members (id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  primary key (session_id, member_id)
);

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  room_game_id uuid not null references public.room_games (id) on delete cascade,
  suggested_by uuid references public.room_members (id) on delete set null,
  excluded_reason text check (excluded_reason in ('veto', 'recent', 'free', 'ownership', 'players')),
  created_at timestamptz not null default clock_timestamp(),
  unique (session_id, room_game_id)
);
alter table public.sessions
  add constraint sessions_winner_fk foreign key (winner_candidate_id)
  references public.candidates (id) on delete set null;

create table public.vetoes (
  session_id uuid not null references public.sessions (id) on delete cascade,
  member_id uuid not null references public.room_members (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  primary key (session_id, member_id)
);

create table public.rounds (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  number smallint not null,
  kind text not null check (kind in ('classic', 'battle', 'swipe', 'final')),
  status text not null default 'open' check (status in ('open', 'tiebreak', 'closed')),
  candidate_ids uuid[] not null,
  data jsonb not null default '{}'::jsonb,
  opens_at timestamptz not null default now(),
  closes_at timestamptz,
  unique (session_id, number)
);

create table public.matchups (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.rounds (id) on delete cascade,
  position smallint not null,
  a_id uuid not null references public.candidates (id) on delete cascade,
  b_id uuid references public.candidates (id) on delete cascade, -- nulo = folga
  winner_id uuid references public.candidates (id) on delete cascade,
  unique (round_id, position)
);

-- slot = id do confronto (Battle Royale) ou id da rodada (demais). Garante um voto por vez.
create table public.votes (
  round_id uuid not null references public.rounds (id) on delete cascade,
  slot uuid not null,
  member_id uuid not null references public.room_members (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  primary key (round_id, slot, member_id)
);

create table public.swipes (
  round_id uuid not null references public.rounds (id) on delete cascade,
  member_id uuid not null references public.room_members (id) on delete cascade,
  candidate_id uuid not null references public.candidates (id) on delete cascade,
  value smallint not null check (value between 0 and 2),
  primary key (round_id, member_id, candidate_id)
);

create table public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits integer not null
);

-- RLS ligado em tudo e sem nenhuma política: o acesso direto é negado.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
