// Banco Postgres em memória (PGlite) com uma imitação mínima do Supabase,
// para testar as migrations e as regras de segurança sem Docker nem nuvem.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";

const SHIM = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  -- O Supabase concede tudo por padrão; reproduzimos para provar que as migrations revogam.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    is_anonymous boolean not null default true,
    created_at timestamptz not null default now()
  );
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;

  create schema realtime;
  create table realtime.messages (id serial, topic text, extension text, event text, payload jsonb);
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as
    $$ select current_setting('realtime.topic', true) $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
    language sql security definer as
    $$ insert into realtime.messages (topic, extension, event, payload) values (topic, 'broadcast', event, payload) $$;
  grant usage on schema realtime to authenticated;
  grant select, insert on realtime.messages to authenticated;
  grant usage on sequence realtime.messages_id_seq to authenticated;
`;

const MIGRATIONS = join(process.cwd(), "supabase", "migrations");

export type TestDb = Awaited<ReturnType<typeof createDb>>;

export async function createDb() {
  const pg = await PGlite.create({ extensions: { pg_trgm } });
  await pg.exec(SHIM);
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await pg.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }

  async function user() {
    const r = await pg.query<{ id: string }>("insert into auth.users default values returning id");
    return r.rows[0].id;
  }

  /** Chama uma função como o navegador faria: papel authenticated e o usuário do JWT. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function rpc<T = any>(uid: string, fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const keys = Object.keys(args);
    const sql = `select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")}) as r`;
    return pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      await tx.exec("set local role authenticated");
      const res = await tx.query<{ r: T }>(sql, keys.map((k) => args[k]));
      return res.rows[0].r;
    });
  }

  /** SQL livre com o papel do navegador (para tentar burlar as regras). */
  async function raw(uid: string, sql: string, topic = "") {
    return pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
      await tx.query("select set_config('realtime.topic', $1, true)", [topic]);
      await tx.exec("set local role authenticated");
      return (await tx.query(sql)).rows;
    });
  }

  return { pg, user, rpc, raw };
}

/** Cria uma sala com anfitrião, N convidados e G jogos manuais. */
export async function makeRoom(db: TestDb, guests = 2, games = 4) {
  const host = await db.user();
  const created = await db.rpc(host, "create_room", { p_name: "Sala Teste", p_nickname: "Anfitrião" });
  const roomId: string = created.room_id;
  const state = await db.rpc(host, "get_room_state", { p_room: roomId });
  const invite: string = state.room.invite_code;
  const users = [host];
  for (let i = 1; i <= guests; i++) {
    const u = await db.user();
    await db.rpc(u, "join_room", { p_code: invite, p_nickname: `Jogador ${i}` });
    users.push(u);
  }
  const gameIds: string[] = [];
  for (let i = 1; i <= games; i++) {
    gameIds.push(
      await db.rpc(host, "add_room_game", { p_room: roomId, p_appid: null, p_name: `Jogo ${i}`, p_platform: "epic" }),
    );
  }
  return { roomId, invite, host, users, gameIds, recoveryCode: created.recovery_code as string };
}

/** Abre uma sessão com todos presentes e todos os jogos como candidatos. */
export async function makeSession(
  db: TestDb,
  room: Awaited<ReturnType<typeof makeRoom>>,
  mode: string,
  config: Record<string, unknown> = {},
) {
  const sessionId: string = await db.rpc(room.host, "create_session", {
    p_room: room.roomId,
    p_mode: mode,
    p_config: JSON.stringify(config),
  });
  for (const u of room.users.slice(1)) await db.rpc(u, "set_presence", { p_session: sessionId, p_confirmed: true });
  for (const g of room.gameIds) await db.rpc(room.host, "add_candidate", { p_session: sessionId, p_game: g });
  const state = async (uid = room.host) => (await db.rpc(uid, "get_room_state", { p_room: room.roomId })).session;
  return { sessionId, state };
}
