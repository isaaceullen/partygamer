# Party Gamer — Planejamento inicial

**Status:** aprovado em 23/12/2026 e implementado. Documento histórico; o estado atual está em [ARQUITETURA.md](ARQUITETURA.md).

Mudanças em relação ao plano: o navegador chama as funções do banco diretamente (sem passar pelo servidor Next.js); testes do banco com PGlite, sem Docker; opção para só o anfitrião alterar o catálogo.
**Pesquisa feita em:** 23/12/2026.

## 1. Inspeção do computador e da pasta

| Item | Situação |
|---|---|
| Pasta do projeto | Sem arquivos anteriores e sem repositório Git |
| Node.js / npm | 26.15.1 / 11.21.3 (compatíveis) |
| Git | 2.56.1 |
| GitHub CLI, Vercel CLI, Docker, pnpm | Não instalados |
| Supabase | Organização no plano Free com 1 projeto ativo ("Kintech47"). Sobra 1 vaga gratuita |

## 2. Resumo do produto

Um site em que alguém cria uma sala, manda o link para os amigos, cada um entra só com um apelido, e o grupo decide o que jogar por um de cinco modos: Clássica, Roleta, Battle Royale, Match e Caos Total.

## 3. Arquitetura recomendada

```
Navegador (Next.js)
   |-- leituras ------------------> Supabase (Postgres protegido por RLS)
   |-- ações (votar, iniciar) ----> Servidor Next.js na Vercel --> funções no Postgres
   |<- avisos em tempo real ------- Supabase Realtime (canal privado por sala)

Servidor Next.js ---> Steam (a chave fica somente no servidor)
```

- **O banco é o árbitro.** Cada transição (iniciar, votar, encerrar, sortear) é uma função no Postgres, em transação única, que confere quem está pedindo.
- **Tempo real só avisa.** O canal informa que algo mudou e cada navegador busca o estado permitido a ele. Assim voto secreto nunca trafega pelo canal.
- **Presença** (quem está online) usa o Presence do Realtime.
- **Sem cron pago.** Qualquer participante pode pedir o encerramento depois do prazo; o banco confere o próprio relógio e só encerra uma vez. A limpeza de dados antigos usa o `pg_cron` do Supabase.
- **Chaves novas do Supabase** (publishable e secret). As antigas saem no início de 2027.

### Versões (registro npm em 23/12/2026)

Next.js 16.5.3, React 19.3.1, Tailwind 4.3.5, Motion 15.0.3, Zod 4.6.7, supabase-js 2.121.0, @supabase/ssr 0.12.7, Vitest 5.1.2, Playwright 1.66.1. O TypeScript 7 é muito recente; vou confirmar o suporte oficial do Next.js e, na dúvida, fixar a linha anterior.

## 4. Fluxo de navegação

```
/                         Página inicial: criar sala ou entrar com código
/criar                    Apelido + nome da sala -> mostra o código de recuperação UMA vez
/entrar/[convite]         Apelido -> (aprovação do anfitrião, se ligada)
/sala/[id]                Lobby
  /jogos                  Catálogo da sala e busca na Steam
  /biblioteca             Minha biblioteca
  /em-comum               Jogos em comum
  /sessao/[id]            Preparação -> Modo -> Votação -> Vencedor
  /historico
  /estatisticas
  /configuracoes          Somente anfitrião
/recuperar                Recuperar controle da sala
/privacidade
```

## 5. Modelo de dados

| Tabela | Finalidade |
|---|---|
| `profiles` | Identidade anônima e apelido padrão |
| `rooms`, `room_settings` | Sala e regras |
| `room_members` | Quem está na sala, papel, apelido (único por sala) |
| `room_secrets` | Hash do código de recuperação (sem acesso pelo navegador) |
| `room_invites` | Convites aleatórios, que podem ser regenerados |
| `games` | Catálogo Steam (nome e AppID) e jogos manuais |
| `game_details` | Cache de capa, preço, gêneros e categorias, com data |
| `room_games`, `favorites` | Catálogo da sala e favoritos |
| `steam_links`, `library_games` | Perfil informado e jogos (origem: confirmado ou manual) |
| `sessions`, `session_participants`, `candidates` | Sessão de votação |
| `rounds`, `matchups` | Rodadas e confrontos |
| `votes`, `match_swipes`, `vetoes` | Escolhas, com restrição de unicidade |
| `results` | Vencedor e probabilidades usadas |
| `reactions`, `rate_limits` | Reações e controle de abuso |

Voto único: restrição `(rodada, participante)`. Voto secreto: a RLS só deixa cada pessoa ler o próprio voto; os totais saem por uma função, depois do encerramento.

## 6. Identidade anônima e recuperação

- Supabase Anonymous Auth, com sessão em cookie, validada no servidor.
- Cloudflare Turnstile (CAPTCHA gratuito) contra criação em massa. O Supabase limita logins anônimos a 30 por hora por IP (ajustável).
- Código de recuperação longo e aleatório, mostrado uma vez. O banco guarda só o hash. Ao ser usado, é trocado por um novo, e há limite de tentativas.
- Limitações: trocar de navegador ou limpar cookies cria outra identidade, e uma pessoa pode criar várias. Sem fingerprinting.

## 7. Votação em tempo real

