"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { BarChart3, Gamepad2, History, Home, Library, Play, Settings, Users } from "lucide-react";
import { useToast } from "@/components/toast";
import { Avatar, Brand, Page } from "@/components/shell";
import { ErrorNote, Loading } from "@/components/ui";
import { RoomProvider, useRoom } from "@/features/room/provider";

export default function RoomLayout({ children }: { children: ReactNode }) {
  const { id } = useParams<{ id: string }>();
  return (
    <RoomProvider
      roomId={id}
      fallback={(state, error) => (
        <Page title={state?.access === "pending" ? state.room.name : undefined}>
          <ErrorNote>{error}</ErrorNote>
          {!state && !error && <Loading label="Abrindo a sala" />}
          {state?.access === "pending" && (
            <p className="text-muted">Seu pedido foi enviado. Aguarde o anfitrião aprovar, sem fechar esta página.</p>
          )}
          {state?.access === "none" && (
            <>
              <p className="text-muted">Você não participa desta sala. Peça o link de convite a um participante.</p>
              <Link href="/" className="text-accent-soft underline">
                Voltar ao início
              </Link>
            </>
          )}
        </Page>
      )}
    >
      <Frame>{children}</Frame>
    </RoomProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const { state, connected, reactions } = useRoom();
  const toast = useToast();
  const path = usePathname();
  const base = `/sala/${state.room.id}`;
  const session = state.session;

  // Avisos internos quando a sessão muda ou chega pedido de entrada.
  const status = session?.status;
  useEffect(() => {
    if (status === "lobby") toast("Sessão aberta: confirme sua presença.");
    if (status === "voting") toast("A votação começou!");
  }, [status, toast]);
  const waiting = state.pending.length;
  useEffect(() => {
    if (waiting) toast(`${waiting} pedido(s) de entrada aguardando.`);
  }, [waiting, toast]);

  const links = [
    { href: base, label: "Lobby", icon: Home },
    { href: `${base}/sessao`, label: "Sessão", icon: Play, dot: status === "lobby" || status === "voting" },
    { href: `${base}/jogos`, label: "Jogos", icon: Gamepad2 },
    { href: `${base}/biblioteca`, label: "Biblioteca", icon: Library },
    { href: `${base}/em-comum`, label: "Em comum", icon: Users },
    { href: `${base}/historico`, label: "Histórico", icon: History },
    { href: `${base}/estatisticas`, label: "Estatísticas", icon: BarChart3 },
    ...(state.me.is_host ? [{ href: `${base}/configuracoes`, label: "Ajustes", icon: Settings }] : []),
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3 py-4">
        <Brand />
        <div className="flex items-center gap-2">
          <Avatar name={state.room.name} color={state.room.color} size={28} />
          <span className="max-w-48 truncate font-semibold">{state.room.name}</span>
          <span
            title={connected ? "Conectado em tempo real" : "Reconectando"}
            className={`size-2.5 rounded-full ${connected ? "bg-good" : "animate-pulse bg-warn"}`}
          >
            <span className="sr-only">{connected ? "Conectado" : "Reconectando"}</span>
          </span>
        </div>
      </header>
      <nav aria-label="Seções da sala" className="-mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-line px-4">
        {links.map(({ href, label, icon: Icon, dot }) => (
          <Link
            key={href}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className={`flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm ${path === href ? "border-accent font-semibold" : "border-transparent text-muted hover:text-ink"}`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
            {dot && <span className="size-2 rounded-full bg-accent-soft" aria-label="em andamento" />}
          </Link>
        ))}
      </nav>
      <main>{children}</main>

      <div aria-live="polite" className="pointer-events-none fixed bottom-16 right-4 z-40 flex flex-col items-end gap-1">
        <AnimatePresence>
          {reactions.map((r) => (
            <motion.p
              key={r.id}
              initial={{ opacity: 0, y: 20, scale: 0.7 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -30 }}
              className="rounded-full border border-line bg-raised px-3 py-1 text-sm"
            >
              <span className="text-xl">{r.emoji}</span> {r.nickname}
            </motion.p>
          ))}
        </AnimatePresence>
      </div>
      <ReactionBar />
    </div>
  );
}

function ReactionBar() {
  const { state, act } = useRoom();
  return (
    <div
      role="group"
      aria-label="Enviar reação"
      className="fixed bottom-3 left-1/2 z-40 flex -translate-x-1/2 gap-0.5 rounded-full border border-line bg-surface/95 p-1 shadow-xl"
    >
      {["👍", "👎", "😂", "🔥", "😱", "🎉", "💀", "🤔"].map((emoji) => (
        <button
          key={emoji}
          type="button"
          aria-label={`Reagir com ${emoji}`}
          onClick={() => act("send_reaction", { p_room: state.room.id, p_emoji: emoji })}
          className="size-9 rounded-full text-lg hover:bg-raised"
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}
