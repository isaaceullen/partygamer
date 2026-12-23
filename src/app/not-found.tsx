import Link from "next/link";
import { Page } from "@/components/shell";

export default function NotFound() {
  return (
    <Page title="Página não encontrada">
      <p className="text-muted">Este endereço não existe ou a sala foi excluída.</p>
      <Link href="/" className="text-accent-soft underline">
        Voltar ao início
      </Link>
    </Page>
  );
}
