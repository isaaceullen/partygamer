"use client";

import { Play, Volume2, VolumeX } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { useCountdown, useSound } from "@/features/session/hooks";
import { Prepare } from "@/features/session/prepare";
import { Reveal } from "@/features/session/reveal";
import { Battle, Classic, Match } from "@/features/session/voting";
import { MODES } from "@/lib/game";
import type { Round, Session } from "@/lib/types";

export default function SessionPage() {
  const { state, act } = useRoom();
  const { session, me, room } = state;
  const sound = useSound();
  const newSession = () => act("create_session", { p_room: room.id, p_mode: session?.mode ?? "classic" });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{session ? MODES[session.mode].name : "Sessão"}</h1>
        <Button variant="ghost" aria-pressed={sound.enabled} onClick={sound.toggle}>
          {sound.enabled ? <Volume2 className="size-4" aria-hidden /> : <VolumeX className="size-4" aria-hidden />}
          Som {sound.enabled ? "ligado" : "desligado"}
        </Button>
      </div>

      {!session && (
        <Card className="flex flex-col items-start gap-3">
          <p className="text-muted">Nenhuma sessão em andamento.</p>
          {me.is_host ? (
            <Button onClick={newSession}>
              <Play className="size-4" aria-hidden /> Iniciar sessão
            </Button>
          ) : (
            <p className="text-sm">Aguarde o anfitrião.</p>
          )}
        </Card>
      )}
      {session?.status === "lobby" && <Prepare session={session} />}
      {session?.status === "voting" && session.rounds.length > 0 && <Voting session={session} round={session.rounds.at(-1)!} />}
      {session?.status === "finished" && (
        <>
          <Reveal key={session.id} session={session} />
          {me.is_host && (
            <Button onClick={newSession} className="self-center">
              <Play className="size-4" aria-hidden /> Nova sessão
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function Voting({ session, round }: { session: Session; round: Round }) {
  const { state, act, nameOf } = useRoom();
  const left = useCountdown(session, round);
  const needed =
    round.kind === "swipe" ? round.candidate_ids.length : round.kind === "battle" ? round.matchups.filter((m) => m.b).length : 1;
  const done = session.participants.filter((id) => (round.progress[id] ?? 0) >= needed);
  const title =
    round.kind === "final" ? "Final entre os mais compatíveis"
    : round.data.runoff ? "Rodada de desempate"
    : session.mode === "wheel" ? "Vote para definir as chances da roleta"
    : session.mode === "battle" ? `Rodada ${round.number}`
    : null;

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          {title && <p className="font-semibold">{title}</p>}
          <p className="text-sm text-muted">
            {done.length} de {session.participants.length} já votaram{session.config.secret && " · voto secreto"}
          </p>
          <ul className="mt-1 flex flex-wrap gap-1.5 text-xs">
            {session.participants.map((id) => (
              <li key={id} className={`rounded-full border px-2 py-0.5 ${done.includes(id) ? "border-good/50 text-good" : "border-line text-muted"}`}>
                {nameOf(id)}
                <span className="sr-only">{done.includes(id) ? " já votou" : " ainda não votou"}</span>
              </li>
            ))}
          </ul>
        </div>
        {left !== null && (
          <p role="timer" aria-label="Tempo restante" className={`font-display text-3xl font-bold tabular-nums ${left <= 10 ? "text-bad" : ""}`}>
            {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
          </p>
        )}
        {state.me.is_host && (
          <div className="flex gap-2">
            {round.status === "open" && (
              <Button variant="secondary" onClick={() => act("force_close_round", { p_round: round.id })}>
                Encerrar rodada
              </Button>
            )}
            <Button variant="ghost" onClick={() => act("cancel_session", { p_session: session.id })}>
              Cancelar
            </Button>
          </div>
        )}
      </Card>
      {round.status === "tiebreak" && (
        <p role="status" className="rounded-lg border border-warn/50 bg-warn/10 p-3 text-sm">
          Empate. {state.me.is_host ? "Escolha o vencedor abaixo." : "O anfitrião vai decidir."}
        </p>
      )}
      {round.kind === "battle" ? (
        <Battle session={session} round={round} />
      ) : round.kind === "swipe" ? (
        <Match key={round.id} session={session} round={round} />
      ) : (
        <Classic session={session} round={round} />
      )}
    </div>
  );
}
