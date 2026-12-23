"use client";

import { Page } from "@/components/shell";
import { Button } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Page title="Algo deu errado">
      <p className="text-muted">Tente novamente. Seus votos já registrados continuam salvos no servidor.</p>
      <Button onClick={reset}>Tentar de novo</Button>
    </Page>
  );
}
