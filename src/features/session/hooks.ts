"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRoom } from "@/features/room/provider";
import { rpc } from "@/lib/supabase";
import type { Round, Session } from "@/lib/types";

/** Relógio corrigido pelo horário do banco. */
export function useServerNow(interval = 250) {
  const { offset } = useRoom();
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    queueMicrotask(tick);
    const timer = setInterval(tick, interval);
    return () => clearInterval(timer);
  }, [offset, interval]);
  return now;
}

/** Segundos restantes. Quando zera, pede ao banco para encerrar (ele confere o próprio relógio). */
export function useCountdown(session: Session, round: Round) {
  const { refresh } = useRoom();
  const now = useServerNow();
  const left = round.closes_at ? Math.max(0, Math.ceil((Date.parse(round.closes_at) - now) / 1000)) : null;
  const expired = left === 0 && round.status === "open" && session.status === "voting";

  useEffect(() => {
    if (!expired) return;
    const close = () => rpc("advance_session", { p_session: session.id }).then(refresh).catch(() => {});
    const first = setTimeout(close, 300 + Math.random() * 700);
    const retry = setInterval(close, 3000);
    return () => {
      clearTimeout(first);
      clearInterval(retry);
    };
  }, [expired, session.id, refresh]);

  return left;
}

const listeners = new Set<() => void>();
const readSound = () => localStorage.getItem("som") === "1";

/** Efeitos sonoros gerados no navegador, desligados por padrão. */
export function useSound() {
  const enabled = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    readSound,
    () => false,
  );

  const play = useCallback((kind: "tick" | "win") => {
    if (!readSound()) return;
    try {
      const audio = new AudioContext();
      const notes = kind === "win" ? [523, 659, 784, 1047] : [440];
      notes.forEach((freq, i) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        const at = audio.currentTime + i * 0.12;
        osc.type = "triangle";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.12, at);
        gain.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
        osc.connect(gain).connect(audio.destination);
        osc.start(at);
        osc.stop(at + 0.25);
      });
      setTimeout(() => audio.close(), 1200);
    } catch {
      // Navegador sem áudio: segue sem som.
    }
  }, []);

  const toggle = useCallback(() => {
    localStorage.setItem("som", readSound() ? "0" : "1");
    listeners.forEach((l) => l());
  }, []);

  return { enabled, toggle, play };
}

export function useCandidates(session: Session) {
  const { gameOf } = useRoom();
  const byId = new Map(session.candidates.map((c) => [c.id, c]));
  const game = (candidateId: string) => gameOf(byId.get(candidateId)?.game_id ?? "");
  const name = (candidateId: string) => game(candidateId)?.name ?? "Jogo removido";
  return { byId, game, name };
}
