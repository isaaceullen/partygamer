# Party Gamer

Plataforma web para grupos de amigos decidirem **o que jogar hoje**. Alguém cria uma sala, manda o link, cada um entra só com um apelido e o grupo escolhe o jogo.

Sem login social, sem senha, sem pagamento. Feita para rodar nos planos gratuitos da Vercel e do Supabase.

## O que dá para fazer

- **Cinco modos:** Clássica, Roleta, Battle Royale (mata-mata), Match (cartas "Jogaria / Talvez / Não jogaria") e Caos Total.
- **Tempo real:** presença, votos, cronômetro, resultado e reações iguais para todos.
- **Catálogo por sala:** jogos da Steam ou de qualquer outra plataforma (Epic, Game Pass, EA, Ubisoft, Battle.net, GOG e outras).
- **Jogos em comum:** importação opcional da biblioteca pública da Steam ou marcação manual.
- Voto secreto, veto, anti-repetição, favoritos, histórico e estatísticas.

A lista completa, com o que **não** foi feito, está em [docs/FUNCIONALIDADES.md](docs/FUNCIONALIDADES.md).

## Manuais

| Quero... | Leia |
|---|---|
| Configurar o banco (obrigatório) | [docs/SUPABASE.md](docs/SUPABASE.md) |
| Ligar a busca e as bibliotecas da Steam | [docs/STEAM.md](docs/STEAM.md) |
| Rodar no meu computador (Windows) | [docs/RODAR-NO-WINDOWS.md](docs/RODAR-NO-WINDOWS.md) |
| Publicar no GitHub e na Vercel | [docs/GITHUB-E-VERCEL.md](docs/GITHUB-E-VERCEL.md) |
| Atualizar, fazer backup ou resolver problemas | [docs/MANUTENCAO.md](docs/MANUTENCAO.md) |
| Entender a segurança e os limites | [docs/SEGURANCA.md](docs/SEGURANCA.md) |
| Entender a arquitetura e o banco | [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/BANCO-DE-DADOS.md](docs/BANCO-DE-DADOS.md) |

## Início rápido

```powershell
npm install
```

```powershell
Copy-Item .env.example .env.local
```

Preencha o `.env.local` (veja [docs/SUPABASE.md](docs/SUPABASE.md)) e rode:

```powershell
npm run dev
```

O site abre em http://localhost:3000.

## Verificações

| Comando | O que faz |
|---|---|
| `npm run typecheck` | Confere os tipos |
| `npm run lint` | Confere o estilo do código |
| `npm test` | Testes de unidade e do banco (não precisam de internet nem Docker) |
| `npm run test:e2e` | Testes em navegadores reais (precisam do Supabase configurado) |
| `npm run build` | Gera a versão de produção |

## Tecnologias

Next.js, TypeScript, Tailwind CSS, Motion, Supabase (Postgres, login anônimo e tempo real), Zod, Vitest e Playwright.

## Avisos

- O plano Hobby da Vercel é somente para uso **pessoal e não comercial**.
- Este projeto não tem vínculo com a Valve. Steam é marca da Valve Corporation. Os dados da Steam são fornecidos "como estão".

## Licença

[MIT](LICENSE).
