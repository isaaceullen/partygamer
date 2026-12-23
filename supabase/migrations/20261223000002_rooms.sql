-- Funções de apoio e de salas, participantes e catálogo da sala.

create function app.uid() returns uuid
language plpgsql set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Sessão expirada. Recarregue a página.'; end if;
  insert into public.profiles (user_id) values (v)
  on conflict (user_id) do update set last_seen_at = now()
  where public.profiles.last_seen_at < now() - interval '1 day';
  return v;
end $$;

-- Número aleatório [0,1) a partir do gerador seguro do Postgres.
create function app.random() returns double precision
language sql volatile set search_path = '' as $$
  select (('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))::bit(48)::bigint)::double precision
         / 281474976710656.0
$$;

create function app.random_code(len int) returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea;
  out text := '';
  i int;
begin
  while length(out) < len loop
    bytes := uuid_send(gen_random_uuid());
    foreach i in array array[0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15] loop
      exit when length(out) >= len;
      out := out || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    end loop;
  end loop;
  return out;
end $$;

create function app.hash_code(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(regexp_replace(code, '[^A-Za-z0-9]', '', 'g')), 'UTF8')), 'hex')
$$;

-- Limite de requisições por janela. Devolve false quando estourou.
create function app.rate_ok(p_key text, p_max int, p_window interval) returns boolean
language plpgsql set search_path = '' as $$
declare v_hits int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (p_key, now(), 1)
  on conflict (key) do update set
    hits = case when r.window_start < now() - p_window then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - p_window then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

create function app.clean_nickname(p text) returns text
language plpgsql immutable set search_path = '' as $$
declare v text := btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g'));
begin
  if char_length(v) < 2 or char_length(v) > 20 then
    raise exception 'O apelido deve ter entre 2 e 20 caracteres.';
  end if;
  if v ~ '[[:cntrl:]<>]' then raise exception 'O apelido tem caracteres não permitidos.'; end if;
  return v;
end $$;

-- Avisa os navegadores da sala que algo mudou. Nunca envia dados sensíveis.
create function app.notify(p_room uuid) returns void
language plpgsql set search_path = '' as $$
begin
  perform realtime.send('{}'::jsonb, 'changed', 'room:' || p_room::text, true);
end $$;

create function app.member(p_room uuid) returns public.room_members
language plpgsql set search_path = '' as $$
declare m public.room_members;
begin
  select * into m from public.room_members
  where room_id = p_room and user_id = app.uid() and status = 'active';
  if not found then raise exception 'Você não participa desta sala.'; end if;
  return m;
end $$;

-- Exige ser anfitrião e trava a sala até o fim da transação.
create function app.host(p_room uuid) returns public.rooms
language plpgsql set search_path = '' as $$
declare r public.rooms;
begin
  select * into r from public.rooms where id = p_room for update;
  if not found or r.host_id is distinct from app.uid() then
    raise exception 'Apenas o anfitrião pode fazer isso.';
  end if;
  return r;
end $$;

-- Usada pelas políticas do Realtime.
create function app.can_access_topic(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.room_members
    where user_id = auth.uid() and status = 'active' and 'room:' || room_id::text = p_topic
  )
$$;

