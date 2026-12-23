// Busca reserva na loja Steam (endpoint NÃO oficial), usada quando o catálogo local não acha nada.
import { z } from "zod";
import { authenticate, fail, steamFetch } from "@/lib/steam/server";

const Query = z.string().trim().min(2).max(60);

export async function GET(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return fail("Sessão inválida.", 401);
  const q = Query.safeParse(new URL(request.url).searchParams.get("q"));
  if (!q.success) return fail("Digite de 2 a 60 caracteres.");
  const { data: allowed } = await auth.client.rpc("consume_quota", { p_kind: "steam_search" });
  if (!allowed) return fail("Muitas buscas. Aguarde um instante.", 429);

  const target = new URL("https://store.steampowered.com/api/storesearch/");
  target.search = new URLSearchParams({ term: q.data, l: "brazilian", cc: "br" }).toString();
  try {
    const body = await steamFetch(target);
    const items = (body.items ?? [])
      .filter((i: { type?: string }) => i.type === "app")
      .map((i: { id: number; name: string }) => ({ appid: i.id, name: i.name }));
    return Response.json({ items });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
