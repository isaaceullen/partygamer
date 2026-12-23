"use client";

import { useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import { Button, Card } from "./ui";

export function RecoveryCode({ code, invite, onDone }: { code: string; invite: string; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const pretty = code.match(/.{1,4}/g)!.join("-");
  return (
    <Card className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <KeyRound className="size-5 text-warn" aria-hidden /> Guarde o código de recuperação
      </h2>
      <p className="text-sm text-muted">
        Ele aparece só esta vez. Com ele e o convite você volta a ser anfitrião se trocar de navegador ou limpar os
        cookies. Não compartilhe.
      </p>
      <p data-testid="recovery-code" className="select-all break-all rounded-lg bg-bg p-3 text-center font-mono text-lg">
        {pretty}
      </p>
      <Button
        variant="secondary"
        onClick={async () => {
          await navigator.clipboard.writeText(`Party Gamer\nConvite: ${invite}\nRecuperação: ${pretty}`);
          setCopied(true);
        }}
      >
        <Copy className="size-4" aria-hidden /> {copied ? "Copiado" : "Copiar convite e código"}
      </Button>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="size-5 accent-accent" />
        Guardei em um lugar seguro
      </label>
      <Button disabled={!saved} onClick={onDone}>
        Continuar para a sala
      </Button>
    </Card>
  );
}
