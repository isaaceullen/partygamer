"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { GameCard } from "@/components/game-card";
import { Button, Card } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { ownershipSummary } from "@/lib/game";
import { api, rpc } from "@/lib/supabase";
import type { Game } from "@/lib/types";

type Common = { appid: number; name: string; owners: number };

export default function InCommon() {
  const { state, act, nameOf, refresh } = useRoom();
  const { room, me, members, games } = state;
  const canManage = me.is_host || room.members_can_manage_games;
  const [library, setLibrary] = useState<Common[]>([]);
  const ids = members.map((m) => m.id);
  const active = games.filter((g) => !g.removed);
  const summaries = active.map((g) => ({ game: g, ...ownershipSummary(g, ids) }));

  useEffect(() => {
    rpc<Common[]>("common_library", { p_room: room.id }).then(setLibrary).catch(() => {});
  }, [room.id, games]);

  const groups = [
    { title: "Todos têm (confirmado ou informado)", list: summaries.filter((s) => s.everyone && !s.free) },
    { title: "A maioria tem", list: summaries.filter((s) => s.majority && !s.everyone && !s.free) },
    { title: "Gratuitos", list: summaries.filter((s) => s.free) },
    { title: "Favoritos em comum", list: summaries.filter((s) => s.game.favorited_by.length > 1) },
    { title: "Já escolhidos pelo grupo", list: summaries.filter((s) => s.game.wins > 0) },
  ];

  return (
    <div className="flex flex-col gap-6">
      {groups.map(({ title, list }) => (
        <section key={title}>
          <h2 className="mb-3 text-lg font-bold">{title}</h2>
          {list.length === 0 ? (
            <p className="text-sm text-muted">Nenhum jogo ainda.</p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {list.map(({ game, no, unknown }: { game: Game; no: string[]; unknown: string[] }) => (
                <li key={game.id}>
                  <GameCard game={game}>
                    {no.length > 0 && <p className="text-xs text-warn">Falta para: {no.map(nameOf).join(", ")}</p>}
                    {unknown.length > 0 && <p className="text-xs text-muted">Não sabemos: {unknown.map(nameOf).join(", ")}</p>}
                  </GameCard>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}

      <Card>
        <h2 className="mb-1 font-semibold">Nas bibliotecas de 2 ou mais pessoas, fora do catálogo</h2>
        {library.length === 0 ? (
          <p className="text-sm text-muted">Aparece quando participantes importam bibliotecas públicas e o catálogo Steam está carregado.</p>
        ) : (
          <ul className="grid gap-x-6 sm:grid-cols-2">
            {library.map((g) => (
              <li key={g.appid} className="flex items-center justify-between gap-2 border-t border-line py-2 text-sm">
                <span>
                  {g.name} <span className="text-muted">({g.owners} de {members.length})</span>
                </span>
                {canManage && (
                  <Button
                    variant="secondary"
                    aria-label={`Adicionar ${g.name}`}
                    onClick={async () => {
                      if (await act("add_room_game", { p_room: room.id, p_appid: g.appid, p_name: g.name })) {
                        api("/api/steam/details", { method: "POST", body: JSON.stringify({ appid: g.appid }) }).then(refresh).catch(() => {});
                      }
                    }}
                  >
                    <Plus className="size-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
