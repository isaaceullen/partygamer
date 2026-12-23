"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IdentityForm } from "@/components/identity-form";
import { RecoveryCode } from "@/components/recovery-code";
import { Page, ROOM_COLORS } from "@/components/shell";
import { Card, Input } from "@/components/ui";
import { rpc } from "@/lib/supabase";
import type { MemberState } from "@/lib/types";

export default function CreateRoom() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [color, setColor] = useState(0);
  const [created, setCreated] = useState<{ id: string; code: string; invite: string }>();

  return (
    <Page title="Criar sala">
      {created ? (
        <RecoveryCode code={created.code} invite={created.invite} onDone={() => router.push(`/sala/${created.id}`)} />
      ) : (
        <Card>
          <IdentityForm
            submitLabel="Criar sala"
            onSubmit={async (nickname) => {
              const res = await rpc<{ room_id: string; recovery_code: string }>("create_room", {
                p_name: name,
                p_nickname: nickname,
                p_color: color,
              });
              const state = await rpc<MemberState>("get_room_state", { p_room: res.room_id });
              setCreated({ id: res.room_id, code: res.recovery_code, invite: state.room.invite_code });
            }}
          >
            <Input label="Nome da sala" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={40} />
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Cor da sala</legend>
              <div className="flex flex-wrap gap-2">
                {ROOM_COLORS.map((c, i) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(i)}
                    aria-label={`Cor ${i + 1}`}
                    aria-pressed={color === i}
                    className={`size-8 rounded-full ${color === i ? "ring-2 ring-ink ring-offset-2 ring-offset-surface" : ""}`}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </fieldset>
          </IdentityForm>
        </Card>
      )}
    </Page>
  );
}
