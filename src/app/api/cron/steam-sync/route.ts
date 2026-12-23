// Atualização diária e incremental do catálogo (endpoint oficial IStoreService/GetAppList).
import { adminClient, fail, webApi } from "@/lib/steam/server";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return fail("Não autorizado.", 401);
  const admin = adminClient();
  if (!admin || !process.env.STEAM_API_KEY) return fail("Chaves não configuradas.", 503);

  const newest = await admin.from("steam_apps").select("last_modified").order("last_modified", { ascending: false }).limit(1);
  // Na primeira carga a tabela está vazia e tudo é baixado. Se ela parar no meio, rode de novo.
  const since = newest.data?.[0]?.last_modified ?? 0;
  let lastAppid = 0;
  let total = 0;
  try {
    for (let page = 0; page < 20; page++) {
      const body = await webApi("IStoreService/GetAppList/v1/", {
        max_results: "50000",
        last_appid: String(lastAppid),
        if_modified_since: String(since),
      });
      const apps: { appid: number; name: string; last_modified?: number }[] = body.response?.apps ?? [];
      const rows = apps
        .filter((a) => a.name)
        .map((a) => ({ appid: a.appid, name: a.name, last_modified: a.last_modified ?? 0 }));
      for (let i = 0; i < rows.length; i += 5000) {
        const { error } = await admin.from("steam_apps").upsert(rows.slice(i, i + 5000));
        if (error) return fail("Erro ao gravar o catálogo.", 500);
      }
      total += rows.length;
      if (!body.response?.have_more_results) break;
      lastAppid = body.response.last_appid;
    }
    return Response.json({ updated: total });
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