create function public.create_room(p_name text, p_nickname text, p_color int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_nick text := app.clean_nickname(p_nickname);
  v_room uuid;
  v_code text := app.random_code(20);
begin
  if char_length(v_name) < 2 or char_length(v_name) > 40 then
    raise exception 'O nome da sala deve ter entre 2 e 40 caracteres.';
  end if;
  if (select count(*) from public.rooms where host_id = v_uid) >= 5 then
    raise exception 'Você já é anfitrião de 5 salas. Exclua uma para criar outra.';
  end if;
  if not app.rate_ok('create_room:' || v_uid, 5, interval '1 hour') then
    raise exception 'Muitas salas criadas. Tente novamente em uma hora.';
  end if;
  insert into public.rooms (name, color, host_id, invite_code)
  values (v_name, greatest(0, least(coalesce(p_color, 0), 7)), v_uid, app.random_code(10))
  returning id into v_room;
  insert into public.room_secrets (room_id, recovery_hash) values (v_room, app.hash_code(v_code));
  insert into public.room_members (room_id, user_id, nickname) values (v_room, v_uid, v_nick);
  return jsonb_build_object('room_id', v_room, 'recovery_code', v_code);
end $$;

-- Devolve {ok:false} em vez de erro para que o contador de tentativas seja gravado.
create function public.join_room(p_code text, p_nickname text, p_claim boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  v_nick text := app.clean_nickname(p_nickname);
  r public.rooms;
  m public.room_members;
  v_taken public.room_members;
  v_status text;
  v_claim uuid;
begin
  if not app.rate_ok('join:' || v_uid, 20, interval '10 minutes') then
    return jsonb_build_object('ok', false, 'error', 'Muitas tentativas. Aguarde alguns minutos.');
  end if;
  select * into r from public.rooms where invite_code = upper(btrim(p_code)) for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Convite inválido ou expirado.');
  end if;
  select * into m from public.room_members where room_id = r.id and user_id = v_uid;
  if m.status = 'active' then
    return jsonb_build_object('ok', true, 'room_id', r.id, 'status', 'active');
  end if;
  if m.status = 'banned' then
    return jsonb_build_object('ok', false, 'error', 'Você foi removido desta sala.');
  end if;
  if r.entries_blocked then
    return jsonb_build_object('ok', false, 'error', 'O anfitrião bloqueou novas entradas.');
  end if;

  select * into v_taken from public.room_members
  where room_id = r.id and status = 'active' and lower(nickname) = lower(v_nick);
  if found then
    if not coalesce(p_claim, false) or v_taken.user_id = r.host_id then
      return jsonb_build_object('ok', false, 'error', 'Este apelido já está em uso na sala.',
                                'can_claim', v_taken.user_id is distinct from r.host_id);
    end if;
    v_claim := v_taken.id;
    v_status := 'pending';
  else
    v_status := case when r.approval_required then 'pending' else 'active' end;
  end if;

  if v_status = 'active'
     and (select count(*) from public.room_members where room_id = r.id and status = 'active') >= r.max_members then
    return jsonb_build_object('ok', false, 'error', 'A sala está cheia.');
  end if;
  if v_status = 'pending'
     and (select count(*) from public.room_members where room_id = r.id and status = 'pending') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'Há pedidos demais aguardando aprovação.');
  end if;

  insert into public.room_members (room_id, user_id, nickname, status, claim_member_id)
  values (r.id, v_uid, v_nick, v_status, v_claim)
  on conflict (room_id, user_id) do update
    set nickname = excluded.nickname, status = excluded.status, claim_member_id = excluded.claim_member_id;
  perform app.notify(r.id);
  return jsonb_build_object('ok', true, 'room_id', r.id, 'status', v_status);
end $$;

create function public.decide_member(p_room uuid, p_member uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms := app.host(p_room);
  m public.room_members;
  old public.room_members;
begin
  select * into m from public.room_members where id = p_member and room_id = p_room and status = 'pending';
  if not found then raise exception 'Este pedido não existe mais.'; end if;
  if not p_approve then
    delete from public.room_members where id = m.id;
  elsif m.claim_member_id is not null then
    -- Reassumir: o registro antigo (com histórico) passa para a nova identidade.
    select * into old from public.room_members where id = m.claim_member_id and room_id = p_room and status = 'active';
    if not found then raise exception 'O participante antigo não está mais na sala.'; end if;
    if old.user_id = r.host_id then raise exception 'A conta do anfitrião só volta pelo código de recuperação.'; end if;
    delete from public.room_members where id = m.id;
    if old.user_id is not null then
      insert into public.favorites (user_id, room_game_id)
        select m.user_id, f.room_game_id from public.favorites f
        join public.room_games g on g.id = f.room_game_id
        where f.user_id = old.user_id and g.room_id = p_room
      on conflict do nothing;
      insert into public.declared_ownership (user_id, room_game_id, owns)
        select m.user_id, d.room_game_id, d.owns from public.declared_ownership d
        join public.room_games g on g.id = d.room_game_id
        where d.user_id = old.user_id and g.room_id = p_room
      on conflict do nothing;
    end if;
    update public.room_members set user_id = m.user_id where id = old.id;
  else
    if (select count(*) from public.room_members where room_id = p_room and status = 'active') >= r.max_members then
      raise exception 'A sala está cheia.';
    end if;
    if exists (select 1 from public.room_members where room_id = p_room and status = 'active' and lower(nickname) = lower(m.nickname)) then
      raise exception 'Este apelido já está em uso na sala.';
    end if;
    update public.room_members set status = 'active', joined_at = now() where id = m.id;
  end if;
  perform app.notify(p_room);
end $$;

create function public.kick_member(p_room uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms := app.host(p_room);
begin
  update public.room_members set status = 'banned'
  where id = p_member and room_id = p_room and status = 'active' and user_id is distinct from r.host_id;
  if not found then raise exception 'Não foi possível expulsar este participante.'; end if;
  delete from public.session_participants sp using public.sessions s
  where sp.session_id = s.id and s.room_id = p_room and s.status in ('lobby', 'voting') and sp.member_id = p_member;
  perform app.notify(p_room);
end $$;

create function public.leave_room(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  if exists (select 1 from public.rooms where id = p_room and host_id = m.user_id) then
    raise exception 'Transfira a administração ou exclua a sala antes de sair.';
  end if;
  update public.room_members set status = 'left' where id = m.id;
  delete from public.session_participants sp using public.sessions s
  where sp.session_id = s.id and s.room_id = p_room and s.status in ('lobby', 'voting') and sp.member_id = m.id;
  perform app.notify(p_room);
end $$;

create function public.set_nickname(p_room uuid, p_nickname text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  m public.room_members := app.member(p_room);
  v_nick text := app.clean_nickname(p_nickname);
begin
  if exists (select 1 from public.sessions where room_id = p_room and status = 'voting') then
    raise exception 'Não é possível trocar o apelido durante uma votação.';
  end if;
  if exists (select 1 from public.room_members
             where room_id = p_room and status = 'active' and id <> m.id and lower(nickname) = lower(v_nick)) then
    raise exception 'Este apelido já está em uso na sala.';
  end if;
  update public.room_members set nickname = v_nick where id = m.id;
  perform app.notify(p_room);
end $$;

create function public.update_room(p_room uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms := app.host(p_room);
begin
  update public.rooms set
    name = coalesce(nullif(btrim(p_patch->>'name'), ''), name),
    color = coalesce((p_patch->>'color')::smallint, color),
    entries_blocked = coalesce((p_patch->>'entries_blocked')::boolean, entries_blocked),
    approval_required = coalesce((p_patch->>'approval_required')::boolean, approval_required),
    members_can_manage_games = coalesce((p_patch->>'members_can_manage_games')::boolean, members_can_manage_games),
    max_members = coalesce((p_patch->>'max_members')::smallint, max_members),
    defaults = case when p_patch ? 'defaults' then app.clean_config(p_patch->'defaults') else defaults end
  where id = p_room;
  perform app.notify(p_room);
end $$;

create function public.transfer_host(p_room uuid, p_member uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms := app.host(p_room);
  v_user uuid;
begin
  select user_id into v_user from public.room_members where id = p_member and room_id = p_room and status = 'active';
  if v_user is null then raise exception 'Participante não encontrado.'; end if;
  update public.rooms set host_id = v_user where id = p_room;
  perform app.notify(p_room);
end $$;

create function public.regenerate_invite(p_room uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms := app.host(p_room);
  v_code text := app.random_code(10);
begin
  update public.rooms set invite_code = v_code where id = p_room;
  delete from public.room_members where room_id = p_room and status = 'pending';
  perform app.notify(p_room);
  return v_code;
end $$;

create function public.delete_room(p_room uuid, p_confirm_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rooms := app.host(p_room);
begin
  if btrim(p_confirm_name) is distinct from r.name then
    raise exception 'Digite o nome da sala exatamente como está para confirmar.';
  end if;
  perform app.notify(p_room);
  delete from public.rooms where id = p_room;
end $$;

create function public.recover_host(p_invite text, p_code text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  r public.rooms;
  v_new text := app.random_code(20);
  v_nick text;
begin
  if not app.rate_ok('recover:' || v_uid, 5, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'Muitas tentativas. Aguarde uma hora.');
  end if;
  select * into r from public.rooms where invite_code = upper(btrim(p_invite)) for update;
  if found and not app.rate_ok('recover_room:' || r.id, 20, interval '1 hour') then
    return jsonb_build_object('ok', false, 'error', 'Muitas tentativas nesta sala. Aguarde uma hora.');
  end if;
  if r.id is null or not exists (select 1 from public.room_secrets
                                 where room_id = r.id and recovery_hash = app.hash_code(p_code)) then
    return jsonb_build_object('ok', false, 'error', 'Convite ou código de recuperação incorreto.');
  end if;

  if not exists (select 1 from public.room_members where room_id = r.id and user_id = v_uid and status = 'active') then
    v_nick := app.clean_nickname(p_nickname);
    -- Se o apelido era do anfitrião antigo, a nova identidade reassume aquele registro.
    update public.room_members set user_id = v_uid
    where room_id = r.id and status = 'active' and lower(nickname) = lower(v_nick) and user_id is not distinct from r.host_id
      and not exists (select 1 from public.room_members x where x.room_id = r.id and x.user_id = v_uid);
    if not found then
      if exists (select 1 from public.room_members
                 where room_id = r.id and status = 'active' and lower(nickname) = lower(v_nick) and user_id is distinct from v_uid) then
        return jsonb_build_object('ok', false, 'error', 'Este apelido já está em uso. Escolha outro.');
      end if;
      insert into public.room_members (room_id, user_id, nickname) values (r.id, v_uid, v_nick)
      on conflict (room_id, user_id) do update set status = 'active', nickname = excluded.nickname, claim_member_id = null;
    end if;
  end if;

  update public.rooms set host_id = v_uid where id = r.id;
  update public.room_secrets set recovery_hash = app.hash_code(v_new) where room_id = r.id;
  perform app.notify(r.id);
  return jsonb_build_object('ok', true, 'room_id', r.id, 'recovery_code', v_new);
end $$;

create function public.my_rooms() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := app.uid();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color,
             'nickname', m.nickname, 'is_host', r.host_id = v_uid, 'status', m.status) order by m.joined_at desc)
    from public.room_members m join public.rooms r on r.id = m.room_id
    where m.user_id = v_uid and m.status in ('active', 'pending')
  ), '[]'::jsonb);
end $$;

create function app.can_manage_games(p_room uuid) returns public.room_members
language plpgsql set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  if not exists (select 1 from public.rooms
                 where id = p_room and (members_can_manage_games or host_id = m.user_id)) then
    raise exception 'Nesta sala, só o anfitrião pode alterar os jogos.';
  end if;
  return m;
end $$;

create function public.add_room_game(
  p_room uuid, p_appid int, p_name text, p_platform text default 'steam',
  p_max_players int default null, p_is_free boolean default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  m public.room_members := app.can_manage_games(p_room);
  v_id uuid;
  v_name text := btrim(coalesce((select name from public.steam_apps where appid = p_appid), p_name, ''));
begin
  if char_length(v_name) < 1 or char_length(v_name) > 120 then raise exception 'Informe o nome do jogo.'; end if;
  if p_appid is not null and (p_appid <= 0 or p_platform <> 'steam') then raise exception 'Jogo inválido.'; end if;
  if not app.rate_ok('add_game:' || m.user_id, 60, interval '10 minutes') then
    raise exception 'Muitos jogos adicionados. Aguarde alguns minutos.';
  end if;
  if (select count(*) from public.room_games where room_id = p_room and removed_at is null) >= 200 then
    raise exception 'O catálogo da sala chegou a 200 jogos.';
  end if;
  if p_appid is not null then
    select id into v_id from public.room_games where room_id = p_room and steam_appid = p_appid;
  else
    select id into v_id from public.room_games
    where room_id = p_room and steam_appid is null and platform = p_platform and lower(name) = lower(v_name);
  end if;
  if v_id is not null then
    update public.room_games set removed_at = null where id = v_id;
  else
    insert into public.room_games (room_id, steam_appid, name, platform, max_players, is_free, added_by)
    values (p_room, p_appid, v_name, p_platform, p_max_players, p_is_free, m.id)
    returning id into v_id;
  end if;
  perform app.notify(p_room);
  return v_id;
end $$;

create function public.update_room_game(p_room uuid, p_game uuid, p_max_players int, p_is_free boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.can_manage_games(p_room);
begin
  update public.room_games set max_players = p_max_players, is_free = p_is_free where id = p_game and room_id = p_room;
  perform app.notify(p_room);
end $$;

create function public.remove_room_game(p_room uuid, p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.can_manage_games(p_room);
begin
  -- Remoção lógica: o histórico continua mostrando o nome.
  update public.room_games set removed_at = now() where id = p_game and room_id = p_room;
  delete from public.candidates c using public.sessions s
  where c.session_id = s.id and s.room_id = p_room and s.status = 'lobby' and c.room_game_id = p_game;
  perform app.notify(p_room);
end $$;

create function public.set_ownership(p_room uuid, p_game uuid, p_owns boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  if not exists (select 1 from public.room_games where id = p_game and room_id = p_room) then
    raise exception 'Jogo não encontrado.';
  end if;
  if p_owns is null then
    delete from public.declared_ownership where user_id = m.user_id and room_game_id = p_game;
  else
    insert into public.declared_ownership (user_id, room_game_id, owns) values (m.user_id, p_game, p_owns)
    on conflict (user_id, room_game_id) do update set owns = excluded.owns;
  end if;
  perform app.notify(p_room);
end $$;

create function public.set_favorite(p_room uuid, p_game uuid, p_favorite boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  if not exists (select 1 from public.room_games where id = p_game and room_id = p_room) then
    raise exception 'Jogo não encontrado.';
  end if;
  if p_favorite then
    insert into public.favorites (user_id, room_game_id) values (m.user_id, p_game) on conflict do nothing;
  else
    delete from public.favorites where user_id = m.user_id and room_game_id = p_game;
  end if;
  perform app.notify(p_room);
end $$;

create function public.unlink_steam() returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := app.uid();
begin
  delete from public.library_games where user_id = v_uid;
  delete from public.steam_links where user_id = v_uid;
  perform app.notify(room_id) from public.room_members where user_id = v_uid and status = 'active';
end $$;

create function public.search_catalog(p_query text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  q text := btrim(coalesce(p_query, ''));
begin
  if char_length(q) < 2 or char_length(q) > 60 then return '[]'::jsonb; end if;
  if not app.rate_ok('search:' || v_uid, 40, interval '1 minute') then
    raise exception 'Muitas buscas. Aguarde um instante.';
  end if;
  q := replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_');
  return coalesce((
    select jsonb_agg(jsonb_build_object('appid', appid, 'name', name))
    from (
      select appid, name from public.steam_apps where name ilike '%' || q || '%'
      order by (lower(name) = lower(btrim(p_query))) desc, (name ilike q || '%') desc, char_length(name), appid
      limit 20
    ) s
  ), '[]'::jsonb);
end $$;

create function public.send_reaction(p_room uuid, p_emoji text) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  if p_emoji not in ('👍', '👎', '😂', '🔥', '😱', '🎉', '💀', '🤔') then raise exception 'Reação inválida.'; end if;
  if not app.rate_ok('react:' || m.id, 8, interval '10 seconds') then
    raise exception 'Calma! Muitas reações em sequência.';
  end if;
  perform realtime.send(jsonb_build_object('emoji', p_emoji, 'nickname', m.nickname), 'reaction',
                        'room:' || p_room::text, true);
end $$;
