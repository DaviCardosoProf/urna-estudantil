<script lang="ts">
  import { nextPreparationStep } from './preparation';
  import {
    ArrowRight,
    UsersRound,
    ClipboardCheck,
    Vote,
    FileText,
    Monitor,
    Flag,
    SlidersHorizontal,
  } from '@lucide/svelte';
  import { destination, workspace, phaseLabel, type Edition, type Section } from './navigation';
  import { participationLabel } from './polling';
  import { roundName } from './results';
  import type { indicators } from './server/overview';

  let {
    election,
    school,
    summary,
    enrolled,
    active,
  }: {
    election: Edition;
    school: string;
    summary: ReturnType<typeof indicators>;
    enrolled: number;
    active?: Edition;
  } = $props();
  const live = $derived(election.phase === 'open');
  const closed = $derived(election.phase === 'closed');
  const path = $derived(workspace(school, election));
  const totals = $derived(summary.totals);
  const ready = $derived(summary.ready);
  const href = (key: Section) => destination(school, election, key);
  const percent = $derived(totals?.eligible ? (100 * totals.present) / totals.eligible : 0);
  const label = $derived(
    live ? (election.paused ? 'Votação pausada' : 'Votação aberta') : phaseLabel(election),
  );
  const next = $derived.by(() => {
    if (!ready)
      return {
        name: live
          ? 'Acompanhar'
          : election.finished
            ? 'Ver resultado'
            : summary.waiting
              ? 'Próximo turno'
              : 'Conferir resultado',
        url: path,
      };
    const step = nextPreparationStep({ ...ready, enrolled });
    if (step === 'review') return { name: 'Revisar chapas', url: href('chapas') };
    if (step === 'add') return { name: 'Cadastrar chapa', url: href('chapas') + '&adicionar' };
    if (step === 'import')
      return { name: 'Importar estudantes', url: href('estudantes') + '&importar' };
    if (step === 'missing') return { name: 'Ver pendências', url: href('eleitores') + '&pendencias' };
    if (step === 'filter') return { name: 'Revisar eleitores', url: href('eleitores') };
    if (!summary.devices) return { name: 'Adicionar urna', url: href('urnas') + '&adicionar' };
    return { name: 'Conferir preparação', url: path };
  });
</script>

