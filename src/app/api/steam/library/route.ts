// Importa a biblioteca PÚBLICA informada pelo próprio participante. Nunca pede login da Steam.
import { z } from "zod";
import { adminClient, authenticate, fail, webApi } from "@/lib/steam/server";
import { mapOwnedGames, parseProfileInput } from "@/lib/steam/parse";

const Body = z.object({ profile: z.string().trim().min(2).max(200) });

export async function POST(request: Request) {
  const auth = await authenticate(request);
  if (!auth) return fail("Sessão inválida.", 401);
  const admin = adminClient();
  if (!process.env.STEAM_API_KEY || !admin) {
    return fail("A importação da Steam ainda não foi configurada. Marque seus jogos manualmente.", 503);
  }
  const body = Body.safeParse(await request.json().catch(() => null));
  const ref = body.success ? parseProfileInput(body.data.profile) : null;
  if (!ref) return fail("Informe a URL do perfil, o SteamID64 ou o nome personalizado.");

  const { data: allowed } = await auth.client.rpc("consume_quota", { p_kind: "steam_library" });
  if (!allowed) return fail("Muitas atualizações. Aguarde 10 minutos.", 429);

  try {
    let steamId = "steamId" in ref ? ref.steamId : "";
    if ("vanity" in ref) {
      const r = await webApi("ISteamUser/ResolveVanityURL/v1/", { vanityurl: ref.vanity });
      if (r.response?.success !== 1) return fail("Perfil não encontrado.", 404);
      steamId = r.response.steamid;
    }
    const [summary, owned] = await Promise.all([
      webApi("ISteamUser/GetPlayerSummaries/v2/", { steamids: steamId }),
      webApi("IPlayerService/GetOwnedGames/v1/", { steamid: steamId, include_played_free_games: "1" }),
    ]);
    const player = summary.response?.players?.[0];
    if (!player) return fail("Perfil não encontrado.", 404);
    const library = mapOwnedGames(owned);
    const { error } = await admin.rpc("server_save_library", {
      p_user: auth.user.id,
      p_steam_id: steamId,
      p_persona: player.personaname ?? null,
      p_status: library.status,
      p_appids: library.appids,
    });
    if (error) return fail("Não foi possível salvar a biblioteca.", 500);
    return Response.json({ status: library.status, count: library.appids.length, persona: player.personaname });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
