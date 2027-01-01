# Guia da Urna Estudantil

[Voltar à apresentação do repositório](../README.md) · [Abrir a Urna](https://urna-estudantil-oficial.vercel.app/) · [Guia visual](https://davicardosoprof.github.io/urna-estudantil/#como-usar)

| Para quem organiza a eleição | Para quem desenvolve e testa |
| --- | --- |
| [Painel da escola](#painel-da-escola) | [Instalação local](#rodar-neste-computador) |
| [Estudantes e turmas](#cadastrar-estudantes-e-turmas) | [Simulação do voto](#simular-o-primeiro-voto) |
| [Chapas e regras](#preparar-uma-eleição) | [Isolamento das escolas](#conferir-a-separação-entre-escolas) |
| [Ensaio dos equipamentos](#validar-seis-urnas-na-escola) | [Ensaio de entrega](#ensaio-de-entrega) |
| [Apuração e histórico](#apurar-e-consultar-o-histórico) | [Testes automatizados](#verificar) |
| [Relatórios](#relatórios-da-eleição) | [Arquitetura e operação](#arquitetura-e-operação) |

## Primeiro acesso

Cada administrador acessa apenas as escolas que criou. Para [criar uma conta](https://urna-estudantil-oficial.vercel.app/?acesso=criar), use uma senha de 12 a 128 caracteres e confirme o código recebido por e-mail. Se fechar a tela, escolha [Já tenho um código](https://urna-estudantil-oficial.vercel.app/?acesso=confirmar).

**No dia da eleição**, mantenha a conta do administrador em um aparelho separado. Os estudantes votam sem login. A equipe da escola confere a identidade e supervisiona o acesso à urna, que se libera automaticamente entre estudantes. Registre a presença na chamada assim que o voto for confirmado. A cédula não contém o nome do eleitor. Antes de abrir o turno, teste a rede, o som e a leitura do QR Code nos aparelhos da escola.

Na escola, use o [endereço oficial](https://urna-estudantil-oficial.vercel.app/). Os links para `127.0.0.1` abrem a aplicação no próprio computador depois da [instalação local](#rodar-neste-computador). Reserve essa instalação para dados fictícios.

## Rodar neste computador

Use Node.js 24 ou superior. Na pasta `urna-estudantil`, execute os comandos abaixo na primeira instalação.

```powershell
npm ci
npm run build
npm run preview
```

Na [página inicial](http://127.0.0.1:5280/), escolha [Administração](http://127.0.0.1:5280/?acesso=entrar) ou [Entrar na urna](http://127.0.0.1:5280/urna). Com sessão ativa, **Administração** abre o painel diretamente. Para reabrir a mesma compilação, basta executar `npm run preview`. Encerre com Ctrl+C. Para editar o código com atualização automática, encerre a prévia e rode `npm run dev` usando a URL indicada no terminal.

**Use apenas dados fictícios e uma senha exclusiva de teste.** A prévia usa PGlite, que executa PostgreSQL localmente. A aplicação inicializa a pasta `.urna-local` no primeiro uso do banco. Ela guarda as contas, sessões e escolas entre execuções e fica fora do Git. A pasta pode ser sincronizada pelo OneDrive. Use um único processo por vez nessa base. O modo local dispensa Docker e não verifica a propriedade do e-mail.

## Painel da escola

O seletor no topo troca a escola. O menu agrupa as áreas permanentes da **Escola** e os atalhos da **Eleição** selecionada. O botão à esquerda do nome da escola recolhe o menu e guarda essa preferência no navegador. No celular, o menu se abre por cima da tela e fecha após a escolha. Para sair da conta, use a inicial no canto direito.

A **Visão geral** prioriza a votação aberta ou pausada, depois a conferência pendente, o rascunho e a eleição concluída que aguarda arquivamento. Quando há mais de uma opção com a mesma prioridade, escolha na lista. Trocar a edição mantém os atalhos daquela eleição até o retorno à **Visão geral**. O painel mostra os totais do turno e a conexão das urnas. Use **Chamada** para conferir a presença de cada turma. Abra **Parciais** para ver a contagem por opção durante o turno. A página inicial e as consultas de acompanhamento não recebem essas contagens. **Ocultar placar** volta ao resumo do turno.

Após compilar, use `npm run preview:painel` para explorar duas escolas fictícias, uma eleição arquivada em 2025, duas urnas com 30 presenças entre 48 eleitores em 2026 e um rascunho de 2027. O terminal mostra o endereço e a conta temporária. Ctrl+C descarta essa base em memória. Para testar os destinos do menu por teclado e toque simulado e salvar capturas em `test-results/painel`, use `npm run testar:painel` com Chromium do Playwright ou Edge no Windows. O percurso inclui pausa, retomada, ajuste da chamada e confirmação com arquivamento posterior. Para arquivamento imediato ou divergência persistente, use `npm run testar:painel -- --imediato` ou `npm run testar:painel -- --inconclusiva`.

Para validar a preparação com uma base descartável, execute `npm run testar:preparacao` após a compilação. O teste simula duas importações da SED, a correção de cadastro, ajustes de turmas e exceções, a aprovação de chapas, o vínculo de um terminal e a abertura do primeiro turno. As capturas ficam em `test-results/preparacao`.

## Cadastrar estudantes e turmas

**Estudantes** é o cadastro permanente da escola. **Ver eleitores** abre a lista da eleição selecionada. Enquanto houver um rascunho, a Urna sincroniza os estudantes ativos e aplica os filtros da edição. Depois da abertura, alterações no cadastro deixam intacta a lista daquela eleição.

1. Na [tela inicial](http://127.0.0.1:5280/), entre em **Administração**, selecione a escola e abra **Estudantes**. Na primeira visita, crie uma conta fictícia e uma escola.
2. Use **Adicionar** para uma pessoa ou **Importar** para uma lista. O botão de ajustes ao lado do título permite ao administrador exigir RA ou matrícula. O padrão inicial é opcional.
3. Baixe o [modelo Excel](../static/modelo-estudantes.xlsx) ou o [modelo CSV](../static/modelo-estudantes.csv) e substitua os três exemplos. Também é possível usar a lista da SED ou outra planilha CSV, XLS ou XLSX. A Urna lê a primeira aba e procura o cabeçalho nas 32 primeiras linhas. No Excel, mantenha identificadores como texto para preservar os zeros. Para homônimos da mesma turma sem matrícula, use chamadas distintas.
4. Se faltar **Turma**, escolha uma existente ou digite a nova turma uma vez para o arquivo inteiro. No CSV da SED, a Urna combina o RA com o dígito e importa apenas as situações **Ativo** e **Ativa**. O filtro também vale para uma coluna de situação selecionada em outras listas. Arquivos com esse filtro ou com turma definida à mão sempre usam **Parcial**. Transferidos e ausentes ficam como estavam.
5. Confira as colunas sugeridas. Em **Ajustar colunas**, você pode associar, por exemplo, **Código** a **RA ou matrícula**. Em cada confirmação bem-sucedida, inclusive sem mudanças na lista, a Urna memoriza o formato para esta escola. A ordem pode mudar. Títulos repetidos exigem conferência e impedem a memorização. Se você abrir a importação com uma turma ativa filtrada, ela aparece como sugestão para arquivos sem essa coluna. Confira a turma antes de continuar.
6. **Parcial** é a opção inicial. **Completa** serve para a lista da escola inteira e propõe inativar ausentes. Revise as categorias e resolva as pendências na prévia antes de confirmar. Cancelar descarta a prévia e mantém o formato anterior.
7. A busca aceita nome, turma, chamada e matrícula. Selecione um estudante para editar ou inativar. Para reativar, selecione **Inativos** e abra o cadastro. As mudanças preservam o código permanente e não alteram a chamada de eleições anteriores.

A leitura acontece no navegador com limite de 5 MB, 5.000 estudantes e 100 colunas. O servidor recebe as linhas tratadas na confirmação. A preferência da escola guarda apenas uma assinatura dos cabeçalhos normalizados e as posições correspondentes. **Testar exemplo** pode gravar três nomes fictícios quando confirmado, sem salvar preferências de formato. Use `npm run modelo` para regenerar o arquivo Excel a partir do CSV.

A [migração de formatos](../supabase/migrations/20261230150000_formatos_importacao.sql) é automática na prévia local. Em um banco externo existente, aplique as migrações pendentes antes de atualizar a aplicação.

## Preparar uma eleição

Em **Configurações → Padrões para novas eleições**, ajuste os critérios da escola a qualquer momento, inclusive antes da primeira eleição. Cada escolha é salva automaticamente. Os rascunhos existentes conservam as regras que já tinham.

1. Em **Eleições → Nova eleição**, o resumo abre direto com o nome, o ano e as regras da escola. Para mudar o título ou o ano, use o lápis. Para retomar um rascunho existente, abra-o em **Eleições**. O atalho **Preparação** reúne as pendências de chapas, eleitores e urnas com acesso direto à ação necessária. Ao abrir a votação ele dá lugar a **Turnos**.
2. Escolha **Cadastrar chapa**, informe o nome e use **Cadastrar e aprovar**. A Urna sugere o primeiro número livre. Também é possível salvar a chapa para análise. O resumo indica se ainda há chapas pendentes.
3. Se faltar a lista, use **Importar estudantes → Testar exemplo** em uma escola fictícia. Confirme a prévia para voltar à eleição. Em **Eleitores**, confira os aptos ou ajuste turmas e exceções. A seleção geral inclui turmas novas. Uma seleção manual mantém as turmas marcadas. Exceções individuais acompanham o código permanente, inclusive após uma mudança de turma. Um estudante inativo não vota. Se a escola passar a exigir RA, a lista identifica os cadastros que precisam de correção.
4. **Regras da eleição** altera as regras deste rascunho automaticamente. Os valores iniciais são maioria absoluta, nova votação para desempates decisivos e voto direto em chapa única. Também há maioria simples, critério externo da escola e cédula com aprovação ou rejeição. Use **Salvar como padrão da escola** para aplicar as regras às novas eleições. Chapas, filtros e exceções não são copiados.
5. Confira **Ver cédula** no resumo ou em **Chapas**. A prévia é silenciosa e usa a mesma grade da urna, com as chapas aprovadas e as opções **Em branco** e **Nulo**. Em chapa única, a regra da eleição define se a cédula traz o voto direto ou as respostas **Aprovo** e **Rejeito**. Você pode escolher, corrigir, confirmar e simular novamente sem abrir uma sessão de votação ou salvar votos. Feche a simulação para voltar à preparação e autorizar a urna.

A lista do rascunho é calculada a partir do cadastro ativo. A página busca mudanças ao recuperar o foco e a cada 20 segundos enquanto estiver visível. Se você editar a eleição em duas telas ao mesmo tempo, uma revisão antiga não pode sobrescrever a mais recente.

[Ver uma cédula com cinco chapas fictícias](cedula.png)

### Emblemas e sons

Cada chapa ganha um emblema pelo número. Em **Emblema da chapa**, escolha entre dez ícones ou use **Enviar imagem** para incluir um logotipo PNG, JPEG ou WebP de até 2 MB. A aplicação ajusta a imagem a um quadrado de 240 pixels sem recortar, preservando as proporções. O emblema acompanha a chapa na cédula, na revisão e no resultado. Na votação, o botão de som guarda a preferência no navegador. Cada tipo de interação usa o mesmo efeito para todas as escolhas. A urna sintetiza os efeitos no próprio aparelho. A confirmação tem três pares de pulsos e um toque longo. Só toca após o servidor confirmar o registro, inclusive quando a resposta original se perdeu.

## Validar seis urnas na escola

Siga o [roteiro de campo](../VALIDACAO-ESCOLA.md). Abra [Testar equipamento](https://urna-estudantil-oficial.vercel.app/validacao) nas urnas e [Organizar grupo](https://urna-estudantil-oficial.vercel.app/validacao?painel=1) no celular. O diagnóstico dispensa login. Durante a contagem, use o código de seis dígitos ou abra o convite do grupo. A coleta automática reúne as medições na aba do organizador e permite baixar o CSV. O QR de resultado é opcional. Os grupos ficam no esquema separado `urna_ensaio`, com acesso por duas horas após o horário agendado.

Para reproduzir o ensaio automatizado, execute `npm run build` e depois `npm run testar:escola`. São seis contextos de navegador, câmera virtual, quatro sinais de áudio, desconexão de cada contexto, autorização, pausa e retomada, seis confirmações concorrentes e consulta dos registros após perda de resposta. O servidor fica no loopback com dados fictícios em memória. O ensaio salva as capturas e os relatórios em `test-results/escola`. Para escolher outra pasta, use `npm run testar:escola -- caminho`. O teste automatizado não comprova o volume dos alto-falantes, o foco da câmera ou a qualidade da rede escolar.

## Ensaiar a votação presencial

1. Prepare uma eleição com uma ou mais chapas aprovadas e uma lista de eleitores fictícios. No computador dos estudantes, abra [Entrar na urna](http://127.0.0.1:5280/urna) em um perfil de navegador separado da conta do administrador. Para simular dois computadores no mesmo PC, use dois perfis distintos. Abas do mesmo perfil compartilham a autorização.
2. No resumo da eleição, selecione **Adicionar urna**. Digite o código temporário de oito caracteres ou use o botão de QR Code. A leitura usa a câmera local, com permissão do navegador. A câmera não é necessária para digitar o código. A escola pode identificar a urna com um nome como Biblioteca. O código vale cinco minutos e deixa de funcionar depois do vínculo.
3. Confira o resumo e selecione **Abrir votação**. Em uma única transação o banco verifica a disponibilidade da escola, as regras e a revisão da lista, congela os eleitores e prepara as opções do primeiro turno. Se o cadastro ou as regras tiverem mudado, confira o resumo atualizado. Uma votação pausada continua ocupando a vaga da escola.
4. O estudante usa **Iniciar votação**, escolhe um cartão e confere a escolha. **Corrigir** devolve o foco à opção anterior. **Confirmar** envia o voto. Na tela de escolha, **Cancelar voto** encerra a sessão sem gravar uma cédula. É possível votar por toque ou com Tab, Shift+Tab e Enter. A tela de sucesso não mostra a escolha. O intervalo entre eleitores é de oito segundos. No painel, use **Chamada** para marcar a presença após o sucesso. A marcação pode ser desfeita. O administrador supervisiona a fila e a troca de estudantes.
5. Se a confirmação se perder, mantenha a aba aberta. A urna consulta a sessão automaticamente e permite **Verificar registro**. Uma tentativa ainda sem cédula é cancelada antes de permitir outra. A escolha não é salva no armazenamento da aba. Uma pausa interrompe as sessões em andamento. Após **Retomar**, o estudante inicia outra sessão. O bloqueio de uma urna não afeta as demais e exige novo vínculo para aquele navegador.
6. A urna consulta seu estado a cada 1,5 segundo. O painel consulta os totais a cada 2,5 segundos enquanto visível. Se a conexão cair, a urna bloqueia a confirmação e a chamada aguarda a atualização antes de liberar novas marcações. O administrador pode consultar o placar parcial por chapa durante a votação. Mantenha o placar reservado, pois diferenças entre duas consultas podem revelar um voto isolado.
7. **Encerrar → Encerrar votação** fecha o turno e abre a conferência de presenças.

Os endereços locais funcionam neste computador. O servidor de prévia não aceita conexões de outros aparelhos na rede. O estado de conexão da urna indica se o navegador se comunicou recentemente, sem identificar o estudante. A autorização não substitui o uso de um dispositivo supervisionado, sem acesso à conta do administrador.

## Simular o primeiro voto

1. Abra [Simular votação](http://127.0.0.1:5280/urna/teste). O ensaio local dispensa cadastro. A Escola Horizonte tem duas chapas e a Escola Mar Azul tem cinco. Cada escola tem 800 eleitores fictícios. Para acompanhar as duas lado a lado, abra a mesma página em duas abas.
2. Na Escola Horizonte, marque **Simular perda da resposta ao confirmar**. Escolha **Abrir urna** e **Iniciar votação**. Selecione uma chapa, branco ou nulo, confira e confirme.
3. A interface descarta a primeira resposta bem-sucedida. Em **Confirmação pendente**, aguarde a verificação automática ou antecipe a consulta com **Verificar registro**. A consulta confirma somente se a sessão gerou uma cédula. Depois da confirmação, há oito segundos de intervalo antes de liberar a urna.
4. Volte à simulação. Partindo de zero, a Horizonte terá uma cédula e nenhuma presença. A Mar Azul continuará com ambos os totais em zero. Abra a **Chamada** da Horizonte e marque uma presença. O total de cédulas permanece igual.
5. Para testar uma interrupção, inicie uma sessão na Mar Azul. Na outra aba, use **Pausar** e **Retomar** nessa escola. A confirmação da sessão antiga será recusada. Inicie uma nova sessão para continuar.

Depois de compilar, execute `npm run testar:cedula` para percorrer as telas da prévia, da urna autorizada e do simulador no Chromium ou no Edge. O teste usa uma instalação temporária e salva as capturas em `test-results/cedula`. Ele confere os modos de chapa única, duas a cinco chapas, teclado e toque, efeitos sonoros, nomes longos, zoom simulado, pausa, perda da resposta e liberação automática.

O ensaio cria um banco PGlite separado em memória. Reiniciar o servidor zera apenas a simulação. As escolas do painel permanecem salvas. O simulador só funciona em modo local e sem conexão configurada com o Supabase.

O dispositivo simulado corresponde ao perfil do navegador em cada escola. Para testar duas urnas da mesma escola, use dois perfis de navegador. A sessão vence em cinco minutos. O servidor aceita no máximo uma cédula por sessão e não identifica o eleitor. Cabe ao administrador evitar que a mesma pessoa inicie outra sessão por meio da chamada presencial.

O navegador mantém apenas o identificador de uma tentativa pendente no armazenamento da aba para consultar o registro se a página for recarregada. A escolha não integra a resposta de confirmação. A [operação de banco](../supabase/migrations/20261230124126_voto_anonimo.sql) valida a eleição, o dispositivo, o turno, a sessão, a opção e o limite de cédulas na mesma transação.

## Conferir a separação entre escolas

1. Entre em **Administração** com uma conta fictícia e crie a escola Alfa.
2. No painel, clique no nome da escola e use **Nova escola** para cadastrar a escola Beta. O mesmo menu permite alternar entre as duas.
3. Crie uma eleição na Alfa e confirme que o painel da Beta tem sua própria lista de eleições e estudantes.
4. Em uma janela privativa, crie outra conta. Ela começa sem escolas. Ao abrir o endereço de uma eleição da primeira conta, a segunda deve receber uma recusa de acesso.

A [migração de administrador por escola](../supabase/migrations/20261230201110_administrador_por_escola.sql) preserva o proprietário original, os cadastros e os resultados. Vínculos e convites antigos ficam inativos e inacessíveis pela aplicação. A atualização local ocorre na abertura do banco.

## Apurar e consultar o histórico

1. Na votação de teste com cadastro da escola, marque as presenças após as confirmações. Selecione **Encerrar**. A conferência começa automaticamente. Havendo diferença, use **Conferir presenças**. Se não for possível resolver, **Arquivar como inconclusiva** mantém os dois totais sem proclamar vencedora.
2. Quando os totais coincidem, o administrador vê o próximo passo. **Ver placar** inclui branco e nulo na conferência e os exclui do cálculo da maioria. Com maioria absoluta, somente mais da metade dos válidos resolve a eleição no primeiro turno. O desempate por uma vaga conserva as classificadas. Se o desempate continuar empatado ou a regra for externa, selecione as chapas necessárias entre as empatadas. O sistema preserva as contagens de todas as rodadas sem solicitar justificativa.
3. **Abrir 2º turno**, **Abrir desempate** ou **Repetir votação** mantêm os aparelhos autorizados e restauram a lista inicial com presenças zeradas. A lista permanece fixa. Sem votos válidos ou com empate de aprovação, é possível repetir ou concluir sem vencedora. A rejeição de chapa única encerra a disputa.
4. **Confirmar e arquivar** conclui a eleição em uma ação. A alternativa é confirmar o resultado e usar **Arquivar eleição** posteriormente. A confirmação congela a chamada e registra o resultado. O arquivamento encerra a autorização dos aparelhos.
5. Em **Painel → Histórico**, veja a data do arquivamento e a participação da última rodada. **Ver lista** abre a chamada daquele turno em modo de leitura. **Resultado** abre o placar e permite navegar entre as rodadas. Uma eleição inconclusiva mostra **Conferência**. Novas eleições começam sem chapas, urnas, votos ou presenças herdadas.

## Relatórios da eleição

Abra **Relatórios** pelo menu da eleição ou por **Histórico → Relatórios**. Se houver várias rodadas, o painel seleciona a mais recente. Ao trocar a rodada, os dois CSVs e a consulta nominal passam a considerar apenas o turno selecionado.

- **Resultado em PDF** reúne todas as rodadas após a confirmação do resultado. Uma eleição arquivada como inconclusiva mantém os totais da chamada, sem emitir um PDF de resultado confirmado.
- **Participação por turma** reúne aptos, presenças, ausências e percentual por turma.
- **Lista de presença** permite consultar, filtrar e baixar os nomes, turmas, números de chamada e presenças. O RA só aparece quando turma, nome e número de chamada não distinguem homônimos. A busca na tela não limita o arquivo completo.

O servidor gera os arquivos no download. Os CSVs usam UTF-8 com BOM e ponto e vírgula. Antes da consolidação, a lista e o nome do arquivo indicam que os dados são provisórios. As rodadas consolidadas usam a chamada congelada. Mudanças no cadastro não alteram essas listas. A leitura histórica não permite alterar presenças nem mostra opções de voto.

Após compilar, `npm run testar:painel` salva os três arquivos com dados fictícios e compara os CSVs antes e depois de alterar um cadastro. Use `npm run testar:painel -- --turnos` para verificar a seleção de rodada, a separação das listas e o PDF com mais de uma página.

## Ensaio de entrega

Para repetir a verificação inteira, encerre a prévia antes de recompilar e execute `npm run verificar:entrega`. O comando verifica os tipos, roda os testes, compila, exercita a API e simula duas eleições. O relatório em `test-results/ensaio.html` e os dados agregados em `test-results/ensaio.json` são criados ao final. Salve uma cópia para comparar execuções, pois o Playwright renova essa pasta.

Com a aplicação já compilada, use uma destas opções.

- `npm run testar:entrada` verifica a página inicial, o login, o cadastro e a urna sem vínculo por teclado e toque simulado, em uma base temporária. As capturas ficam em `test-results/entrada`. O teste usa o Chromium do Playwright ou o Edge instalado no Windows. Se precisar instalar o Chromium, execute `npx playwright install chromium`.
- `npm run ensaio` executa o cenário automaticamente em porta local. A escola Horizonte tem 800 estudantes, duas sessões do administrador e duas urnas. A escola Mar Azul tem 20 estudantes e outra urna. A base temporária começa vazia e não usa a pasta da prévia. O ensaio confirma os votos pelas rotas da aplicação, verifica os placares e testa o bloqueio dos aparelhos após o arquivamento.
- `npm run ensaio:painel` prepara apenas a primeira escola para uma visita manual. Use a URL, o e-mail e a senha temporários impressos no terminal. As duas urnas dos clientes HTTP de preparação aparecem sem sinal durante essa visita. Para testar a votação pelo navegador, abra **Entrar na urna** em outro perfil e faça o vínculo em **Urnas**. O processo é local, não acessível por telefone na rede. Ctrl+C descarta a sessão e os dados.

O ensaio mede a confirmação HTTP sem somar a espera intencional de oito segundos. Após conferir o intervalo real na escola maior, o teste antecipa a liberação das urnas apenas no banco descartável. A votação continua sujeita às validações da aplicação. A abertura mede o HTML e a consulta de estado. A busca mede o filtro que a chamada executa localmente, sem o desenho da página. A pausa usa dois clientes com ciclos de consulta defasados. As falhas de rede são interrupções de conexões HTTP locais e atrasos controlados.

### Restauração e retorno de versão

O ensaio pausa a escola maior depois de 400 votos e mantém a menor arquivada com 20. O servidor de teste responde com indisponibilidade enquanto a cópia é carregada em outra instância. A abertura do banco local confere cédulas, sessões registradas e total de cada rodada. Uma divergência técnica nessa conferência impede a abertura. Diferenças entre presenças e cédulas continuam no fluxo normal de conferência do administrador.

O teste compara a base restaurada com uma referência independente de totais, rodadas e placares. Com uma referência incompleta, verifica a recusa do acesso. Para ensaiar o retorno da aplicação, a pasta local `.urna-anterior` contém apenas a compilação anterior da reescrita, com `handler.js` na raiz. Quando disponível, ela lê a cópia restaurada em pausa antes de a candidata retomar o processamento. Sem essa pasta, o relatório indica o teste de retorno pendente. O teste não executa uma reversão de esquema nem substitui restauração no provedor de hospedagem.

Antes de uma eleição real, repita com dados fictícios em Chromebook e celular físicos na rede escolar. Verifique o QR Code pela câmera, o zoom, a estabilidade e os tempos do navegador. Ensaie também a restauração e a troca de versões na infraestrutura de destino, mantendo a votação pausada até reconciliar o último voto confirmado.

## Verificar

Use `npm run verificar:entrega` para executar a sequência completa com ensaio de carga local. Depois, `npm run testar:previa` repete a eleição pelo navegador com dois administradores e duas urnas, grava capturas, baixa o PDF e os dois CSVs e encerra as sessões. O comando padrão usa somente o banco temporário em memória.

Para rodar as verificações individualmente, use os comandos abaixo.

```powershell
npm run check
npm test
npm run build
npm run e2e
```

- [Testes de acesso](../src/lib/server/access.test.ts) verificam o isolamento de escolas, arquivos, eleições e presenças, incluindo a recusa de comandos antigos de delegação.
- [Testes do cadastro](../src/lib/server/roster.test.ts) cobrem 800 estudantes, alterações parciais e completas, repetição do arquivo, identidades ambíguas, reativação, permissões e versões conflitantes.
- [Testes de preparação](../src/lib/server/preparation.test.ts) verificam edições concorrentes, preferências da escola, isolamento entre contas, prévia das chapas e dois rascunhos que chegam a 801 aptos. Uma exclusão mantida após a reimportação deixa só o primeiro com 800.
- [Testes HTTP](../tests/portal.spec.ts) carregam a aplicação compilada em uma porta local temporária com contas independentes. Verificam os controles no HTML do painel, os formulários, a presença, o acesso a arquivos privados e o bloqueio de links de convite antigos. Usam o cliente HTTP do Playwright e dispensam instalar navegadores.
- [Testes do dia da eleição](../src/lib/server/polling.test.ts) cobrem escolas simultâneas, duas urnas, pausa, reabertura recusada, congelamento da lista, voto após perda de resposta, controles de acesso, bloqueio e concorrência na chamada. O [teste de atualização](../src/lib/server/upgrade.test.ts) também preserva rascunhos criados antes da etapa 4.
- Na autorização simultânea, cada aparelho sem nome recebe o primeiro número livre. O [teste de QR Code](../src/lib/pairing.test.ts) compara o código digitado com a leitura de uma imagem sintética. A leitura pela câmera do aparelho do administrador ainda precisa de ensaio físico.
- [Testes de apuração](../src/lib/server/results.test.ts) exercitam a regra de vitória, repetição, classificação por desempate, bloqueio por divergência, preservação do placar, votação em várias rodadas e arquivamento pelo administrador.
- [Testes de votação](../src/lib/server/vote.test.ts) verificam reenvios, isolamento, pausa, expiração, revogação e a disputa por uma vaga com 799 de 800 cédulas. Para repetir os testes de banco com processos PostgreSQL independentes, aponte `URNA_TEST_PG_BIN` para a pasta dos executáveis `initdb`, `pg_ctl` e `postgres` e rode `npm test`. O teste cria um cluster temporário em endereço local, com senha aleatória e porta dinâmica, e o encerra ao fim. Sem a variável, usa PGlite.
- Os dados dos testes ficam em memória ou no cluster descartável. Recompile após mudar o código antes de executar `npm run e2e`.

## Arquitetura e operação

A aplicação usa SvelteKit, Svelte 5 e TypeScript. Em produção, usa PostgreSQL e autenticação do Supabase, com a aplicação hospedada na Vercel. As migrações estão em [supabase/migrations](../supabase/migrations). O diagnóstico dos equipamentos usa um esquema separado das tabelas eleitorais.

A execução local dispensa acesso à infraestrutura oficial. Os comandos de publicação e cópia verificam os identificadores da instalação de destino. As credenciais e as cópias ficam fora do repositório. O procedimento de cópia das tabelas eleitorais verifica a restauração local e não inclui as contas do serviço de autenticação.

---

[Voltar ao README](../README.md) · [Davi Cardoso](https://davicardosoprof.github.io/) · [Projetos para a escola](https://davicardosoprof.github.io/projetos/?tema=aplicacoes)
