"use client";

// Revelação do vencedor. O resultado já vem decidido do banco; aqui é só animação.
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ExternalLink, Share2, Trophy } from "lucide-react";
import { Cover } from "@/components/game-card";
import { useToast } from "@/components/toast";
import { ROOM_COLORS } from "@/components/shell";
import { Button, Card } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { EXCLUDED_LABEL, storeUrl } from "@/lib/game";
import type { Session } from "@/lib/types";
import { useCandidates, useServerNow, useSound } from "./hooks";
import { Bracket } from "./voting";

export function Reveal({ session }: { session: Session }) {
  const now = useServerNow(100);
  const revealAt = Date.parse(session.result.reveal_at ?? session.rounds.at(-1)?.opens_at ?? session.id) || 0;
  const left = revealAt - now;
  const spinning = session.mode === "wheel" && session.result.probabilities;
  if (left > 0) {
    return spinning ? <Wheel session={session} /> : <Suspense session={session} seconds={Math.ceil(left / 1000)} />;
  }
  return (
    <div className="flex flex-col gap-4">
      {spinning && <Wheel session={session} />}
      <Winner session={session} />
    </div>
  );
}

function Suspense({ session, seconds }: { session: Session; seconds: number }) {
  const { name } = useCandidates(session);
  const { play } = useSound();
  const [index, setIndex] = useState(0);
  const eligible = session.candidates.filter((c) => !c.excluded_reason);

  useEffect(() => {
    const timer = setTimeout(
      () => {
        setIndex((i) => i + 1);
        play("tick");
      },
      seconds > 2 ? 120 : 300,
    );
    return () => clearTimeout(timer);
  }, [index, seconds, play]);

  return (
    <Card className="flex min-h-64 flex-col items-center justify-center gap-4 text-center">
      <motion.p key={seconds} initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-display text-6xl font-bold text-accent-soft">
        {seconds}
      </motion.p>
      <p aria-hidden className="text-xl font-semibold">{name(eligible[index % eligible.length]?.id ?? "")}</p>
      <p role="status" className="text-sm text-muted">Revelando o vencedor…</p>
    </Card>
  );
}

