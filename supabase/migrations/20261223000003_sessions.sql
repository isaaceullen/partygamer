-- Sessões de votação e os cinco modos. O resultado é sempre decidido aqui.

-- Normaliza a configuração, aceitando apenas valores conhecidos.
create function app.clean_config(c jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'secret', coalesce((c->>'secret')::boolean, false),
    'duration', greatest(0, least(coalesce((c->>'duration')::int, 60), 600)),
    'close_when_all', coalesce((c->>'close_when_all')::boolean, true),
    'tie', case when c->>'tie' in ('random', 'runoff', 'host') then c->>'tie' else 'random' end,
    'wheel', case when c->>'wheel' = 'weighted' then 'weighted' else 'equal' end,
    'final_vote', coalesce((c->>'final_vote')::boolean, true),
    'veto', coalesce((c->>'veto')::boolean, false),
    'anti_repeat', case when c->>'anti_repeat' in ('exclude', 'deprioritize') then c->>'anti_repeat' else 'off' end,
    'recent_count', greatest(1, least(coalesce((c->>'recent_count')::int, 3), 20)),
    'only_free', coalesce((c->>'only_free')::boolean, false),
    'only_all_own', coalesce((c->>'only_all_own')::boolean, false),
    'fits_players', coalesce((c->>'fits_players')::boolean, false)
  )
$$;

-- Situação de posse de um jogo: confirmed | declared | declared_not | not_in_library | unknown
create function app.ownership(p_user uuid, p_game public.room_games) returns text
language sql stable set search_path = '' as $$
  select case
    when p_game.steam_appid is not null and exists
      (select 1 from public.library_games l where l.user_id = p_user and l.appid = p_game.steam_appid) then 'confirmed'
    when (select d.owns from public.declared_ownership d where d.user_id = p_user and d.room_game_id = p_game.id) then 'declared'
    when exists (select 1 from public.declared_ownership d where d.user_id = p_user and d.room_game_id = p_game.id) then 'declared_not'
    when p_game.steam_appid is not null and exists
      (select 1 from public.steam_links s where s.user_id = p_user and s.status = 'ok') then 'not_in_library'
    else 'unknown'
  end
$$;

create function app.game_is_free(g public.room_games) returns boolean
language sql stable set search_path = '' as $$
  select coalesce(g.is_free, (select (d.data->>'is_free')::boolean from public.game_details d where d.appid = g.steam_appid))
$$;

-- Jogos vencedores das últimas N sessões da sala.
create function app.recent_games(p_room uuid, p_count int) returns setof uuid
language sql stable set search_path = '' as $$
  select c.room_game_id
  from (select winner_candidate_id from public.sessions
        where room_id = p_room and status = 'finished' and winner_candidate_id is not null
        order by finished_at desc limit p_count) s
  join public.candidates c on c.id = s.winner_candidate_id
$$;

create function app.is_recent(p_session public.sessions, p_candidate uuid) returns boolean
language sql stable set search_path = '' as $$
  select p_session.config->>'anti_repeat' = 'deprioritize' and exists (
    select 1 from public.candidates c
    where c.id = p_candidate
      and c.room_game_id in (select app.recent_games(p_session.room_id, (p_session.config->>'recent_count')::int))
  )
$$;

-- Sorteio ponderado. Recebe ids e pesos; devolve o sorteado e as probabilidades usadas.
create function app.draw(p_ids uuid[], p_weights double precision[], out winner uuid, out probs jsonb)
language plpgsql volatile set search_path = '' as $$
declare
  total double precision := 0;
  acc double precision := 0;
  pick double precision;
  i int;
