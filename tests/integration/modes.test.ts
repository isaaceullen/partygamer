import { beforeAll, describe, expect, it } from "vitest";
import { createDb, makeRoom, makeSession, type TestDb } from "./db";

let db: TestDb;
beforeAll(async () => {
  db = await createDb();
});

const start = (room: { host: string }, sessionId: string) => db.rpc(room.host, "start_voting", { p_session: sessionId });
const vote = (uid: string, round: string, candidate: string, matchup: string | null = null) =>
  db.rpc(uid, "cast_vote", { p_round: round, p_candidate: candidate, p_matchup: matchup });

describe("votação clássica", () => {
  it("permite trocar o voto sem duplicar e encerra quando todos votam", async () => {
    const room = await makeRoom(db, 2, 3);
    const s = await makeSession(db, room, "classic");
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    const [a, b] = rd.candidate_ids;
    await vote(room.users[1], rd.id, b);
    await vote(room.users[1], rd.id, a);
    const mid = await s.state();
    expect(Object.values(mid.rounds[0].progress)).toEqual([1]);
    await vote(room.host, rd.id, a);
    await vote(room.users[2], rd.id, b);
    const end = await s.state();
    expect(end.status).toBe("finished");
    expect(end.winner_candidate_id).toBe(a);
    await expect(vote(room.host, rd.id, b)).rejects.toThrow(/encerrada/);
  });

  it("não revela votos secretos antes do fim", async () => {
    const room = await makeRoom(db, 2, 3);
    const s = await makeSession(db, room, "classic", { secret: true });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    await vote(room.users[1], rd.id, rd.candidate_ids[0]);
    const other = (await s.state(room.users[2])).rounds[0];
    expect(other.counts).toBeNull();
    expect(other.my_votes).toEqual({});
    expect(JSON.stringify(other.progress)).not.toContain(rd.candidate_ids[0]);
    await vote(room.users[2], rd.id, rd.candidate_ids[0]);
    await vote(room.host, rd.id, rd.candidate_ids[0]);
    const done = (await s.state(room.users[2])).rounds[0];
    expect(done.counts[rd.id][rd.candidate_ids[0]]).toBe(3);
    const stats = await db.rpc(room.host, "get_stats", { p_room: room.roomId });
    expect(stats.guessers).toEqual([]);
    expect(stats.similar).toEqual([]);
  });

  it("recusa voto de quem não confirmou presença", async () => {
    const room = await makeRoom(db, 1, 2);
    const s = await makeSession(db, room, "classic");
    await db.rpc(room.users[1], "set_presence", { p_session: s.sessionId, p_confirmed: false });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    await expect(vote(room.users[1], rd.id, rd.candidate_ids[0])).rejects.toThrow(/não está participando/);
  });

  it("encerra por tempo pelo relógio do banco, uma única vez", async () => {
    const room = await makeRoom(db, 1, 2);
    const s = await makeSession(db, room, "classic", { duration: 60 });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    await vote(room.host, rd.id, rd.candidate_ids[0]);
    await db.rpc(room.users[1], "advance_session", { p_session: s.sessionId });
    expect((await s.state()).status).toBe("voting");
    await db.pg.query("update public.rounds set closes_at = now() - interval '1 second' where id = $1", [rd.id]);
    await expect(vote(room.users[1], rd.id, rd.candidate_ids[1])).rejects.toThrow(/tempo acabou/);
    await db.rpc(room.users[1], "advance_session", { p_session: s.sessionId });
    const first = await s.state();
    await db.rpc(room.host, "advance_session", { p_session: s.sessionId });
    expect((await s.state()).finished_at).toBe(first.finished_at);
    expect(first.winner_candidate_id).toBe(rd.candidate_ids[0]);
  });

  it("aplica as três regras de empate", async () => {
    for (const tie of ["random", "runoff", "host"]) {
      const room = await makeRoom(db, 1, 3);
      const s = await makeSession(db, room, "classic", { tie });
      await start(room, s.sessionId);
      const rd = (await s.state()).rounds[0];
      const [a, b] = rd.candidate_ids;
      await vote(room.host, rd.id, a);
      await vote(room.users[1], rd.id, b);
      const after = await s.state();
      if (tie === "random") {
        expect([a, b]).toContain(after.winner_candidate_id);
      } else if (tie === "runoff") {
        expect(after.rounds).toHaveLength(2);
        expect(after.rounds[1].candidate_ids.sort()).toEqual([a, b].sort());
      } else {
        expect(after.rounds[0].status).toBe("tiebreak");
        await expect(db.rpc(room.users[1], "resolve_tie", { p_round: rd.id, p_candidate: a })).rejects.toThrow(/anfitrião/);
        await db.rpc(room.host, "resolve_tie", { p_round: rd.id, p_candidate: b });
        expect((await s.state()).winner_candidate_id).toBe(b);
      }
    }
  });

  it("não deixa convidado encerrar a votação nem a sessão", async () => {
    const room = await makeRoom(db, 1, 2);
    const s = await makeSession(db, room, "classic");
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    await expect(db.rpc(room.users[1], "force_close_round", { p_round: rd.id })).rejects.toThrow(/anfitrião/);
    await expect(db.rpc(room.users[1], "cancel_session", { p_session: s.sessionId })).rejects.toThrow(/anfitrião/);
  });
});

