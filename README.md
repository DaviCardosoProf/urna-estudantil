<p align="center">
  <a href="https://urna-estudantil-oficial.vercel.app/"><picture>
    <source media="(max-width: 600px)" srcset="docs/capa-mob.png">
    <img src="docs/capa.png" alt="Urna Estudantil · Eleições de grêmio · Davi Cardoso · Abrir a Urna" width="100%">
  </picture></a>
</p>

<p align="center">
  <a href="https://urna-estudantil-oficial.vercel.app/"><strong>Abrir a Urna</strong></a> ·
  <a href="https://urna-estudantil-oficial.vercel.app/#como-usar">Como usar</a> ·
  <a href="https://davicardosoprof.github.io/urna-estudantil/">Apresentação</a> ·
  <a href="https://urna-estudantil-oficial.vercel.app/validacao">Testar equipamento</a>
</p>

A **Urna Estudantil** organiza eleições presenciais de Grêmio Estudantil. A escola prepara a cédula, autoriza os computadores e acompanha a votação pelo navegador. Os estudantes votam sem criar uma conta.

## Duas urnas, uma chamada

Na eleição fictícia da Escola Horizonte, uma turma vota na biblioteca enquanto outra vota no laboratório. Pelo celular, o administrador acompanha as duas urnas e confere a chamada. Dos **48 estudantes aptos**, 30 já votaram. A participação chegou a **62,5%**.

<picture>
  <source media="(max-width: 600px)" srcset="docs/cedula-mob.png">
  <img src="docs/eleicao.png" alt="Cédula no laboratório com Voz Ativa e Nova Geração. No celular, o painel mostra 30 cédulas, 30 presenças e duas urnas conectadas." width="100%">
</picture>

[Ver o painel no celular](docs/painel-mob.png) · [Ver uma cédula com cinco chapas](docs/cedula.png)

## Da lista de estudantes ao primeiro voto

