export const voting = [
  {
    image: 'inicio',
    heading: 'Aguarde a sua vez',
    text: 'Depois da chamada, vá ao aparelho indicado pela escola. Quando aparecer “Urna disponível”, toque em Iniciar votação.',
    tip: 'Você não precisa de conta, e-mail ou matrícula para usar a cédula.',
    alt: 'Tela da urna disponível com o botão Iniciar votação.',
  },
  {
    image: 'cedula',
    heading: 'Escolha seu voto',
    text: 'Toque no cartão da sua chapa. Confira o número, o nome e o emblema. Se preferir, escolha Em branco ou Nulo.',
    tip: 'Você também pode usar a tecla Tab para navegar e Enter para escolher.',
    alt: 'Cédula com cinco chapas e as opções Em branco e Nulo.',
  },
  {
    image: 'revisao',
    heading: 'Confira antes de confirmar',
    text: 'Leia a opção na tela. Se quiser mudar, toque em Corrigir. Quando tiver certeza, toque em Confirmar uma única vez.',
    tip: 'Se a internet falhar, deixe a aba aberta e aguarde a verificação do registro.',
    alt: 'Conferência da chapa Nova Geração, com os botões Corrigir e Confirmar.',
  },
  {
    image: 'registro',
    heading: 'Voto registrado',
    text: 'Espere a mensagem “Voto registrado”. Agora você já pode sair da urna e avisar quem está fazendo a chamada.',
    tip: 'A tela final não mostra sua escolha. A urna se libera sozinha para a próxima pessoa.',
    alt: 'Tela de sucesso com o aviso Voto registrado e a contagem até a liberação.',
  },
];

export const organizing = [
  {
    image: 'estudantes',
    heading: 'Importe os estudantes',
    text: 'Em Administração, crie a conta e confirme o e-mail. Cadastre a escola e abra Estudantes para importar a lista da SED, Excel ou CSV.',
    tip: 'A Urna importa apenas os ativos da SED. Se faltar a turma, escolha ou crie uma na prévia.',
    alt: 'Importação de estudantes com modelos em Excel e CSV e opções de atualização parcial e completa.',
  },
  {
    image: 'chapas',
    heading: 'Prepare a eleição',
    text: 'Em Eleições, crie a eleição do grêmio. Selecione as turmas em Eleitores e cadastre as chapas com seus números e emblemas.',
    tip: 'Aprove as chapas e confira as regras de vitória, desempate e chapa única.',
    alt: 'Uma chapa aprovada e outra aguardando aprovação no painel de preparação.',
  },
  {
    image: 'rede',
    heading: 'Teste a rede da escola',
    text: 'Abra Testar equipamento em cada aparelho. No celular, escolha Organizar grupo. Digite o código de seis dígitos nas urnas durante a contagem.',
    tip: 'Confira os sons e teste a reconexão. O celular recebe os resultados automaticamente. Esse teste não registra votos.',
    alt: 'Seis aparelhos de teste com medições recebidas automaticamente pelo organizador.',
  },
  {
    image: 'urnas',
    heading: 'Autorize cada aparelho',
    text: 'Nos computadores dos estudantes, abra Entrar na urna sem fazer login. No seu painel, escolha Urnas e depois Adicionar urna.',
    tip: 'Leia o QR Code do aparelho ou digite os oito caracteres de autorização. O código do teste de rede é diferente.',
    alt: 'Tela de urnas da eleição com o botão Adicionar urna.',
  },
  {
    image: 'abertura',
    heading: 'Abra o primeiro turno',
    text: 'No resumo, confira os eleitores, as chapas e os aparelhos. Use Ver cédula para ensaiar sem registrar votos. Depois, selecione Abrir votação.',
    tip: 'A lista de eleitores fica fixa a partir da abertura do primeiro turno.',
    alt: 'Resumo da preparação com os itens conferidos e o botão Abrir votação.',
  },
  {
    image: 'participacao',
    heading: 'Acompanhe a participação',
    text: 'Confira a identidade de cada estudante antes de votar e marque a presença na Chamada após a confirmação. Supervisione a fila, pois a urna se libera sozinha.',
    tip: 'Mantenha o painel reservado. A chamada é separada do voto.',
    alt: 'Painel da votação com 30 presenças, 30 cédulas e 48 estudantes aptos.',
  },
  {
    image: 'apuracao',
    heading: 'Confira a apuração',
    text: 'Ao encerrar o turno, compare as presenças com o total de cédulas. Revise a chamada se houver diferença. O painel aplica as regras da eleição.',
    tip: 'Se a diferença persistir, é possível arquivar a eleição como inconclusiva.',
    alt: 'Resultado de uma eleição fictícia com o total por chapa e a conferência das presenças.',
  },
  {
    image: 'relatorios',
    heading: 'Baixe os relatórios',
    text: 'Em Relatórios, baixe o resultado confirmado em PDF e a participação por turma em CSV. Consulte eleições arquivadas no Histórico.',
    tip: 'A lista nominal de presença é um arquivo separado. Restrinja o acesso a quem precisa consultá-la.',
    alt: 'Painel de relatórios com resultado, participação por turma e lista de presença.',
  },
];
