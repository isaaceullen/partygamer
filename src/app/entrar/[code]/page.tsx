"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { IdentityForm } from "@/components/identity-form";
import { Page } from "@/components/shell";
import { Card } from "@/components/ui";
import { rpc } from "@/lib/supabase";

type JoinResult = { ok: boolean; room_id?: string; error?: string; can_claim?: boolean };

export default function Join() {
  const router = useRouter();
  const code = decodeURIComponent(useParams<{ code: string }>().code).toUpperCase();
  const [canClaim, setCanClaim] = useState(false);
  const [claim, setClaim] = useState(false);

  return (
    <Page title="Entrar na sala">
      <Card>
        <p className="mb-4 text-sm text-muted">
          Convite <span className="font-mono text-ink">{code}</span>
        </p>
        <IdentityForm
          submitLabel="Entrar"
          onSubmit={async (nickname) => {
            const res = await rpc<JoinResult>("join_room", { p_code: code, p_nickname: nickname, p_claim: claim });
            if (res.ok) return router.push(`/sala/${res.room_id}`);
            setCanClaim(!!res.can_claim);
            throw new Error(res.error);
          }}
        >
          {canClaim && (
            <label className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 p-3 text-sm">
              <input type="checkbox" checked={claim} onChange={(e) => setClaim(e.target.checked)} className="mt-0.5 size-5 accent-accent" />
              Sou eu, só troquei de navegador. Pedir ao anfitrião para reassumir este apelido.
            </label>
          )}
        </IdentityForm>
      </Card>
    </Page>
  );
}