- Prazo gravado com o relógio do banco; o navegador só exibe a contagem.
- Roleta e Caos: o vencedor é sorteado no banco e gravado antes; a animação apenas o revela, com o mesmo resultado e horário para todos.
- Reconectar ou atualizar a página relê o estado do banco. Cair a conexão não apaga voto.
- Regras padrão propostas:
  - Empate: sorteio no servidor (opções: nova rodada ou anfitrião decide).
  - Match: Jogaria = 2, Talvez = 1, Não jogaria = 0. Sem resposta fica fora do cálculo, e é exibido quantos responderam.
  - Veto: se todos os jogos forem vetados, o último veto é anulado.
  - Anti-repetição: desligado por padrão e sempre visível quando ligado.

## 8. Integração com a Steam

| Uso | Fonte | Chave | Oficial |
|---|---|---|---|
| Lista de jogos | `IStoreService/GetAppList` (incremental) | Sim | Sim |
| Biblioteca | `IPlayerService/GetOwnedGames` | Sim | Sim |
| URL personalizada para SteamID | `ISteamUser/ResolveVanityURL` | Sim | Sim |
| Preço em R$, gêneros, multiplayer, cooperativo, descrição | `store.steampowered.com/api/appdetails` | Não | **Não** |

- Limite oficial: 100.000 chamadas por dia.
- `appdetails` pode mudar ou sair do ar sem aviso. Relatos da comunidade falam em cerca de 200 chamadas a cada 5 minutos. Será usado sob demanda, com cache, e a interface mostrará "informação indisponível" quando falhar.
- A Steam **não informa a quantidade máxima de jogadores** de forma confiável. Esse campo será preenchido manualmente ou ficará como desconhecido.
- Os termos exigem política de privacidade dizendo o que é guardado e em que país, aviso de que os dados são fornecidos "como estão" e nenhuma aparência de vínculo com a Valve. Bibliotecas só serão consultadas a pedido do próprio participante.

## 9. Limites gratuitos

| Recurso | Limite |
|---|---|
| Supabase: banco | 500 MB |
| Supabase: conexões simultâneas em tempo real | **200** (provável primeiro gargalo) |
| Supabase: mensagens em tempo real | 2 milhões por mês, 100 por segundo |
| Supabase: usuários ativos por mês | 50.000 |
| Supabase: tráfego | 5 GB |
| Supabase: pausa | Após 1 semana sem uso; sem backup automático |
| Vercel Hobby: tráfego | 100 GB por mês |
| Vercel Hobby: chamadas de função / CPU | 1 milhão / 4 horas por mês |
| Vercel Hobby: uso | Somente pessoal e **não comercial** |

Limites iniciais da plataforma (ajustáveis): 16 pessoas por sala, 32 candidatos por sessão, 5 salas criadas por identidade, 1 atualização de biblioteca a cada 10 minutos. Identidades sem sala e sem uso há 90 dias são apagadas; salas, membros e histórico são preservados.

## 10. Riscos e soluções

| Risco | Solução |
|---|---|
| Projeto Supabase pausa por inatividade | Avisar na tela e documentar como reativar. Não há garantia de evitar a pausa no plano gratuito |
| Endpoint não oficial da Steam falha | Cache, degradação sem inventar dados, cadastro manual |
| Conta Steam sem permissão para gerar chave | Tudo funciona com jogos manuais até existir a chave |
| Mais de 200 pessoas online | Mensagem clara e atualização periódica como reserva |
| Abuso em plataforma pública | CAPTCHA, limites no banco, códigos não sequenciais |
| Sem backup no plano gratuito | Manual de exportação manual |
| Dedução de voto em grupo muito pequeno | Avisar que o anonimato é limitado |

## 11. Repositórios avaliados

| Repositório | Licença | Uso |
|---|---|---|
| CrazyTim/spin-wheel | MIT | Referência para a roleta |
| Drarig29/brackets-manager.js | MIT | Referência para o chaveamento; não vale a dependência |
| NadavBenda/nadav-28-party-game | MIT | Referência de sala com Next.js e Supabase |
| JehanBaguley/game-night, ifazulhq/chaos-club, Rishikeshsanin/MostLikely | Sem licença | Não copiar código |
| g-loot/react-tournament-brackets | LGPL-2.1, parado desde 2024 | Descartado |

## 12. Estrutura de pastas

```
src/app/            páginas e rotas
src/components/     componentes visuais
src/features/       rooms, sessions, modes, steam, library
src/lib/            supabase, validação, segurança
supabase/migrations/  SQL versionado
tests/unit, tests/integration, tests/e2e
docs/               manuais em português
public/             ícones e PWA
```

## 13. Plano de implementação

1. Base, banco, identidade anônima, salas, convites, lobby e segurança.
2. Catálogo Steam, bibliotecas, jogos em comum, cadastro manual e filtros.
3. Sessões e os cinco modos.
4. Histórico, estatísticas, favoritos, vetos, anti-repetição e compartilhamento.
5. Visual, responsividade, animações, acessibilidade e PWA (viável: manifesto, ícones e tela sem conexão).
6. Auditoria de segurança, testes, otimização, documentação e preparação do deploy.

Cada fase termina com lint, typecheck, testes e build.

## Fontes

- [Preços do Supabase](https://supabase.com/pricing)
- [Limites do Realtime](https://supabase.com/docs/guides/realtime/limits)
- [Login anônimo](https://supabase.com/docs/guides/auth/auth-anonymous)
- [Chaves de API do Supabase](https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys)
- [Vercel Hobby](https://vercel.com/docs/plans/hobby) e [Termos da Vercel](https://vercel.com/legal/terms)
- [Termos da Steam Web API](https://steamcommunity.com/dev/apiterms)
- [IStoreService](https://partner.steamgames.com/doc/webapi/IStoreService) e [IPlayerService](https://partner.steamgames.com/doc/webapi/IPlayerService)
