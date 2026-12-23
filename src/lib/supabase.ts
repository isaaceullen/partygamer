"use client";

import { createBrowserClient } from "@supabase/ssr";

// A sessão anônima fica em cookie. Quem decide quem você é é sempre o servidor, pelo token.
export const supabase = () =>
  createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );

function friendly(message: string) {
  if (/anonymous sign-ins are disabled/i.test(message)) return "O login anônimo está desligado no Supabase (veja o manual de configuração).";
  if (/rate limit/i.test(message)) return "Muitas entradas a partir desta rede. Aguarde alguns minutos.";
  if (/captcha/i.test(message)) return "A verificação anti-robô falhou. Tente de novo.";
  if (/failed to fetch|network/i.test(message)) return "Sem conexão com o servidor.";
  return message;
}

export async function hasSession() {
  return !!(await supabase().auth.getSession()).data.session;
}

/** Cria a identidade anônima se ainda não existir. */
export async function ensureSession(captchaToken?: string) {
  if (await hasSession()) return;
  const { error } = await supabase().auth.signInAnonymously({ options: { captchaToken } });
  if (error) throw new Error(friendly(error.message));
}

/** Chama uma função do banco, transformando erros em mensagens legíveis. */
export async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) throw new Error(friendly(error.message));
  return data as T;
}

/** Chama as rotas /api com o token do visitante. */
export async function api<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
  const token = (await supabase().auth.getSession()).data.session?.access_token;
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Algo deu errado.");
  return body as T;
}
