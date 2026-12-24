"use client";

import { useState, type ReactNode } from "react";
import { PLATFORMS, imageFor } from "@/lib/game";
import type { Game } from "@/lib/types";

/** Capa do jogo; sem imagem disponível, mostra um cartão com o nome. */
export function Cover({ game, fallback, className = "" }: { game: Pick<Game, "appid" | "details" | "name">; fallback?: string; className?: string }) {
  const [failed, setFailed] = useState<string[]>([]);
  // Jogos novos nem sempre têm a capa no endereço padrão: tenta a imagem reserva antes do cartão com o nome.
  const src = [imageFor(game), fallback].find((s) => s && !failed.includes(s));
  if (!src) {
    return (
      <div className={`grid aspect-[460/215] place-items-center bg-gradient-to-br from-raised to-[#2a2350] p-3 text-center font-display font-bold ${className}`}>
        {game.name}
      </div>
    );
  }
  return (
    // As capas vêm direto do CDN da Steam, sem passar pelo servidor (economia do plano gratuito).
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" onError={() => setFailed((list) => [...list, src])} className={`aspect-[460/215] w-full object-cover ${className}`} />
  );
}

export function GameCard({ game, children, highlight }: { game: Game; children?: ReactNode; highlight?: boolean }) {
  return (
    <article className={`flex h-full flex-col overflow-hidden rounded-xl border bg-surface transition ${highlight ? "border-accent shadow-[0_0_0_2px_var(--color-accent)]" : "border-line"}`}>
      <Cover game={game} />
      <div className="flex flex-1 flex-col gap-2 p-3">
        <h3 className="font-semibold leading-snug">{game.name}</h3>
        <p className="text-xs text-muted">
          {[
            PLATFORMS[game.platform],
            game.is_free ? "Gratuito" : game.details?.price,
            game.details?.multiplayer && "Multiplayer",
            game.details?.coop && "Cooperativo",
            game.max_players && `Até ${game.max_players} jogadores`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {children && <div className="mt-auto flex flex-col gap-2">{children}</div>}
      </div>
    </article>
  );
}
