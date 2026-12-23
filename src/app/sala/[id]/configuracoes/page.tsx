"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useToast } from "@/components/toast";
import { ROOM_COLORS } from "@/components/shell";
import { Button, Card, Input, Toggle } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { Rules } from "@/features/session/prepare";
import { DEFAULT_CONFIG } from "@/lib/game";

export default function Settings() {
  const { state, act } = useRoom();
  const { room, me } = state;
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(room.name);
  const [max, setMax] = useState(String(room.max_members));
  const [confirm, setConfirm] = useState("");

  if (!me.is_host) return <p className="text-muted">Apenas o anfitrião vê as configurações.</p>;
  const update = (patch: Record<string, unknown>) => act("update_room", { p_room: room.id, p_patch: patch });
  const config = { ...DEFAULT_CONFIG, ...room.defaults };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await update({ name, max_members: Number(max) })) toast("Salvo.");
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <Card>
          <h2 className="mb-3 font-semibold">Sala</h2>
          <form onSubmit={save} className="flex flex-col gap-3">
            <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={40} required />
            <Input label="Máximo de participantes" type="number" min={2} max={32} value={max} onChange={(e) => setMax(e.target.value)} required />
            <Button type="submit" variant="secondary">
              Salvar
            </Button>
          </form>
          <div className="mt-4 flex flex-wrap gap-2">
            {ROOM_COLORS.map((c, i) => (
              <button
                key={c}
                type="button"
                aria-label={`Cor ${i + 1}`}
                aria-pressed={room.color === i}
                onClick={() => update({ color: i })}
                className={`size-8 rounded-full ${room.color === i ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
                style={{ background: c }}
              />
            ))}
          </div>
        </Card>

        <Card className="flex flex-col gap-2">
          <h2 className="font-semibold">Permissões e entrada</h2>
          <Toggle
            label="Participantes podem adicionar e remover jogos"
            hint="Desligado: só o anfitrião."
            checked={room.members_can_manage_games}
            onChange={(v) => update({ members_can_manage_games: v })}
          />
          <Toggle label="Aprovar novos participantes" checked={room.approval_required} onChange={(v) => update({ approval_required: v })} />
          <Toggle label="Bloquear novas entradas" checked={room.entries_blocked} onChange={(v) => update({ entries_blocked: v })} />
          <Button
            variant="secondary"
            className="mt-2 self-start"
            onClick={async () => {
              if (await act("regenerate_invite", { p_room: room.id })) toast("Novo convite gerado. O anterior não vale mais.");
            }}
          >
            Gerar novo convite
          </Button>
        </Card>

        <Card className="flex flex-col gap-3 border-bad/40">
          <h2 className="font-semibold text-bad">Excluir sala</h2>
          <p className="text-sm text-muted">Apaga jogos, sessões e histórico, sem volta. Para confirmar, digite: {room.name}</p>
          <Input label="Nome da sala" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <Button
            variant="danger"
            disabled={confirm.trim() !== room.name}
            onClick={async () => {
              if (await act("delete_room", { p_room: room.id, p_confirm_name: confirm })) router.push("/");
            }}
          >
            Excluir definitivamente
          </Button>
        </Card>
      </div>

      <Card className="flex flex-col gap-3 self-start">
        <h2 className="font-semibold">Regras padrão das novas sessões</h2>
        <Rules mode={null} config={config} onChange={(patch) => update({ defaults: { ...config, ...patch } })} />
      </Card>
    </div>
  );
}
