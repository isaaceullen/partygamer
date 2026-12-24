// Atualização do catálogo em páginas, retomável se parar no meio.
export type SyncState = { since: number; last_appid: number; run_started: number };
export type App = { appid: number; name: string; last_modified: number };
export type Page = { apps: { appid: number; name?: string; last_modified?: number }[]; more: boolean; lastAppid: number };

export async function syncCatalog(deps: {
  state: SyncState;
  now: number;
  fetchPage: (since: number, lastAppid: number) => Promise<Page>;
  saveApps: (apps: App[]) => Promise<void>;
  saveState: (state: SyncState) => Promise<void>;
  maxPages?: number;
}) {
  let state = deps.state;
  // Nova atualização: anota o início, com uma hora de folga para diferenças de relógio.
  if (!state.last_appid) state = { ...state, run_started: deps.now - 3600 };
  let updated = 0;
  for (let page = 0; page < (deps.maxPages ?? 20); page++) {
    const result = await deps.fetchPage(state.since, state.last_appid);
    const apps = result.apps.flatMap((a) => (a.name ? [{ appid: a.appid, name: a.name, last_modified: a.last_modified ?? 0 }] : []));
    await deps.saveApps(apps);
    updated += apps.length;
    state = result.more
      ? { ...state, last_appid: result.lastAppid }
      : { since: state.run_started, last_appid: 0, run_started: 0 };
    await deps.saveState(state);
    if (!result.more) return { updated, complete: true };
  }
  return { updated, complete: false };
}
