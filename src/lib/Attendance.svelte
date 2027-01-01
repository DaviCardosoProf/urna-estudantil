<script lang="ts">
  import {
    Check,
    Search,
    ChevronLeft,
    ChevronRight,
    RotateCcw,
    ArrowRight,
    ChevronDown,
    UsersRound,
  } from '@lucide/svelte';
  import { onMount, tick } from 'svelte';
  import { byClass, type Presence, type ReportRound } from './reports';
  import { indexRoll, studentDetails } from './students';
  import Turnout from './Turnout.svelte';
  import { participationLabel, deviceUrl, type RollRow, type Station } from './polling';
  let {
    station,
    refresh,
    readonly: readOnly = false,
    snapshot,
  }: {
    station?: Station;
    refresh?: () => void;
    readonly?: boolean;
    snapshot?: { round: ReportRound; rows: Presence[] };
  } = $props();
  const readonly = $derived(!!snapshot || readOnly);
  const stats = $derived(snapshot?.round ?? station?.totals);
  let liveRows = $state.raw<RollRow[]>([]),
    query = $state(''),
    room = $state(''),
    filter = $state('all'),
    page = $state(0);
  const rows = $derived<(Presence | RollRow)[]>(snapshot?.rows ?? liveRows);
  const conflictText = 'Essa presença mudou em outra tela. Confira a lista atualizada.';
  let problem = $state(''),
    pending = $state(''),
    received = $state(false),
    uncertain = $state(false);
  let generation = 0,
    digest = '',
    checking = false;
  const loaded = $derived(!!snapshot || received);
  const classes = $derived(byClass(rows));
  let expanded = $state(false);
  function chooseClass(name: string) {
    room = name;
    filter = 'all';
    query = '';
    page = 0;
    expanded = false;
    void tick().then(() => field?.focus());
  }
  let field: HTMLInputElement;
  let search = $derived(indexRoll(rows));
  let list = $derived(search(query, room, filter));
  let start = $derived(Math.min(page, Math.max(0, Math.floor((list.length - 1) / 10) * 10)));
  let total = $derived(rows.filter((r) => r.present).length);
  const classRate = (group: { present: number; eligible: number }) =>
    (100 * group.present) / group.eligible;
  const difference = $derived((stats?.received ?? 0) - total);
  const checkingResult = $derived(station?.phase === 'closed' && !readonly);
  async function sync() {
    if (!station || snapshot || document.hidden || checking || pending) return;
    checking = true;
    const token = ++generation;
    try {
      const res = await fetch(deviceUrl(station) + '/dados?chamada=' + station.round, {
        headers: { 'x-list-version': digest },
        signal: AbortSignal.timeout(9000),
        cache: 'no-store',
      });
      const result = await res.json();
      if (token !== generation) return;
      if (!res.ok) {
        if (res.status === 403 || res.status === 401) {
          liveRows = [];
          digest = '';
          refresh?.();
        }
        throw Error();
      }
      if (result.rows) {
        const order = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
        liveRows = result.rows.sort(
          (a: RollRow, b: RollRow) =>
            order.compare(a.classroom, b.classroom) || order.compare(a.name, b.name),
        );
      }
      digest = result.digest;
      received = true;
      if (uncertain && problem !== conflictText) problem = '';
      uncertain = false;
    } catch {
      if (token === generation) {
        uncertain = true;
        problem = 'Sem conexão com a chamada. A lista será atualizada automaticamente.';
      }
    } finally {
      checking = false;
    }
  }
  async function mark(s: RollRow, button: HTMLButtonElement) {
    if (readonly || pending || uncertain || !station?.round) return;
    pending = s.id;
    problem = '';
    generation++;
    try {
      const res = await fetch('/painel/' + station.school + '/' + station.id + '/presencas', {
        method: 'POST',
        body: new URLSearchParams({
          id: s.id,
          round: station.round,
          present: String(!s.present),
          revision: String(s.revision),
        }),
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) {
        uncertain = true;
        problem = res.status === 409 ? conflictText : 'Confira seu acesso à chamada.';
        return;
      }
      const current = await res.json();
      const hadFocus = document.activeElement === button;
      liveRows = liveRows.map((r) => (r.id === s.id ? { ...r, ...current } : r));
      if (hadFocus && filter !== 'all') {
        await tick();
        if (!button.isConnected && document.activeElement === document.body) field?.focus();
      }
      digest = '';
    } catch {
      uncertain = true;
      problem = 'A confirmação não chegou. Confira a lista antes de repetir.';
    } finally {
      pending = '';
      refresh?.();
      void sync();
    }
  }
  onMount(() => {
    if (snapshot) return;
    void sync();
    const poll = setInterval(sync, 3500);
    const offline = () => {
      uncertain = true;
      problem = 'Sem conexão com a chamada. Aguardando a rede…';
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('online', sync);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', sync);
    return () => {
      clearInterval(poll);
      generation++;
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', sync);
    };
  });
</script>

{#if stats}
  <section class="card count" aria-label="Participação do turno">
    <Turnout stats={{ ...stats, present: loaded ? total : stats.present }} />
    {#if loaded && classes.length}
      <details bind:open={expanded}>
        <summary><UsersRound size={16} />Por turma<ChevronDown size={16} /></summary>
        <div class="classes">
          {#each classes as item}
            <button aria-label={'Filtrar turma ' + item.name} onclick={() => chooseClass(item.name)}>
              <strong>{item.name}</strong>
              <span>{item.present} de {item.eligible}</span>
              <span class="rail"><i style:width={classRate(item) + '%'}></i></span>
              <b>{participationLabel(classRate(item))}</b>
            </button>
          {/each}
        </div>
      </details>
    {/if}
  </section>
{/if}
{#if station && checkingResult && loaded}
  <div class={{ review: true, warn: difference !== 0 }} role="status">
    {#if pending || uncertain || station.totals?.present !== total}
      Atualizando a conferência…
    {:else}
      <strong>
        {difference
          ? Math.abs(difference) +
            (difference > 0
              ? difference === 1
                ? ' cédula'
                : ' cédulas'
              : difference === -1
                ? ' presença'
                : ' presenças') +
            ' a mais'
          : 'Presenças e cédulas conferidas'}
      </strong>
      <a class="link" href={deviceUrl(station) + '?secao=apuracao'}>
        {difference ? 'Voltar à conferência' : 'Ir à apuração'}<ArrowRight size={17} />
      </a>
    {/if}
  </div>
{:else}
  <p class="sub">
    {snapshot
      ? snapshot.round.confirmed
        ? 'Lista consolidada · Somente leitura'
        : 'Lista provisória · Somente leitura'
      : readonly
        ? 'A lista de eleitores foi fixada na abertura do primeiro turno.'
        : 'Marque a presença depois de ver a confirmação na urna.'}
  </p>
{/if}
<div class="filters">
  <div class="field">
    <Search size={19} /><input
      type="search"
      placeholder="Nome, RA ou chamada"
      aria-label="Buscar na chamada"
      bind:this={field}
      bind:value={query}
      oninput={() => (page = 0)}
    />
  </div>
  <select aria-label="Turma" bind:value={room} onchange={() => (page = 0)}>
    <option value="">Todas as turmas</option>{#each classes as g}<option value={g.name}>
        {g.name} · {g.present}/{g.eligible}
      </option>{/each}
  </select>
  <select aria-label="Presença" bind:value={filter} onchange={() => (page = 0)}>
    <option value="all">Todos</option><option value="no">
      {snapshot?.round.confirmed ? 'Ausentes' : 'Pendentes'}
    </option><option value="yes"> Presentes </option>
  </select>
</div>
{#if loaded && (query || room || filter !== 'all')}
  <div class="matches">
    <span aria-live="polite">
      {list.length}
      {list.length === 1 ? 'estudante' : 'estudantes'}
    </span><button class="link" onclick={() => chooseClass('')}>Limpar filtros</button>
  </div>
{/if}
{#if problem}<p class="alert" role="alert">{problem}</p>{/if}
<section class="card rows" aria-label="Lista de presença" aria-busy={!loaded}>
  {#each list.slice(start, start + 10) as s, i ('id' in s ? s.id : i)}
    <div class="row">
      <div class="grow">
        <strong>{s.name}</strong><small>
          {studentDetails(s)}
        </small>
      </div>
      {#if readonly || !('id' in s)}<small>
          {s.present ? 'Presente' : snapshot?.round.confirmed ? 'Ausente' : 'Presença pendente'}
        </small>{:else}
        <button
          class={{ mark: true, done: s.present }}
          aria-disabled={!!pending || uncertain}
          onclick={(event) => mark(s, event.currentTarget)}
          aria-label={(s.present ? 'Desfazer presença de ' : 'Marcar presença de ') +
            [s.name, s.classroom, s.call_no, s.registration].join(' ')}
          title={s.present ? 'Desfazer presença' : 'Marcar presença'}
        >
          {#if pending === s.id}Aguarde…{:else if s.present}
            <Check size={18} />Presente <RotateCcw size={14} />
          {:else}
            <span>Marcar<span class="detail">{' presença'}</span></span>
          {/if}
        </button>{/if}
    </div>
  {:else}<div class="row">
      {loaded ? 'Nenhum estudante neste filtro.' : 'Carregando chamada…'}
    </div>{/each}
</section>
{#if list.length > 10}<div class="pager">
    <button class="icon" disabled={!start} aria-label="Anterior" onclick={() => (page = start - 10)}>
      <ChevronLeft />
    </button>
    {start + 1}–{Math.min(start + 10, list.length)} de {list.length}
    <button
      class="icon"
      disabled={start + 10 >= list.length}
      aria-label="Próxima"
      onclick={() => (page = start + 10)}
    >
      <ChevronRight />
    </button>
  </div>{/if}

<style>
  .count {
    padding: 20px clamp(16px, 3vw, 30px) 16px;
    container-type: inline-size;
  }
  .matches,
  .review,
  summary,
  .classes button {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    font-size: 14px;
  }
  .review {
    margin-top: 14px;
    padding: 13px 17px;
    border-radius: 14px;
    color: var(--success);
    background: var(--success-bg);
  }
  .review.warn {
    background: #fff4dd;
    color: var(--warning);
  }
  .matches {
    color: var(--muted);
    margin: -4px 0 14px;
  }
  details {
    margin-top: 16px;
    border-top: 1px solid var(--edge);
  }
  summary {
    padding-top: 13px;
    justify-content: flex-start;
    color: var(--accent-dark);
    font-weight: 650;
    cursor: pointer;
    width: fit-content;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  details[open] summary :global(svg:last-child) {
    transform: rotate(180deg);
  }
  .classes {
    max-height: min(34vh, 300px);
    overflow: auto;
    margin-top: 10px;
  }
  .classes button {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr auto 2fr 62px;
    text-align: left;
    padding: 10px;
    color: var(--muted);
    border-radius: 10px;
    font-weight: 500;
  }
  .classes strong {
    color: var(--ink);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .classes b {
    color: var(--teal);
    text-align: right;
  }
  .classes button:hover,
  .classes button:focus-visible {
    background: var(--soft);
    outline-offset: -3px;
  }
  .rail {
    background: var(--soft);
    border-radius: 8px;
    overflow: hidden;
  }
  i {
    display: block;
    height: 7px;
    background: var(--teal);
    border-radius: 8px;
  }
  @container (max-width:420px) {
    .classes button {
      grid-template-columns: 1fr auto auto;
      padding: 10px 3px;
    }
    .rail {
      display: none;
    }
  }
  .filters {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(130px, 26%) minmax(126px, 18%);
    gap: 9px;
    margin: 18px 0;
  }
  .row {
    gap: 9px;
  }
  .row .grow {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .filters > * {
    min-width: 0;
  }
  .mark {
    flex-shrink: 0;
    white-space: nowrap;
    min-width: 154px;
    font-size: 15px;
    min-height: 43px;
    padding: 8px 14px;
    border-radius: 12px;
    background: var(--subtle);
    border: 1px solid #d1cdfa;
    gap: 5px;
  }
  .mark:hover {
    border-color: var(--accent);
  }
  .mark[aria-disabled='true'] {
    cursor: wait;
    opacity: 0.72;
  }
  .mark:focus-visible {
    outline-offset: 2px;
  }
  .mark.done {
    color: var(--success);
    background: var(--success-bg);
    border-color: #98d6bf;
  }
  .pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 18px;
    margin-top: 14px;
  }
  @container (max-width: 665px) {
    .filters {
      grid-template-columns: 1.2fr 1fr;
    }
    .field {
      grid-column: 1/-1;
    }
    .filters select {
      font-size: 15px;
      padding: 0 9px;
    }
    .mark {
      font-size: 14px;
      padding: 6px;
      min-width: 116px;
      gap: 3px;
    }
    .detail {
      display: none;
    }
  }
  @container (max-width: 420px) {
    .row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      row-gap: 3px;
      padding-block: 12px;
    }
    .row .grow {
      display: contents;
    }
    .grow small {
      grid-column: 1 / -1;
      margin-top: 0;
    }
    .row > button,
    .row > small {
      grid-area: 1 / 2;
      margin-top: 0;
    }
  }
</style>
