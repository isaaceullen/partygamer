<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Regras permanentes do Party Gamer

1. **Custo zero.** Nunca ativar plano, serviço ou recurso pago.
2. **Segredos.** `SUPABASE_SECRET_KEY`, `STEAM_API_KEY` e `CRON_SECRET` só no servidor; nunca em código, commits, logs ou documentação.
3. **Segurança no banco.** Tabela nova nasce com RLS e sem acesso direto; toda ação passa por função que confere o usuário. Voto secreto não vai para canal nem resposta de outra pessoa.
4. **Sem login social, e-mail ou senha.** Só apelido e identidade anônima.
5. **Idioma.** Interface e documentação em português do Brasil, para quem não programa.
6. **Preservar o que existe.** Não apagar arquivos, dados ou migrations aplicadas sem autorização; mudança no banco é migration nova.
7. **Publicação.** Não publicar nem fazer deploy sem o pedido do dono.
8. Antes de dizer que terminou: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`.

Arquitetura: [docs/ARQUITETURA.md](docs/ARQUITETURA.md).
