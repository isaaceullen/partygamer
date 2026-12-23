# GitHub e Vercel

## Enviar mudanças para o GitHub

O repositório é https://github.com/isaaceullen/partygamer (público). Antes de enviar, confira que nenhum segredo entrou: o `.env.local` é ignorado pelo Git e deve continuar assim.

```powershell
git add -A
```

```powershell
git commit -m "Descreva o que mudou"
```

```powershell
git push
```

Se o Windows abrir uma janela pedindo login do GitHub, faça o login nela.

## Publicar na Vercel

1. Entre em https://vercel.com com a conta do GitHub.
2. **Add New > Project**, escolha `partygamer` e clique em **Import**.
3. Em **Environment Variables**, adicione ao menos:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
4. Clique em **Deploy**.

Para a Steam, acrescente depois as variáveis de [STEAM.md](STEAM.md).

Com o projeto ligado ao GitHub, cada `git push` na branch `main` publica sozinho.

## Voltar uma versão

Em **Deployments**, escolha uma versão anterior que funcionava e use **⋯ > Promote to Production**.