describe("roleta e caos", () => {
  it("sorteia no banco com chances iguais e exibe probabilidades", async () => {
    for (const mode of ["wheel", "chaos"]) {
      const room = await makeRoom(db, 1, 4);
      const s = await makeSession(db, room, mode);
      await start(room, s.sessionId);
      const st = await s.state();
      expect(st.status).toBe("finished");
      expect(Object.values(st.result.probabilities)).toEqual([0.25, 0.25, 0.25, 0.25]);
      expect(st.result.order).toContain(st.winner_candidate_id);
      expect((await s.state(room.users[1])).winner_candidate_id).toBe(st.winner_candidate_id);
      await start(room, s.sessionId); // repetir não sorteia de novo
      expect((await s.state()).winner_candidate_id).toBe(st.winner_candidate_id);
    }
  });

  it("pondera a roleta pelos votos", async () => {
    const room = await makeRoom(db, 2, 3);
    const s = await makeSession(db, room, "wheel", { wheel: "weighted" });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    const [a, b, c] = rd.candidate_ids;
    await vote(room.host, rd.id, a);
    await vote(room.users[1], rd.id, a);
    await vote(room.users[2], rd.id, b);
    const st = await s.state();
    expect(st.result.probabilities[a]).toBeCloseTo(0.6667, 3);
    expect(st.result.probabilities[c]).toBe(0);
    expect(st.winner_candidate_id).not.toBe(c);
  });
});

describe("battle royale", () => {
  it("roda até um campeão com número ímpar e folgas", async () => {
    const room = await makeRoom(db, 1, 5);
    const s = await makeSession(db, room, "battle");
    await start(room, s.sessionId);
    for (let guard = 0; guard < 10; guard++) {
      const st = await s.state();
      if (st.status !== "voting") break;
      const rd = st.rounds.at(-1);
      for (const mu of rd.matchups.filter((m: { b: string | null }) => m.b)) {
        for (const u of room.users) await vote(u, rd.id, mu.a, mu.id);
      }
    }
    const end = await s.state();
    expect(end.status).toBe("finished");
    expect(end.rounds.map((r: { matchups: unknown[] }) => r.matchups.length)).toEqual([3, 2, 1]);
    const byes = end.rounds.flatMap((r: { matchups: { a: string; b: string | null }[] }) =>
      r.matchups.filter((m) => !m.b).map((m) => m.a));
    expect(new Set(byes).size).toBe(byes.length);
  });

  it("deixa o anfitrião desempatar um confronto", async () => {
    const room = await makeRoom(db, 1, 2);
    const s = await makeSession(db, room, "battle", { tie: "host" });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    const mu = rd.matchups[0];
    await vote(room.host, rd.id, mu.a, mu.id);
    await vote(room.users[1], rd.id, mu.b, mu.id);
    expect((await s.state()).rounds[0].status).toBe("tiebreak");
    await db.rpc(room.host, "resolve_tie", { p_round: rd.id, p_candidate: mu.b, p_matchup: mu.id });
    expect((await s.state()).winner_candidate_id).toBe(mu.b);
  });
});

