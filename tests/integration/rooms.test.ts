import { beforeAll, describe, expect, it } from "vitest";
import { createDb, makeRoom, makeSession, type TestDb } from "./db";

let db: TestDb;
beforeAll(async () => {
  db = await createDb();
});

describe("salas e identidade", () => {
  it("cria sala, guarda apenas o hash do código e deixa o criador como anfitrião", async () => {
    const room = await makeRoom(db, 0, 0);
    const state = await db.rpc(room.host, "get_room_state", { p_room: room.roomId });
    expect(state.me.is_host).toBe(true);
    const secret = await db.pg.query<{ recovery_hash: string }>(
      "select recovery_hash from public.room_secrets where room_id = $1", [room.roomId]);
    expect(secret.rows[0].recovery_hash).toHaveLength(64);
    expect(secret.rows[0].recovery_hash).not.toContain(room.recoveryCode);
    expect(room.invite).toHaveLength(10);
  });

  it("entra por convite e mantém a identidade ao voltar", async () => {
    const room = await makeRoom(db, 1, 0);
    const again = await db.rpc(room.users[1], "join_room", { p_code: room.invite.toLowerCase(), p_nickname: "Outro nome" });
    expect(again).toMatchObject({ ok: true, status: "active" });
    const state = await db.rpc(room.host, "get_room_state", { p_room: room.roomId });
    expect(state.members).toHaveLength(2);
  });

  it("recusa apelido repetido, sem diferenciar maiúsculas", async () => {
    const room = await makeRoom(db, 1, 0);
    const u = await db.user();
    const res = await db.rpc(u, "join_room", { p_code: room.invite, p_nickname: "  JOGADOR   1 " });
    expect(res).toMatchObject({ ok: false, can_claim: true });
  });

  it("permite reassumir um apelido só com aprovação do anfitrião", async () => {
    const room = await makeRoom(db, 1, 1);
    await db.rpc(room.users[1], "set_favorite", { p_room: room.roomId, p_game: room.gameIds[0], p_favorite: true });
    const novo = await db.user();
    const res = await db.rpc(novo, "join_room", { p_code: room.invite, p_nickname: "Jogador 1", p_claim: true });
    expect(res.status).toBe("pending");
    expect((await db.rpc(novo, "get_room_state", { p_room: room.roomId })).access).toBe("pending");
    const host = await db.rpc(room.host, "get_room_state", { p_room: room.roomId });
    await expect(db.rpc(room.users[1], "decide_member", { p_room: room.roomId, p_member: host.pending[0].id, p_approve: true }))
      .rejects.toThrow(/anfitrião/);
    await db.rpc(room.host, "decide_member", { p_room: room.roomId, p_member: host.pending[0].id, p_approve: true });
    const mine = await db.rpc(novo, "get_room_state", { p_room: room.roomId });
    expect(mine.access).toBe("member");
    expect(mine.games[0].favorite).toBe(true);
    expect((await db.rpc(room.users[1], "get_room_state", { p_room: room.roomId })).access).toBe("none");
  });

  it("respeita bloqueio, aprovação e expulsão", async () => {
    const room = await makeRoom(db, 1, 0);
    const u = await db.user();
    await db.rpc(room.host, "update_room", { p_room: room.roomId, p_patch: JSON.stringify({ entries_blocked: true }) });
    expect((await db.rpc(u, "join_room", { p_code: room.invite, p_nickname: "Novo" })).ok).toBe(false);
    await db.rpc(room.host, "update_room", {
      p_room: room.roomId, p_patch: JSON.stringify({ entries_blocked: false, approval_required: true }) });
    expect((await db.rpc(u, "join_room", { p_code: room.invite, p_nickname: "Novo" })).status).toBe("pending");
    const state = await db.rpc(room.host, "get_room_state", { p_room: room.roomId });
    const victim = state.members.find((m: { nickname: string }) => m.nickname === "Jogador 1");
    await db.rpc(room.host, "kick_member", { p_room: room.roomId, p_member: victim.id });
    expect((await db.rpc(room.users[1], "join_room", { p_code: room.invite, p_nickname: "Voltei" })).ok).toBe(false);
  });

  it("invalida o convite antigo ao regenerar", async () => {
    const room = await makeRoom(db, 0, 0);
    await db.rpc(room.host, "regenerate_invite", { p_room: room.roomId });
    const u = await db.user();
    expect((await db.rpc(u, "join_room", { p_code: room.invite, p_nickname: "Tarde" })).ok).toBe(false);
  });

  it("recupera o anfitrião e invalida o código usado", async () => {
    const room = await makeRoom(db, 1, 0);
    const novo = await db.user();
    const bad = await db.rpc(novo, "recover_host", { p_invite: room.invite, p_code: "ERRADO", p_nickname: "Anfitrião" });
    expect(bad.ok).toBe(false);
    const ok = await db.rpc(novo, "recover_host", {
      p_invite: room.invite, p_code: room.recoveryCode, p_nickname: "Anfitrião" });
    expect(ok.ok).toBe(true);
    expect(ok.recovery_code).not.toBe(room.recoveryCode);
    expect((await db.rpc(novo, "get_room_state", { p_room: room.roomId })).me.is_host).toBe(true);
    await expect(db.rpc(room.host, "regenerate_invite", { p_room: room.roomId })).rejects.toThrow();
    const reuse = await db.rpc(await db.user(), "recover_host", {
      p_invite: room.invite, p_code: room.recoveryCode, p_nickname: "Invasor" });
    expect(reuse.ok).toBe(false);
  });

  it("limita tentativas de recuperação (força bruta)", async () => {
    const room = await makeRoom(db, 0, 0);
    const attacker = await db.user();
    let last = { ok: true, error: "" };
    for (let i = 0; i < 6; i++) {
      last = await db.rpc(attacker, "recover_host", { p_invite: room.invite, p_code: "X" + i, p_nickname: "Mau" });
    }
    expect(last.error).toMatch(/Muitas tentativas/);
  });
});

