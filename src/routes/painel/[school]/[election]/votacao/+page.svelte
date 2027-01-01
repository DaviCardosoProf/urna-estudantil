<script lang="ts">
  import { untrack, onMount } from 'svelte';
  import {
    ArrowLeft,
    Pause,
    Play,
    Square,
    Monitor,
    UsersRound,
    ChartColumn,
    ChevronRight,
    Radio,
    ShieldCheck,
    Vote,
    ClipboardCheck,
    EyeOff,
    CircleAlert,
    GraduationCap,
  } from '@lucide/svelte';
  import { page } from '$app/state';
  import { goto, invalidate } from '$app/navigation';
  import Dialog from '../../../../../lib/Dialog.svelte';
  import Devices from '../../../../../lib/Devices.svelte';
  import VoteBreakdown from '../../../../../lib/VoteBreakdown.svelte';
  import Results from '../../../../../lib/Results.svelte';
  import { roundName } from '../../../../../lib/results';
  import Attendance from '../../../../../lib/Attendance.svelte';
  import {
    deviceUrl,
    fetchStation,
    participationLabel,
    pending,
    type Control,
  } from '../../../../../lib/polling';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
  let info = $state.raw(untrack(() => data.initial));
  const names = {
    devices: 'Urnas',
    roll: 'Chamada',
    scores: 'Apuração',
    voters: 'Eleitores',
    slates: 'Chapas',
  };
  const links = {
    devices: 'urnas',
    roll: 'participacao',
    scores: 'apuracao',
    voters: 'eleitores',
    slates: 'chapas',
    main: '',
  };
  const section = $derived(
    (Object.keys(links) as (keyof typeof links)[]).find(
      (key) => links[key] === page.url.searchParams.get('secao'),
    ) ?? 'main',
  );
  let closing = $state(false),
    busy = $state(false),
    problem = $state(''),
    denied = $state(false),
    offline = $state(false);
  let stats = $derived(info.totals);
  let participation = $derived(stats?.eligible ? (stats.present * 100) / stats.eligible : 0);
  let diff = $derived(stats ? stats.received - stats.present : 0);
  let phase = $derived(info.phase);
  let live = $derived(phase === 'open' || phase === 'paused');
  let terminals = $derived(info.terminals?.filter((t) => t.enabled) ?? []);
  let online = $derived(terminals.filter((t) => t.online).length);
  let full = $derived(stats && stats.received === stats.eligible);
  let version = 0,
    loading = false;
  const href = (next: keyof typeof links) =>
    deviceUrl(info) + (links[next] ? '?secao=' + links[next] : '');
  const round = $derived(roundName(info.mode, info.number));
  const heading = $derived(
    section === 'main' ? info.title : section === 'scores' && live ? 'Parciais' : names[section],
  );
  function show(next: typeof section) {
    problem = '';
    void goto(href(next));
  }
  async function sync(action?: Control, immediate = false) {
    if (denied || busy || (!action && ((loading && !immediate) || document.hidden))) return;
    const token = ++version;
    if (action) {
      busy = true;
      problem = '';
    } else loading = true;
    try {
      const target = section;
      const next = await fetchStation(info, action, links[target]);
      if (token !== version || (!action && target !== section)) return;
      if (
        phase !== next.phase ||
        info.round !== next.round ||
        info.finished !== next.finished ||
        info.waiting !== next.waiting
      ) {
        closing = false;
        void invalidate('urna:painel');
        const pauseChange =
          live && (next.phase === 'open' || next.phase === 'paused') && info.round === next.round;
        if (!pauseChange) {
          if (section !== 'main') show('main');
          window.scrollTo(0, 0);
        }
      }
      info = next;
      offline = false;
    } catch (ex) {
      if (token !== version) return;
      const status = (ex as { status?: number }).status;
      if (status === 401 || status === 403) {
        denied = true;
        closing = false;
        return;
      }
      offline = !status || status >= 500;
      if (action) {
        closing = false;
        if (action.action === 'block' || action.action === 'pair') throw ex;
        problem =
          status && ex instanceof Error ? ex.message : 'Confira o estado da votação antes de repetir.';
      }
    } finally {
      if (action) busy = false;
      if (token === version) loading = false;
    }
  }
  // Solicita o detalhamento só na seção escolhida e descarta a resposta anterior.
  $effect(() => {
    const current = section;
    untrack(() => {
      problem = '';
      if (info.scores || info.options) info = { ...info, scores: undefined, options: undefined };
      if (current === 'scores' || current === 'slates') void sync(undefined, true);
    });
  });
  function refresh() {
    void sync(undefined, true);
  }
  onMount(() => {
    const interval = setInterval(() => {
      if (info.phase !== 'archived') void sync();
    }, 2500);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(interval);
      version++;
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  });
  function control(action: 'close' | 'pause' | 'resume') {
    if (info.round) void sync({ action, revision: info.revision, round: info.round });
  }
