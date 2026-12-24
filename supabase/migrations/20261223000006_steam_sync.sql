-- Guarda onde a atualização do catálogo parou, para retomar sem pular jogos.
create table public.steam_sync (
  id boolean primary key default true check (id),
  -- Só avança quando uma atualização termina por completo.
  since bigint not null default 0,
  -- Onde a atualização em andamento parou (0 = nenhuma em andamento).
  last_appid integer not null default 0,
  run_started bigint not null default 0
);
alter table public.steam_sync enable row level security;
revoke all on public.steam_sync from anon, authenticated;
grant select, insert, update on public.steam_sync to service_role;

-- Um catálogo já carregado por completo continua apenas com as mudanças.
insert into public.steam_sync (since)
select coalesce(max(last_modified), 0) from public.steam_apps;
