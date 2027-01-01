<script lang="ts">
  import {
    ChevronLeft,
    ChevronRight,
    Check,
    Undo2,
    Search,
    SlidersHorizontal,
    FileUp,
    GraduationCap,
    ArrowRight,
  } from '@lucide/svelte';
  import { matches, type Entry } from './students';
  function voterLabel(v: Entry) {
    return [
      v.name,
      v.classroom,
      v.call_no && 'chamada ' + v.call_no,
      v.registration && 'RA ' + v.registration,
    ]
      .filter(Boolean)
      .join(', ');
  }
  import type { electorate } from './preparation';
  import type { Draft, DraftCommand } from './server/preparation';
  let {
    draft,
    busy,
    save,
    voters,
    rosterUrl,
    initialFilter = 'all',
  }: {
    draft: Draft;
    busy: boolean;
    save: (a: DraftCommand) => Promise<boolean>;
    voters: ReturnType<typeof electorate>;
    rosterUrl: string;
    initialFilter?: string;
  } = $props();
  import { untrack } from 'svelte';
  let filter = $state(untrack(() => initialFilter)),
    query = $state(''),
    page = $state(0),
    expanded = $state(false);
  let classes = $derived(
    [...new Set([...voters.map((v) => v.classroom), ...(draft.classrooms ?? [])])].sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true }),
    ),
  );
  let filtered = $derived(
    voters.filter(
      (v) =>
        (!query || matches(v, query)) &&
        (filter === 'all' ||
          (filter === 'yes'
            ? v.eligible
            : filter === 'exceptions'
              ? v.override !== undefined
              : filter === 'missing'
                ? v.included && v.missing
                : !v.included)),
    ),
  );
  let count = $derived(voters.filter((v) => v.eligible).length);
  let missing = $derived(voters.filter((v) => v.included && v.missing).length);
  let start = $derived(Math.min(page, Math.max(0, Math.floor((filtered.length - 1) / 10) * 10)));
  function changeClasses(list: string[] | null) {
    page = 0;
    filter = 'all';
    query = '';
    void save({ type: 'classes', classrooms: list });
  }
  function toggle(c: string) {
    const current = draft.classrooms ?? classes;
    changeClasses(current.includes(c) ? current.filter((n) => n !== c) : [...current, c]);
  }
</script>

