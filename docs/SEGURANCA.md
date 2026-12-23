# Segurança e limitações

## Como está protegido

- Todas as tabelas têm RLS ligada, **sem políticas** e sem permissão para o navegador. Tudo passa por funções do banco que conferem quem está pedindo. (O verificador do Supabase aponta "RLS sem políticas" e "funções SECURITY DEFINER": é proposital.)
- Uma sala não enxerga outra; ações de anfitrião são conferidas no banco.
- Voto único por rodada garantido pela chave do banco.
- Voto secreto nunca sai do banco antes da hora nem passa pelo canal de tempo real, que só avisa "algo mudou".
- Sorteios e prazos usam o banco, não o navegador.
- Convites e códigos de recuperação são aleatórios; do código de recuperação só o hash é guardado, e ele é trocado após o uso.
- Limites de tentativas e de criação; cabeçalhos de segurança (CSP) no site.
- Chaves secretas ficam só no servidor.

## Limitações (importante)

- **Identidade anônima:** limpar cookies ou trocar de navegador cria outra pessoa. Uma pessoa determinada pode entrar várias vezes na mesma sala. Ative a aprovação de participantes se isso importar.
- **Recuperação de participante:** o anfitrião pode aprovar uma identidade nova para reassumir um apelido. Ele precisa conferir que é a mesma pessoa. Votos secretos antigos não são mostrados.
- **Voto secreto em grupo pequeno** pode ser deduzido pelo resultado.
- **Biblioteca Steam** informada não prova que o perfil é da pessoa.
- **CAPTCHA** só existe se você configurar o Turnstile.
- Quem tiver o convite entra (a menos que haja aprovação ou bloqueio). Gere um novo se ele vazar.

## Limites dos planos gratuitos

| Recurso | Limite |
|---|---|
| Supabase: banco | 500 MB |
| Supabase: conexões em tempo real | 200 ao mesmo tempo (provável primeiro gargalo) |
| Supabase: mensagens em tempo real | 2 milhões por mês |
| Supabase: usuários ativos | 50.000 por mês |
| Supabase: tráfego | 5 GB por mês |
| Supabase: inatividade | Pausa após 1 semana; sem backup |
| Vercel Hobby | 100 GB de tráfego, 1 milhão de chamadas; só uso não comercial |
| Steam Web API | 100.000 chamadas por dia |

Estimativa: grupos de amigos (dezenas de salas, algumas sessões por dia) ficam bem abaixo desses limites. A lista de jogos da Steam ocupa uma parte dos 500 MB; acompanhe em **Database > Reports**.

## Limites do site

16 participantes por sala (ajustável até 32), 32 candidatos por sessão, 200 jogos por sala, 5 salas por identidade, 4 importações de biblioteca a cada 10 minutos. Limpeza diária: sessões canceladas, pedidos antigos, cache e identidades sem sala há 90 dias. Salas, membros e histórico são preservados.

## Encontrou uma falha?

Abra um aviso privado em **Security > Report a vulnerability** no GitHub, sem publicar detalhes.
