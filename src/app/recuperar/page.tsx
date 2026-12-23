"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { IdentityForm } from "@/components/identity-form";
import { RecoveryCode } from "@/components/recovery-code";
import { Page } from "@/components/shell";
import { Card, Input } from "@/components/ui";
import { rpc } from "@/lib/supabase";

type Result = { ok: boolean; error?: string; room_id?: string; recovery_code?: string };

export default function Recover() {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [code, setCode] = useState("");
  const [done, setDone] = useState<Result>();

  return (
    <Page title="Recuperar controle da sala">
      {done ? (
        <>
          <p className="text-sm text-good">Pronto, você é o anfitrião. O código anterior deixou de valer.</p>
          <RecoveryCode code={done.recovery_code!} invite={invite} onDone={() => router.push(`/sala/${done.room_id}`)} />
        </>
      ) : (
        <Card>
          <IdentityForm
            submitLabel="Recuperar"
            onSubmit={async (nickname) => {
              const res = await rpc<Result>("recover_host", { p_invite: invite, p_code: code, p_nickname: nickname });
              if (!res.ok) throw new Error(res.error);
              setDone(res);
            }}
          >
            <Input label="Código de convite da sala" value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())} required />
            <Input label="Código de recuperação" value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="off" />
          </IdentityForm>
        </Card>
      )}
    </Page>
  );
}
