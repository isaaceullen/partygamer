import { describe, expect, it } from "vitest";
import { syncCatalog, type Page, type SyncState } from "@/lib/steam/sync";

// Três páginas com datas fora de ordem: a primeira é a mais recente.
const PAGES: Record<number, Page> = {
  0: { apps: [{ appid: 1, name: "A", last_modified: 900 }], more: true, lastAppid: 1 },
  1: { apps: [{ appid: 2, name: "B", last_modified: 100 }], more: true, lastAppid: 2 },
  2: { apps: [{ appid: 3, name: "C", last_modified: 50 }], more: false, lastAppid: 3 },
};

function fake() {
  const saved: number[] = [];
  const calls: [number, number][] = [];
  let state: SyncState = { since: 0, last_appid: 0, run_started: 0 };
  let failAt = -1;
  const run = (now: number, maxPages?: number) =>
    syncCatalog({
      state,
      now,
      maxPages,
      fetchPage: async (since, last) => {
        calls.push([since, last]);
        if (last === failAt) throw new Error("caiu");
        return PAGES[last];
      },
      saveApps: async (apps) => void saved.push(...apps.map((a) => a.appid)),
      saveState: async (s) => void (state = s),
    });
  return { run, saved, calls, state: () => state, failAt: (n: number) => (failAt = n) };
}

describe("atualização do catálogo", () => {
  it("retoma de onde parou depois de uma falha, sem pular jogos", async () => {
    const f = fake();
    f.failAt(1);
    await expect(f.run(10_000)).rejects.toThrow("caiu");
    expect(f.state()).toEqual({ since: 0, last_appid: 1, run_started: 6_400 });

    f.failAt(-1);
    await expect(f.run(20_000)).resolves.toEqual({ updated: 2, complete: true });
    expect(f.saved).toEqual([1, 2, 3]);
    expect(f.calls.at(-2)).toEqual([0, 1]);
    // A próxima busca mudanças desde o início da execução que foi interrompida.
    expect(f.state()).toEqual({ since: 6_400, last_appid: 0, run_started: 0 });
  });

  it("não avança a data quando o limite de páginas acaba antes", async () => {
    const f = fake();
    await expect(f.run(10_000, 1)).resolves.toEqual({ updated: 1, complete: false });
    expect(f.state()).toMatchObject({ since: 0, last_appid: 1 });
  });
});