<section class="card feature">
  <div class="intro">
    <div class="status">
      <span class={{ quiet: !live || election.paused, done: election.finished }}>{label}</span>
      {ready
        ? 'Em preparação'
        : summary.number
          ? roundName(summary.mode, summary.number)
          : election.year}
    </div>
    <h2>{election.title}</h2>
    <div class="actions">
      <a class="primary" href={next.url}>{next.name}<ArrowRight size={18} /></a>
      {#if ready && next.url !== path}
        <a class="secondaryAction" href={path}>Resumo</a>
      {:else if !ready}
        <a class="secondaryAction" href={href('relatorios')}>Relatórios <FileText size={16} /></a>
      {/if}
    </div>
  </div>
  <img alt="" src="/urna-painel.svg" width="235" height="180" />
</section>
{#if ready}
  <section class="card steps">
    <a href={href('eleitores')}>
      <span class="tile teal"><UsersRound size={20} /></span>
      <span class="grow">
        {ready.eligible}
        {ready.eligible === 1 ? 'eleitor apto' : 'eleitores aptos'}
        <small>
          {ready.missing
            ? ready.missing + ' com identificação pendente.'
            : enrolled
              ? 'Lista sincronizada com a escola.'
              : 'Cadastre os estudantes da escola.'}
        </small>
      </span><ArrowRight size={18} />
    </a>
    <a href={href('chapas')}>
      <span class="tile"><Flag size={19} /></span>
      <span class="grow">
        {ready.approved
          ? ready.approved + (ready.approved === 1 ? ' chapa aprovada' : ' chapas aprovadas')
          : 'Cadastrar chapas'}
        <small>
          {ready.pending ? ready.pending + ' para revisar.' : 'Chapas de ' + election.year + '.'}
        </small>
      </span><ArrowRight size={18} />
    </a>
    <a href={href('regras')}>
      <span class="tile blue"><SlidersHorizontal size={19} /></span><span class="grow">
        Regras da eleição<small>Confira os critérios de votação e desempate.</small>
      </span><ArrowRight size={18} />
    </a>
    {#if active}
      <a href={workspace(school, active)}>
        <span class="tile"><Vote size={19} /></span>
        <span class="grow">
          {active.title}<small>{active.paused ? 'Votação pausada' : 'Votação aberta'}</small>
        </span>
        <span class="link">Voltar à votação <ArrowRight size={17} /></span>
      </a>
    {/if}
  </section>
{:else if totals}
  <div class="metrics">
    {#each [{ label: 'Eleitores aptos', value: totals.eligible, icon: UsersRound, color: '' }, { label: 'Presenças', value: totals.present, icon: ClipboardCheck, color: 'teal' }, { label: 'Cédulas', value: totals.received, icon: Vote, color: 'blue' }] as metric}
      <div class="card metric">
        <div>{metric.label}<strong>{metric.value}</strong></div>
        <span class={'tile ' + metric.color}><metric.icon size={20} /></span>
      </div>
    {/each}
  </div>
  <section class="card participation">
    <div class="line">
      <h3>Participação</h3>
      <b>{participationLabel(percent)}</b>
    </div>
    <progress aria-label="Participação" max="100" value={percent}></progress>
    <div class="line caption">
      <span>{totals.present} de {totals.eligible} presenças registradas</span>
      {#if summary.canMark}<a class="link" href={href('participacao')}>
          Ver chamada <ArrowRight size={17} />
        </a>{/if}
    </div>
  </section>
{:else if election.legacy}
  <a href={href('participacao')} class="link">Ver chamada <ArrowRight size={17} /></a>
{/if}
{#if (live || ready || (closed && !election.finished)) && !election.legacy}
  <div class="line devices">
    <span class={{ unavailable: !summary.online }}>
      <Monitor size={16} />
      {summary.deviceName ? summary.deviceName + ' · ' : ''}{summary.devices
        ? summary.online +
          ' de ' +
          summary.devices +
          (summary.devices === 1 ? ' urna online' : ' urnas online')
        : 'Nenhuma urna autorizada'}
    </span>
    <a class="link" href={href('urnas')}>Gerenciar urnas <ArrowRight size={17} /></a>
  </div>
{/if}

<style>
  .card {
    border-radius: 19px;
    box-shadow: 0 7px 23px #2737800a;
  }
  .feature {
    position: relative;
    display: flex;
    align-items: center;
    min-height: clamp(174px, 17.3vw, 235px);
    isolation: isolate;
    padding: clamp(22px, 2.5vw, 36px);
    overflow: hidden;
    background: linear-gradient(109deg, white 35%, #eeeefe 72%, #def5f2);
  }
  .intro {
    min-width: 0;
    width: 74%;
  }
  .status,
  .status span,
  .actions,
  .devices span {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .status {
    color: var(--muted);
    font-size: clamp(0.75rem, 1vw, 0.9rem);
    font-weight: 520;
    flex-wrap: wrap;
  }
  .status span {
    background: #dbf7ed;
    color: #006952;
    border-radius: 24px;
    padding: 5px 12px;
    gap: 7px;
    font-weight: 680;
  }
  .status span::before {
    content: '';
    width: 7px;
    height: 7px;
    border-radius: 100%;
    background: currentColor;
  }
  .status .quiet {
    color: #925606;
    background: #fff1d5;
  }
  .status .done {
    background: var(--subtle);
    color: var(--accent-dark);
  }
  h2 {
    font-size: clamp(1.85rem, 3vw, 2.85rem);
    letter-spacing: -0.047em;
    line-height: 1.1;
    margin: 14px 0 18px;
    text-wrap: balance;
  }
  .feature img {
    position: absolute;
    right: 1.8%;
    width: 29%;
    max-height: 98%;
    z-index: -1;
    height: auto;
  }
  .actions {
    flex-wrap: wrap;
  }
  .actions a {
    min-height: clamp(40px, 3.5vw, 47px);
    padding: 9px clamp(13px, 1.35vw, 19px);
    font-size: clamp(0.83rem, 1.18vw, 0.98rem);
    border-radius: 10px;
  }
  .metrics,
  .participation,
  .steps,
  .devices {
    margin-top: clamp(15px, 1.55vw, 23px);
  }
  .metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(12px, 1.35vw, 22px);
  }
  .metric {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: clamp(16px, 1.5vw, 25px);
    font-size: clamp(0.8rem, 1.12vw, 1rem);
    font-weight: 510;
    color: var(--muted);
    letter-spacing: -0.01em;
  }
  .metric strong {
    display: block;
    color: var(--ink);
    font-size: clamp(1.88rem, 2.7vw, 2.65rem);
    font-weight: 780;
    line-height: 1.05;
    letter-spacing: -0.05em;
    margin-top: 4px;
  }
  .tile {
    width: clamp(38px, 3.55vw, 50px);
    aspect-ratio: 1;
    flex-shrink: 0;
    display: grid;
    place-items: center;
    color: var(--accent);
    background: var(--subtle);
    border-radius: 30%;
  }
  .teal {
    color: var(--teal);
    background: var(--teal-soft);
  }
  .blue {
    color: #2368d9;
    background: #e9f1ff;
  }
  .participation,
  .steps {
    padding: clamp(18px, 2.1vw, 32px);
  }
  h3 {
    font-size: clamp(1.05rem, 1.48vw, 1.25rem);
    letter-spacing: -0.035em;
    margin: 0;
  }
  b {
    font-size: clamp(1.27rem, 1.9vw, 1.65rem);
    color: var(--accent);
    letter-spacing: -0.04em;
  }
  progress {
    appearance: none;
    display: block;
    width: 100%;
    height: 10px;
    border: none;
    border-radius: 10px;
    overflow: hidden;
    background: #ebeefa;
    margin: 13px 0;
  }
  progress::-webkit-progress-bar {
    background: #ebeefa;
  }
  progress::-webkit-progress-value {
    border-radius: 10px;
    background: linear-gradient(90deg, var(--accent), #746cf1);
  }
  progress::-moz-progress-bar {
    background: var(--accent);
    border-radius: 10px;
  }
  .caption,
  .devices {
    font-size: clamp(0.805rem, 1.1vw, 0.95rem);
    color: var(--muted);
    flex-wrap: wrap;
    gap: 6px;
  }
  .devices span {
    color: var(--teal);
    gap: 7px;
    font-weight: 550;
  }
  .devices .unavailable {
    color: var(--muted);
  }
  .link {
    min-height: 30px;
    gap: 6px;
  }
  .link:hover {
    text-decoration: underline;
  }
  .steps {
    padding-block: 4px;
  }
  .steps a {
    display: flex;
    gap: 12px;
    padding: 17px 0;
    text-align: left;
  }
  .steps a + a {
    border-top: 1px solid var(--edge);
  }
  .steps a:hover,
  .steps a > :global(svg) {
    color: var(--accent);
  }
  .steps small {
    font-weight: 420;
    margin-top: 3px;
  }
  @media (max-width: 800px) {
    .feature {
      min-height: 148px;
      padding: 17px;
    }
    h2 {
      font-size: clamp(1.28rem, 5.4vw, 1.8rem);
      margin: 12px 0 15px;
    }
    .intro {
      width: 100%;
    }
    h2,
    .status {
      max-width: 76%;
    }
    .feature img {
      width: 27%;
      right: 1%;
      top: 10%;
      max-height: 80%;
    }
    .status {
      font-size: 0.7rem;
      gap: 6px;
    }
    .status span {
      padding: 4px 8px;
    }
    .actions {
      gap: 8px;
    }
    .actions a {
      font-size: 0.8rem;
      padding: 9px 12px;
      min-height: 41px;
    }
    .actions a :global(svg) {
      display: none;
    }
    .card {
      border-radius: 17px;
    }
    .metrics {
      gap: 7px;
    }
    .metrics,
    .steps,
    .participation,
    .devices {
      margin-top: 11px;
    }
    .metric {
      align-items: flex-start;
      flex-direction: column-reverse;
      gap: 6px;
      padding: 12px 9px 14px;
      font-size: clamp(0.62rem, 2.7vw, 0.8rem);
    }
    .metric strong {
      font-size: 1.52rem;
    }
    .tile {
      width: 30px;
    }
    .tile :global(svg) {
      width: 16px;
    }
    .caption,
    .devices {
      font-size: clamp(0.72rem, 2.93vw, 0.84rem);
    }
    .caption .link,
    .devices .link {
      min-height: 36px;
    }
    .caption .link :global(svg),
    .devices .link :global(svg) {
      display: none;
    }
    .participation {
      padding: 16px;
    }
    progress {
      margin: 10px 0;
    }
    .steps a {
      font-size: 0.92rem;
    }
    .steps small,
    .steps .link {
      font-size: 0.8rem;
    }
  }
  @media (max-width: 365px) {
    .metric {
      padding-inline: 7px;
    }
    .feature {
      padding: 14px;
    }
    .status {
      font-size: 0.66rem;
    }
  }
  @media (max-width: 365px) and (max-height: 600px) {
    .feature {
      padding: 12px;
      min-height: 0;
    }
    h2 {
      margin-block: 9px;
    }
    .metric {
      padding-block: 9px;
    }
    .participation {
      padding: 12px;
    }
    progress {
      margin: 7px 0;
    }
    .devices {
      margin-top: 6px;
    }
  }
</style>
