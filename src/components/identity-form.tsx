"use client";

// Formulário com apelido que cria a identidade anônima (com CAPTCHA, se configurado) antes de enviar.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button, ErrorNote, Input } from "./ui";
import { ensureSession, hasSession } from "@/lib/supabase";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
type Turnstile = { render: (el: HTMLElement, opts: Record<string, unknown>) => string; reset: (id: string) => void };
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

export function IdentityForm({
  submitLabel,
  onSubmit,
  children,
  nicknameOptional,
}: {
  submitLabel: string;
  onSubmit: (nickname: string) => Promise<void>;
  children?: ReactNode;
  nicknameOptional?: boolean;
}) {
  const [nickname, setNickname] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsCaptcha, setNeedsCaptcha] = useState(false);
  const [token, setToken] = useState<string>();
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);

  useEffect(() => {
    // Lembrança apenas por conveniência; não vale como identidade.
    queueMicrotask(() => setNickname(localStorage.getItem("apelido") ?? ""));
    if (SITE_KEY) hasSession().then((has) => setNeedsCaptcha(!has));
  }, []);

  useEffect(() => {
    if (!needsCaptcha) return;
    const render = () => {
      if (box.current && window.turnstile && !widget.current) {
        widget.current = window.turnstile.render(box.current, { sitekey: SITE_KEY, theme: "dark", callback: setToken });
      }
    };
    if (window.turnstile) return render();
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.onload = render;
    document.head.appendChild(script);
  }, [needsCaptcha]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (needsCaptcha && !token) throw new Error("Aguarde a verificação anti-robô terminar.");
      await ensureSession(token);
      setNeedsCaptcha(false);
      localStorage.setItem("apelido", nickname.trim());
      await onSubmit(nickname.trim());
    } catch (e) {
      setError((e as Error).message);
      if (widget.current) window.turnstile?.reset(widget.current);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {children}
      <Input
        label="Seu apelido"
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        required={!nicknameOptional}
        minLength={2}
        maxLength={20}
        autoComplete="nickname"
        placeholder="Como seus amigos chamam você"
      />
      {needsCaptcha && <div ref={box} />}
      <ErrorNote>{error}</ErrorNote>
      <Button type="submit" loading={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
