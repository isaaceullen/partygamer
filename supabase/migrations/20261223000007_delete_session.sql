-- O anfitrião pode excluir uma sessão concluída. Votos, rodadas e candidatos saem junto (cascade),
-- e histórico, estatísticas, vitórias e anti-repetição passam a ignorá-la.
create function public.delete_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  select room_id into v_room from public.sessions where id = p_session and status = 'finished';
  if not found then raise exception 'Sessão não encontrada.'; end if;
  perform app.host(v_room);
  delete from public.sessions where id = p_session;
  perform app.notify(v_room);
end $$;
revoke execute on function public.delete_session(uuid) from public, anon;
grant execute on function public.delete_session(uuid) to authenticated;