describe("isolamento e permissões", () => {
  it("nega leitura e escrita direta em todas as tabelas", async () => {
    const room = await makeRoom(db, 0, 1);
    const tables = await db.pg.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
    expect(tables.rows.length).toBeGreaterThan(15);
    for (const { tablename } of tables.rows) {
      await expect(db.raw(room.host, `select * from public.${tablename}`)).rejects.toThrow(/permission denied/);
      await expect(db.raw(room.host, `delete from public.${tablename}`)).rejects.toThrow(/permission denied/);
    }
    await expect(db.raw(room.host, "select app.finish(gen_random_uuid(), gen_random_uuid())"))
      .rejects.toThrow(/permission denied/);
    const open = await db.pg.query<{ tablename: string }>(
      "select tablename from pg_tables t join pg_class c on c.oid = ('public.' || t.tablename)::regclass where schemaname = 'public' and not c.relrowsecurity");
    expect(open.rows).toEqual([]);
  });

  it("não deixa o papel anônimo executar nada", async () => {
    const r = await db.pg.query<{ n: number }>(
      `select count(*)::int n from pg_proc p join pg_namespace s on s.oid = p.pronamespace
       where s.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')`);
    expect(r.rows[0].n).toBe(0);
  });

  it("isola salas diferentes", async () => {
    const a = await makeRoom(db, 1, 3);
    const b = await makeRoom(db, 1, 3);
    expect((await db.rpc(b.users[1], "get_room_state", { p_room: a.roomId })).access).toBe("none");
    for (const [fn, args] of [
      ["add_room_game", { p_room: a.roomId, p_appid: null, p_name: "Intruso", p_platform: "gog" }],
      ["get_history", { p_room: a.roomId }],
      ["send_reaction", { p_room: a.roomId, p_emoji: "🔥" }],
    ] as const) {
      await expect(db.rpc(b.host, fn, args)).rejects.toThrow(/não participa/);
    }
    const s = await makeSession(db, a, "classic");
    const round = async () => {
      await db.rpc(a.host, "start_voting", { p_session: s.sessionId });
      return (await s.state()).rounds[0];
    };
    const rd = await round();
    await expect(db.rpc(b.host, "cast_vote", { p_round: rd.id, p_candidate: rd.candidate_ids[0] })).rejects.toThrow();
    await expect(db.rpc(b.host, "force_close_round", { p_round: rd.id })).rejects.toThrow();
    const topic = `select * from realtime.messages`;
    expect((await db.raw(a.users[1], topic, `room:${a.roomId}`)).length).toBeGreaterThan(0);
    expect(await db.raw(b.host, topic, `room:${a.roomId}`)).toHaveLength(0);
    await expect(db.raw(a.users[1],
      `insert into realtime.messages (topic, extension, event) values ('room:${a.roomId}', 'broadcast', 'changed')`,
      `room:${a.roomId}`)).rejects.toThrow(/row-level security/);
  });

  it("protege ações do anfitrião contra convidados", async () => {
    const room = await makeRoom(db, 1, 2);
    const guest = room.users[1];
    for (const [fn, args] of [
      ["update_room", { p_room: room.roomId, p_patch: "{}" }],
      ["create_session", { p_room: room.roomId, p_mode: "classic" }],
      ["delete_room", { p_room: room.roomId, p_confirm_name: "Sala Teste" }],
      ["regenerate_invite", { p_room: room.roomId }],
    ] as const) {
      await expect(db.rpc(guest, fn, args)).rejects.toThrow(/anfitrião/);
    }
  });

  it("deixa o anfitrião restringir quem adiciona e remove jogos", async () => {
    const room = await makeRoom(db, 1, 1);
    const guest = room.users[1];
    const args = { p_room: room.roomId, p_appid: null, p_name: "Do convidado", p_platform: "gog" };
    const id = await db.rpc(guest, "add_room_game", args);
    await db.rpc(guest, "remove_room_game", { p_room: room.roomId, p_game: id });
    await db.rpc(room.host, "update_room", {
      p_room: room.roomId, p_patch: JSON.stringify({ members_can_manage_games: false }) });
    await expect(db.rpc(guest, "add_room_game", args)).rejects.toThrow(/só o anfitrião/);
    await expect(db.rpc(guest, "remove_room_game", { p_room: room.roomId, p_game: room.gameIds[0] }))
      .rejects.toThrow(/só o anfitrião/);
  });

  it("apaga os dados pessoais e passa a sala adiante", async () => {
    const room = await makeRoom(db, 1, 1);
    await db.rpc(room.host, "delete_my_data");
    const state = await db.rpc(room.users[1], "get_room_state", { p_room: room.roomId });
    expect(state.me.is_host).toBe(true);
    expect(state.members).toHaveLength(1);
  });
});