</script>

<svelte:head><title>{heading} · Urna Estudantil</title></svelte:head>
<main>
  {#if denied}
    <h1>Acesso indisponível</h1>
    <p class="sub">Entre com a conta que criou a escola.</p>
  {:else}
    <div class="meta">
      {#if section === 'main'}<div class="tiny">{round}</div>
      {:else if section === 'scores' && !live}<div class="tiny">{info.name}</div>
      {:else}<a class="link" href={href('main')}>
          <ArrowLeft size={17} />{live ? 'Turnos' : phase === 'draft' ? 'Preparação' : 'Resumo'}
        </a>{/if}
      <span class={{ signal: true, warning: offline || phase === 'paused' }} role="status">
        {#if offline}Reconectando…{:else if busy}Atualizando…{:else if live}
          {#if phase === 'paused'}<Pause size={14} />Pausada{:else}<Radio size={16} />Ao vivo{/if}
        {:else}{phase === 'archived'
            ? 'Arquivada'
            : info.finished
              ? 'Concluída'
              : phase === 'closed'
                ? 'Encerrada'
                : 'Preparação'}{/if}
      </span>
    </div>
    <h1>{heading}</h1>
    {#if section !== 'main'}<div class="subtitle">{info.title} · {round}</div>{/if}
    {#if problem}<p class="alert" role="alert">{problem}</p>{/if}
    {#if section === 'roll' || section === 'voters'}
      {#if info.attendanceOpen && info.round}
        {#key info.round}<Attendance station={info} {refresh} readonly={section === 'voters'} />{/key}
      {:else}
        <section class="card pre">
          <h2>Chamada encerrada</h2>
          <p class="sub">A lista deste turno está fechada para alterações.</p>
          {#if info.reports?.length}
            <a
              class="link under"
              href={'/painel?escola=' +
                info.school +
                '&eleicao=' +
                info.id +
                '&secao=relatorios&lista=1'}
            >
              Consultar lista
            </a>
          {:else}
            <a class="link under" href={href('main')}>Consultar resultado</a>
          {/if}
        </section>
      {/if}
    {:else if section === 'slates'}
      <section class="card rows">
        {#if info.slates?.length}
          {#each info.slates as slate}<div class="row">
              <strong>{slate.number} · {slate.name}</strong>
            </div>{/each}
        {:else if info.options}
          {#each info.options as label}<div class="row"><strong>{label}</strong></div>
          {:else}<p class="row">A votação deste turno é por aprovação de chapa única.</p>{/each}
        {:else}<p class="row">Consultando chapas…</p>{/if}
      </section>
      <p class="sub">As chapas ficam fixas após a abertura da votação.</p>
    {:else if section === 'devices'}
      {#if info.terminals}
        {#if live}<div class="deviceSummary">
            <Monitor size={19} />
            {online} de {terminals.length}
            {terminals.length === 1 ? 'urna conectada' : 'urnas conectadas'}
            {#if phase === 'paused'}
              · Votação pausada{/if}
          </div>{/if}
        <Devices station={info} {busy} command={sync} />
      {:else}
        <section class="card pre">
          <h2>Vínculos encerrados</h2>
          <p class="sub">As urnas desta eleição não recebem mais votos.</p>
        </section>
      {/if}
    {:else if section === 'scores' && live}
      <section class="card pre">
        <div class="line boardHeader">
          <h2>Placar parcial</h2>
          <a class="secondaryAction" data-sveltekit-replacestate href={href('main')}>
            <EyeOff size={17} />Ocultar placar
          </a>
        </div>
        {#if info.scores && stats}
          <VoteBreakdown rows={info.scores} total={stats.received} />
        {:else}<p class="sub" role="status">
            {offline ? 'Aguardando conexão…' : 'Consultando parciais…'}
          </p>{/if}
      </section>
      <p class="note">
        <ShieldCheck size={18} />Acesso do administrador. Mantenha o placar fora da vista dos eleitores.
      </p>
    {:else if phase === 'closed' || phase === 'archived'}
      {#key [info.round, info.finished, phase, info.waiting, info.tally?.plan.kind].join(':')}
        <Results
          {info}
          busy={busy || offline}
          send={sync}
          roll={() => show('roll')}
          devices={() => show('devices')}
        />
      {/key}
    {:else if phase === 'draft' && info.ready}
      <section class="card pre">
        <div class="kicker">Primeiro turno</div>
        <h2>
          {info.ready.approved}
          {info.ready.approved === 1 ? 'chapa aprovada' : 'chapas aprovadas'} ·
          {info.ready.eligible}
          {info.ready.eligible === 1 ? 'apto' : 'aptos'}
        </h2>
        <p class="sub">{pending(info.ready) || 'Ao abrir, a lista e as regras ficarão fixas.'}</p>
        {#if !pending(info.ready)}
          <button
            class="primary under"
            disabled={busy}
            onclick={() =>
              info.ready &&
              sync({ action: 'open', revision: info.revision, version: info.ready.version })}
          >
            <Play size={18} />Abrir votação
          </button>
        {/if}
        <a class="link under" href={'/painel/' + info.school + '/' + info.id}> Voltar à preparação </a>
      </section>
    {:else if stats}
      <section class="card live">
        <div class="summary">
          <div class="intro">
            <div class="kicker">{info.name}</div>
            <h2>
              {phase === 'paused'
                ? 'Votação pausada'
                : full
                  ? 'Todas as cédulas recebidas'
                  : 'Votação aberta'}
            </h2>
            <div class="controls">
              {#if !full}<button
                  class={phase === 'paused' ? 'primary' : 'secondaryAction'}
                  disabled={busy || offline}
                  onclick={() => control(phase === 'paused' ? 'resume' : 'pause')}
                >
                  {#if phase === 'paused'}<Play size={17} />Retomar{:else}<Pause size={17} />Pausar{/if}
                </button>{/if}
              <button
                class={full ? 'primary' : 'end'}
                onclick={() => (closing = true)}
                disabled={busy || offline}
              >
                <Square size={15} />Encerrar
              </button>
            </div>
          </div>
          <div class="meter" style:--pct={participation + '%'}>
            <div><strong>{participationLabel(participation)}</strong><span>Participação</span></div>
          </div>
        </div>
        <div class="numbers">
          {#each [{ icon: Vote, name: 'Cédulas', count: stats.received }, { icon: ClipboardCheck, name: 'Presenças', count: stats.present }, { icon: GraduationCap, name: 'Aptos', count: stats.eligible }] as item}
            <div><item.icon size={20} /><span>{item.name}</span><strong>{item.count}</strong></div>
          {/each}
        </div>
      </section>
      {#if diff && info.attendanceOpen}
        <a class="difference" href={href('roll')}>
          <CircleAlert size={19} /><span>
            {Math.abs(diff)}
            {diff > 0 ? (diff === 1 ? 'cédula' : 'cédulas') : diff === -1 ? 'presença' : 'presenças'} a mais.
            Conferir chamada
          </span><ChevronRight size={17} />
        </a>
      {/if}
      <div class="actions">
        {#if info.attendanceOpen}
          <a class="card tile" href={href('roll')}>
            <span class="badge teal"><UsersRound /></span>
            <span class="grow">
              Chamada<small>
                {stats.present === stats.eligible
                  ? 'Lista completa'
                  : stats.eligible -
                    stats.present +
                    (stats.eligible - stats.present === 1 ? ' pendente' : ' pendentes')}
              </small>
            </span>
            <ChevronRight size={18} />
          </a>
        {/if}
        <a class="card tile" href={href('devices')}>
          <span class="badge"><Monitor /></span><span class="grow">
            Urnas<small>{online} de {terminals.length} online</small>
          </span><ChevronRight size={18} />
        </a>
        <a class="card tile" href={href('scores')}>
          <span class="badge violet"><ChartColumn /></span><span class="grow">
            Parciais<small>Ver placar</small>
          </span><ChevronRight size={18} />
        </a>
      </div>
    {:else}
      <section class="card pre">
        <h2>Sem turno disponível</h2>
        <p class="sub">Consulte a eleição na visão geral da escola.</p>
      </section>
    {/if}
  {/if}
</main>
{#if closing && live}
  <Dialog title="Encerrar votação?" close={() => (closing = false)}>
    <p class="sub">
      As urnas deixarão de receber votos e as sessões em andamento serão canceladas. O turno não poderá
      ser reaberto.
    </p>
    {#if diff}<p class="alert">
        Há uma diferença de {Math.abs(diff)} entre cédulas e presenças. Você poderá corrigir a chamada após
        o encerramento.
      </p>{/if}
    <button class="primary danger wide" disabled={busy || offline} onclick={() => control('close')}>
      Encerrar votação
    </button>
    <button class="link under" disabled={busy} onclick={() => (closing = false)}>Voltar</button>
  </Dialog>
{/if}

<style>
  main {
    width: min(960px, 100%);
    margin: clamp(18px, 3.4vh, 42px) auto 66px;
    overflow-wrap: anywhere;
    container-type: inline-size;
  }
  .meta,
  .signal,
  .controls,
  .tile,
  .actions,
  .numbers,
  .difference,
  .note,
  .deviceSummary {
    display: flex;
    align-items: center;
  }
  .meta {
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 9px;
    min-height: 30px;
  }
  .signal {
    font-size: 13px;
    gap: 6px;
    color: var(--success);
    font-weight: 680;
    border-radius: 28px;
    background: var(--success-bg);
    padding: 6px 12px;
    white-space: nowrap;
  }
  .warning,
  .difference {
    background: #fff4dd;
    color: var(--warning);
  }
  h1 {
    font-size: clamp(27px, 3vw, 38px);
    margin-bottom: 22px;
  }
  .subtitle {
    margin: -14px 0 20px;
    font-size: 15px;
    color: var(--muted);
  }
  .pre {
    padding: clamp(18px, 3.5vw, 34px);
  }
  .boardHeader {
    flex-wrap: wrap;
    gap: 10px;
  }
  .boardHeader .secondaryAction {
    font-size: 14px;
    padding: 9px 13px;
    min-height: 38px;
  }
  .note,
  .deviceSummary {
    gap: 8px;
    line-height: 1.45;
    font-size: 14px;
    color: var(--muted);
    margin-top: 16px;
  }
  .deviceSummary {
    color: var(--accent-dark);
    font-weight: 640;
    margin: 0 0 18px;
  }
  .live {
    overflow: hidden;
  }
  .summary {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 20px;
    align-items: center;
    background: var(--feature);
    padding: clamp(24px, 4cqw, 38px) 5cqw;
  }
  .kicker {
    margin-bottom: 8px;
  }
  .live h2 {
    font-size: clamp(27px, 4cqw, 36px);
    letter-spacing: -0.05em;
  }
  .numbers {
    padding: 21px 0;
    border-top: 1px solid var(--edge);
  }
  .numbers div {
    flex: 1;
    display: grid;
    align-items: center;
    grid-template-columns: auto 1fr;
    gap: 5px 9px;
    padding: 0 5cqw;
    color: var(--muted);
    font-weight: 560;
    font-size: 15px;
  }
  .numbers div + div {
    border-left: 1px solid var(--edge);
  }
  .numbers :global(svg) {
    color: var(--accent);
  }
  .numbers strong {
    font-size: 32px;
    color: var(--ink);
    line-height: 1.1;
    letter-spacing: -0.055em;
    grid-column: 1/-1;
  }
  .controls {
    gap: 16px;
    margin-top: 24px;
    flex-wrap: wrap;
  }
  .end {
    color: var(--muted);
    padding: 10px;
  }
  .end:hover {
    color: var(--danger);
  }
  .meter {
    width: clamp(141px, 19cqw, 172px);
    aspect-ratio: 1;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: conic-gradient(var(--accent) var(--pct), #e0e3f5 var(--pct));
    box-shadow:
      0 0 0 7px #ffffffa8,
      var(--shade);
  }
  .meter div {
    width: 88%;
    height: 88%;
    border-radius: 50%;
    background: white;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 3px;
  }
  .meter strong {
    font: 750 clamp(27px, 4cqw, 37px)/1.1 var(--headline);
    color: var(--accent);
    letter-spacing: -0.06em;
  }
  .meter span {
    font-size: 13px;
    color: var(--muted);
  }
  .difference {
    margin-top: 14px;
    width: 100%;
    justify-content: flex-start;
    border-radius: 15px;
    padding: 13px 18px;
    font-size: 15px;
    gap: 10px;
    border: 1px solid #f1dab2;
  }
  .actions {
    gap: 14px;
    margin-top: 19px;
  }
  .tile {
    flex: 1;
    gap: 12px;
    padding: 20px 16px;
    justify-content: flex-start;
    font-weight: 740;
    font-size: 19px;
    letter-spacing: -0.03em;
    text-align: left;
  }
  .tile:hover {
    border-color: var(--accent);
    transform: translateY(-2px);
  }
  .tile small {
    font-size: 14px;
    font-weight: 500;
    letter-spacing: 0;
    margin-top: 2px;
  }
  .badge {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    color: var(--accent);
    background: var(--subtle);
    border-radius: 15px;
  }
  .teal {
    background: var(--teal-soft);
    color: var(--teal);
  }
  .violet {
    background: #f3edff;
    color: #6940a4;
  }
  @container (max-width:730px) {
    .actions {
      flex-direction: column;
      gap: 10px;
    }
    .tile {
      width: 100%;
      padding: 13px 16px;
      font-size: 17px;
    }
    .badge {
      height: 40px;
      width: 40px;
    }
    .numbers div {
      padding: 0 4cqw;
    }
  }
  @container (max-width:510px) {
    .summary {
      gap: 10px;
      grid-template-columns: minmax(0, 1fr) 98px;
      padding: 21px 5cqw;
    }
    .intro {
      display: contents;
    }
    .controls {
      grid-column: 1/-1;
      margin: 12px 0 0;
      justify-content: space-between;
      gap: 8px;
    }
    .kicker {
      grid-column: 1;
      margin: 0;
      font-size: 11px;
      align-self: end;
    }
    .live h2 {
      grid-column: 1;
      font-size: 24px;
      align-self: start;
    }
    .meter {
      width: 98px;
      grid-column: 2;
      grid-row: 1/3;
      box-shadow:
        0 0 0 5px #ffffffa8,
        var(--shade);
    }
    .meter strong {
      font-size: 21px;
    }
    .meter span {
      font-size: 10px;
    }
    .numbers {
      padding: 16px 0;
    }
    .numbers div {
      display: grid;
      grid-template-columns: 1fr;
      font-size: 13px;
      padding: 0 3cqw;
      text-align: center;
    }
    .numbers strong {
      font-size: 24px;
    }
    .numbers :global(svg) {
      display: none;
    }
    .controls button {
      font-size: 15px;
    }
  }
  @container (max-width:333px) {
    .summary {
      grid-template-columns: minmax(0, 1fr) 86px;
    }
    .meter {
      width: 86px;
    }
    .meter strong {
      font-size: 18px;
    }
    .meter span {
      font-size: 9px;
    }
    .controls button {
      font-size: 14px;
      padding: 9px;
      gap: 6px;
    }
    .live h2 {
      font-size: 21px;
    }
    .tiny {
      font-size: 10px;
    }
    .numbers div {
      padding: 0 1cqw;
      font-size: 12px;
    }
  }
</style>
