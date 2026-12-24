"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Heart, Info, Plus, Search, Trash2 } from "lucide-react";
import { Cover, GameCard } from "@/components/game-card";
import { useToast } from "@/components/toast";
import { Button, Card, Input, Modal, Select, Toggle } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { OWNERSHIP_LABEL, PLATFORMS, ownershipSummary, storeUrl } from "@/lib/game";
import { api, rpc } from "@/lib/supabase";
import type { Game } from "@/lib/types";

type Hit = { appid: number; name: string; image?: string };
const FILTERS = {
  all: "Todos",
  everyone: "Todos têm",
  majority: "A maioria tem",
  free: "Gratuitos",
  multiplayer: "Multiplayer",
  coop: "Cooperativos",
  fits: "Comporta o grupo",
  favorites: "Meus favoritos",
  common_favorites: "Favoritos em comum",
  chosen: "Já escolhidos",
};

export default function Catalog() {
  const { state, act, refresh, nameOf } = useRoom();
  const { room, me, members, games } = state;
  const toast = useToast();
  const canManage = me.is_host || room.members_can_manage_games;
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<keyof typeof FILTERS>("all");
  const [text, setText] = useState("");
  const [openId, setOpenId] = useState<string>();

  const memberIds = members.map((m) => m.id);
  const active = games.filter((g) => !g.removed);
  const visible = active.filter((g) => {
    if (text && !g.name.toLowerCase().includes(text.toLowerCase())) return false;
    const own = ownershipSummary(g, memberIds);
    switch (filter) {
      case "everyone": return own.everyone;
      case "majority": return own.majority;
      case "free": return g.is_free === true;
      case "multiplayer": return g.details?.multiplayer === true;
      case "coop": return g.details?.coop === true;
      case "fits": return !!g.max_players && g.max_players >= members.length;
      case "favorites": return g.favorite;
      case "common_favorites": return g.favorited_by.length > 1;
      case "chosen": return g.wins > 0;
      default: return true;
    }
  });
  const open = active.find((g) => g.id === openId);

  async function search(e: FormEvent) {
    e.preventDefault();
    setSearching(true);
    try {
      const found = await rpc<Hit[]>("search_catalog", { p_query: query });
      const store = () => api<{ items: Hit[] }>(`/api/steam/search?q=${encodeURIComponent(query)}`);
      // Catálogo local vazio ou sem o jogo: consulta a loja.
      if (!found.length) return setHits((await store()).items);
      setHits(found);
      // A loja completa as capas; se falhar, ficam as do endereço padrão.
      store()
        .then(({ items }) => {
          const images = new Map(items.map((i) => [i.appid, i.image]));
          setHits((now) => now && now.map((h) => ({ ...h, image: images.get(h.appid) ?? h.image })));
        })
        .catch(() => {});
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSearching(false);
    }
  }

  async function loadDetails(appid: number, notify = false) {
    try {
      await api("/api/steam/details", { method: "POST", body: JSON.stringify({ appid }) });
      await refresh();
    } catch (err) {
      if (notify) toast((err as Error).message, "error");
    }
  }

  async function add(appid: number, name: string) {
    if (await act("add_room_game", { p_room: room.id, p_appid: appid, p_name: name })) {
      toast(`${name} adicionado.`);
      loadDetails(appid);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      {canManage ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="mb-3 font-semibold">Buscar na Steam</h2>
            <form onSubmit={search} className="flex items-end gap-2">
              <Input label="Nome do jogo" value={query} onChange={(e) => setQuery(e.target.value)} minLength={2} maxLength={60} required className="flex-1" />
              <Button type="submit" loading={searching} aria-label="Buscar">
                <Search className="size-4" aria-hidden />
              </Button>
            </form>
            {hits && (
              <ul className="mt-3 max-h-72 overflow-y-auto">
                {hits.length === 0 && <li className="text-sm text-muted">Nada encontrado.</li>}
                {hits.map((h) => {
                  const added = active.some((g) => g.appid === h.appid);
                  return (
                    <li key={h.appid} className="flex items-center justify-between gap-2 border-t border-line py-2 text-sm">
                      <div className="w-28 shrink-0 overflow-hidden rounded sm:w-32">
                        <Cover game={{ appid: h.appid, name: h.name, details: null }} fallback={h.image} className="!p-1 text-[10px] leading-tight" />
                      </div>
                      <span className="min-w-0 flex-1">{h.name}</span>
                      <Button variant="secondary" disabled={added} onClick={() => add(h.appid, h.name)} aria-label={`Adicionar ${h.name}`}>
                        {added ? "Na sala" : <Plus className="size-4" aria-hidden />}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <ManualAdd />
        </div>
      ) : (
        <p className="text-sm text-muted">Nesta sala, só o anfitrião adiciona e remove jogos.</p>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <h2 className="mr-auto text-xl font-bold">Catálogo da sala ({active.length})</h2>
        <Input label="Filtrar por nome" value={text} onChange={(e) => setText(e.target.value)} />
        <Select label="Mostrar" value={filter} onChange={(e) => setFilter(e.target.value as keyof typeof FILTERS)}>
          {Object.entries(FILTERS).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </div>

      {visible.length === 0 ? (
        <p className="text-muted">{active.length ? "Nenhum jogo passa por este filtro." : "Ainda não há jogos. Busque na Steam ou adicione manualmente."}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((g) => {
            const own = ownershipSummary(g, memberIds);
            return (
              <li key={g.id}>
                <GameCard game={g}>
                  <p className="text-xs">
                    {own.free ? (
                      <span className="text-good">Gratuito para todos</span>
                    ) : (
                      <>
                        <span className={own.everyone ? "text-good" : ""}>{own.yes.length} de {members.length} têm</span>
                        {own.unknown.length > 0 && <span className="text-muted"> · {own.unknown.length} desconhecido(s)</span>}
                        {own.no.length > 0 && <span className="text-warn"> · falta para {own.no.map(nameOf).join(", ")}</span>}
                      </>
                    )}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      aria-pressed={g.favorite}
                      aria-label={g.favorite ? "Remover dos favoritos" : "Favoritar"}
                      onClick={() => act("set_favorite", { p_room: room.id, p_game: g.id, p_favorite: !g.favorite })}
                    >
                      <Heart className={`size-4 ${g.favorite ? "fill-bad text-bad" : ""}`} aria-hidden />
                    </Button>
                    <Button variant="secondary" className="flex-1" onClick={() => setOpenId(g.id)}>
                      <Info className="size-4" aria-hidden /> Detalhes
                    </Button>
                  </div>
                </GameCard>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={!!open} title={open?.name ?? ""} onClose={() => setOpenId(undefined)}>
        {open && <Details game={open} canManage={canManage} onReload={() => loadDetails(open.appid!, true)} onRemoved={() => setOpenId(undefined)} />}
      </Modal>
    </div>
  );
}

function ManualAdd() {
  const { state, act } = useRoom();
  const toast = useToast();
  const [name, setName] = useState("");
  const [platform, setPlatform] = useState("epic");
  const [max, setMax] = useState("");
  const [free, setFree] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await act("add_room_game", {
      p_room: state.room.id,
      p_appid: null,
      p_name: name,
      p_platform: platform,
      p_max_players: max ? Number(max) : null,
      p_is_free: free || null,
    });
    if (ok) {
      toast(`${name} adicionado.`);
      setName("");
    }
  }

  return (
    <Card>
      <h2 className="mb-3 font-semibold">Adicionar manualmente</h2>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Plataforma" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {Object.entries(PLATFORMS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </Select>
          <Input label="Máx. de jogadores" type="number" min={1} max={1000} value={max} onChange={(e) => setMax(e.target.value)} />
        </div>
        <Toggle label="É gratuito" checked={free} onChange={setFree} />
        <Button type="submit" variant="secondary">
          <Plus className="size-4" aria-hidden /> Adicionar
        </Button>
      </form>
    </Card>
  );
}

function Details({ game, canManage, onReload, onRemoved }: { game: Game; canManage: boolean; onReload: () => void; onRemoved: () => void }) {
  const { state, act } = useRoom();
  const d = game.details;
  const mine = game.owners[state.me.member_id];
  const [max, setMax] = useState(String(game.max_players ?? ""));

  return (
    <div className="flex flex-col gap-4 text-sm">
      {d?.description && <p className="text-muted">{d.description}</p>}
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {[
          ["Steam AppID", game.appid],
          ["Gêneros", d?.genres?.join(", ")],
          ["Categorias", d?.categories?.join(", ")],
          ["Preço", d?.price],
          ["Plataformas", d?.platforms?.join(", ")],
          ["Recomendações na Steam", d?.recommendations?.toLocaleString("pt-BR")],
          ["Metacritic", d?.metacritic],
          ["Vitórias nesta sala", game.wins || null],
        ]
          .filter(([, v]) => v !== undefined && v !== null && v !== "")
          .map(([k, v]) => (
            <div key={String(k)} className="contents">
              <dt className="text-muted">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
      </dl>
      {game.appid && (
        <div className="flex flex-wrap gap-2">
          <a href={storeUrl(game.appid)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent-soft underline">
            Abrir na Steam <ExternalLink className="size-3.5" aria-hidden />
          </a>
          {!d && (
            <button type="button" onClick={onReload} className="text-accent-soft underline">
              Buscar informações
            </button>
          )}
        </div>
      )}

      <fieldset>
        <legend className="mb-2 font-medium">Você tem este jogo? {mine && <span className="font-normal text-muted">({OWNERSHIP_LABEL[mine]})</span>}</legend>
        <div className="flex flex-wrap gap-2">
          {([["Tenho", true], ["Não tenho", false], ["Limpar", null]] as const).map(([label, value]) => (
            <Button key={label} variant="secondary" onClick={() => act("set_ownership", { p_room: state.room.id, p_game: game.id, p_owns: value })}>
              {label}
            </Button>
          ))}
        </div>
      </fieldset>

      <ul className="text-xs text-muted">
        {state.members.map((m) => (
          <li key={m.id}>
            {m.nickname}: {OWNERSHIP_LABEL[game.owners[m.id] ?? "unknown"]}
          </li>
        ))}
      </ul>

      {canManage && (
        <div className="flex flex-col gap-3 border-t border-line pt-3">
          <div className="flex items-end gap-2">
            <Input label="Máx. de jogadores (a Steam não informa)" type="number" min={1} max={1000} value={max} onChange={(e) => setMax(e.target.value)} className="flex-1" />
            <Button variant="secondary" onClick={() => act("update_room_game", { p_room: state.room.id, p_game: game.id, p_max_players: max ? Number(max) : null, p_is_free: game.appid ? null : game.is_free })}>
              Salvar
            </Button>
          </div>
          <Button
            variant="danger"
            onClick={async () => {
              if (await act("remove_room_game", { p_room: state.room.id, p_game: game.id })) onRemoved();
            }}
          >
            <Trash2 className="size-4" aria-hidden /> Remover da sala
          </Button>
        </div>
      )}
    </div>
  );
}
