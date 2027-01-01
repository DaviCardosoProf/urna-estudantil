import { readFileSync } from 'node:fs';

const measures = {
  abertura: 'Abertura da urna¹',
  iniciar: 'Início da cédula',
  busca: 'Busca local por RA²',
  confirmar: 'Confirmação normal',
  pausa: 'Pausa nas urnas³',
  atraso: 'Confirmação com atraso',
  reconectar: 'Verificação após queda⁴',
  consultar: 'Consulta da sessão',
  reenvio: 'Reenvio já confirmado',
};
const number = (value) => value.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const asset = (file) => readFileSync(new URL('../' + file, import.meta.url));
export function reportHtml(r) {
  const [a, b] = r.contagem;
  const n = a.received + b.received;
  const font = asset(
    'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  ).toString('base64');
  const license = asset('node_modules/@fontsource-variable/geist/LICENSE')
    .toString()
    .replaceAll('--', '—');
  const date = new Date(r.data).toLocaleString('pt-BR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  });
  const score = (i, name, first, second) => {
    const result = r.placar[i],
      total = r.contagem[i].received;
    const bar = (v, j) =>
      '<div class="label"><span>' +
      [first, second, 'Brancos', 'Nulos'][j] +
      '</span><strong>' +
      v +
      '</strong></div><div class="track"><i style="width:' +
      (100 * v) / total +
      '%;background:' +
      ['#5150d7', '#087863', '#8190a9', '#646883'][j] +
      '"></i></div>';
    return (
      '<article><h2>' +
      name +
      '</h2><p>' +
      total +
      ' cédulas · ' +
      r.contagem[i].present +
      ' presenças</p>' +
      result.map(bar).join('') +
      '</article>'
    );
  };
  const metrics = Object.entries(measures)
    .map(([key, label]) => {
      const item = r.tempos[key];
      return (
        '<tr><th scope="row">' +
        label +
        '</th><td>' +
        item.amostras +
        '</td><td>' +
        number(item.medianaMs) +
        '</td><td>' +
        number(item.p95Ms) +
        '</td></tr>'
      );
    })
    .join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Ensaio da eleição · Urna Estudantil</title><!-- ${license} -->
 <style>
 @font-face{font-family:Geist;font-weight:100 900;src:url(data:font/woff2;base64,${font}) format('woff2')}
 *{box-sizing:border-box}body{margin:0;background:linear-gradient(150deg,#edeeff 0,#f7f9fd 44%,#edfaf8);color:#14192b;font:16px/1.5 Geist,Segoe UI,sans-serif}header{background:white;border-bottom:1px solid #dfe4ef}
 main,header>div{max-width:960px;margin:auto;padding:0 4%}header>div,.label,.brand{display:flex;align-items:center;justify-content:space-between;gap:8px}
 header>div{padding-block:17px;flex-wrap:wrap}svg{width:32px;height:36px}.brand{font-size:21px;letter-spacing:-.7px}.brand span{color:#5150d7}
 main{padding-block:44px 62px}h1,h2,p{margin:0}h1{font-size:clamp(30px,4vw,46px);letter-spacing:-.05em;line-height:1.1;margin:11px 0}h2{font-size:22px;letter-spacing:-.03em}
 p,small,li{color:#505b72}small{font-size:14px}.tag{display:inline-block;font-weight:700;background:#dff7ed;color:#026451;border-radius:22px;padding:6px 13px;font-size:14px}
 .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:27px 0 18px}
 article,section,details{padding:24px;background:white;border:1px solid #dfe4ef;border-radius:20px;box-shadow:0 8px 24px #35446108}
 .label{margin:14px 0 5px}.track{height:7px;background:#f0f2fa;border-radius:12px}.track i{display:block;height:100%;border-radius:12px}
 .label strong,td{font-variant-numeric:tabular-nums}details{margin:14px 0;padding:17px 23px}summary{cursor:pointer;font-weight:700;color:#413ebc}details p,details ul{margin:12px 0 0}section>p{margin-top:6px;font-size:15px}
 table{width:100%;border-collapse:collapse;margin-top:18px}td,th{text-align:right;padding:10px 5px;font-size:15px;border-bottom:1px solid #e9eaf3}th:first-child{text-align:left}tbody th{font-weight:500}
 thead th{color:#535d77;font-size:14px}td:last-child{font-weight:700;color:#413ebc}tr:last-child>*{border-bottom:0}
 .pending{background:#fff8ef;border:1px solid #f4dfbe;padding:20px 22px;border-radius:16px;color:#744512;margin-block:18px}
 @media(max-width:650px){.grid{grid-template-columns:1fr}article,section,details{padding:16px}main{padding-top:24px}th,td,thead th{font-size:12px;padding:8px 3px}th:first-child{overflow-wrap:anywhere}table{table-layout:fixed}th:first-child{width:40%}}
 @media print{body{background:white}main{padding-top:16px}details,article,section{break-inside:avoid}details>*{display:block!important}}
 </style></head><body>
 <header><div><b class="brand">${asset('static/marca.svg')}<b>Urna <span>Estudantil</span></b></b><small>Versão ${r.versao} · Ensaio local</small></div></header>
 <main><div class="tag">✓ Contagem conferida</div>
 <h1>${n} votos nas duas escolas</h1>
 <p>O placar de cada chapa e os totais de brancos, nulos e presenças coincidiram com os valores previstos. Todos os dados são fictícios.</p>
 <div class="grid">${score(0, 'Escola Horizonte', 'Voz Ativa', 'Nova Geração')}${score(1, 'Escola Mar Azul', 'Onda Jovem', 'Ponto de Encontro')}</div>
 <section><h2>Tempos no ensaio local</h2>
 <p>Valores em milissegundos. Em 95% das medições, o tempo foi igual ou inferior ao P95.</p>
 <table><thead><tr><th>Operação</th><th>Testes</th><th>Mediana</th><th>P95</th></tr></thead><tbody>${metrics}</tbody></table>
 <p>O intervalo de oito segundos entre eleitores foi medido à parte. A próxima sessão abriu em ${number(r.intervaloRealMs / 1000)} s.</p></section>
 <details><summary>Como os tempos foram medidos</summary>
 <p>¹ HTML da urna e consulta ao servidor local com o dispositivo autorizado. O tempo de desenho no navegador fica fora desta medida. ² Filtro usado pela chamada em 800 registros já carregados, sem digitação ou renderização.</p>
 <p>³ Do pedido de pausa à detecção pelos dois clientes HTTP, em ${r.pausas} ciclos de pausa e retomada com consultas a cada ${number(r.consultaMs / 1000)} s. ⁴ Tempo da consulta e do eventual cancelamento depois da falha. A espera pela rede e pelo próximo ciclo do navegador fica fora dessa medida.</p>
 <p>Na escola maior, o administrador usou duas sessões simultâneas e autorizou duas urnas. A medição normal vai do envio até a leitura da resposta. As falhas e os atrasos adicionais de 60 a 240 ms foram separados. Após verificar o intervalo real, o ensaio antecipou apenas a liberação dos aparelhos na base temporária.</p>
 <p>${r.ambiente} · ${date} em Brasília.</p></details>
 <details open><summary>Conexão, sigilo e restauração</summary>
 <p>A base começou vazia. O ensaio interrompeu 20 envios antes da gravação e descartou 20 respostas após o registro. Os 20 reenvios de uma tentativa confirmada mantiveram uma única cédula. Um dispositivo de outra escola teve o voto recusado e a outra conta não teve acesso ao placar.</p>
 <p>A restauração preservou as ${r.restauracao.cedulas} cédulas já confirmadas e os placares. Uma referência incompleta manteve o serviço bloqueado. ${r.restauracao.retornoAnterior ? 'A compilação anterior leu os totais e reconheceu a sessão confirmada antes de voltarmos à versão candidata.' : 'A compilação anterior não estava disponível para testar o retorno.'}</p></details>
 <p class="pending"><strong>Validação em campo pendente.</strong> Repetir em Chromebook e celular físicos, na rede da escola, com câmera e dados fictícios. Ensaiar a recuperação no banco hospedado antes de liberar o uso real.</p>
 </main></body></html>`;
}
