# Ensaio das seis urnas na escola

[Guia A4 com os dois QR Codes](static/guia-das-seis-urnas.pdf) · [Versão para o navegador](Guia-das-seis-urnas.html)

Use os mesmos equipamentos, navegadores e locais da eleição. Reserve um celular para organizar o teste. As duas páginas de diagnóstico dispensam login. Não cadastre escolas ou estudantes e não abra o turno.

## Antes da contagem

1. Conecte as seis urnas à rede da escola. Desative a troca automática para dados móveis durante o ensaio. Deixe cada tela na posição de uso e confira se os botões são legíveis e fáceis de tocar.
2. Abra [Testar equipamento](https://urna-estudantil-oficial.vercel.app/validacao) em cada urna. Escolha **Testar sons** e ouça os quatro sinais de início, seleção, correção e confirmação. Toque em **Ouvi os sons** somente se estiverem audíveis. É possível repetir.
3. Com as urnas prontas, abra [Organizar grupo](https://urna-estudantil-oficial.vercel.app/validacao?painel=1) no celular. A contagem de 2 min e 30 s começa automaticamente. Se uma rodada anterior aparecer, salve o CSV que pretende guardar antes de tocar em **Novo grupo**.

## Durante o ensaio

1. Em cada urna, escolha **Entrar no grupo**, digite os seis números do celular e toque em **Sincronizar**. Se preferir, abra o QR Code do celular com a câmera da urna e confira os sons nessa nova página. No celular, confira **6 de 6 urnas no grupo** antes do início da medição. Mantenha as abas visíveis e as telas acesas até a contagem terminar.
2. Aguarde a medição automática. Procure **3 de 3 respostas** em cada tela. Se um aparelho perder o horário ou houver lentidão, corrija a causa e repita o teste em grupo com as seis urnas. A seta de repetir faz uma medição individual.
3. Em uma urna por vez, toque em **Testar queda de rede**. Desligue o Wi-Fi ou retire o cabo apenas desse aparelho. Deixe a aba aberta. Quando aparecer **Queda detectada**, reconecte o aparelho e aguarde **Reconectou e preservou a sessão de teste**. O monitoramento termina em três minutos. Mantenha o roteador e os demais aparelhos conectados.
4. Observe **Coleta automática** no celular. A lista se atualiza a cada poucos segundos e cada aparelho ocupa uma linha. Se a internet cair, mantenha as abas abertas. O painel consulta o grupo ao voltar e cada urna tenta entregar sua atualização novamente.
5. Confira **6 de 6 resultados recebidos** e **6 / 6 urnas conferidas**. O primeiro número conta os envios e o segundo exige rede, áudio e retomada conferidos. Use **Baixar CSV** antes de fechar a aba do organizador ou iniciar outra rodada. Uma exportação antecipada inclui só as medições recebidas até aquele momento.

## Se um resultado demorar

Confira se a urna mostra **Resultado enviado ao painel**. Ao retomar a conexão, dê alguns segundos ao reenvio. Se o problema persistir, escolha **Mostrar QR Code** apenas nesse aparelho. No celular, expanda **Adicionar por QR Code** e escolha **Ler resultados** ou **Usar foto**. A leitura atualiza a linha do mesmo aparelho e não substitui uma atualização mais recente. Nenhuma câmera é necessária para a coleta automática.

## Se houver pendências

| O que aparece | Como resolver |
| --- | --- |
| Rede lenta ou Rever rede | Verifique se o navegador consegue acessar o site na rede da escola, se existe uma tela de login da rede ou se o sinal está fraco. Repita com as seis urnas. |
| Fora do horário | Deixe o navegador em primeiro plano e desative a suspensão durante a rodada. Faça novo teste em grupo. |
| Ouvir sons ou Rever áudio | Confira o volume, a saída de áudio e se a aba está silenciada. Repita os sons e aguarde a atualização da linha. |
| Falta testar a queda | A simulação automática terminou. Execute a desconexão controlada nesse aparelho. |
| Verificar retomada | Confira a internet e o armazenamento da aba. Se necessário, refaça o teste de queda. |
| Câmera indisponível | Confira a permissão da câmera e a iluminação. A câmera é opcional. Se precisar conferir a leitura presencial, teste um único QR pelo menu de contingência. |

O objetivo é obter as três respostas em até 1,5 s cada, com medição a até dois segundos do horário combinado. Esse limite orienta a revisão da rede. Cada urna consulta o relógio do serviço duas vezes e o diagnóstico de disponibilidade uma vez em paralelo. O diagnóstico pode reutilizar uma resposta recente. Esta rodada mede uma amostra do acesso à aplicação.

O grupo aceita novas urnas durante a contagem. Cada aba usa uma chave temporária. O código de seis dígitos permite entrar, e a chave do organizador permite consultar o grupo. Não compartilhe a aba do organizador. Se necessário, recarregue na mesma aba com a internet disponível.

O diagnóstico usa identificadores aleatórios, código do grupo, horários, quantidade de respostas, maior tempo, estados de som e recuperação e versão do envio. O grupo fica disponível no serviço por até duas horas após o horário agendado. Os grupos vencidos são removidos ao criar outro. As imagens de QR Code e o CSV são processados no navegador. Os códigos de teste não vinculam urnas, não registram votos e não substituem a autorização na eleição.

## No dia da eleição

Depois do diagnóstico, use **Entrar na urna** nos equipamentos dos estudantes. No aparelho do administrador, abra **Urnas → Adicionar urna** e leia o QR de autorização de cada uma. Confirme que os seis aparelhos aparecem conectados. Se uma confirmação real ficar pendente, preserve a aba, restabeleça a conexão e aguarde a verificação do registro antes de liberar a urna. Não repita o voto por conta própria.
