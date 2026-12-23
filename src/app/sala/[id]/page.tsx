"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Check, Copy, Crown, LogOut, Pencil, Play, Share2, UserMinus, X } from "lucide-react";
import { useToast } from "@/components/toast";
import { Avatar } from "@/components/shell";
import { Button, Card, Input, Modal } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { MODES } from "@/lib/game";

export default function Lobby() {
  const { state, online, act } = useRoom();
  const { room, me, members, pending, session } = state;
  const toast = useToast();
  const router = useRouter();
  const [renaming, setRenaming] = useState(false);
  const [nickname, setNickname] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; text: string; run: () => void }>();
  const link = typeof window === "undefined" ? "" : `${window.location.origin}/entrar/${room.invite_code}`;

  async function share() {
    const data = { title: "Party Gamer", text: `Entre na sala "${room.name}"`, url: link };
    if (navigator.share) return navigator.share(data).catch(() => {});
    await navigator.clipboard.writeText(link);
    toast("Link copiado.");
  }

  async function rename(e: FormEvent) {
    e.preventDefault();
    if (await act("set_nickname", { p_room: room.id, p_nickname: nickname })) setRenaming(false);
  }

  return (
    <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
      <div className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-1 font-semibold">Convide os amigos</h2>
          <p className="mb-3 text-sm text-muted">
            {room.entries_blocked ? "Novas entradas estão bloqueadas." : room.approval_required ? "Novas entradas passam pela sua aprovação." : "Quem tiver o link entra direto."}
          </p>
          <p data-testid="invite-code" className="mb-3 select-all rounded-lg bg-bg p-3 text-center font-mono text-2xl tracking-widest">
            {room.invite_code}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(link);
                toast("Link copiado.");
              }}
            >
              <Copy className="size-4" aria-hidden /> Copiar link
            </Button>
            <Button variant="secondary" onClick={share}>
              <Share2 className="size-4" aria-hidden /> Compartilhar
            </Button>
          </div>
        </Card>

        <Card className="flex flex-col items-start gap-3">
          <h2 className="font-semibold">
            {session?.status === "voting" ? "Votação em andamento" : session?.status === "lobby" ? "Sessão sendo preparada" : "Bora decidir?"}
          </h2>
          {session && (session.status === "voting" || session.status === "lobby") ? (
            <>
              <p className="text-sm text-muted">{MODES[session.mode].name}</p>
              <Button onClick={() => router.push(`/sala/${room.id}/sessao`)}>
                <Play className="size-4" aria-hidden /> Ir para a sessão
              </Button>
            </>
          ) : me.is_host ? (
            <Button
              onClick={async () => {
                if (await act("create_session", { p_room: room.id, p_mode: "classic" })) router.push(`/sala/${room.id}/sessao`);
              }}
            >
              <Play className="size-4" aria-hidden /> Iniciar sessão
            </Button>
          ) : (
            <p className="text-sm text-muted">Aguarde o anfitrião iniciar uma sessão. Enquanto isso, sugira jogos.</p>
          )}
          <Link href={`/sala/${room.id}/jogos`} className="text-sm text-accent-soft underline">
            {state.games.filter((g) => !g.removed).length} jogo(s) no catálogo da sala
          </Link>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        {pending.length > 0 && (
          <Card className="border-warn/50">
            <h2 className="mb-2 font-semibold">Pedidos de entrada</h2>
            <ul className="flex flex-col gap-2">
              {pending.map((p) => (
                <li key={p.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{p.nickname}</span>
                    {p.is_claim && <span className="text-xs text-warn">Quer reassumir o participante com este apelido. Confirme que é a mesma pessoa.</span>}
                  </span>
                  <Button aria-label={`Aprovar ${p.nickname}`} onClick={() => act("decide_member", { p_room: room.id, p_member: p.id, p_approve: true })}>
                    <Check className="size-4" aria-hidden />
                  </Button>
                  <Button variant="secondary" aria-label={`Recusar ${p.nickname}`} onClick={() => act("decide_member", { p_room: room.id, p_member: p.id, p_approve: false })}>
                    <X className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card>
          <h2 className="mb-3 font-semibold">
            Participantes <span className="text-sm font-normal text-muted">{members.filter((m) => online.has(m.id)).length} online de {members.length}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <span className="relative">
                  <Avatar name={m.nickname} />
                  <span className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-surface ${online.has(m.id) ? "bg-good" : "bg-line"}`} />
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {m.nickname}
                  {m.id === me.member_id && <span className="text-muted"> (você)</span>}
                  <span className="sr-only">{online.has(m.id) ? ", online" : ", offline"}</span>
                </span>
                {m.is_host && <Crown className="size-4 text-warn" aria-label="Anfitrião" />}
                {m.id === me.member_id && (
                  <Button variant="ghost" aria-label="Trocar apelido" onClick={() => { setNickname(m.nickname); setRenaming(true); }}>
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                )}
                {me.is_host && m.id !== me.member_id && (
                  <>
                    <Button
                      variant="ghost"
                      aria-label={`Tornar ${m.nickname} anfitrião`}
                      onClick={() => setConfirm({ title: "Transferir administração?", text: `${m.nickname} passa a ser o anfitrião e você deixa de ser.`, run: () => act("transfer_host", { p_room: room.id, p_member: m.id }) })}
                    >
                      <Crown className="size-4" aria-hidden />
                    </Button>
                    <Button
                      variant="ghost"
                      aria-label={`Expulsar ${m.nickname}`}
                      onClick={() => setConfirm({ title: "Expulsar participante?", text: `${m.nickname} sai da sala e não consegue voltar com a mesma identidade.`, run: () => act("kick_member", { p_room: room.id, p_member: m.id }) })}
                    >
                      <UserMinus className="size-4" aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {!me.is_host && (
            <Button
              variant="ghost"
              className="mt-3"
              onClick={() => setConfirm({ title: "Sair da sala?", text: "Você precisará de um convite para voltar.", run: async () => { if (await act("leave_room", { p_room: room.id })) router.push("/"); } })}
            >
              <LogOut className="size-4" aria-hidden /> Sair da sala
            </Button>
          )}
        </Card>
      </div>

      <Modal open={renaming} title="Trocar apelido" onClose={() => setRenaming(false)}>
        <form onSubmit={rename} className="flex flex-col gap-3">
          <Input label="Novo apelido" value={nickname} onChange={(e) => setNickname(e.target.value)} minLength={2} maxLength={20} required />
          <Button type="submit">Salvar</Button>
        </form>
      </Modal>
      <Modal open={!!confirm} title={confirm?.title ?? ""} onClose={() => setConfirm(undefined)}>
        <p className="mb-4 text-sm text-muted">{confirm?.text}</p>
        <Button variant="danger" onClick={() => { confirm?.run(); setConfirm(undefined); }}>
          Confirmar
        </Button>
      </Modal>
    </div>
  );
}
