"use client";

// Telas com voto: Clássica (e finais), Battle Royale e Match.
import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, HelpCircle, ThumbsDown, ThumbsUp, Trophy } from "lucide-react";
import { Cover, GameCard } from "@/components/game-card";
import { Button, Card } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import type { Matchup, Round, Session } from "@/lib/types";
import { useCandidates } from "./hooks";

type Props = { session: Session; round: Round };

export function Classic({ session, round }: Props) {
  const { state, act } = useRoom();
  const { game, name } = useCandidates(session);
  const mine = round.my_votes[round.id];
  const counts = round.counts?.[round.id];
  const total = Object.values(counts ?? {}).reduce((a, b) => a + b, 0);
  const canVote = round.status === "open" && session.participants.includes(state.me.member_id);
  const tieHost = round.status === "tiebreak" && state.me.is_host;

  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {round.candidate_ids.map((id) => {
        const g = game(id);
        if (!g) return null;
        const votes = counts?.[id] ?? 0;
        const tied = round.data.tied?.includes(id);
        return (
          <motion.li key={id} layout initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
            <GameCard game={g} highlight={mine === id}>
              {counts && (
                <div>
                  <div className="h-2 overflow-hidden rounded-full bg-bg">
                    <motion.div className="h-full bg-accent" animate={{ width: `${total ? (votes / total) * 100 : 0}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted">{votes} voto(s)</p>
                </div>
              )}
              {canVote && (
                <Button variant={mine === id ? "primary" : "secondary"} aria-pressed={mine === id} onClick={() => act("cast_vote", { p_round: round.id, p_candidate: id })}>
                  {mine === id && <Check className="size-4" aria-hidden />}
                  {mine === id ? "Seu voto" : `Votar em ${name(id)}`}
                </Button>
              )}
              {tieHost && tied && (
                <Button onClick={() => act("resolve_tie", { p_round: round.id, p_candidate: id })}>Escolher este</Button>
              )}
            </GameCard>
          </motion.li>
        );
      })}
    </ul>
  );
}

export function Bracket({ session }: { session: Session }) {
  const { name } = useCandidates(session);
  const rounds = session.rounds.filter((r) => r.kind === "battle");
  return (
    <Card>
      <h2 className="mb-3 font-semibold">Chave do torneio</h2>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {rounds.map((r) => (
          <div key={r.id} className="flex min-w-44 flex-col justify-around gap-3">
            <h3 className="text-xs font-semibold uppercase text-muted">
              {r.matchups.length === 1 ? "Final" : `Rodada ${r.number}`}
            </h3>
            {r.matchups.map((m) => (
              <div key={m.id} className="rounded-lg border border-line text-sm">
                {[m.a, m.b].map((id, i) => (
                  <p
                    key={i}
                    className={`truncate px-2 py-1.5 ${i ? "border-t border-line" : ""} ${m.winner && m.winner === id ? "font-semibold text-good" : m.winner ? "text-muted line-through" : ""}`}
                  >
                    {id ? name(id) : <span className="text-muted">Folga</span>}
                  </p>
                ))}
              </div>
            ))}
          </div>
        ))}
        {session.status === "finished" && session.winner_candidate_id && (
          <div className="flex min-w-44 items-center gap-2 font-bold text-warn">
            <Trophy className="size-5" aria-hidden /> {name(session.winner_candidate_id)}
          </div>
        )}
      </div>
    </Card>
  );
}

export function Battle({ session, round }: Props) {
  const { state, act } = useRoom();
  const { game, name } = useCandidates(session);
  const canVote = round.status === "open" && session.participants.includes(state.me.member_id);
  const tieHost = round.status === "tiebreak" && state.me.is_host;

  const side = (m: Matchup, id: string) => {
    const g = game(id);
    const mine = round.my_votes[m.id] === id;
    return (
      <div className="flex-1">
        <button
          type="button"
          aria-pressed={mine}
          disabled={!canVote && !(tieHost && !m.winner)}
          onClick={() =>
            tieHost
              ? act("resolve_tie", { p_round: round.id, p_candidate: id, p_matchup: m.id })
              : act("cast_vote", { p_round: round.id, p_candidate: id, p_matchup: m.id })
          }
          className={`w-full overflow-hidden rounded-xl border text-left transition enabled:hover:border-accent-soft ${mine ? "border-accent shadow-[0_0_0_2px_var(--color-accent)]" : "border-line"} ${m.winner && m.winner !== id ? "opacity-40 grayscale" : ""}`}
        >
          {g && <Cover game={g} />}
          <span className="block p-2 font-semibold">{name(id)}</span>
        </button>
        {round.counts && <p className="mt-1 text-center text-xs text-muted">{round.counts[m.id]?.[id] ?? 0} voto(s)</p>}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <AnimatePresence mode="popLayout">
        {round.matchups
          .filter((m) => m.b)
          .map((m) => (
            <motion.div key={m.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex items-start gap-3">
              {side(m, m.a)}
              <span className="self-center font-display font-bold text-muted">VS</span>
              {side(m, m.b!)}
            </motion.div>
          ))}
      </AnimatePresence>
      {round.matchups.some((m) => !m.b) && (
        <p className="text-sm text-muted">Folga nesta rodada: {name(round.matchups.find((m) => !m.b)!.a)}</p>
      )}
      <Bracket session={session} />
    </div>
  );
}

const ANSWERS = [
  { value: 0, label: "Não jogaria", icon: ThumbsDown, key: "ArrowLeft" },
  { value: 1, label: "Talvez jogasse", icon: HelpCircle, key: "ArrowUp" },
  { value: 2, label: "Jogaria", icon: ThumbsUp, key: "ArrowRight" },
];

export function Match({ session, round }: Props) {
  const { state, act } = useRoom();
  const { game, name } = useCandidates(session);
  const canVote = round.status === "open" && session.participants.includes(state.me.member_id);
  const current = round.candidate_ids.find((id) => round.my_swipes[id] === undefined);
  const answered = Object.keys(round.my_swipes).length;
  const answer = (id: string, value: number) => act("cast_swipe", { p_round: round.id, p_candidate: id, p_value: value });

  useEffect(() => {
    if (!canVote || !current) return;
    const onKey = (e: KeyboardEvent) => {
      const found = ANSWERS.find((a) => a.key === e.key);
      if (found && !e.repeat) {
        e.preventDefault();
        answer(current, found.value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!canVote) return <p className="text-muted">Você não está participando desta sessão. Acompanhe o progresso acima.</p>;
  const g = current ? game(current) : undefined;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <p className="text-center text-sm text-muted">
        {answered} de {round.candidate_ids.length} respondidos
      </p>
      <AnimatePresence mode="wait">
        {current && g ? (
          <motion.div
            key={current}
            drag
            dragSnapToOrigin
            dragElastic={0.8}
            whileDrag={{ scale: 1.03, rotate: 2 }}
            onDragEnd={(_, info) => {
              const { x, y } = info.offset;
              if (x > 100) answer(current, 2);
              else if (x < -100) answer(current, 0);
              else if (y < -90) answer(current, 1);
            }}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="cursor-grab touch-none select-none"
          >
            <div className="pointer-events-none">
              <GameCard game={g}>
                {g.details?.description && <p className="line-clamp-4 text-sm text-muted">{g.details.description}</p>}
              </GameCard>
            </div>
          </motion.div>
        ) : (
          <Card className="text-center">
            <p className="font-semibold">Respostas enviadas.</p>
            <p className="text-sm text-muted">Você pode mudar abaixo até o encerramento.</p>
          </Card>
        )}
      </AnimatePresence>
      {current && (
        <>
          <div className="grid grid-cols-3 gap-2">
            {ANSWERS.map(({ value, label, icon: Icon }) => (
              <Button key={value} variant={value === 2 ? "primary" : "secondary"} className="flex-col py-3" onClick={() => answer(current, value)}>
                <Icon className="size-5" aria-hidden />
                {label}
              </Button>
            ))}
          </div>
          <p className="text-center text-xs text-muted">Arraste a carta (esquerda, cima, direita) ou use as setas do teclado.</p>
        </>
      )}
      {answered > 0 && (
        <ul className="text-sm">
          {round.candidate_ids
            .filter((id) => round.my_swipes[id] !== undefined)
            .map((id) => (
              <li key={id} className="flex items-center gap-2 border-t border-line py-1.5">
                <span className="min-w-0 flex-1 truncate">{name(id)}</span>
                {ANSWERS.map(({ value, label, icon: Icon }) => (
                  <Button key={value} variant={round.my_swipes[id] === value ? "primary" : "ghost"} aria-label={`${label}: ${name(id)}`} aria-pressed={round.my_swipes[id] === value} onClick={() => answer(id, value)}>
                    <Icon className="size-4" aria-hidden />
                  </Button>
                ))}
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
