// Detalhes de um jogo (preço, gêneros, capa) via endpoint NÃO oficial da loja, com cache de 7 dias.
import { z } from "zod";
import { adminClient, authenticate, fail, steamFetch } from "@/lib/steam/server";
import { mapAppDetails } from "@/lib/steam/parse";

const Body = z.object({ appid: z.number().int().positive().max(100_000_000) });
const WEEK = 7 * 24 * 60 * 60 * 1000;

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return fail("Sessão inválida.", 401);
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("Jogo inválido.");
  const { appid } = body.data;

  const admin = adminClient();
  const cached = await admin?.from("game_details").select("data, fetched_at").eq("appid", appid).maybeSingle();
  if (cached?.data && Date.now() - Date.parse(cached.data.fetched_at) < WEEK) {
    return Response.json({ details: cached.data.data });
  }

  const { data: allowed } = await auth.client.rpc("consume_quota", { p_kind: "steam_details" });
  if (!allowed) return fail("Muitas consultas. Aguarde um instante.", 429);

  const target = new URL("https://store.steampowered.com/api/appdetails");
  target.search = new URLSearchParams({ appids: String(appid), cc: "br", l: "brazilian" }).toString();
  try {
    const result = (await steamFetch(target))?.[appid];
    if (!result?.success) return fail("Informações indisponíveis para este jogo.", 404);
    const details = mapAppDetails(result.data);
    await admin?.from("game_details").upsert({ appid, data: details, fetched_at: new Date().toISOString() });
    return Response.json({ details });
  } catch (e) {
    // Se a Steam falhar, um cache antigo ainda é melhor que nada.
    if (cached?.data) return Response.json({ details: cached.data.data });
    return fail((e as Error).message, 502);
  }
}
