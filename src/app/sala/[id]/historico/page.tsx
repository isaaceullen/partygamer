"use client";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, ErrorNote, Loading, Modal } from "@/components/ui";
import { useRoom } from "@/features/room/provider";
import { MODES } from "@/lib/game";
import { rpc } from "@/lib/supabase";
import type { Mode } from "@/lib/types";

type Entry = {
  id: string;
  mode: Mode;
  finished_at: string;
  secret: boolean;
  winner: string;
  participants: string[];
  tally: { name: string; votes: number }[];
};

export default function HistoryPage() {
  const { state, act } = useRoom();
  const [removing, setRemoving] = useState<Entry>();
  const [entries, setEntries] = useState<Entry[]>();
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");

  async function load(offset: number) {
    try {
      const page = await rpc<Entry[]>("get_history", { p_room: state.room.id, p_offset: offset });
      setEntries((list) => (offset ? [...(list ?? []), ...page] : page));
      setMore(page.length === 20);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  useEffect(() => {
    queueMicrotask(() => load(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.session?.status]);

  async function remove(id: string) {
    setRemoving(undefined);
    if (await act("delete_session", { p_session: id })) await load(0);
  }

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!entries) return <Loading />;

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">Histórico</h1>
      {entries.length === 0 && <p className="text-muted">As sessões concluídas aparecem aqui.</p>}
      {entries.map((e) => (
        <Card key={e.id}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold">{e.winner}</h2>
            <time dateTime={e.finished_at} className="text-sm text-muted">
              {new Date(e.finished_at).toLocaleString("pt-BR")}
            </time>
          </div>
          <p className="text-sm text-muted">
            {MODES[e.mode].name}
            {e.secret && " · voto secreto"} · {e.participants.join(", ")}
          </p>
          {e.tally.length > 0 && <p className="mt-2 text-sm">{e.tally.map((t) => `${t.name}: ${t.votes}`).join(" · ")}</p>}
          {state.me.is_host && (
            <Button variant="danger" className="mt-3" onClick={() => setRemoving(e)}>
              <Trash2 className="size-4" aria-hidden /> Excluir
            </Button>
          )}
        </Card>
      ))}
      <Modal open={!!removing} title="Excluir sessão?" onClose={() => setRemoving(undefined)}>
        {removing && (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              A sessão vencida por <strong>{removing.winner}</strong> sai do histórico e das estatísticas. Não dá para
              desfazer.
            </p>
            <Button variant="danger" onClick={() => remove(removing.id)}>
              Excluir sessão
            </Button>
          </div>
        )}
      </Modal>
      {more && (
        <Button variant="secondary" onClick={() => load(entries.length)}>
          Carregar mais
        </Button>
      )}
    </div>
  );
}
