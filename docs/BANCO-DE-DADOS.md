# Banco de dados

| Tabela | Guarda |
|---|---|
| `profiles` | Identidade anônima e último acesso |
| `rooms` | Sala, anfitrião, convite e regras padrão |
| `room_secrets` | Hash do código de recuperação |
| `room_members` | Participantes (apelido único por sala) |
| `steam_apps`, `game_details` | Catálogo e cache de informações da Steam |
| `room_games`, `favorites`, `declared_ownership` | Jogos da sala, favoritos e posse marcada à mão |
| `steam_links`, `library_games` | Perfil informado e biblioteca importada |
| `sessions`, `session_participants`, `candidates`, `vetoes` | Sessões de escolha |
| `rounds`, `matchups`, `votes`, `swipes` | Rodadas, confrontos e escolhas |
| `rate_limits` | Controle de abuso |

## Migrations (em ordem)

1. `..._schema.sql`: tabelas, índices, restrições e RLS.
2. `..._rooms.sql`: identidade, salas, participantes e jogos.
3. `..._sessions.sql`: os cinco modos.
4. `..._state_and_security.sql`: estado da sala, histórico, estatísticas, permissões, tempo real e limpeza.
5. `..._steam.sql`: cotas e bibliotecas.
6. `..._steam_sync.sql`: andamento da atualização do catálogo (tabela `steam_sync`).
7. `..._delete_session.sql`: exclusão de sessão pelo anfitrião.

Funções internas ficam no esquema `app`, que o navegador não chama. Os testes em `tests/integration` aplicam essas migrations num Postgres em memória (PGlite).
