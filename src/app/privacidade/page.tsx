"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Page } from "@/components/shell";
import { Button, Card, ErrorNote, Modal } from "@/components/ui";
import { hasSession, rpc, supabase } from "@/lib/supabase";

export default function Privacy() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");

  async function erase() {
    try {
      if (!(await hasSession())) throw new Error("Este navegador não tem dados salvos.");
      await rpc("delete_my_data");
      await supabase().auth.signOut({ scope: "local" });
      localStorage.clear();
      router.push("/");
    } catch (e) {
      setMessage((e as Error).message);
      setOpen(false);
    }
  }

  return (
    <Page title="Política de privacidade">
      <Card className="flex flex-col gap-3 text-sm leading-relaxed text-muted [&_h2]:mt-2 [&_h2]:font-semibold [&_h2]:text-ink">
        <h2>O que guardamos</h2>
        <p>
          Uma identidade anônima (um identificador aleatório, sem nome, e-mail ou senha), os apelidos que você usa,
          as salas, os votos, favoritos e o histórico. Se você informar um perfil Steam: o SteamID, o nome público do
          perfil e os identificadores dos jogos visíveis publicamente.
        </p>
        <h2>Onde</h2>
        <p>
          No Supabase, em servidores na região de São Paulo (Brasil). O site é hospedado na Vercel, que pode processar
          dados técnicos de acesso (como endereço IP) em outros países.
        </p>
        <h2>Para quê</h2>
        <p>Somente para o funcionamento das salas. Não vendemos dados, não há anúncios nem rastreamento de terceiros.</p>
        <p>
          Usamos um cookie necessário para manter sua sessão. Se ativado, o Cloudflare Turnstile verifica que você não
          é um robô.
        </p>
        <h2>Quem vê</h2>
        <p>
          Participantes da mesma sala veem apelidos, jogos e resultados. Votos secretos nunca são mostrados
          individualmente, mas em grupos muito pequenos os totais podem permitir deduções.
        </p>
        <h2>Dados da Steam</h2>
        <p>
          Consultados apenas quando você pede, somente o que é público, e fornecidos &quot;como estão&quot;, sem
          garantia de exatidão ou disponibilidade. Este site não tem vínculo com a Valve. Informar um perfil não prova
          que a conta é sua.
        </p>
        <h2>Retenção</h2>
        <p>
          Identidades sem nenhuma sala e sem uso por 90 dias são apagadas. Sessões canceladas saem após 30 dias. Salas
          e histórico ficam até serem excluídos.
        </p>
        <h2>Seus direitos</h2>
        <p>
          O botão abaixo apaga sua identidade, biblioteca e favoritos deste navegador. Seu apelido é anonimizado no
          histórico. Salas em que você é anfitrião passam para outro participante, ou são excluídas se não houver.
        </p>
      </Card>
      <ErrorNote>{message}</ErrorNote>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Apagar meus dados
      </Button>
      <Modal open={open} title="Apagar meus dados?" onClose={() => setOpen(false)}>
        <p className="mb-4 text-sm text-muted">Não dá para desfazer. Você sairá de todas as salas.</p>
        <Button variant="danger" onClick={erase}>
          Sim, apagar tudo
        </Button>
      </Modal>
    </Page>
  );
}
