# Arquitetura

```
Navegador (Next.js)
   |-- ações e leituras --> funções no Postgres (Supabase), que conferem permissão
   |<- avisos ------------- Supabase Realtime (canal privado por sala)
   |-- Steam ------------> rotas /api na Vercel --> Steam (chaves só no servidor)
```

- **O banco é o árbitro.** Iniciar, votar, encerrar e sortear são funções transacionais. O navegador chama essas funções direto: a segurança não depende de um servidor no meio, e isso economiza chamadas na Vercel.
- **Tempo real só avisa.** Ao receber o aviso, cada navegador busca o estado permitido a ele. Há consulta periódica como reserva.
- **Sem tarefas longas.** Ao zerar o cronômetro, um participante pede o encerramento; o banco confere o próprio relógio e encerra uma vez.
- **Componentes próprios** em vez de uma biblioteca de interface, para ter menos dependências.

## Pastas

| Pasta | Conteúdo |
|---|---|
| `src/app/` | Páginas e rotas `/api` |
| `src/components/` | Peças visuais |
| `src/features/` | Sala (estado e tempo real) e sessão (os cinco modos) |
| `src/lib/` | Tipos, regras de exibição, Supabase e Steam |
| `supabase/migrations/` | O banco, em SQL versionado |
| `tests/` | `unit`, `integration` (banco) e `e2e` (navegador) |
