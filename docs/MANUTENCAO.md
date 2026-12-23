# Manutenção e problemas comuns

## Atualizar as dependências

Uma vez a cada alguns meses:

```powershell
npm outdated
```

```powershell
npm update
```

```powershell
npm run typecheck; npm run lint; npm test; npm run build
```

Só envie ao GitHub se tudo passar. Atualizações de versão principal (por exemplo, Next 16 para 17) pedem leitura do guia de migração.

## Mudar o banco

Nunca edite uma migration já aplicada. Crie um arquivo novo em `supabase/migrations/` (nome começando pela data), rode `npm test` e execute o SQL no **SQL Editor** do Supabase.

## Backup

O plano gratuito não tem backup automático. De vez em quando, exporte as tabelas importantes (`rooms`, `room_members`, `room_games`, `sessions`, `candidates`) pelo **Table Editor > Export**.

## Problemas

| Sintoma | Causa provável e solução |
|---|---|
| "Anonymous sign-ins are disabled" | Ligue o login anônimo ([SUPABASE.md](SUPABASE.md)) |
| Site parou após dias sem uso | O Supabase pausa projetos gratuitos inativos. No painel, clique em **Restore project** |
| "Muitas tentativas" ao entrar | Limite do login anônimo (30 por hora por IP) ou do próprio site. Aguarde |
| Tela não atualiza sozinha | O site passa a consultar a cada poucos segundos. Atualize a página; verifique o status em https://status.supabase.com |
| Busca da Steam vazia | Rode a tarefa de catálogo ([STEAM.md](STEAM.md)) |
| "A importação da Steam ainda não foi configurada" | Faltam `STEAM_API_KEY` ou `SUPABASE_SECRET_KEY` na Vercel |
| Biblioteca "privada" | Ajuste a privacidade na Steam ou marque os jogos à mão |
| Perdi o posto de anfitrião | Use `/recuperar` com o convite e o código de recuperação |
| Perdi o código de recuperação | Não há como recuperá-lo. Crie uma sala nova |
| Build falha na Vercel | Abra o log do deploy e rode `npm run build` no computador |
