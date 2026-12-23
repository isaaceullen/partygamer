"use client";

// Mantém o estado da sala sincronizado. O canal em tempo real só avisa; os dados vêm do banco.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/toast";
import { hasSession, rpc, supabase } from "@/lib/supabase";
import type { Game, MemberState, RoomState } from "@/lib/types";

export type Reaction = { id: number; emoji: string; nickname: string };

interface RoomContext {
  state: MemberState;
  online: Set<string>;
  connected: boolean;
  reactions: Reaction[];
  /** Diferença entre o relógio do banco e o deste aparelho, em ms. */
  offset: number;
  refresh: () => Promise<void>;
  /** Executa uma função do banco, atualiza a tela e mostra erros. */
  act: (fn: string, args?: Record<string, unknown>) => Promise<boolean>;
  nameOf: (memberId: string | null) => string;
  gameOf: (gameId: string) => Game | undefined;
}

const Context = createContext<RoomContext | null>(null);
export const useRoom = () => useContext(Context)!;

export function RoomProvider({
  roomId,
  children,
  fallback,
}: {
  roomId: string;
  children: ReactNode;
  fallback: (state: RoomState | null, error: string) => ReactNode;
}) {
  const toast = useToast();
  const [state, setState] = useState<RoomState | null>(null);
  const [error, setError] = useState("");
  const [offset, setOffset] = useState(0);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [connected, setConnected] = useState(false);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const sequence = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++sequence.current;
    try {
      if (!(await hasSession())) return setState({ access: "none" });
      const next = await rpc<RoomState>("get_room_state", { p_room: roomId });
      if (mine !== sequence.current) return; // chegou fora de ordem: descarta
      setState(next);
      if (next.access === "member") setOffset(Date.parse(next.server_now) - Date.now());
      setError("");
    } catch (e) {
      if (mine === sequence.current) setError((e as Error).message);
    }
  }, [roomId]);

  const memberId = state?.access === "member" ? state.me.member_id : null;

  useEffect(() => {
    queueMicrotask(refresh);
    const wake = () => document.visibilityState === "visible" && refresh();
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [refresh]);

  // Reserva: se o tempo real cair (ou enquanto aguarda aprovação), consulta periodicamente.
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), connected ? 45_000 : 5_000);
    return () => clearInterval(timer);
  }, [connected, refresh]);

  useEffect(() => {
    if (!memberId) return;
    const client = supabase();
    let debounce: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const channel = client.channel(`room:${roomId}`, { config: { private: true, presence: { key: memberId } } });
    channel
      .on("broadcast", { event: "changed" }, () => {
        clearTimeout(debounce);
        debounce = setTimeout(refresh, 120 + Math.random() * 200);
      })
      .on("broadcast", { event: "reaction" }, ({ payload }) => {
        const item = { id: Date.now() + Math.random(), emoji: String(payload.emoji), nickname: String(payload.nickname) };
        setReactions((list) => [...list.slice(-11), item]);
        setTimeout(() => setReactions((list) => list.filter((r) => r.id !== item.id)), 3000);
      })
      .on("presence", { event: "sync" }, () => setOnline(new Set(Object.keys(channel.presenceState()))));
    client.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel.subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") {
          channel.track({ at: Date.now() });
          refresh(); // recupera o que aconteceu enquanto estava desconectado
        }
      });
    });
    return () => {
      cancelled = true;
      clearTimeout(debounce);
      client.removeChannel(channel);
    };
  }, [roomId, memberId, refresh]);

  const act = useCallback(
    async (fn: string, args?: Record<string, unknown>) => {
      try {
        await rpc(fn, args);
        await refresh();
        return true;
      } catch (e) {
        toast((e as Error).message, "error");
        await refresh();
        return false;
      }
    },
    [refresh, toast],
  );

  if (!state || state.access !== "member") return fallback(state, error);

  const nameOf = (id: string | null) =>
    state.members.find((m) => m.id === id)?.nickname ?? (id ? (state.former[id] ?? "Ex-participante") : "Alguém");
  const gameOf = (id: string) => state.games.find((g) => g.id === id);

  return (
    <Context.Provider value={{ state, online, connected, reactions, offset, refresh, act, nameOf, gameOf }}>
      {children}
    </Context.Provider>
  );
}
