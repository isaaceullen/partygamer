// Atualização diária e incremental do catálogo (endpoint oficial IStoreService/GetAppList).
import { adminClient, fail, webApi } from "@/lib/steam/server";
import { syncCatalog } from "@/lib/steam/sync";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) return fail("Não autorizado.", 401);
  const admin = adminClient();
  if (!admin || !process.env.STEAM_API_KEY) return fail("Chaves não configuradas.", 503);

  const current = await admin.from("steam_sync").select("since, last_appid, run_started").single();
  if (current.error) return fail("Erro ao ler o andamento do catálogo.", 500);

  try {
    const result = await syncCatalog({
      state: current.data,
      now: Math.floor(Date.now() / 1000),
      fetchPage: async (since, lastAppid) => {
        const { response } = await webApi("IStoreService/GetAppList/v1/", {
          max_results: "50000",
          last_appid: String(lastAppid),
          if_modified_since: String(since),
        });
        return { apps: response?.apps ?? [], more: !!response?.have_more_results, lastAppid: response?.last_appid ?? 0 };
      },
      saveApps: async (apps) => {
        for (let i = 0; i < apps.length; i += 5000) {
          const { error } = await admin.from("steam_apps").upsert(apps.slice(i, i + 5000));
          if (error) throw new Error("Erro ao gravar o catálogo.");
        }
      },
      saveState: async (state) => {
        const { error } = await admin.from("steam_sync").update(state).eq("id", true);
        if (error) throw new Error("Erro ao gravar o andamento do catálogo.");
      },
    });
    return Response.json(result);
  } catch (e) {
    return fail((e as Error).message, 502);
  }
}