{#if voters.length}
  <div class="line overview card">
    <div>
      <p class="total"><strong>{count}</strong> de {voters.length} aptos</p>
      <small>Sincronização automática até a abertura do primeiro turno.</small>
    </div>
    <button class="secondaryAction" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      <SlidersHorizontal size={17} />{draft.classrooms === null
        ? 'Todas as turmas'
        : draft.classrooms.length + ' de ' + classes.length + ' turmas'}
    </button>
  </div>
  {#if expanded}
    <div class="card classes">
      <button
        class="link"
        disabled={busy}
        onclick={() => changeClasses(draft.classrooms === null ? [] : null)}
      >
        {draft.classrooms === null ? 'Desmarcar todas' : 'Incluir todas as turmas'}
      </button>
      <div>
        {#each classes as c}
          <button
            aria-pressed={draft.classrooms === null || draft.classrooms.includes(c)}
            disabled={busy}
            onclick={() => toggle(c)}
          >
            {#if draft.classrooms === null || draft.classrooms.includes(c)}<Check size={16} />{/if}{c}
          </button>
        {/each}
      </div>
      <small>
        {draft.classrooms === null
          ? 'Novas turmas entram automaticamente.'
          : 'Só entram as turmas marcadas.'} As exceções individuais têm prioridade.
      </small>
    </div>
  {/if}
  {#if missing}
    <p class="alert">
      {missing === 1 ? 'Falta o RA de uma pessoa.' : 'Falta o RA de ' + missing + ' pessoas.'}
      <a class="link" href={rosterUrl + '&pendencias'}>
        Corrigir cadastro <ArrowRight size={15} />
      </a>
    </p>
  {/if}
  <div class="search">
    <div class="field">
      <Search size={18} /><input
        type="search"
        aria-label="Buscar eleitor"
        placeholder="Nome, turma ou chamada"
        bind:value={query}
        oninput={() => (page = 0)}
      />
    </div>
    <select aria-label="Filtrar eleitores" bind:value={filter} onchange={() => (page = 0)}>
      <option value="all">Todos os ativos</option><option value="yes">Aptos</option><option value="no">
        Fora da lista
      </option><option value="exceptions">Exceções</option><option value="missing">RA pendente</option>
    </select>
  </div>
  <section class="card rows">
    {#each filtered.slice(start, start + 10) as v (v.id)}
      <div class="row">
        <div class="grow">
          <strong>{v.name}</strong><small>
            {v.classroom}{v.call_no ? ' · Nº ' + v.call_no : ''}{v.registration
              ? ' · RA ' + v.registration
              : ''}
            {#if v.override !== undefined}
              · Exceção{:else if !v.inClass}
              · Turma fora da lista{/if}
            {#if v.missing}
              · RA pendente{/if}
          </small>
        </div>
        {#if v.override !== undefined}
          <button
            class="icon"
            title="Voltar à regra da turma"
            aria-label={'Restaurar regra da turma para ' + voterLabel(v)}
            disabled={busy}
            onclick={() => save({ type: 'exception', student: v.id, included: null })}
          >
            <Undo2 size={17} />
          </button>
        {/if}
        <button
          class={{ toggle: true, pending: v.missing && v.included }}
          aria-label={(v.included ? 'Excluir ' : 'Incluir ') + voterLabel(v) + ' nesta eleição'}
          disabled={busy || (!v.included && v.missing)}
          aria-pressed={v.included}
          onclick={() =>
            save({
              type: 'exception',
              student: v.id,
              included: v.included !== v.inClass ? null : !v.included,
            })}
        >
          {#if v.included}<Check size={16} />{v.missing ? 'Pendente' : 'Incluído'}{:else}Fora{/if}
        </button>
      </div>
    {:else}<p class="row">Nenhum estudante neste filtro.</p>{/each}
  </section>
  {#if filtered.length > 10}
    <div class="pagination">
      <button class="icon" aria-label="Anterior" disabled={!start} onclick={() => (page = start - 10)}>
        <ChevronLeft />
      </button>
      {start + 1}–{Math.min(start + 10, filtered.length)} de {filtered.length}
      <button
        class="icon"
        aria-label="Próxima"
        disabled={start + 10 >= filtered.length}
        onclick={() => (page = start + 10)}
      >
        <ChevronRight />
      </button>
    </div>
  {/if}
  <a class="link under" href={rosterUrl}>
    <GraduationCap size={18} />Cadastro da escola
  </a>
{:else}
  <section class="card first">
    <GraduationCap size={40} />
    <h2>Escolha quem vai votar</h2>
    <p>
      Importe a lista da escola. Depois, você pode selecionar turmas e definir exceções para esta
      eleição.
    </p>
    <a class="primary" href={rosterUrl + '&importar'}><FileUp size={18} />Importar estudantes</a>
    <a class="link" href={rosterUrl}>Cadastro da escola <ArrowRight size={16} /></a>
  </section>
{/if}

<style>
  .first {
    display: grid;
    justify-items: center;
    gap: 15px;
    text-align: center;
    padding: clamp(25px, 4vw, 55px);
  }
  .first p {
    max-width: 440px;
    color: var(--muted);
    margin: 0 auto 9px;
  }
  .first :global(svg) {
    color: var(--accent);
  }
  .first .primary :global(svg) {
    color: inherit;
  }
  .overview {
    padding: 16px 22px;
    background: var(--feature);
  }
  .overview small {
    font-size: 0.89rem;
  }
  .row {
    padding-block: 14px;
  }
  .row strong {
    font-size: 0.97rem;
    font-weight: 640;
  }
  .row small {
    font-size: 0.86rem;
  }
  .line {
    flex-wrap: wrap;
  }
  .total {
    color: var(--muted);
  }
  .total strong {
    font-size: 28px;
    color: var(--accent);
  }
  .classes {
    padding: 20px;
    margin-top: 16px;
  }
  .classes div {
    display: flex;
    flex-wrap: wrap;
    gap: 9px;
    margin: 16px 0;
    max-height: 26vh;
    overflow-y: auto;
    padding: 5px;
  }
  .classes div button,
  .toggle {
    background: var(--soft);
    border-radius: 12px;
    border: 1px solid var(--edge);
    padding: 9px 15px;
    color: var(--muted);
    font-size: 15px;
    overflow-wrap: anywhere;
  }
  .toggle {
    flex-shrink: 0;
    white-space: nowrap;
    width: 109px;
    min-height: 41px;
    padding: 7px;
    gap: 5px;
  }
  [aria-pressed='true'],
  .classes div button[aria-pressed='true'] {
    border-color: #cccafa;
    background: var(--subtle);
    color: var(--accent-dark);
  }
  .toggle[aria-pressed='true'] {
    background: var(--success-bg);
    color: var(--success);
    border-color: #c4ede0;
  }
  .toggle:hover,
  .classes div button:hover {
    border-color: var(--accent);
  }
  .toggle.pending[aria-pressed='true'] {
    background: #fff5e1;
    color: var(--warning);
    border-color: #f3dfab;
  }
  .search {
    display: grid;
    grid-template-columns: 1fr 185px;
    gap: 10px;
    margin: 19px 0;
  }
  .pagination {
    display: flex;
    gap: 20px;
    align-items: center;
    justify-content: center;
    margin-top: 16px;
  }
  @media (max-width: 550px) {
    .search {
      grid-template-columns: 1fr;
    }
    .row {
      padding: 12px;
      gap: 6px;
    }
    .overview {
      padding: 15px;
    }
    .line .secondaryAction {
      width: 100%;
    }
    .toggle {
      width: 99px;
      gap: 3px;
      font-size: 14px;
    }
    .line {
      gap: 10px;
    }
    .line .secondaryAction {
      font-size: 14px;
    }
    .total {
      font-size: 15px;
    }
    .total strong {
      font-size: 23px;
    }
  }
  @media (max-width: 360px) {
    .toggle {
      width: 78px;
      font-size: 13px;
    }
    .toggle :global(svg) {
      display: none;
    }
    .row .icon {
      width: 29px;
    }
  }
</style>