describe("match de jogos", () => {
  it("pontua sem tratar ausência como rejeição e faz a final", async () => {
    const room = await makeRoom(db, 2, 4);
    const s = await makeSession(db, room, "match", { close_when_all: false, duration: 0 });
    await start(room, s.sessionId);
    const rd = (await s.state()).rounds[0];
    const [a, b, c, d] = rd.candidate_ids;
    const swipe = (uid: string, cand: string, value: number) =>
      db.rpc(uid, "cast_swipe", { p_round: rd.id, p_candidate: cand, p_value: value });
    for (const u of room.users) await swipe(u, a, 2);
    await swipe(room.host, b, 2); // só uma resposta: média 1, mas menos "jogaria"
    for (const u of room.users) await swipe(u, c, 1);
    for (const u of room.users) await swipe(u, d, 0);
    await db.rpc(room.host, "force_close_round", { p_round: rd.id });
    const st = await s.state();
    expect(st.result.ranking.map((r: { id: string }) => r.id)).toEqual([a, b, c, d]);
    expect(st.result.ranking[0]).toMatchObject({ score: 1, love: 3, answered: 3 });
    expect(st.rounds[1].kind).toBe("final");
    expect(st.rounds[1].candidate_ids).toEqual([a, b, c]);
    for (const u of room.users) await vote(u, st.rounds[1].id, a);
    await db.rpc(room.host, "force_close_round", { p_round: st.rounds[1].id });
    expect((await s.state()).winner_candidate_id).toBe(a);
  });
});

describe("vetos, anti-repetição e filtros", () => {
  it("registra um veto por pessoa e nunca elimina todos os jogos", async () => {
    const room = await makeRoom(db, 2, 3);
    const s = await makeSession(db, room, "classic", { veto: true });
    const cands = (await s.state()).candidates.map((c: { id: string }) => c.id);
    for (const [i, u] of room.users.entries()) {
      await db.rpc(u, "veto_candidate", { p_session: s.sessionId, p_candidate: cands[i] });
    }
    await expect(db.rpc(room.host, "veto_candidate", { p_session: s.sessionId, p_candidate: cands[1] }))
      .rejects.toThrow(/já usou/);
    await start(room, s.sessionId);
    const st = await s.state();
    expect(st.rounds[0].candidate_ids).toHaveLength(2);
    expect(st.result.notes).toContain("veto_ignored");
  });

  it("exclui vencedores recentes e mostra o motivo", async () => {
    const room = await makeRoom(db, 0, 3);
    const first = await makeSession(db, room, "chaos");
    await start(room, first.sessionId);
    const f = await first.state();
    const won = f.candidates.find((c: { id: string }) => c.id === f.winner_candidate_id).game_id;
    const next = await makeSession(db, room, "chaos", { anti_repeat: "exclude" });
    await start(room, next.sessionId);
    const n = await next.state();
    expect(n.candidates.find((c: { game_id: string }) => c.game_id === won).excluded_reason).toBe("recent");
    const history = await db.rpc(room.host, "get_history", { p_room: room.roomId });
    expect(history).toHaveLength(2);
  });

  it("só o anfitrião exclui uma sessão, e ela deixa de contar", async () => {
    const room = await makeRoom(db, 1, 3);
    const s = await makeSession(db, room, "chaos");
    await start(room, s.sessionId);
    const remove = (uid: string) => db.rpc(uid, "delete_session", { p_session: s.sessionId });
    await expect(remove(room.users[1])).rejects.toThrow(/anfitrião/);
    await expect(remove(await db.user())).rejects.toThrow(/anfitrião/);
    await remove(room.host);
    expect(await db.rpc(room.host, "get_history", { p_room: room.roomId })).toHaveLength(0);
    expect((await db.rpc(room.host, "get_stats", { p_room: room.roomId })).sessions).toBe(0);
    const games = (await db.rpc(room.host, "get_room_state", { p_room: room.roomId })).games;
    expect(games.every((g: { wins: number }) => g.wins === 0)).toBe(true);
    await expect(remove(room.host)).rejects.toThrow(/não encontrada/);
  });

  it("filtra por jogos que todos possuem, sem presumir o desconhecido", async () => {
    const room = await makeRoom(db, 1, 3);
    for (const u of room.users) {
      for (const g of room.gameIds.slice(0, 2)) {
        await db.rpc(u, "set_ownership", { p_room: room.roomId, p_game: g, p_owns: true });
      }
    }
    const s = await makeSession(db, room, "classic", { only_all_own: true });
    await start(room, s.sessionId);
    const st = await s.state();
    expect(st.rounds[0].candidate_ids).toHaveLength(2);
    expect(st.candidates.filter((c: { excluded_reason: string }) => c.excluded_reason === "ownership")).toHaveLength(1);
  });

  it("limita reações", async () => {
    const room = await makeRoom(db, 0, 0);
    const react = () => db.rpc(room.host, "send_reaction", { p_room: room.roomId, p_emoji: "🎉" });
    for (let i = 0; i < 8; i++) await react();
    await expect(react()).rejects.toThrow(/Calma/);
  });
});
