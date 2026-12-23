-- Leitura do estado, histórico, estatísticas, privacidade, limpeza e permissões.

create function app.session_json(s public.sessions, p_member uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  secret boolean := (s.config->>'secret')::boolean;
  result jsonb := s.result;
begin
  return jsonb_build_object(
    'id', s.id, 'status', s.status, 'mode', s.mode, 'config', s.config, 'result', result,
    'winner_candidate_id', s.winner_candidate_id, 'created_at', s.created_at, 'finished_at', s.finished_at,
    'participants', coalesce((select jsonb_agg(member_id order by confirmed_at)
                              from public.session_participants where session_id = s.id), '[]'),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'game_id', c.room_game_id, 'suggested_by', c.suggested_by,
        'excluded_reason', c.excluded_reason,
        'vetoed', exists (select 1 from public.vetoes v where v.candidate_id = c.id)) order by c.created_at)
      from public.candidates c where c.session_id = s.id), '[]'),
    'my_veto', (select candidate_id from public.vetoes where session_id = s.id and member_id = p_member),
    'rounds', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'number', r.number, 'kind', r.kind, 'status', r.status, 'candidate_ids', r.candidate_ids,
        'data', r.data, 'opens_at', r.opens_at, 'closes_at', r.closes_at,
        'matchups', coalesce((select jsonb_agg(jsonb_build_object('id', mu.id, 'a', mu.a_id, 'b', mu.b_id, 'winner', mu.winner_id)
                              order by mu.position) from public.matchups mu where mu.round_id = r.id), '[]'),
        -- Quem já votou (sem revelar em quê). No Match: quantos jogos cada um respondeu.
        'progress', case when r.kind = 'swipe'
          then coalesce((select jsonb_object_agg(member_id, n) from
                 (select member_id, count(*) n from public.swipes where round_id = r.id group by member_id) x), '{}')
          else coalesce((select jsonb_object_agg(member_id, n) from
                 (select member_id, count(*) n from public.votes where round_id = r.id group by member_id) x), '{}')
          end,
        'my_votes', coalesce((select jsonb_object_agg(slot, candidate_id) from public.votes
                              where round_id = r.id and member_id = p_member), '{}'),
        'my_swipes', coalesce((select jsonb_object_agg(candidate_id, value) from public.swipes
                              where round_id = r.id and member_id = p_member), '{}'),
        -- Totais: só quando a votação é pública, ou depois que a sessão termina.
        'counts', case when r.kind <> 'swipe' and (not secret or s.status = 'finished')
          then coalesce((select jsonb_object_agg(slot, c) from (
                 select slot, jsonb_object_agg(candidate_id, n) c from
                   (select slot, candidate_id, count(*) n from public.votes where round_id = r.id group by slot, candidate_id) y
                 group by slot) z), '{}')
          end
      ) order by r.number)
      from public.rounds r where r.session_id = s.id), '[]')
  );
end $$;

create function public.get_room_state(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  r public.rooms;
  m public.room_members;
  s public.sessions;
  is_host boolean;
begin
  select * into m from public.room_members where room_id = p_room and user_id = v_uid;
  if not found or m.status not in ('active', 'pending') then return jsonb_build_object('access', 'none'); end if;
  select * into r from public.rooms where id = p_room;
  if m.status = 'pending' then
    return jsonb_build_object('access', 'pending', 'room', jsonb_build_object('name', r.name));
  end if;
  is_host := r.host_id = v_uid;
  -- A sessão atual é a mais recente não cancelada.
  select * into s from public.sessions where room_id = p_room and status <> 'cancelled' order by created_at desc limit 1;

  return jsonb_build_object(
    'access', 'member',
    'server_now', clock_timestamp(),
    'room', jsonb_build_object('id', r.id, 'name', r.name, 'color', r.color, 'invite_code', r.invite_code,
      'entries_blocked', r.entries_blocked, 'approval_required', r.approval_required,
      'members_can_manage_games', r.members_can_manage_games, 'max_members', r.max_members, 'defaults', r.defaults),
    'me', jsonb_build_object('member_id', m.id, 'is_host', is_host),
    'members', (select jsonb_agg(jsonb_build_object('id', x.id, 'nickname', x.nickname, 'is_host', x.user_id is not distinct from r.host_id and x.user_id is not null) order by x.joined_at)
                from public.room_members x where x.room_id = p_room and x.status = 'active'),
    'pending', case when is_host then coalesce((
                 select jsonb_agg(jsonb_build_object('id', id, 'nickname', nickname, 'is_claim', claim_member_id is not null) order by joined_at)
                 from public.room_members where room_id = p_room and status = 'pending'), '[]') else '[]'::jsonb end,
    -- Apelidos de quem já saiu, para o histórico.
    'former', coalesce((select jsonb_object_agg(id, nickname) from public.room_members
                        where room_id = p_room and status in ('left', 'banned')), '{}'),
    'games', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'appid', g.steam_appid, 'name', g.name, 'platform', g.platform, 'max_players', g.max_players,
        'is_free', app.game_is_free(g), 'removed', g.removed_at is not null,
        'details', (select d.data from public.game_details d where d.appid = g.steam_appid),
        'favorite', exists (select 1 from public.favorites f where f.room_game_id = g.id and f.user_id = v_uid),
        'favorited_by', coalesce((select jsonb_agg(x.id) from public.favorites f
          join public.room_members x on x.user_id = f.user_id and x.room_id = p_room and x.status = 'active'
          where f.room_game_id = g.id), '[]'),
        'owners', coalesce((select jsonb_object_agg(x.id, app.ownership(x.user_id, g))
          from public.room_members x where x.room_id = p_room and x.status = 'active'), '{}'),
        'wins', (select count(*) from public.sessions ss join public.candidates c on c.id = ss.winner_candidate_id
                 where ss.room_id = p_room and ss.status = 'finished' and c.room_game_id = g.id)
      ) order by lower(g.name))
      from public.room_games g
      where g.room_id = p_room and (g.removed_at is null
        or exists (select 1 from public.candidates c where c.session_id = s.id and c.room_game_id = g.id))
    ), '[]'),
    'library', (select jsonb_build_object('steam_id', steam_id, 'persona', persona, 'status', status,
                  'game_count', game_count, 'synced_at', synced_at) from public.steam_links where user_id = v_uid),
    'session', case when s.id is not null then app.session_json(s, m.id) end
  );
