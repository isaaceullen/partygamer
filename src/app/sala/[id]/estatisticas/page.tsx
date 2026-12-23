"use client";

import { useEffect, useState } from "react";
import { Card, ErrorNote, Loading } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { rpc } from "@/lib/supabase";

type Row = { label: string; value: number };
type Stats = {
  sessions: number;
  last_30_days: number;
  top_winners: Row[];
  top_voted: Row[];
  top_rejected: Row[];
  genres: Row[];
  guessers: Row[];
  similar: Row[];
};

const BLOCKS: { key: keyof Stats; title: string; unit: string; empty?: string }[] = [
  { key: "top_winners", title: "Jogos mais escolhidos", unit: "vez(es)" },
  { key: "top_voted", title: "Jogos mais votados", unit: "voto(s)" },
  { key: "top_rejected", title: "Jogos mais rejeitados", unit: "“não”", empty: "Vem do modo Match com voto público." },
  { key: "genres", title: "Gêneros favoritos do grupo", unit: "vitória(s)", empty: "Precisa de jogos da Steam com informações." },
  { key: "guessers", title: "Quem mais acertou o vencedor", unit: "acerto(s)", empty: "Só conta votações públicas." },
  { key: "similar", title: "Gostos parecidos", unit: "% iguais", empty: "Precisa de 3 votos públicos em comum." },
];

export default function StatsPage() {
  const { state } = useRoom();
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState("");

  useEffect(() => {
    rpc<Stats>("get_stats", { p_room: state.room.id }).then(setStats).catch((e) => setError(e.message));
  }, [state.room.id, state.session?.status]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!stats) return <Loading />;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">Estatísticas</h1>
      <p className="text-muted">
        {stats.sessions} sessão(ões) no total, {stats.last_30_days} nos últimos 30 dias.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        {BLOCKS.map(({ key, title, unit, empty }) => {
          const rows = stats[key] as Row[];
          const max = Math.max(...rows.map((r) => r.value), 1);
          return (
            <Card key={key}>
              <h2 className="mb-3 font-semibold">{title}</h2>
              {rows.length === 0 ? (
                <p className="text-sm text-muted">{empty ?? "Sem dados ainda."}</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {rows.map((r) => (
                    <li key={r.label}>
                      <div className="flex justify-between gap-2">
                        <span className="truncate">{r.label}</span>
                        <span className="shrink-0 text-muted">
                          {r.value} {unit}
                        </span>
                      </div>
                      <div aria-hidden className="mt-1 h-1.5 rounded-full bg-bg">
                        <div className="h-full rounded-full bg-blue" style={{ width: `${(r.value / max) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