Abra o [guia de organização da eleição](https://urna-estudantil-oficial.vercel.app/#organizar) para acompanhar as oito etapas no próprio aplicativo.

1. **Cadastre a escola.** [Crie sua conta](https://urna-estudantil-oficial.vercel.app/?acesso=criar) e cole o código recebido por e-mail. Em **Estudantes**, importe a planilha da SED ou use o modelo em [Excel](https://urna-estudantil-oficial.vercel.app/modelo-estudantes.xlsx) ou [CSV](https://urna-estudantil-oficial.vercel.app/modelo-estudantes.csv). A Urna importa apenas os estudantes ativos da SED. Se faltar a turma, selecione ou crie uma na importação.
2. **Prepare a eleição.** Confira as turmas, cadastre as chapas e escolha os emblemas. A Urna aplica as regras da escola. Ajuste a maioria, o desempate ou a votação com chapa única e use **Ver cédula** para ensaiar sem registrar votos.
3. **Autorize os aparelhos.** Em cada computador, abra [Entrar na urna](https://urna-estudantil-oficial.vercel.app/urna). No painel do administrador, escolha **Adicionar urna** e leia o QR Code ou digite o código de oito caracteres. Ao abrir o primeiro turno, a lista de eleitores fica fixa.

<details>
<summary><strong>Como testar seis urnas juntas na rede da escola</strong></summary>

Abra [Testar equipamento](https://urna-estudantil-oficial.vercel.app/validacao) em cada urna. Confira os quatro sons. Com as seis telas prontas, abra [Organizar grupo](https://urna-estudantil-oficial.vercel.app/validacao?painel=1) no celular. A contagem começa automaticamente.

Use o **código de seis dígitos** para reunir os aparelhos no mesmo teste. O celular recebe as medições e permite baixar um CSV. O diagnóstico dispensa login e não registra votos.

Faça o ensaio nos locais da eleição. Verifique a leitura do QR Code, o volume e a recuperação após interromper e restabelecer a conexão.

[Roteiro do ensaio](VALIDACAO-ESCOLA.md) · [Guia para imprimir com os QR Codes](https://urna-estudantil-oficial.vercel.app/guia-das-seis-urnas.pdf)

</details>

## Na hora de votar

Os aparelhos precisam de internet durante a votação.

**Na urna**, o estudante escolhe uma chapa, **Em branco** ou **Nulo**. Antes de confirmar, pode tocar em **Corrigir**. A urna emite o sinal sonoro quando o servidor confirma o registro. Oito segundos depois, a urna fica disponível para a próxima pessoa.

**Na chamada**, confira a identidade de quem vai votar e marque a presença após a confirmação. A cédula não contém o nome do eleitor. Como a urna se libera sozinha, a escola precisa supervisionar a fila para evitar que alguém vote novamente. Reserve um aparelho para o administrador e mantenha as parciais fora da vista dos estudantes.

**Se a conexão cair durante a confirmação**, mantenha a aba aberta. Aguarde a consulta automática ou escolha **Verificar registro**. Só inicie uma nova tentativa se a urna indicar que o voto não foi registrado.

## Como 17 votos decidiram a eleição?

Na Escola Horizonte, o primeiro turno terminou com **30 presenças e 30 cédulas**. A Voz Ativa recebeu 17 votos e a Nova Geração, 10. Houve dois votos em branco e um nulo.

<picture>
  <source media="(max-width: 600px)" srcset="docs/apuracao-mob.png">
  <img src="docs/apuracao.png" alt="Apuração do primeiro turno. A chapa Voz Ativa recebeu 17 votos, equivalentes a 56,7% das 30 cédulas." width="100%">
</picture>

O placar mostra **56,7%** para a Voz Ativa porque divide 17 por todas as 30 cédulas. Para decidir a maioria absoluta, a escola considera os **27 votos válidos**. Bastavam 14 para vencer no primeiro turno.

[Ver o resultado em PDF](docs/exemplos/resultado-ficticio.pdf) · [Consultar a participação por turma em CSV](docs/exemplos/participacao-ficticia.csv)

<details>
<summary><strong>E se a chamada e a urna tiverem totais diferentes?</strong></summary>

A Urna interrompe a apuração e pede a conferência da chamada. Use **Conferir presenças** para revisar a chamada. Se a diferença persistir, escolha **Arquivar como inconclusiva** para preservar os dois totais sem declarar uma vencedora.

Quando os totais coincidem, o painel indica o próximo passo conforme as regras da eleição. Escolha **Confirmar e arquivar** ou **Apenas confirmar** para arquivar mais tarde. A lista nominal continua disponível no **Histórico** e deve ficar restrita à escola.

</details>

<details>
<summary><strong>Como reproduzir esta eleição e testar o código localmente</strong></summary>

A aplicação usa **SvelteKit, Svelte 5 e TypeScript**. A Vercel hospeda a aplicação. O Supabase fornece o banco PostgreSQL e a autenticação. A demonstração local usa PGlite em memória e inclui duas escolas fictícias e uma conta temporária.

Use Node.js 24 ou superior e npm. Na raiz do projeto, execute os comandos abaixo.

```sh
npm ci
npm run build
npm run preview:painel
```

Entre com os dados exibidos no terminal. Em **Escola Horizonte**, abra a votação de 2026 para conferir as 30 presenças. Encerre o turno e abra o placar para reproduzir a apuração acima. Pressione <kbd>Ctrl</kbd> + <kbd>C</kbd> para descartar a demonstração.

Para verificar os tipos, executar os testes, compilar e simular duas eleições, use `npm run verificar:entrega`. Para ensaiar seis urnas em navegadores isolados, use `npm run testar:escola` após a compilação.

[Guia técnico](docs/guia.md) · [Registro do voto](src/lib/server/vote.ts) · [Regras eleitorais](src/lib/server/rules.ts) · [Relatórios](src/lib/server/reports.ts)

</details>

## Autoria

**[Davi Cardoso](https://github.com/DaviCardosoProf)** · Professor de Matemática em Campinas, SP<br>
[Portfólio](https://davicardosoprof.github.io/) · [Projetos](https://davicardosoprof.github.io/projetos/) · [Currículo](https://davicardosoprof.github.io/sobre/) · [Currículo em PDF](https://davicardosoprof.github.io/curriculo.pdf)

[Guia completo da Urna Estudantil](docs/guia.md) · [Outras aplicações para a escola](https://davicardosoprof.github.io/projetos/?tema=aplicacoes)
