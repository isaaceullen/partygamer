"use client";

// Preparação: presença, jogos candidatos, veto, modo e regras.
import Link from "next/link";
import { Ban, Check, Play, Plus, X } from "lucide-react";
import { Cover } from "@/components/game-card";
import { Button, Card, Select, Toggle } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { MODES } from "@/lib/game";
import type { Mode, Session, SessionConfig } from "@/lib/types";
import { useCandidates } from "./hooks";

export function Prepare({ session }: { session: Session }) {
  const { state, act, nameOf } = useRoom();
  const { me, room, members, games } = state;
  const { game, name } = useCandidates(session);
  const present = session.participants.includes(me.member_id);
  const chosen = new Set(session.candidates.map((c) => c.game_id));
  const available = games.filter((g) => !g.removed && !chosen.has(g.id));
  const configure = (patch: Partial<SessionConfig>, mode: Mode = session.mode) =>
    act("configure_session", { p_session: session.id, p_mode: mode, p_config: patch });

  return (
    <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold">Presença</h2>
              <p className="text-sm text-muted">
                {session.participants.length ? session.participants.map(nameOf).join(", ") : "Ninguém confirmou ainda."} (
                {session.participants.length} de {members.length})
              </p>
            </div>
            <Button variant={present ? "secondary" : "primary"} onClick={() => act("set_presence", { p_session: session.id, p_confirmed: !present })}>
              {present ? <X className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
              {present ? "Não vou participar" : "Confirmar presença"}
            </Button>
          </div>
        </Card>

        <Card>
          <h2 className="mb-1 font-semibold">Candidatos ({session.candidates.length})</h2>
          {session.config.veto && (
            <p className="mb-2 text-sm text-warn">
              Veto ligado: cada participante pode vetar um jogo. {session.my_veto ? "Você já usou o seu." : "Não dá para desfazer."}
            </p>
          )}
          <ul className="grid gap-3 sm:grid-cols-2">
            {session.candidates.map((c) => {
              const g = game(c.id);
              return (
                <li key={c.id} className={`overflow-hidden rounded-lg border ${c.vetoed ? "border-bad/60" : "border-line"}`}>
                  {g && <Cover game={g} />}
                  <div className="flex items-center gap-2 p-2 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{name(c.id)}</span>
                      <span className="text-xs text-muted">{c.vetoed ? <span className="text-bad">Vetado</span> : `Sugerido por ${nameOf(c.suggested_by)}`}</span>
                    </span>
                    {session.config.veto && present && !session.my_veto && !c.vetoed && (
                      <Button variant="ghost" aria-label={`Vetar ${name(c.id)}`} onClick={() => act("veto_candidate", { p_session: session.id, p_candidate: c.id })}>
                        <Ban className="size-4" aria-hidden />
                      </Button>
                    )}
                    {(me.is_host || c.suggested_by === me.member_id) && (
                      <Button variant="ghost" aria-label={`Retirar ${name(c.id)}`} onClick={() => act("remove_candidate", { p_session: session.id, p_candidate: c.id })}>
                        <X className="size-4" aria-hidden />
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <h3 className="mb-2 mt-5 text-sm font-semibold">Sugerir do catálogo da sala</h3>
          {available.length === 0 ? (
            <p className="text-sm text-muted">
              Todos já são candidatos.{" "}
              <Link href={`/sala/${room.id}/jogos`} className="text-accent-soft underline">
                Adicionar jogos
              </Link>
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {available.length > 1 && (
                <Button
                  onClick={async () => {
                    for (const g of available.slice(0, 32 - session.candidates.length)) {
                      if (!(await act("add_candidate", { p_session: session.id, p_game: g.id }))) break;
                    }
                  }}
                >
                  Adicionar todos
                </Button>
              )}
              {available.map((g) => (
                <Button key={g.id} variant="secondary" onClick={() => act("add_candidate", { p_session: session.id, p_game: g.id })}>
                  <Plus className="size-4" aria-hidden /> {g.name}
                </Button>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-1 font-semibold">{MODES[session.mode].name}</h2>
          <p className="text-sm text-muted">{MODES[session.mode].rules}</p>
          {me.is_host ? (
            <div className="mt-4 flex flex-col gap-3">
              <Select label="Modo de votação" value={session.mode} onChange={(e) => configure({}, e.target.value as Mode)}>
                {Object.entries(MODES).map(([v, m]) => (
                  <option key={v} value={v}>{m.name}</option>
                ))}
              </Select>
              <Rules mode={session.mode} config={session.config} onChange={configure} />
              <Button
                disabled={session.candidates.length < 2}
                onClick={() => act("start_voting", { p_session: session.id })}
              >
                <Play className="size-4" aria-hidden /> Começar
              </Button>
              {session.candidates.length < 2 && <p className="text-xs text-muted">São necessários pelo menos 2 jogos.</p>}
              <Button variant="ghost" onClick={() => act("cancel_session", { p_session: session.id })}>
                Cancelar sessão
              </Button>
            </div>
          ) : (
            <p className="mt-3 text-sm">
              {session.config.secret ? "Voto secreto." : "Voto público."} Aguarde o anfitrião começar.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Regras da votação; também usadas como padrão da sala nas configurações. */
export function Rules({ mode, config, onChange }: { mode: Mode | null; config: SessionConfig; onChange: (patch: Partial<SessionConfig>) => void }) {
  const is = (...modes: Mode[]) => !mode || modes.includes(mode);
  return (
    <>
      {is("wheel") && (
        <Select label="Chances na roleta" value={config.wheel} onChange={(e) => onChange({ wheel: e.target.value as SessionConfig["wheel"] })}>
          <option value="equal">Iguais para todos os jogos</option>
          <option value="weighted">Proporcionais aos votos (vota antes)</option>
        </Select>
      )}
      {is("classic", "wheel", "battle", "match") && (
        <>
          <Toggle label="Voto secreto" hint="Ninguém vê em que você votou." checked={config.secret} onChange={(secret) => onChange({ secret })} />
          <Select label="Cronômetro" value={config.duration} onChange={(e) => onChange({ duration: Number(e.target.value) })}>
            <option value={0}>Sem limite</option>
            <option value={30}>30 segundos</option>
            <option value={60}>1 minuto</option>
            <option value={120}>2 minutos</option>
            <option value={300}>5 minutos</option>
          </Select>
          <Toggle label="Encerrar quando todos votarem" checked={config.close_when_all} onChange={(close_when_all) => onChange({ close_when_all })} />
        </>
      )}
      {is("classic", "battle") && (
        <Select label="Em caso de empate" value={config.tie} onChange={(e) => onChange({ tie: e.target.value as SessionConfig["tie"] })}>
          <option value="random">Sorteio no servidor</option>
          {mode !== "battle" && <option value="runoff">Nova rodada entre os empatados</option>}
          <option value="host">Anfitrião decide</option>
        </Select>
      )}
      {is("match") && <Toggle label="Final entre os 3 mais compatíveis" checked={config.final_vote} onChange={(final_vote) => onChange({ final_vote })} />}
      <Toggle label="Um veto por pessoa" checked={config.veto} onChange={(veto) => onChange({ veto })} />
      <Select label="Anti-repetição" value={config.anti_repeat} onChange={(e) => onChange({ anti_repeat: e.target.value as SessionConfig["anti_repeat"] })}>
        <option value="off">Desligada</option>
        <option value="deprioritize">Reduzir chance dos recentes</option>
        <option value="exclude">Excluir os recentes</option>
      </Select>
      {config.anti_repeat !== "off" && (
        <Select label="Considerar recentes os vencedores das últimas" value={config.recent_count} onChange={(e) => onChange({ recent_count: Number(e.target.value) })}>
          {[1, 2, 3, 5, 10].map((n) => (
            <option key={n} value={n}>{n} sessões</option>
          ))}
        </Select>
      )}
      <Toggle label="Só jogos gratuitos" checked={config.only_free} onChange={(only_free) => onChange({ only_free })} />
      <Toggle label="Só jogos que todos têm" hint="Posse desconhecida não conta." checked={config.only_all_own} onChange={(only_all_own) => onChange({ only_all_own })} />
      <Toggle label="Só jogos que comportam o grupo" hint="Jogos sem máximo informado continuam." checked={config.fits_players} onChange={(fits_players) => onChange({ fits_players })} />
    </>
  );
}
