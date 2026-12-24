# Ligar a Steam

Sem estas chaves o site funciona com jogos cadastrados à mão.

## 1. Gerar a chave da Steam

1. Entre em https://steamcommunity.com/dev/apikey com sua conta Steam (ela precisa ter gasto ao menos US$ 5).
2. Em **Domain Name**, informe o endereço do site na Vercel (sem `https://`).
3. Aceite os termos e copie a chave.

A chave é secreta. Não envie em conversas, prints ou commits.

## 2. Guardar as variáveis

Na Vercel: **Project > Settings > Environment Variables**, marque como sensíveis:

- `STEAM_API_KEY`: a chave acima.
- `SUPABASE_SECRET_KEY`: veja [SUPABASE.md](SUPABASE.md).
- `CRON_SECRET`: um texto longo e aleatório que você inventa. Para gerar um no PowerShell:

```powershell
[guid]::NewGuid().ToString("N") + [guid]::NewGuid().ToString("N")
```

Depois faça um **Redeploy** (Deployments > ⋯ > Redeploy) para as variáveis valerem.

## 3. Primeira carga do catálogo

Na Vercel, em **Settings > Cron Jobs**, clique em **Run** na tarefa `/api/cron/steam-sync`. Ela baixa a lista de jogos; depois roda sozinha uma vez por dia e baixa só as mudanças. Se uma atualização parar no meio, clique em **Run** de novo: ela continua de onde parou.

## De onde vêm os dados

| Dado | Fonte | Oficial? |
|---|---|---|
| Lista de jogos, biblioteca, perfil | Steam Web API | Sim |
| Capa, preço em R$, gêneros, categorias, busca de reserva | Site da loja Steam (`appdetails`, `storesearch`) | **Não** |

As fontes não oficiais podem mudar ou sair do ar sem aviso. Nesse caso o site mostra a informação como indisponível; nada é inventado. A Steam não informa o máximo de jogadores: preencha manualmente.

## Biblioteca aparece como privada

A pessoa precisa deixar **Detalhes dos jogos** como **Público** em Perfil > Editar perfil > Privacidade. Se não quiser, pode marcar os jogos à mão.
