-- Integração com a Steam: cotas, gravação pelo servidor e jogos em comum.

-- O servidor chama em nome do usuário antes de falar com a Steam.
create function public.consume_quota(p_kind text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  v_ok boolean;
begin
  v_ok := case p_kind
    when 'steam_search' then app.rate_ok('steam_search:' || v_uid, 20, interval '1 minute')
    when 'steam_details' then app.rate_ok('steam_details:' || v_uid, 30, interval '1 minute')
    when 'steam_library' then app.rate_ok('steam_library:' || v_uid, 4, interval '10 minutes')
    else false
  end;
  -- Teto geral diário, abaixo das 100.000 chamadas permitidas pela Steam.
  return v_ok and app.rate_ok('steam_global', 50000, interval '1 day');
end $$;

-- Somente o servidor (chave secreta) grava bibliotecas "confirmadas".
create function public.server_save_library(
  p_user uuid, p_steam_id text, p_persona text, p_status text, p_appids int[]
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.steam_links (user_id, steam_id, persona, status, game_count, synced_at)
  values (p_user, p_steam_id, p_persona, p_status, coalesce(array_length(p_appids, 1), 0), now())
  on conflict (user_id) do update set steam_id = excluded.steam_id, persona = excluded.persona,
    status = excluded.status, game_count = excluded.game_count, synced_at = now();
  delete from public.library_games where user_id = p_user;
  insert into public.library_games (user_id, appid)
  select p_user, a from unnest(p_appids) as a on conflict do nothing;
  perform app.notify(room_id) from public.room_members where user_id = p_user and status = 'active';
end $$;

-- Jogos que várias pessoas da sala têm nas bibliotecas e ainda não estão no catálogo dela.
create function public.common_library(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('appid', t.appid, 'name', t.name, 'owners', t.owners)
                     order by t.owners desc, t.name)
    from (
      select a.appid, a.name, count(*) as owners
      from public.room_members x
      join public.library_games l on l.user_id = x.user_id
      join public.steam_apps a on a.appid = l.appid
      where x.room_id = p_room and x.status = 'active'
        and not exists (select 1 from public.room_games g
                        where g.room_id = p_room and g.steam_appid = a.appid and g.removed_at is null)
      group by a.appid, a.name
      having count(*) >= 2
      order by owners desc, a.name limit 60
    ) t
  ), '[]'::jsonb);
end $$;

revoke execute on function public.consume_quota(text) from public, anon;
grant execute on function public.consume_quota(text) to authenticated;
revoke execute on function public.common_library(uuid) from public, anon;
grant execute on function public.common_library(uuid) to authenticated;
revoke execute on function public.server_save_library(uuid, text, text, text, int[]) from public, anon, authenticated;
grant execute on function public.server_save_library(uuid, text, text, text, int[]) to service_role;
grant select, insert, update on public.steam_apps, public.game_details to service_role;
grant select on public.steam_links to service_role;
