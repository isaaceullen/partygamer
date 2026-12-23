"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Crown, Dices, ListChecks, Swords, Heart, Shuffle } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { Avatar, Brand } from "@/components/shell";
import { MODES } from "@/lib/game";
import { hasSession, rpc } from "@/lib/supabase";

type MyRoom = { id: string; name: string; color: number; nickname: string; is_host: boolean; status: string };
const ICONS = { classic: ListChecks, wheel: Dices, battle: Swords, match: Heart, chaos: Shuffle };

export default function Home() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [rooms, setRooms] = useState<MyRoom[]>([]);

  useEffect(() => {
    hasSession().then(async (has) => {
      if (has) setRooms(await rpc<MyRoom[]>("my_rooms").catch(() => []));
    });
  }, []);

  function join(e: FormEvent) {
    e.preventDefault();
    const clean = code.trim().split("/").pop()!.toUpperCase();
    if (clean) router.push(`/entrar/${encodeURIComponent(clean)}`);
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-12 px-4 py-6">
      <header className="flex items-center justify-between">
        <Brand />
        <Link href="/recuperar" className="text-sm text-muted hover:text-ink">
          Recuperar sala
        </Link>
      </header>

      <main className="grid items-start gap-8 md:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-5">
          <h1 className="text-4xl font-bold leading-tight sm:text-5xl">
            Menos discussão no chat.
            <br />
            <span className="text-accent-soft">Mais tempo jogando.</span>
          </h1>
          <p className="max-w-lg text-muted">
            Crie uma sala, mande o link para os amigos e decidam juntos o jogo de hoje. Sem cadastro, sem senha: só um
            apelido.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => router.push("/criar")} className="px-6">
              Criar sala <ArrowRight className="size-4" aria-hidden />
            </Button>
          </div>
          <form onSubmit={join} className="flex max-w-sm items-end gap-2">
            <Input
              label="Tem um convite?"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código ou link"
              className="flex-1"
              required
            />
            <Button type="submit" variant="secondary">
              Entrar
            </Button>
          </form>
        </div>

        {rooms.length > 0 ? (
          <Card>
            <h2 className="mb-3 font-semibold">Suas salas</h2>
            <ul className="flex flex-col gap-1">
              {rooms.map((r) => (
                <li key={r.id}>
                  <Link href={`/sala/${r.id}`} className="flex items-center gap-3 rounded-lg p-2 hover:bg-raised">
                    <Avatar name={r.name} color={r.color} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="text-xs text-muted">
                        {r.status === "pending" ? "Aguardando aprovação" : `Como ${r.nickname}`}
                      </span>
                    </span>
                    {r.is_host && <Crown className="size-4 text-warn" aria-label="Você é o anfitrião" />}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <h2 className="mb-3 font-semibold">Cinco jeitos de decidir</h2>
            <ul className="flex flex-col gap-3">
              {Object.entries(MODES).map(([key, m]) => {
                const Icon = ICONS[key as keyof typeof ICONS];
                return (
                  <li key={key} className="flex gap-3">
                    <Icon className="mt-0.5 size-5 shrink-0 text-blue" aria-hidden />
                    <span>
                      <span className="block font-medium">{m.name}</span>
                      <span className="text-sm text-muted">{m.rules}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </main>

      <footer className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4 text-xs text-muted">
        <Link href="/privacidade" className="hover:text-ink">
          Privacidade e meus dados
        </Link>
        <span>Projeto independente, sem vínculo com a Valve, a Steam ou o Discord.</span>
      </footer>
    </div>
  );
}
