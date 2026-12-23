"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, Card, ErrorNote, Input } from "@/components/ui";
import { useToast } from "@/components/toast";
import { useRoom } from "@/features/room/provider";
import { OWNERSHIP_LABEL } from "@/lib/game";
import { api } from "@/lib/supabase";

export default function Library() {
  const { state, act, refresh } = useRoom();
  const { library, me, room } = state;
  const toast = useToast();
  const [profile, setProfile] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(value: string) {
    setBusy(true);
    setError("");
    try {
      const res = await api<{ status: string; count: number }>("/api/steam/library", {
        method: "POST",
        body: JSON.stringify({ profile: value }),
      });
      toast(res.status === "ok" ? `${res.count} jogos encontrados.` : "Biblioteca privada ou indisponível.");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const games = state.games.filter((g) => !g.removed);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="flex flex-col gap-3">
        <h2 className="font-semibold">Perfil Steam (opcional)</h2>
        <p className="text-sm text-muted">
          Lemos apenas o que é público. Não pedimos senha nem login. Para aparecer, deixe em Steam → Perfil → Editar →
          Privacidade: &quot;Detalhes dos jogos&quot; como Público.
        </p>
        {library ? (
          <>
            <p className="text-sm">
              <span className="font-medium">{library.persona ?? library.steam_id}</span>
              <span className="block text-muted">
                {library.status === "ok"
                  ? `${library.game_count} jogos · atualizado em ${new Date(library.synced_at).toLocaleString("pt-BR")}`
                  : "Biblioteca privada ou indisponível. Isso não quer dizer que você não tem jogos: marque manualmente ao lado."}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" loading={busy} onClick={() => load(library.steam_id)}>
                Atualizar
              </Button>
              <Button variant="danger" onClick={() => act("unlink_steam")}>
                Desvincular e apagar dados
              </Button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              load(profile);
            }}
            className="flex flex-col gap-3"
          >
            <Input label="URL do perfil, SteamID64 ou nome personalizado" value={profile} onChange={(e) => setProfile(e.target.value)} required maxLength={200} placeholder="https://steamcommunity.com/id/seunome" />
            <Button type="submit" loading={busy}>
              Importar biblioteca
            </Button>
          </form>
        )}
        <ErrorNote>{error}</ErrorNote>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">Marcar manualmente</h2>
        <p className="mb-3 text-sm text-muted">Vale para qualquer plataforma.</p>
        {games.length === 0 ? (
          <Link href={`/sala/${room.id}/jogos`} className="text-sm text-accent-soft underline">
            Adicione jogos à sala primeiro
          </Link>
        ) : (
          <ul>
            {games.map((g) => {
              const status = g.owners[me.member_id] ?? "unknown";
              const set = (value: boolean | null) => act("set_ownership", { p_room: room.id, p_game: g.id, p_owns: value });
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-2 border-t border-line py-2 text-sm">
                  <span className="min-w-40 flex-1">
                    {g.name}
                    <span className="block text-xs text-muted">{OWNERSHIP_LABEL[status]}</span>
                  </span>
                  <Button variant={status === "declared" ? "primary" : "secondary"} aria-pressed={status === "declared"} onClick={() => set(status === "declared" ? null : true)}>
                    Tenho
                  </Button>
                  <Button variant={status === "declared_not" ? "primary" : "secondary"} aria-pressed={status === "declared_not"} onClick={() => set(status === "declared_not" ? null : false)}>
                    Não tenho
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