end $$;

create function public.get_history(p_room uuid, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'mode', s.mode, 'finished_at', s.finished_at, 'secret', (s.config->>'secret')::boolean,
      'winner', (select g.name from public.candidates c join public.room_games g on g.id = c.room_game_id
                 where c.id = s.winner_candidate_id),
      'participants', coalesce((select jsonb_agg(x.nickname order by x.nickname) from public.session_participants p
                       join public.room_members x on x.id = p.member_id where p.session_id = s.id), '[]'),
      -- Soma de votos por jogo (nunca quem votou em quê).
      'tally', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'votes', t.n) order by t.n desc, t.name)
                 from (select g.name, count(*) n from public.votes v
                       join public.rounds rd on rd.id = v.round_id
                       join public.candidates c on c.id = v.candidate_id
                       join public.room_games g on g.id = c.room_game_id
                       where rd.session_id = s.id group by g.name) t), '[]')
    ) order by s.finished_at desc)
    from (select * from public.sessions where room_id = p_room and status = 'finished'
          order by finished_at desc offset greatest(p_offset, 0) limit 20) s
  ), '[]'::jsonb);
end $$;

create function public.get_stats(p_room uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.room_members := app.member(p_room);
begin
  return jsonb_build_object(
    'sessions', (select count(*) from public.sessions where room_id = p_room and status = 'finished'),
    'last_30_days', (select count(*) from public.sessions where room_id = p_room and status = 'finished'
                     and finished_at > now() - interval '30 days'),
    'top_winners', coalesce((select jsonb_agg(jsonb_build_object('label', name, 'value', n)) from (
        select g.name, count(*) n from public.sessions s
        join public.candidates c on c.id = s.winner_candidate_id join public.room_games g on g.id = c.room_game_id
        where s.room_id = p_room and s.status = 'finished' group by g.name order by n desc, g.name limit 5) t), '[]'),
    'top_voted', coalesce((select jsonb_agg(jsonb_build_object('label', name, 'value', n)) from (
        select g.name, count(*) n from public.votes v
        join public.rounds rd on rd.id = v.round_id join public.sessions s on s.id = rd.session_id
        join public.candidates c on c.id = v.candidate_id join public.room_games g on g.id = c.room_game_id
        where s.room_id = p_room and s.status = 'finished' group by g.name order by n desc, g.name limit 5) t), '[]'),
    -- Daqui para baixo, apenas sessões com voto público.
    'top_rejected', coalesce((select jsonb_agg(jsonb_build_object('label', name, 'value', n)) from (
        select g.name, count(*) n from public.swipes w
        join public.rounds rd on rd.id = w.round_id join public.sessions s on s.id = rd.session_id
        join public.candidates c on c.id = w.candidate_id join public.room_games g on g.id = c.room_game_id
        where s.room_id = p_room and s.status = 'finished' and not (s.config->>'secret')::boolean and w.value = 0
        group by g.name order by n desc, g.name limit 5) t), '[]'),
    'genres', coalesce((select jsonb_agg(jsonb_build_object('label', genre, 'value', n)) from (
        select genre, count(*) n from public.sessions s
        join public.candidates c on c.id = s.winner_candidate_id join public.room_games g on g.id = c.room_game_id
        join public.game_details d on d.appid = g.steam_appid
        cross join lateral jsonb_array_elements_text(coalesce(d.data->'genres', '[]')) genre
        where s.room_id = p_room and s.status = 'finished' group by genre order by n desc, genre limit 5) t), '[]'),
    'guessers', coalesce((select jsonb_agg(jsonb_build_object('label', nickname, 'value', n)) from (
        select x.nickname, count(distinct s.id) n from public.sessions s
        join public.rounds rd on rd.session_id = s.id
        join public.votes v on v.round_id = rd.id and v.candidate_id = s.winner_candidate_id
        join public.room_members x on x.id = v.member_id and x.status = 'active'
        where s.room_id = p_room and s.status = 'finished' and not (s.config->>'secret')::boolean
        group by x.id, x.nickname order by n desc, x.nickname limit 5) t), '[]'),
    'similar', coalesce((select jsonb_agg(jsonb_build_object('label', a || ' + ' || b, 'value', pct)) from (
        select xa.nickname a, xb.nickname b,
               round(100.0 * count(*) filter (where va.candidate_id = vb.candidate_id) / count(*)) pct
        from public.votes va
        join public.votes vb on vb.round_id = va.round_id and vb.slot = va.slot and vb.member_id > va.member_id
        join public.rounds rd on rd.id = va.round_id join public.sessions s on s.id = rd.session_id
        join public.room_members xa on xa.id = va.member_id and xa.status = 'active'
        join public.room_members xb on xb.id = vb.member_id and xb.status = 'active'
        where s.room_id = p_room and s.status = 'finished' and not (s.config->>'secret')::boolean
        group by xa.id, xa.nickname, xb.id, xb.nickname having count(*) >= 3
        order by pct desc, a, b limit 5) t), '[]')
  );
end $$;

-- Apaga os dados pessoais da identidade atual.
create function public.delete_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := app.uid();
  r record;
  v_next uuid;
  v_rooms uuid[];
begin
  select array_agg(room_id) into v_rooms from public.room_members where user_id = v_uid;
  for r in select id from public.rooms where host_id = v_uid for update loop
    select user_id into v_next from public.room_members
    where room_id = r.id and status = 'active' and user_id is not null and user_id <> v_uid order by joined_at limit 1;
    if v_next is null then delete from public.rooms where id = r.id;
    else update public.rooms set host_id = v_next where id = r.id;
    end if;
  end loop;
  delete from public.room_members where user_id = v_uid and status = 'pending';
  update public.room_members
    set status = 'left', nickname = 'Removido ' || substr(replace(id::text, '-', ''), 1, 6)
    where user_id = v_uid;
  delete from public.rate_limits where key like '%:' || v_uid;
  delete from auth.users where id = v_uid; -- em cascata: perfil, biblioteca, favoritos, posse
  perform app.notify(x) from unnest(v_rooms) x;
end $$;

-- Limpeza diária. Não apaga salas, membros nem histórico de sessões concluídas.
create function app.cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.rate_limits where window_start < now() - interval '2 days';
  update public.sessions set status = 'cancelled', finished_at = now()
    where status in ('lobby', 'voting') and created_at < now() - interval '1 day';
  delete from public.sessions where status = 'cancelled' and finished_at < now() - interval '30 days';
  delete from public.room_members where status = 'pending' and joined_at < now() - interval '7 days';
  delete from public.game_details where fetched_at < now() - interval '60 days';
  -- Identidades anônimas sem sala e paradas há 90 dias.
  delete from auth.users u
  where u.is_anonymous and u.created_at < now() - interval '90 days'
    and not exists (select 1 from public.room_members m where m.user_id = u.id)
    and not exists (select 1 from public.rooms r where r.host_id = u.id)
    and not exists (select 1 from public.profiles p where p.user_id = u.id and p.last_seen_at > now() - interval '90 days');
end $$;

-- Permissões: nada é executável por padrão; liberamos só as funções públicas.
revoke all on schema app from public;
revoke execute on all functions in schema app from public;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;

grant usage on schema app to authenticated;
grant execute on function app.can_access_topic(text) to authenticated;

-- Realtime: canal privado por sala. O navegador só recebe e registra presença.
create policy "membros recebem avisos da sala" on realtime.messages
  for select to authenticated using (app.can_access_topic(realtime.topic()));
create policy "membros registram presenca" on realtime.messages
  for insert to authenticated with check (extension = 'presence' and app.can_access_topic(realtime.topic()));

-- Agenda a limpeza quando o pg_cron estiver disponível (Supabase).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('party-gamer-cleanup', '17 6 * * *', 'select app.cleanup()');
  end if;
end $$;