begin
  for i in 1 .. array_length(p_ids, 1) loop total := total + p_weights[i]; end loop;
  if total <= 0 then
    p_weights := array_fill(1::double precision, array[array_length(p_ids, 1)]);
    total := array_length(p_ids, 1);
  end if;
  probs := '{}'::jsonb;
  pick := app.random() * total;
  for i in 1 .. array_length(p_ids, 1) loop
    probs := probs || jsonb_build_object(p_ids[i]::text, round((p_weights[i] / total)::numeric, 4));
    acc := acc + p_weights[i];
    if winner is null and pick < acc then winner := p_ids[i]; end if;
  end loop;
end $$;

create function app.finish(p_session uuid, p_winner uuid, p_extra jsonb default '{}'::jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  update public.sessions set
    status = 'finished',
    winner_candidate_id = p_winner,
    finished_at = now(),
    result = result || p_extra || jsonb_build_object('reveal_at', now() + interval '5 seconds')
  where id = p_session and status = 'voting';
end $$;

create function app.draw_and_finish(p_session public.sessions, p_ids uuid[], p_votes uuid default null) returns void
language plpgsql set search_path = '' as $$
declare
  w double precision[] := '{}';
  c uuid;
  v double precision;
  d record;
begin
  foreach c in array p_ids loop
    if p_votes is null then v := 1;
    else select count(*) into v from public.votes where round_id = p_votes and candidate_id = c;
    end if;
    if app.is_recent(p_session, c) then v := v * 0.5; end if;
    w := w || v;
  end loop;
  d := app.draw(p_ids, w);
  perform app.finish(p_session.id, d.winner, jsonb_build_object('probabilities', d.probs, 'order', to_jsonb(p_ids)));
end $$;

create function app.new_round(p_session public.sessions, p_kind text, p_ids uuid[], p_data jsonb default '{}'::jsonb)
returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_dur int := (p_session.config->>'duration')::int;
  -- O Match precisa de mais tempo: um prazo por jogo.
  v_secs int := case when p_kind = 'swipe' then v_dur * greatest(1, array_length(p_ids, 1) / 4) else v_dur end;
begin
  insert into public.rounds (session_id, number, kind, candidate_ids, data, closes_at)
  values (p_session.id,
          (select coalesce(max(number), 0) + 1 from public.rounds where session_id = p_session.id),
          p_kind, p_ids, p_data,
          case when v_dur > 0 then now() + make_interval(secs => v_secs) end)
  returning id into v_id;
  return v_id;
end $$;

create function app.new_battle_round(p_session public.sessions, p_ids uuid[]) returns void
language plpgsql set search_path = '' as $$
declare
  v_round uuid := app.new_round(p_session, 'battle', p_ids);
  ids uuid[] := p_ids;
  n int := array_length(p_ids, 1);
  v_bye uuid;
  i int := 1;
  pos int := 1;
begin
  if n % 2 = 1 then
    -- A folga vai para quem ainda não folgou nesta sessão.
    select x into v_bye from unnest(ids) with ordinality as u(x, o)
    order by (select count(*) from public.matchups mu join public.rounds r on r.id = mu.round_id
              where r.session_id = p_session.id and mu.b_id is null and mu.a_id = x), o desc
    limit 1;
    ids := array_remove(ids, v_bye);
  end if;
  while i < coalesce(array_length(ids, 1), 0) loop
    insert into public.matchups (round_id, position, a_id, b_id) values (v_round, pos, ids[i], ids[i + 1]);
    i := i + 2;
    pos := pos + 1;
  end loop;
  if v_bye is not null then
    insert into public.matchups (round_id, position, a_id, b_id, winner_id) values (v_round, pos, v_bye, null, v_bye);
  end if;
end $$;

-- Passa o Battle Royale adiante quando todos os confrontos têm vencedor.
create function app.battle_advance(p_session public.sessions, p_round uuid) returns void
language plpgsql set search_path = '' as $$
declare winners uuid[];
begin
  if exists (select 1 from public.matchups where round_id = p_round and winner_id is null) then return; end if;
  update public.rounds set status = 'closed' where id = p_round;
  select array_agg(winner_id order by position) into winners from public.matchups where round_id = p_round;
  if array_length(winners, 1) = 1 then
    perform app.finish(p_session.id, winners[1]);
  else
    perform app.new_battle_round(p_session, winners);
  end if;
end $$;

-- Encerra a rodada aberta. Idempotente: chamadas repetidas não fazem nada.
create function app.close_round(p_round uuid) returns void
language plpgsql set search_path = '' as $$
declare
  rd public.rounds;
  s public.sessions;
  mu public.matchups;
  va int;
  vb int;
  tied uuid[];
  preferred uuid[];
  d record;
  ranking jsonb;
begin
  select * into rd from public.rounds where id = p_round;
  select * into s from public.sessions where id = rd.session_id for update;
  select * into rd from public.rounds where id = p_round for update;
  if rd.status <> 'open' or s.status <> 'voting' then return; end if;

  if rd.kind = 'battle' then
    for mu in select * from public.matchups where round_id = p_round and winner_id is null loop
      select count(*) filter (where candidate_id = mu.a_id), count(*) filter (where candidate_id = mu.b_id)
        into va, vb from public.votes where round_id = p_round and slot = mu.id;
      if va <> vb then
        update public.matchups set winner_id = case when va > vb then mu.a_id else mu.b_id end where id = mu.id;
      elsif s.config->>'tie' <> 'host' then
        update public.matchups set winner_id = case
          when app.is_recent(s, mu.a_id) and not app.is_recent(s, mu.b_id) then mu.b_id
          when app.is_recent(s, mu.b_id) and not app.is_recent(s, mu.a_id) then mu.a_id
          when app.random() < 0.5 then mu.a_id else mu.b_id end
        where id = mu.id;
      end if;
    end loop;
    if exists (select 1 from public.matchups where round_id = p_round and winner_id is null) then
      update public.rounds set status = 'tiebreak' where id = p_round;
    else
      perform app.battle_advance(s, p_round);
    end if;
    return;
  end if;

  if rd.kind = 'swipe' then
    update public.rounds set status = 'closed' where id = p_round;
    -- Jogaria = 2, Talvez = 1, Não jogaria = 0. Sem resposta não entra na média.
    select jsonb_agg(to_jsonb(t) order by t.score desc, t.love desc, t.answered desc, t.recent, t.r) into ranking
    from (
      select c as id,
        coalesce(round((sum(w.value)::numeric / nullif(2 * count(w.value), 0)), 4), 0) as score,
        count(*) filter (where w.value = 2) as love,
        count(*) filter (where w.value = 1) as maybe,
        count(*) filter (where w.value = 0) as no,
        count(w.value) as answered,
        app.is_recent(s, c) as recent,
        app.random() as r
      from unnest(rd.candidate_ids) as c
      left join public.swipes w on w.round_id = p_round and w.candidate_id = c
      group by c
    ) t;
    select jsonb_agg(e - 'r' - 'recent') into ranking from jsonb_array_elements(ranking) e;
    update public.sessions set result = result || jsonb_build_object('ranking', ranking) where id = s.id;
    if (s.config->>'final_vote')::boolean and jsonb_array_length(ranking) >= 2 then
      select array_agg((e->>'id')::uuid order by o) into tied
      from jsonb_array_elements(ranking) with ordinality as x(e, o) where o <= 3;
      perform app.new_round(s, 'final', tied);
    else
      perform app.finish(s.id, (ranking->0->>'id')::uuid);
    end if;
    return;
  end if;

  -- Votação clássica, final do Match e votação da roleta ponderada.
  update public.rounds set status = 'closed' where id = p_round;
  if s.mode = 'wheel' then
    perform app.draw_and_finish(s, rd.candidate_ids, p_round);
    return;
  end if;

  with tally as (
    select c, (select count(*) from public.votes v where v.round_id = p_round and v.candidate_id = c) as n
    from unnest(rd.candidate_ids) as c
  )
  select array_agg(c) into tied from tally where n = (select max(n) from tally);

  if array_length(tied, 1) = 1 then
    perform app.finish(s.id, tied[1]);
    return;
  end if;
  select array_agg(c) into preferred from unnest(tied) as c where not app.is_recent(s, c);
  tied := coalesce(preferred, tied);
  if array_length(tied, 1) = 1 then
    perform app.finish(s.id, tied[1], jsonb_build_object('tie', 'recent'));
  elsif s.config->>'tie' = 'runoff' and not coalesce((rd.data->>'runoff')::boolean, false) then
    perform app.new_round(s, rd.kind, tied, '{"runoff": true}');
  elsif s.config->>'tie' = 'host' then
    update public.rounds set status = 'tiebreak', data = data || jsonb_build_object('tied', to_jsonb(tied)) where id = p_round;
  else
    d := app.draw(tied, array_fill(1::double precision, array[array_length(tied, 1)]));
    perform app.finish(s.id, d.winner, jsonb_build_object('tie', 'random', 'tied', to_jsonb(tied)));
  end if;
end $$;

create function app.round_complete(p_round uuid) returns boolean
language plpgsql stable set search_path = '' as $$
declare
  rd public.rounds;
  people int;
  needed int;
  done int;
begin
  select * into rd from public.rounds where id = p_round;
  select count(*) into people from public.session_participants where session_id = rd.session_id;
  if rd.kind = 'swipe' then
    needed := people * array_length(rd.candidate_ids, 1);
    select count(*) into done from public.swipes w join public.session_participants p
      on p.session_id = rd.session_id and p.member_id = w.member_id where w.round_id = p_round;
  else
    needed := people * case when rd.kind = 'battle'
      then (select count(*) from public.matchups where round_id = p_round and b_id is not null) else 1 end;
    select count(*) into done from public.votes v join public.session_participants p
      on p.session_id = rd.session_id and p.member_id = v.member_id where v.round_id = p_round;
  end if;
  return done >= needed;
end $$;

create function public.create_session(p_room uuid, p_mode text, p_config jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms := app.host(p_room);
  v_id uuid;
begin
  if exists (select 1 from public.sessions where room_id = p_room and status in ('lobby', 'voting')) then
    raise exception 'Já existe uma sessão em andamento.';
  end if;
  if not app.rate_ok('session:' || p_room, 30, interval '1 hour') then
    raise exception 'Muitas sessões em pouco tempo. Aguarde.';
  end if;
  insert into public.sessions (room_id, mode, config)
  values (p_room, p_mode, app.clean_config(r.defaults || coalesce(p_config, '{}'::jsonb)))
  returning id into v_id;
  insert into public.session_participants (session_id, member_id)
  select v_id, id from public.room_members where room_id = p_room and user_id = r.host_id;
  perform app.notify(p_room);
  return v_id;
end $$;

-- Busca e trava a sessão, garantindo que o usuário é membro da sala dela.
create function app.session(p_session uuid) returns public.sessions
language plpgsql set search_path = '' as $$
declare s public.sessions;
begin
  select * into s from public.sessions where id = p_session for update;
  if not found then raise exception 'Sessão não encontrada.'; end if;
  perform app.member(s.room_id);
  return s;
end $$;

create function public.configure_session(p_session uuid, p_mode text, p_config jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions := app.session(p_session);
begin
  perform app.host(s.room_id);
  if s.status <> 'lobby' then raise exception 'A votação já começou.'; end if;
  update public.sessions set mode = p_mode, config = app.clean_config(config || coalesce(p_config, '{}'::jsonb))
  where id = p_session;
  if not coalesce((p_config->>'veto')::boolean, (s.config->>'veto')::boolean) then
    delete from public.vetoes where session_id = p_session;
  end if;
  perform app.notify(s.room_id);
end $$;

create function public.cancel_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.sessions := app.session(p_session);
begin
  perform app.host(s.room_id);
  update public.sessions set status = 'cancelled', finished_at = now()
  where id = p_session and status in ('lobby', 'voting');
  perform app.notify(s.room_id);
end $$;

create function public.set_presence(p_session uuid, p_confirmed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  m public.room_members := app.member(s.room_id);
begin
  if s.status <> 'lobby' then raise exception 'A votação já começou.'; end if;
  if p_confirmed then
    insert into public.session_participants (session_id, member_id) values (p_session, m.id) on conflict do nothing;
  else
    delete from public.session_participants where session_id = p_session and member_id = m.id;
    delete from public.vetoes where session_id = p_session and member_id = m.id;
  end if;
  perform app.notify(s.room_id);
end $$;

create function public.add_candidate(p_session uuid, p_game uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  m public.room_members := app.member(s.room_id);
begin
  if s.status <> 'lobby' then raise exception 'A votação já começou.'; end if;
  if not exists (select 1 from public.room_games where id = p_game and room_id = s.room_id and removed_at is null) then
    raise exception 'Jogo não encontrado no catálogo da sala.';
  end if;
  if (select count(*) from public.candidates where session_id = p_session) >= 32 then
    raise exception 'O limite é de 32 jogos por sessão.';
  end if;
  insert into public.candidates (session_id, room_game_id, suggested_by) values (p_session, p_game, m.id)
  on conflict (session_id, room_game_id) do nothing;
  perform app.notify(s.room_id);
end $$;

create function public.remove_candidate(p_session uuid, p_candidate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  m public.room_members := app.member(s.room_id);
begin
  if s.status <> 'lobby' then raise exception 'A votação já começou.'; end if;
  delete from public.candidates c
  where c.id = p_candidate and c.session_id = p_session
    and (c.suggested_by = m.id or exists (select 1 from public.rooms r where r.id = s.room_id and r.host_id = m.user_id));
  if not found then raise exception 'Só quem sugeriu ou o anfitrião pode remover.'; end if;
  perform app.notify(s.room_id);
end $$;

create function public.veto_candidate(p_session uuid, p_candidate uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  m public.room_members := app.member(s.room_id);
begin
  if s.status <> 'lobby' or not (s.config->>'veto')::boolean then raise exception 'O veto não está disponível.'; end if;
  if not exists (select 1 from public.session_participants where session_id = p_session and member_id = m.id) then
    raise exception 'Confirme presença antes de vetar.';
  end if;
  if not exists (select 1 from public.candidates where id = p_candidate and session_id = p_session) then
    raise exception 'Jogo não encontrado.';
  end if;
  if exists (select 1 from public.vetoes where session_id = p_session and member_id = m.id) then
    raise exception 'Você já usou seu veto nesta sessão.';
  end if;
  insert into public.vetoes (session_id, member_id, candidate_id) values (p_session, m.id, p_candidate);
  perform app.notify(s.room_id);
end $$;

create function public.start_voting(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  ids uuid[];
  v_veto record;
  v_total int;
  v_vetoed uuid[] := '{}';
  v_notes text[] := '{}';
  v_people int;
begin
  perform app.host(s.room_id);
  if s.status <> 'lobby' then return; end if; -- clique duplo não faz nada
  select count(*) into v_people from public.session_participants where session_id = p_session;
  if v_people < 1 then raise exception 'Ninguém confirmou presença.'; end if;

  update public.candidates set excluded_reason = null where session_id = p_session;

  -- Filtros de elegibilidade, sempre registrados e exibidos.
  update public.candidates c set excluded_reason = case
    when (s.config->>'only_free')::boolean and app.game_is_free(g) is not true then 'free'
    when (s.config->>'only_all_own')::boolean and app.game_is_free(g) is not true and exists (
      select 1 from public.session_participants p join public.room_members m on m.id = p.member_id
      where p.session_id = p_session and app.ownership(m.user_id, g) not in ('confirmed', 'declared')) then 'ownership'
    when (s.config->>'fits_players')::boolean and g.max_players < v_people then 'players'
  end
  from public.room_games g where g.id = c.room_game_id and c.session_id = p_session;

  if (select count(*) from public.candidates where session_id = p_session and excluded_reason is null) < 2 then
    raise exception 'Menos de 2 jogos passam pelos filtros. Adicione jogos ou desative um filtro.';
  end if;

  -- Anti-repetição: se sobrar menos de 2, o filtro é ignorado e isso é avisado.
  if s.config->>'anti_repeat' = 'exclude' then
    select count(*) into v_total from public.candidates
    where session_id = p_session and excluded_reason is null
      and room_game_id not in (select app.recent_games(s.room_id, (s.config->>'recent_count')::int));
    if v_total >= 2 then
      update public.candidates set excluded_reason = 'recent'
      where session_id = p_session and excluded_reason is null
        and room_game_id in (select app.recent_games(s.room_id, (s.config->>'recent_count')::int));
    else
      v_notes := v_notes || 'anti_repeat_ignored'::text;
    end if;
  end if;

  -- Vetos em ordem de registro; os que deixariam menos de 2 jogos são anulados.
  if (s.config->>'veto')::boolean then
    for v_veto in
      select v.candidate_id from public.vetoes v
      join public.session_participants p on p.session_id = v.session_id and p.member_id = v.member_id
      where v.session_id = p_session order by v.created_at
    loop
      continue when v_veto.candidate_id = any (v_vetoed);
      select count(*) into v_total from public.candidates
      where session_id = p_session and excluded_reason is null and id <> v_veto.candidate_id;
      if v_total >= 2 then
        update public.candidates set excluded_reason = 'veto' where id = v_veto.candidate_id and excluded_reason is null;
        v_vetoed := v_vetoed || v_veto.candidate_id;
      else
        v_notes := v_notes || 'veto_ignored'::text;
      end if;
    end loop;
  end if;

  select array_agg(id order by app.random()) into ids
  from public.candidates where session_id = p_session and excluded_reason is null;

  update public.sessions set status = 'voting', started_at = now(),
    result = jsonb_build_object('notes', to_jsonb(v_notes))
  where id = p_session
  returning * into s;

  if s.mode = 'chaos' or (s.mode = 'wheel' and s.config->>'wheel' = 'equal') then
    perform app.draw_and_finish(s, ids);
  elsif s.mode = 'battle' then
    perform app.new_battle_round(s, ids);
  elsif s.mode = 'match' then
    perform app.new_round(s, 'swipe', ids);
  else
    perform app.new_round(s, 'classic', ids);
  end if;
  perform app.notify(s.room_id);
end $$;

-- Confere se o usuário pode votar nesta rodada agora. Trava a sessão.
create function app.voter(p_round uuid) returns table (member_id uuid, room_id uuid, session_id uuid)
language plpgsql set search_path = '' as $$
declare
  rd public.rounds;
  s public.sessions;
  m public.room_members;
begin
  select * into rd from public.rounds where id = p_round;
  if not found then raise exception 'Rodada não encontrada.'; end if;
  s := app.session(rd.session_id);
  m := app.member(s.room_id);
  select * into rd from public.rounds where id = p_round;
  if s.status <> 'voting' or rd.status <> 'open' then raise exception 'Esta votação já foi encerrada.'; end if;
  if rd.closes_at is not null and clock_timestamp() > rd.closes_at then raise exception 'O tempo acabou.'; end if;
  if not exists (select 1 from public.session_participants p where p.session_id = s.id and p.member_id = m.id) then
    raise exception 'Você não está participando desta sessão.';
  end if;
  return query select m.id, s.room_id, s.id;
end $$;

create function public.cast_vote(p_round uuid, p_candidate uuid, p_matchup uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  rd public.rounds;
  s public.sessions;
begin
  select * into v from app.voter(p_round);
  select * into rd from public.rounds where id = p_round;
  if rd.kind = 'swipe' then raise exception 'Voto inválido.'; end if;
  if rd.kind = 'battle' then
    if not exists (select 1 from public.matchups where id = p_matchup and round_id = p_round
                   and b_id is not null and p_candidate in (a_id, b_id)) then
      raise exception 'Voto inválido.';
    end if;
  elsif not p_candidate = any (rd.candidate_ids) or p_matchup is not null then
    raise exception 'Voto inválido.';
  end if;
  insert into public.votes (round_id, slot, member_id, candidate_id)
  values (p_round, coalesce(p_matchup, p_round), v.member_id, p_candidate)
  on conflict (round_id, slot, member_id) do update set candidate_id = excluded.candidate_id;
  select * into s from public.sessions where id = v.session_id;
  if (s.config->>'close_when_all')::boolean and app.round_complete(p_round) then
    perform app.close_round(p_round);
  end if;
  perform app.notify(v.room_id);
end $$;

create function public.cast_swipe(p_round uuid, p_candidate uuid, p_value int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  rd public.rounds;
  s public.sessions;
begin
  select * into v from app.voter(p_round);
  select * into rd from public.rounds where id = p_round;
  if rd.kind <> 'swipe' or not p_candidate = any (rd.candidate_ids) or p_value not between 0 and 2 then
    raise exception 'Voto inválido.';
  end if;
  insert into public.swipes (round_id, member_id, candidate_id, value)
  values (p_round, v.member_id, p_candidate, p_value)
  on conflict (round_id, member_id, candidate_id) do update set value = excluded.value;
  select * into s from public.sessions where id = v.session_id;
  if (s.config->>'close_when_all')::boolean and app.round_complete(p_round) then
    perform app.close_round(p_round);
  end if;
  perform app.notify(v.room_id);
end $$;

-- Qualquer membro pode chamar; só encerra se o prazo venceu pelo relógio do banco.
create function public.advance_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.sessions := app.session(p_session);
  v_round uuid;
begin
  select id into v_round from public.rounds
  where session_id = p_session and status = 'open' and closes_at <= clock_timestamp();
  if v_round is null then return; end if;
  perform app.close_round(v_round);
  perform app.notify(s.room_id);
end $$;

create function public.force_close_round(p_round uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  rd public.rounds;
  s public.sessions;
begin
  select * into rd from public.rounds where id = p_round;
  if not found then raise exception 'Rodada não encontrada.'; end if;
  s := app.session(rd.session_id);
  perform app.host(s.room_id);
  perform app.close_round(p_round);
  perform app.notify(s.room_id);
end $$;

create function public.resolve_tie(p_round uuid, p_candidate uuid, p_matchup uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  rd public.rounds;
  s public.sessions;
begin
  select * into rd from public.rounds where id = p_round;
  if not found then raise exception 'Rodada não encontrada.'; end if;
  s := app.session(rd.session_id);
  perform app.host(s.room_id);
  select * into rd from public.rounds where id = p_round;
  if s.status <> 'voting' or rd.status <> 'tiebreak' then return; end if;
  if rd.kind = 'battle' then
    update public.matchups set winner_id = p_candidate
    where id = p_matchup and round_id = p_round and winner_id is null and p_candidate in (a_id, b_id);
    if not found then raise exception 'Escolha inválida.'; end if;
    perform app.battle_advance(s, p_round);
  else
    if not coalesce(rd.data->'tied' ? p_candidate::text, false) then raise exception 'Escolha inválida.'; end if;
    update public.rounds set status = 'closed' where id = p_round;
    perform app.finish(s.id, p_candidate, jsonb_build_object('tie', 'host', 'tied', rd.data->'tied'));
  end if;
  perform app.notify(s.room_id);
end $$;