function Wheel({ session }: { session: Session }) {
  const { name } = useCandidates(session);
  const { offset } = useRoom();
  const probabilities = session.result.probabilities!;
  const order = session.result.order ?? Object.keys(probabilities);
  // Início de cada fatia, em fração da volta.
  const slices = order.map((id, i) => ({
    id,
    p: probabilities[id] ?? 0,
    from: order.slice(0, i).reduce((sum, x) => sum + (probabilities[x] ?? 0), 0),
  }));
  const winner = slices.find((s) => s.id === session.winner_candidate_id)!;
  // Ponto dentro da fatia derivado do id da sessão: igual em todos os aparelhos.
  const spot = 0.2 + (parseInt(session.id.slice(0, 4), 16) / 0xffff) * 0.6;
  const target = 360 * 6 - (winner.from + winner.p * spot) * 360;
  const [remaining] = useState(() => Math.max(0, (Date.parse(session.result.reveal_at!) - (Date.now() + offset)) / 1000));

  const point = (turn: number) => `${100 + 96 * Math.sin(turn * 2 * Math.PI)} ${100 - 96 * Math.cos(turn * 2 * Math.PI)}`;

  return (
    <Card className="flex flex-col items-center gap-4">
      <div className="relative w-full max-w-sm">
        <div aria-hidden className="absolute left-1/2 top-0 z-10 h-0 w-0 -translate-x-1/2 border-x-[10px] border-t-[18px] border-x-transparent border-t-ink" />
        <motion.svg
          viewBox="0 0 200 200"
          role="img"
          aria-label="Roleta de jogos"
          initial={{ rotate: remaining ? 0 : target }}
          animate={{ rotate: target }}
          transition={{ duration: remaining, ease: [0.12, 0.8, 0.2, 1] }}
        >
          {slices
            .filter((s) => s.p > 0)
            .map((s, i) =>
              s.p > 0.999 ? (
                <circle key={s.id} cx="100" cy="100" r="96" fill={ROOM_COLORS[0]} />
              ) : (
                <path key={s.id} d={`M100 100 L${point(s.from)} A96 96 0 ${s.p > 0.5 ? 1 : 0} 1 ${point(s.from + s.p)} Z`} fill={ROOM_COLORS[i % ROOM_COLORS.length]} stroke="#0f1013" strokeWidth="1" />
              ),
            )}
          {slices
            .filter((s) => s.p >= 0.04)
            .map((s) => (
              <text key={s.id} x="100" y="100" fill="#0f1013" fontSize="7" fontWeight="700" textAnchor="end" dominantBaseline="middle" transform={`rotate(${(s.from + s.p / 2) * 360 - 90} 100 100) translate(90 0)`}>
                {name(s.id).slice(0, 18)}
              </text>
            ))}
          <circle cx="100" cy="100" r="10" fill="#17191e" />
        </motion.svg>
      </div>
      <table className="w-full max-w-sm text-sm">
        <caption className="sr-only">Probabilidade de cada jogo</caption>
        <tbody>
          {slices.map((s) => (
            <tr key={s.id} className="border-t border-line">
              <td className="py-1">{name(s.id)}</td>
              <td className="py-1 text-right text-muted">{(s.p * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Confetti() {
  const pieces = useMemo(
    () => Array.from({ length: 60 }, (_, i) => ({ x: (i * 137.5) % 100, delay: (i % 12) * 0.08, turn: (i % 7) * 90, color: ROOM_COLORS[i % ROOM_COLORS.length] })),
    [],
  );
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden motion-reduce:hidden">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className="absolute top-0 h-3 w-2 rounded-sm"
          style={{ left: `${p.x}%`, background: p.color }}
          initial={{ y: -20, rotate: 0, opacity: 1 }}
          animate={{ y: "105vh", rotate: p.turn + 360, opacity: 0.6 }}
          transition={{ duration: 2.4 + (i % 5) * 0.3, delay: p.delay, ease: "easeIn" }}
        />
      ))}
    </div>
  );
}

function Winner({ session }: { session: Session }) {
  const { game, name } = useCandidates(session);
  const { play } = useSound();
  const toast = useToast();
  const { offset } = useRoom();
  const winner = session.winner_candidate_id!;
  const g = game(winner);
  const played = useRef(false);
  // Confete só para quem está vendo a revelação agora, não ao reabrir depois.
  const [fresh] = useState(() => Date.now() + offset - Date.parse(session.result.reveal_at ?? "") < 6000);

  useEffect(() => {
    if (fresh && !played.current) {
      played.current = true;
      play("win");
    }
  }, [fresh, play]);

  async function share() {
    const text = `Party Gamer: hoje vamos de ${name(winner)}!`;
    const url = g?.appid ? storeUrl(g.appid) : undefined;
    if (navigator.share) return navigator.share({ text, url }).catch(() => {});
    await navigator.clipboard.writeText([text, url].filter(Boolean).join(" "));
    toast("Resultado copiado.");
  }

  const excluded = session.candidates.filter((c) => c.excluded_reason);
  return (
    <div className="flex flex-col gap-4">
      {fresh && <Confetti />}
      <motion.div initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", bounce: 0.4 }}>
        <Card className="mx-auto max-w-lg overflow-hidden !p-0 text-center">
          {g && <Cover game={g} />}
          <div className="flex flex-col items-center gap-3 p-5">
            <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-warn">
              <Trophy className="size-4" aria-hidden /> Vencedor
            </p>
            <h2 data-testid="winner" className="text-3xl font-bold">{name(winner)}</h2>
            {session.result.tie && <p className="text-xs text-muted">Houve empate, resolvido pela regra definida.</p>}
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="secondary" onClick={share}>
                <Share2 className="size-4" aria-hidden /> Compartilhar
              </Button>
              {g?.appid && (
                <a href={storeUrl(g.appid)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-white">
                  Abrir na Steam <ExternalLink className="size-4" aria-hidden />
                </a>
              )}
            </div>
          </div>
        </Card>
      </motion.div>

      {session.result.ranking && (
        <Card>
          <h3 className="mb-2 font-semibold">Ranking de compatibilidade</h3>
          <ol className="text-sm">
            {session.result.ranking.map((r, i) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-3 border-t border-line py-1.5">
                <span className="w-6 text-muted">{i + 1}º</span>
                <span className="min-w-0 flex-1 truncate">{name(r.id)}</span>
                {r.love === session.participants.length && <span className="text-good">Todos jogariam</span>}
                <span className="text-muted">{r.love} sim · {r.maybe} talvez · {r.no} não</span>
                <span className="w-12 text-right font-semibold">{Math.round(r.score * 100)}%</span>
              </li>
            ))}
          </ol>
        </Card>
      )}
      {session.mode === "battle" && <Bracket session={session} />}
      {(excluded.length > 0 || !!session.result.notes?.length) && (
        <Card className="text-sm text-muted">
          {excluded.length > 0 && <p>Ficaram de fora: {excluded.map((c) => `${name(c.id)} (${EXCLUDED_LABEL[c.excluded_reason!]})`).join(", ")}.</p>}
          {session.result.notes?.includes("veto_ignored") && <p>Um veto foi anulado para sobrarem pelo menos 2 jogos.</p>}
          {session.result.notes?.includes("anti_repeat_ignored") && <p>A anti-repetição foi ignorada por falta de opções.</p>}
        </Card>
      )}
    </div>
  );
}
