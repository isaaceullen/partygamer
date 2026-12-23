import "server-only";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Cliente com a chave secreta. Ignora RLS: use só no servidor. */
export function adminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  return key ? createClient(url, key, noSession) : null;
}

/** Valida o token do visitante no Supabase e devolve um cliente que age como ele. */
export async function authenticate(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  const client = createClient(url, publishable, {
    ...noSession,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await client.auth.getUser(token);
  return error || !data.user ? null : { user: data.user, client };
}

export const fail = (message: string, status = 400) => Response.json({ error: message }, { status });

/** Chamada à Steam com tempo limite. Erros não incluem a URL, que contém a chave. */
export async function steamFetch(target: URL) {
  let res: Response;
  try {
    res = await fetch(target, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  } catch {
    throw new Error("A Steam não respondeu.");
  }
  if (!res.ok) throw new Error(`A Steam respondeu com erro (${res.status}).`);
  return res.json();
}

export function webApi(path: string, params: Record<string, string>) {
  const target = new URL(`https://api.steampowered.com/${path}`);
  target.search = new URLSearchParams({ key: process.env.STEAM_API_KEY!, ...params }).toString();
  return steamFetch(target);
}
