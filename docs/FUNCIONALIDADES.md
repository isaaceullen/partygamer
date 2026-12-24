# Funcionalidades

## Implementado

- Entrada só com apelido (login anônimo), troca de apelido, apelido único por sala.
- Salas permanentes com convite, link, cor, lista de participantes e presença.
- Anfitrião: aprovar, bloquear entradas, expulsar, transferir, novo convite, excluir sala, permissão sobre o catálogo, regras padrão.
- Recuperação do anfitrião por código; reassumir apelido com aprovação.
- Catálogo por sala (Steam e manual), detalhes, filtros, favoritos, posse.
- Biblioteca pública da Steam opcional e jogos em comum.
- Modos Clássica, Roleta (igual ou ponderada), Battle Royale, Match e Caos Total.
- Voto público ou secreto, cronômetro, encerramento automático ou pelo anfitrião, desempates.
- Veto, anti-repetição, filtros (gratuitos, todos têm, comporta o grupo).
- Revelação com animação, confete, sons opcionais, compartilhamento e link da loja.
- Reações, histórico, estatísticas.
- O anfitrião pode excluir uma sessão concluída do histórico (com confirmação).
- Layout para celular e computador, teclado, leitor de tela, redução de movimento.
- PWA: instalação, ícones e tela "sem conexão".
- Política de privacidade e exclusão dos próprios dados.

## Não implementado ou parcial

- Quantidade de jogadores conectados na Steam agora: não é exibida.
- Avaliações: apenas total de recomendações e nota Metacritic, quando existem.
- Máximo de jogadores: informado manualmente.
- Avatares são a inicial do apelido com cor; não há envio de imagem.
- Notificações só dentro do site (sem push).
- Os testes em navegador cobrem o fluxo principal dos cinco modos; variações (empates, veto, cronômetro, anti-repetição) são testadas só no banco.
