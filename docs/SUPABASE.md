# Configurar o Supabase

O projeto **Party Gamer** (região São Paulo, plano Free) já foi criado e o banco já recebeu as migrations. Falta o que está marcado como "você faz".

## 1. Ligar o login anônimo (você faz, obrigatório)

Sem isso ninguém consegue criar nem entrar em salas.

1. Abra https://supabase.com/dashboard/project/iveuazkcwwklmriofllm/auth/providers
2. Ligue **Allow anonymous sign-ins** e clique em **Save**.

## 2. Pegar as chaves

Em **Project Settings > API Keys** (https://supabase.com/dashboard/project/iveuazkcwwklmriofllm/settings/api-keys):

| Valor | Variável | Pode compartilhar? |
|---|---|---|
| Project URL | `NEXT_PUBLIC_SUPABASE_URL` | Sim, é pública |
| Publishable key (`sb_publishable_...`) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sim, é pública |
| Secret key (`sb_secret_...`) | `SUPABASE_SECRET_KEY` | **Nunca.** Só no `.env.local` e na Vercel |

A secret key só é usada pelas funções da Steam. Salas e votações funcionam sem ela.

## 3. CAPTCHA (opcional, recomendado se o site ficar muito divulgado)

1. Crie uma conta gratuita na Cloudflare e, em **Turnstile**, adicione o endereço do seu site.
2. Copie a **Site key** para `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (Vercel e `.env.local`) e publique de novo.
3. Só depois, no Supabase, em **Authentication > Attack Protection**, ligue o CAPTCHA, escolha Turnstile e cole a **Secret key** lá.

Faça nessa ordem: se ligar no Supabase antes de o site enviar o CAPTCHA, ninguém entra.

## Recriar do zero em outro projeto

Crie um projeto, abra o **SQL Editor** e execute, **em ordem**, cada arquivo de `supabase/migrations/`. Depois siga os passos acima com as chaves novas.
