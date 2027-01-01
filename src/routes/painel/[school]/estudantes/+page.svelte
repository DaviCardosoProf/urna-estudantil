<script lang="ts">
  import {
    ArrowRight,
    RefreshCw,
    LockKeyhole,
    ChevronLeft,
    ChevronRight,
    FileUp,
    Pencil,
    Plus,
    Search,
    Settings2,
    UserRoundPlus,
    UsersRound,
    UserRoundMinus,
    RotateCcw,
  } from '@lucide/svelte';
  import { untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { workspace, destination } from '../../../../lib/navigation';
  import { onMount } from 'svelte';
  import StudentFields from '../../../../lib/StudentFields.svelte';
  import Dialog from '../../../../lib/Dialog.svelte';
  import ImportSheet from '../../../../lib/ImportSheet.svelte';
  import { blank, fields, matches, type Student, type Entry } from '../../../../lib/students';
  import type { RosterCommand } from '../../../../lib/server/roster';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
  let roster = $state.raw(untrack(() => data.initial));
  const importing = $derived((page.shallow?.url ?? page.url).searchParams.has('importar'));
  const election = $derived(data.portal.selected);
  const preparing = $derived(election?.phase === 'draft');
  const back = $derived(
    data.back && data.portal.selected ? workspace(roster.school, data.portal.selected) : null,
  );
  onMount(() => {
    if (page.url.searchParams.has('preferencias')) {
      open('settings');
      const url = new URL(location.href);
      url.searchParams.delete('preferencias');
      void goto(url, { shallow: true, replace: true });
    }
  });
  let query = $state(''),
    group = $state(''),
    scope = $state<'active' | 'inactive' | 'missing'>(
      untrack(() =>
        page.url.searchParams.has('pendencias') && data.initial.required ? 'missing' : 'active',
      ),
    ),
    offset = $state(0),
    modal = $state(''),
    notice = $state(''),
    problem = $state(''),
    busy = $state(false);
  let entry = $state<Entry>(blank()),
    current = $state.raw<Student>(),
    required = $state(false);
  let active = $derived(roster.students.filter((s) => s.active));
  const pending = $derived(roster.required ? active.filter((s) => !s.registration) : []);
  const classCount = $derived(new Set(active.map((s) => s.classroom)).size);
  let list = $derived(
    scope === 'inactive'
      ? roster.students.filter((s) => !s.active)
      : scope === 'missing'
        ? pending
        : active,
  );
  let groups = $derived(
    [...new Set(list.map((s) => s.classroom))].sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true }),
    ),
  );
  const compare = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });
  let results = $derived(
    list
      .filter((s) => (!group || s.classroom === group) && (!query || matches(s, query)))
      .sort(
        (a, b) =>
          compare.compare(a.classroom, b.classroom) ||
          compare.compare(a.call_no, b.call_no) ||
          compare.compare(a.name, b.name),
      ),
  );
  const pageSize = 10;
  let start = $derived(
    Math.min(offset, Math.floor(Math.max(0, results.length - 1) / pageSize) * pageSize),
  );
  function reset() {
    offset = 0;
    group = '';
    query = '';
    scope = 'active';
  }
  function open(type: string, student?: Student) {
    current = student;
    entry = student ? fields(student) : { ...blank(), classroom: scope === 'active' ? group : '' };
    modal = type;
    required = roster.required;
    problem = '';
    notice = '';
  }
  function close() {
    problem = '';
    modal = '';
    current = undefined;
  }
  function setImport(value: boolean) {
    problem = '';
    notice = '';
    const url = new URL(location.href);
    if (value) url.searchParams.set('importar', '');
    else url.searchParams.delete('importar');
    void goto(url, { shallow: true, replace: true });
  }
  async function change(action: RosterCommand, report?: string) {
    if (busy) return;
    busy = true;
    problem = '';
    notice = '';
    try {
      const res = await fetch('/painel/' + roster.school + '/estudantes/cadastro', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ version: roster.version, action }),
      });
      if (res.status === 413) {
        problem = 'Arquivo muito grande. Divida-o em importações parciais.';
        return;
      }
      const result = await res.json();
      if (!res.ok) {
        problem = result.message ?? 'Verifique seu acesso e tente novamente.';
        return;
      }
      const reactivating = current?.active === false;
      roster = result;
      close();
      if (action.type === 'import') {
        if (preparing && back && data.importing && !page.shallow) {
          await goto(back, { replace: true }).catch(() => {
            setImport(false);
            notice = 'Importação concluída. Abra Eleitores para conferir a lista.';
          });
          return;
        }
        setImport(false);
        reset();
        notice = report || 'Importação concluída.';
      }
      if (action.type === 'save') {
        notice = reactivating ? 'Estudante reativado.' : 'Cadastro salvo.';
        if (
          scope === 'inactive' ||
          (scope === 'missing' && !pending.length) ||
          (group && group !== action.entry.classroom) ||
          (query && !matches(action.entry, query))
        )
          reset();
      }
      if (action.type === 'disable') {
        notice = 'Estudante inativado.';
        reset();
      }
      if (action.type === 'settings') {
        if (!roster.required && scope === 'missing') reset();
        notice = 'Preferência salva para esta escola.';
      }
    } catch {
      problem = 'Não foi possível confirmar. Atualize a lista antes de tentar novamente.';
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Estudantes · {roster.name}</title></svelte:head>

<main class="roster">
  {#if importing}
    <ImportSheet
      defaultClass={scope === 'active' ? group : ''}
      formats={roster.formats}
      local={data.local}
      students={roster.students}
      required={roster.required}
      school={roster.name}
      {busy}
      {problem}
      oncancel={() => setImport(false)}
      onconfirm={change}
      onedit={() => (problem = '')}
    />
  {:else}
    <div class="kicker">Cadastro da escola</div>
    <div class="line title">
      <div>
        <div class="titleLine">
          <h1>Estudantes</h1>
          <button
            class="icon"
            title="Preferências do cadastro"
            aria-label="Preferências do cadastro"
            onclick={() => open('settings')}
          >
            <Settings2 />
          </button>
        </div>
        {#if roster.students.length}
          <p class="totals">
            {active.length}
            {active.length === 1 ? 'ativo' : 'ativos'} em {classCount}
            {classCount === 1 ? 'turma' : 'turmas'}
            {#if pending.length}
              · <button
                class="link"
                onclick={() => {
                  reset();
                  scope = 'missing';
                }}
              >
                {pending.length} sem RA
              </button>{/if}
          </p>
        {/if}
      </div>
      {#if roster.students.length}
        <div class="tools">
          <button class="secondaryAction" onclick={() => open('edit')}>
            <Plus size={18} />Adicionar
          </button><button class="primary" onclick={() => setImport(true)}>
            <FileUp size={18} />Importar
          </button>
        </div>
      {/if}
    </div>
    {#if election}
      <div class="context">
        {#if preparing}<RefreshCw size={18} />
          <p>A lista de eleitores é atualizada automaticamente até a abertura do primeiro turno.</p>
        {:else}<LockKeyhole size={17} />
          <p>
            A lista de eleitores desta eleição já foi fixada. As alterações valem para os rascunhos e as
            próximas eleições.
          </p>{/if}
        <a class="link" href={destination(roster.school, election, 'eleitores')}>
          Ver eleitores <ArrowRight size={16} />
        </a>
      </div>
    {/if}
    {#if notice}<div role="status" class="alert good">{notice}</div>{/if}
    {#if !roster.students.length}
      <section class="card first">
        <div class="badge"><UsersRound size={48} /></div>
        <h2>Cadastre os estudantes</h2>
        <p class="sub">
          Use a planilha da SED ou o modelo da Urna. O cadastro fica disponível para as próximas
          eleições.
        </p>
        <button class="primary wide" onclick={() => setImport(true)}>
          <FileUp size={21} />Importar estudantes
        </button>
        <button class="link" onclick={() => open('edit')}>
          <UserRoundPlus size={19} />Adicionar individualmente
        </button>
      </section>
    {:else}
      <div class="filters">
        <div class="field">
          <Search size={20} /><input
            type="search"
            aria-label="Buscar estudantes"
            placeholder="Nome, turma, chamada ou matrícula"
            bind:value={query}
            oninput={() => (offset = 0)}
          />
        </div>
        <select aria-label="Turma" bind:value={group} onchange={() => (offset = 0)}>
          <option value="">Todas as turmas</option>{#each groups as g}<option value={g}>
              {g}
            </option>{/each}
        </select>
        <select
          aria-label="Situação"
          bind:value={scope}
          onchange={() => {
            offset = 0;
            group = '';
          }}
        >
          <option value="active">Ativos</option><option value="inactive">Inativos</option>
          {#if roster.required}<option value="missing">Sem RA</option>{/if}
        </select>
      </div>
      <div class="line pager">
        <p>
          {#if results.length > pageSize}{start + 1}–{Math.min(
              start + pageSize,
              results.length,
            )}{' de '}{/if}{results.length}
          {results.length === 1 ? 'estudante' : 'estudantes'}
        </p>
        {#if results.length > pageSize}<div>
            <button
              class="icon"
              disabled={!start}
              aria-label="Anterior"
              onclick={() => (offset = start - pageSize)}
            >
              <ChevronLeft />
            </button><button
              class="icon"
              disabled={start + pageSize >= results.length}
              aria-label="Próxima"
              onclick={() => (offset = start + pageSize)}
            >
              <ChevronRight />
            </button>
          </div>{/if}
      </div>
      <section class="card rows" aria-label="Cadastro de estudantes">
        <div class="record labels" aria-hidden="true">
          <span>Estudante</span><span>Turma</span><span>Chamada</span><span>RA ou matrícula</span>
        </div>
        {#each results.slice(start, start + pageSize) as s (s.id)}
          <button
            class="row record"
            aria-label={[
              s.active ? 'Editar' : 'Reativar',
              s.name,
              s.classroom,
              s.call_no && 'chamada ' + s.call_no,
              s.registration ? 'RA ' + s.registration : roster.required ? 'sem RA' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onclick={() => open('edit', s)}
          >
            <span class="identity">
              <span class="avatar" aria-hidden="true">{s.name[0].toUpperCase()}</span>
              <span>
                <strong>{s.name}</strong><small>
                  {s.classroom}{s.call_no ? ' · Nº ' + s.call_no : ''}{s.registration
                    ? ' · RA ' + s.registration
                    : ''}
                </small>
              </span>
            </span>
            <span class="className">{s.classroom}</span>
            <span class="call">{s.call_no || '—'}</span>
            <span class={{ registration: true, missing: roster.required && !s.registration }}>
              {s.registration || (roster.required ? 'Sem RA' : '—')}
            </span>
            {#if s.active}<Pencil size={18} />{:else}<RotateCcw size={19} />{/if}
          </button>
        {:else}<p class="row">Nenhum estudante encontrado.</p>{/each}
      </section>
    {/if}
  {/if}
</main>
{#if modal}
  <Dialog
    title={modal === 'settings'
      ? 'Preferências'
      : modal === 'disable'
        ? 'Inativar estudante?'
        : !current
          ? 'Novo estudante'
          : current.active
            ? 'Editar estudante'
            : 'Reativar estudante'}
    close={() => {
      if (!busy) close();
    }}
  >
    {#if problem}<p class="alert" role="alert">{problem}</p>{/if}
    {#if modal === 'settings'}
      <p class="sub">{roster.name}</p>
      <label class="check">
        <input type="checkbox" bind:checked={required} />Exigir RA ou matrícula
      </label>
      <small>
        A regra vale para inclusões, alterações e importações. Os cadastros existentes são preservados.
      </small>
      <button
        class="primary wide"
        disabled={busy}
        onclick={() => change({ type: 'settings', required })}
      >
        Salvar preferência
      </button>
    {:else if modal === 'disable' && current}
      <p>{current.name} sairá da lista de ativos. O histórico será preservado.</p>
      <button
        class="primary wide danger"
        disabled={busy}
        onclick={() => current && change({ type: 'disable', id: current.id })}
      >
        Inativar estudante
      </button>
    {:else}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void change({ type: 'save', id: current?.id, entry });
        }}
      >
        <StudentFields bind:entry required={roster.required} />
        <button class="primary wide" disabled={busy}>
          {current && !current.active ? 'Reativar estudante' : 'Salvar estudante'}
        </button>
      </form>
      {#if current?.active}<button
          class="link archive"
          disabled={busy}
          onclick={() => {
            problem = '';
            modal = 'disable';
          }}
        >
          <UserRoundMinus size={18} />Inativar
        </button>{/if}
    {/if}
  </Dialog>
{/if}

<style>
  .roster {
    width: 100%;
    container-type: inline-size;
    margin: clamp(18px, 3.4vh, 42px) auto 70px;
  }
  .kicker {
    overflow-wrap: anywhere;
  }
  h1 {
    font-size: clamp(1.72rem, 2.65vw, 2.3rem);
    letter-spacing: -0.052em;
  }
  .kicker {
    margin-bottom: 6px;
  }
  .totals,
  .totals .link {
    font-size: 0.935rem;
    margin-top: 4px;
    color: var(--muted);
  }
  .totals .link {
    color: var(--warning);
    margin: 0;
  }
  .context {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 13px 18px;
    margin: 20px 0;
    border: 1px solid #dcdff7;
    background: #f0f2ff;
    border-radius: 14px;
    color: var(--accent);
  }
  .context p {
    flex: 1;
    color: #404c6b;
    font-size: 0.905rem;
    line-height: 1.45;
  }
  .context .link {
    font-size: 0.9rem;
  }
  .title {
    flex-wrap: wrap;
    gap: 18px;
  }
  .titleLine,
  .tools {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .first {
    margin: 32px auto 0;
    text-align: center;
    max-width: 550px;
    padding: clamp(24px, 5vw, 54px);
  }
  .first .link,
  .archive {
    margin-top: 24px;
  }
  .first .primary {
    max-width: 340px;
  }
  .badge {
    margin: 0 auto 18px;
    width: 89px;
    height: 89px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    border: 2px solid var(--accent);
    background: var(--subtle);
    box-shadow: 0 0 0 7px #edeafa88;
    color: var(--accent);
  }
  .filters {
    display: grid;
    grid-template-columns: 1fr minmax(175px, 23%) minmax(120px, 17%);
    gap: 10px;
    margin-top: 21px;
  }
  .pager {
    color: var(--muted);
    font-size: 15px;
    margin: 9px 0;
  }
  .record.labels {
    display: grid;
    font-weight: 600;
    color: var(--muted);
    background: #f7f8fc;
    border-bottom: 1px solid var(--edge);
    font-size: 0.84rem;
  }
  .identity {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .identity .avatar {
    width: 35px;
    height: 35px;
    font-size: 0.88rem;
  }
  .identity small {
    display: none;
  }
  .identity strong {
    font-weight: 620;
  }
  .className,
  .call,
  .registration {
    color: var(--muted);
    font-weight: 460;
    font-size: 0.91rem;
    font-variant-numeric: tabular-nums;
  }
  .registration.missing {
    color: var(--warning);
    font-weight: 600;
  }
  .record {
    display: grid;
    grid-template-columns: minmax(0, 2.2fr) minmax(0, 0.8fr) minmax(75px, 0.6fr) minmax(0, 1fr) 19px;
    align-items: center;
    gap: 14px;
    font-size: 0.96rem;
    width: 100%;
    text-align: left;
    justify-content: flex-start;
    padding: 12px 22px;
    font-weight: 500;
  }
  .record:hover {
    background: var(--soft);
  }
  .record:focus-visible {
    outline-offset: -4px;
  }
  .record :global(svg) {
    color: var(--accent);
  }
  @container (max-width: 720px) {
    .record.labels,
    .call,
    .className,
    .registration:not(.missing) {
      display: none;
    }
    .record {
      display: flex;
      gap: 9px;
    }
    .identity {
      flex: 1;
      min-width: 0;
      gap: 10px;
    }
    .identity small {
      display: block;
      font-weight: 420;
      font-size: 0.825rem;
    }
    .context {
      flex-wrap: wrap;
      padding: 13px 14px;
      gap: 8px;
    }
    .context p {
      min-width: 80%;
    }
    .context .link {
      margin-left: 26px;
    }
    .title {
      gap: 12px;
    }
    .tools {
      gap: 8px;
    }
    .tools button {
      font-size: 0.925rem;
      padding-inline: 9px;
    }
    .filters {
      grid-template-columns: 1.25fr 1fr;
    }
    .field {
      grid-column: 1/-1;
    }
    .record {
      padding: 13px 15px;
    }
    .tools {
      width: 100%;
    }
    .tools button {
      flex: 1;
    }
    .first .link {
      font-size: 16px;
    }
  }
</style>
