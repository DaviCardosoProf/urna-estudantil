<script lang="ts">
  import {
    ArrowLeft,
    ArrowRight,
    ChevronLeft,
    ChevronRight,
    Download,
    FileSpreadsheet,
    LoaderCircle,
    Upload,
    Check,
  } from '@lucide/svelte';
  import { clean, fold } from './students';
  import {
    fieldsOf,
    keys,
    titles,
    mappingIssue,
    partialOnly,
    type SheetInfo,
    type Format,
    type Columns,
    type Field,
  } from './columns';
  import { onDestroy } from 'svelte';
  import {
    preview,
    fields,
    blank,
    labels,
    type SheetRow,
    type Mode,
    type Student,
    type Change,
    type Kind,
    type Entry,
  } from './students';
  import type { RosterCommand } from './server/roster';
  import Dialog from './Dialog.svelte';
  import StudentFields from './StudentFields.svelte';
  let {
    students,
    formats,
    defaultClass = '',
    required,
    school,
    busy,
    problem,
    oncancel,
    onconfirm,
    onedit,
    local,
  }: {
    local: boolean;
    students: Student[];
    formats: Format[];
    defaultClass?: string;
    required: boolean;
    school: string;
    busy: boolean;
    problem: string;
    oncancel: () => void;
    onconfirm: (action: RosterCommand, report: string) => void;
    onedit: () => void;
  } = $props();
  let worker: Worker | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let info = $state.raw<SheetInfo>();
  let columns = $state<Columns>(fieldsOf(() => -1));
  let format = $state.raw<Format>();
  let classroom = $state(''),
    skipped = $state(0),
    exampleOnly = $state(false),
    showColumns = $state(false);
  let classrooms = $derived(
    [...new Set(students.filter((s) => s.active).map((s) => s.classroom))].sort((a, b) =>
      a.localeCompare(b, 'pt-BR', { numeric: true }),
    ),
  );
  let prompts = $state<Field[]>([]);
  let pendingRows = $state.raw<SheetRow[]>([]);
  let previousMapping = $state('');
  let corrected = $state(false);
  function mappingKey() {
    return JSON.stringify([keys.map((k) => columns[k]), columns.classroom < 0 ? clean(classroom) : '']);
  }
  function adjust() {
    previousMapping = mappingKey();
    pendingRows = rows;
    rows = [];
    issue = '';
    prompts = [];
    showColumns = true;
    resetFilter();
  }
  let restricted = $derived(partialOnly(columns));
  let loading = $state(false),
    mode = $state<Mode>('partial'),
    rows = $state.raw<SheetRow[]>([]),
    issue = $state('');
  let page = $state(0),
    kind = $state<Kind | ''>(''),
    selected = $state.raw<Change>(),
    target = $state(''),
    entry = $state<Entry>(blank());
  let plan = $derived(preview(students, rows, mode, required));
  let changed = $derived(
    plan.counts.add + plan.counts.change + plan.counts.restore + plan.counts.disable,
  );
  let filtered = $derived(plan.changes.filter((item) => !kind || item.kind === kind));
  const types: Kind[] = ['review', 'add', 'change', 'restore', 'disable', 'keep'];
  const singular: Record<Kind, string> = {
    add: 'Novo',
    change: 'Alteração',
    restore: 'Reativação',
    disable: 'Inativação',
    keep: 'Sem mudança',
    review: 'Pendência',
  };
  let mixed = $derived(types.filter((t) => plan.counts[t]).length > 1);
  let offset = $derived(Math.min(page, Math.max(0, Math.floor((filtered.length - 1) / 6) * 6)));
  function stop() {
    worker?.terminate();
    worker = undefined;
    clearTimeout(timer);
    loading = false;
  }
  onDestroy(stop);
  async function example() {
    try {
      const res = await fetch('/modelo-estudantes.csv');
      if (!res.ok) throw Error();
      pick(new File([await res.blob()], 'Exemplo.csv'), true);
    } catch {
      issue = 'Não foi possível abrir o exemplo.';
    }
  }
  function resetFilter() {
    kind = '';
    page = 0;
    onedit();
  }
  function clearFile() {
    stop();
    info = undefined;
    pendingRows = [];
    corrected = false;
    prompts = [];
    rows = [];
    format = undefined;
    issue = '';
    classroom = '';
    skipped = 0;
    mode = 'partial';
    resetFilter();
  }
  function fail(text: string) {
    clearFile();
    issue = text;
  }
  function startTimer() {
    loading = true;
    timer = setTimeout(() => fail('A leitura demorou demais. Verifique a planilha.'), 25000);
  }
  function readRows() {
    if (!worker || loading) return;
    issue = mappingIssue(columns, required) ?? '';
    if (issue) {
      showColumns = true;
      prompts = [];
      return;
    }
    const existing = classrooms.find((c) => fold(c) === fold(classroom));
    classroom = existing ?? clean(classroom);
    if (columns.classroom < 0 && !classroom) {
      issue = 'Selecione ou crie uma turma.';
      return;
    }
    if (restricted) mode = 'partial';
    resetFilter();
    if (pendingRows.length && previousMapping === mappingKey()) {
      rows = pendingRows;
      pendingRows = [];
      if (plan.counts.review) kind = 'review';
      return;
    }
    startTimer();
    worker.postMessage({ columns: $state.snapshot(columns), classroom });
  }
  function pick(file: File | undefined, sample = false) {
    if (!file || loading || busy) return;
    issue = '';
    resetFilter();
    exampleOnly = sample;
    if (file.size > 5 * 1024 * 1024) {
      issue = 'O limite é 5 MB.';
      return;
    }
    startTimer();
    try {
      worker = new Worker(new URL('./sheet.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        clearTimeout(timer);
        loading = false;
        if (data.message) {
          if (!info) fail(data.message);
          else {
            issue = data.message;
            showColumns = true;
            prompts = [];
          }
          return;
        }
        if (data.info) {
          const found: SheetInfo = data.info;
          info = found;
          if (found.columns.classroom < 0 && classrooms.includes(defaultClass))
            classroom = defaultClass;
          columns = { ...found.columns };
          const review = new Set(found.ambiguous);
          if (columns.name < 0) review.add('name');
          if (
            columns.registration < 0 &&
            (required ||
              columns.digit >= 0 ||
              (!found.restored && found.headers.some((h) => /c[oó]digo|identifica|^id$/i.test(h))))
          )
            review.add('registration');
          prompts = found.duplicate ? [] : keys.filter((k) => review.has(k));
          showColumns = found.duplicate || review.size > 0;
          if (!showColumns && columns.classroom >= 0) readRows();
          return;
        }
        pendingRows = [];
        corrected = false;
        skipped = data.skipped;
        format = exampleOnly ? undefined : data.format;
        rows = data.rows;
        if (plan.counts.review) kind = 'review';
      };
      worker.onerror = () => fail('Não foi possível abrir o arquivo. Confira o formato.');
      worker.postMessage({ file, formats: sample ? [] : $state.snapshot(formats) });
    } catch {
      fail('Este navegador não conseguiu abrir a planilha.');
    }
  }
  function finish() {
    if (!changed && !format) {
      oncancel();
      return;
    }
    const counts = types
      .filter((k) => plan.counts[k])
      .map(
        (k) =>
          plan.counts[k] +
          ' ' +
          (plan.counts[k] === 1 ? singular[k] : labels[k]).toLocaleLowerCase('pt-BR'),
      );
    onconfirm(
      { type: 'import', mode, rows, deactivate: plan.counts.disable, format, restricted },
      'Importação concluída · ' + counts.join(' · '),
    );
  }
  function edit(c: Change) {
    selected = c;
    entry = fields(c.entry);
    target = rows.find((r) => r.line === c.line)?.target ?? '';
  }
  function resolve() {
    if (!selected) return;
    corrected = true;
    rows = rows.map((r) =>
      r.line === selected?.line ? { ...entry, line: r.line, target: target || undefined } : r,
    );
    selected = undefined;
    onedit();
    if (!plan.counts.review || kind !== 'review') resetFilter();
  }
  function detail(e: Entry) {
    return [
      e.classroom,
      e.registration ? 'RA ' + e.registration : '',
      e.call_no ? 'Nº ' + e.call_no : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
</script>

<div class="line bar">
  <button class="link" disabled={busy} onclick={oncancel}><ArrowLeft size={18} />Estudantes</button>
  <small>{school}</small>
</div>
{#if !info}
  <section class="card setup">
    <div class="kicker">Cadastro da escola</div>
    <h1>Importar lista</h1>
    <p class="sub">
      Use o arquivo da SED ou sua própria lista. Lemos a primeira aba{required
        ? ' e exigimos RA ou matrícula'
        : ''}.
    </p>
    <div class="mode">
      <button
        class={{ chosen: mode === 'partial' }}
        aria-pressed={mode === 'partial'}
        onclick={() => (mode = 'partial')}
      >
        Parcial
      </button>
      <button
        class={{ chosen: mode === 'complete' }}
        aria-pressed={mode === 'complete'}
        onclick={() => (mode = 'complete')}
      >
        Completa
      </button>
    </div>
    <small>
      {mode === 'partial'
        ? 'Quem ficar de fora continua como está.'
        : 'Lista da escola inteira. Quem ficar de fora será inativado após sua confirmação.'}
    </small>
    <label
      class="drop"
      ondragover={(e) => e.preventDefault()}
      ondrop={(e) => {
        e.preventDefault();
        pick(e.dataTransfer?.files[0]);
      }}
    >
      {#if loading}<LoaderCircle size={39} />Lendo a planilha…{:else}
        <FileSpreadsheet size={45} /><span><Upload size={19} />Selecionar arquivo</span>
        <small>Arraste ou escolha um CSV, XLS ou XLSX de até 5 MB.</small>{/if}
      <input
        disabled={loading}
        type="file"
        aria-label="Selecionar arquivo"
        accept=".csv,.xlsx,.xls"
        onchange={(e) => {
          pick(e.currentTarget.files?.[0]);
          e.currentTarget.value = '';
        }}
      />
    </label>
    {#if issue}<div class="alert" role="alert">{issue}</div>{/if}
    <div class="line" style="flex-wrap:wrap;gap:4px">
      <a class="link" download href="/modelo-estudantes.xlsx"><Download size={17} />Modelo Excel</a>
      <a class="link" download href="/modelo-estudantes.csv"><Download size={17} />Modelo CSV</a>
      {#if local}<button class="link" disabled={loading} onclick={example}>
          Testar exemplo <ArrowRight size={16} />
        </button>{/if}
    </div>
  </section>
{:else if !rows.length}
  <section class="card setup" aria-busy={loading}>
    <div class="kicker">
      {info.sed ? 'Lista da SED' : info.restored ? 'Formato da escola' : 'Importar lista'}
    </div>
    <h1>{showColumns ? 'Confira as colunas' : 'Qual é a turma?'}</h1>
    <p class="sub">{info.source}</p>
    <form
      onsubmit={(event) => {
        event.preventDefault();
        readRows();
      }}
    >
      {#if columns.classroom < 0}
        <label for="choose-room">Turma de todos os estudantes</label>
        <input
          id="choose-room"
          disabled={loading}
          list="existing-classrooms"
          placeholder="Escolha ou digite uma nova turma"
          autocomplete="off"
          bind:value={classroom}
          required
          maxlength="64"
        />
        <datalist id="existing-classrooms">
          {#each classrooms as item}<option value={item}></option>{/each}
        </datalist>
        {#if classrooms.length && classrooms.length <= 8}
          <div class="suggestions">
            {#each classrooms as group}
              <button
                type="button"
                aria-pressed={classroom === group}
                disabled={loading}
                onclick={() => (classroom = group)}
              >
                {group}
              </button>
            {/each}
          </div>
        {/if}
      {/if}
      {#if showColumns}
        {#if info.duplicate}<p class="caution">
            Há títulos repetidos. Confira o número de cada coluna. Este formato não será memorizado.
          </p>{:else if info.ambiguous.length}<p class="caution">
            Confira as colunas semelhantes para {info.ambiguous.map((k) => titles[k]).join(', ')}.
          </p>{/if}
        <div class="mapping">
          {#each prompts.length ? prompts : keys as key}
            <div>
              <label for={'col-' + key}>{titles[key]}</label>
              <select
                id={'col-' + key}
                disabled={loading || (info.sed && key === 'status')}
                bind:value={columns[key]}
              >
                <option value={-1}>
                  {key === 'classroom'
                    ? 'Uma turma para todos'
                    : key === 'name' || (key === 'registration' && required)
                      ? 'Selecione a coluna'
                      : 'Não usar'}
                </option>
                {#each info.headers as header, i}
                  {#if header}<option value={i}>{header} · {i + 1}</option>{/if}
                {/each}
              </select>
            </div>
          {/each}
        </div>
        {#if prompts.length}<button class="link" type="button" onclick={() => (prompts = [])}>
            Ajustar todas as colunas
          </button>{/if}
      {:else}
        <button class="link" type="button" onclick={() => (showColumns = true)}>Ajustar colunas</button>
      {/if}
      {#if columns.status >= 0}<p class="sub">
          Somente estudantes com situação “Ativo” ou “Ativa” serão importados.
        </p>{/if}
      {#if corrected && previousMapping !== mappingKey()}<p class="caution">
          Ao mudar as colunas ou a turma, a nova prévia substituirá as correções feitas nas linhas.
        </p>{/if}
      {#if issue}<p role="alert" class="alert">{issue}</p>{/if}
      <div class="foot">
        <button type="button" class="link" onclick={clearFile}>Trocar arquivo</button>
        <button class="primary" disabled={loading}>
          {loading ? 'Lendo…' : 'Ver prévia'}<ArrowRight size={18} />
        </button>
      </div>
    </form>
  </section>
{:else}
  <div class="kicker">{mode === 'partial' ? 'Importação parcial' : 'Importação completa'}</div>
  <h1>Confira a lista</h1>
  <p class="sub">
    {info.source}{columns.classroom < 0 ? ' · ' + classroom : ''} · {rows.length}
    {rows.length === 1 ? 'estudante' : 'estudantes'}{columns.status >= 0
      ? ' · ' + skipped + ' fora da situação ativa'
      : ''}
  </p>
  {#if restricted}<small>Atualização parcial. Os demais cadastros serão preservados.</small>{/if}
  <div class="format">
    {#if info.sed}<small>Formato da SED</small>{:else if info.restored}<small>
        Formato da escola
      </small>{:else if format}<small>Estas colunas serão lembradas nesta escola.</small>{/if}
    <button class="link" disabled={busy} onclick={adjust}>Ajustar colunas</button>
  </div>
  <div class="counts">
    {#each types as t}
      {#if plan.counts[t]}<button
          aria-pressed={kind === t}
          class={{ chosen: kind === t, attention: t === 'review' || t === 'disable' }}
          onclick={() => {
            kind = kind === t ? '' : t;
            page = 0;
          }}
        >
          {plan.counts[t]}
          {(plan.counts[t] === 1 ? singular[t] : labels[t]).toLocaleLowerCase('pt-BR')}
        </button>{/if}
    {/each}
  </div>
  {#if plan.counts.review}<p class="caution">
      Abra as linhas pendentes para resolver as dúvidas antes de confirmar.
    </p>
  {:else if plan.counts.disable}<p class="caution">
      A confirmação vai inativar {plan.counts.disable}
      {plan.counts.disable === 1 ? 'estudante ausente' : 'estudantes ausentes'} do arquivo. O histórico será
      preservado.
    </p>{/if}
  <section class="card rows">
    {#each filtered.slice(offset, offset + 6) as item}
      <button class="row item" disabled={!item.line || busy} onclick={() => edit(item)}>
        <span class="grow">
          <strong>{item.entry.name || 'Nome ausente'}</strong> · {detail(item.entry)}
          {#if item.issue}<small class="caution">Linha {item.line} · {item.issue}</small>
          {:else if item.before && item.kind === 'change'}<small>
              Antes · {item.before.name} · {detail(item.before)}
            </small>{/if}
        </span>
        {#if mixed && !kind}<span
            class={{ attention: item.kind === 'review' || item.kind === 'disable' }}
          >
            {singular[item.kind]}
          </span>{/if}
        {#if item.line}<ChevronRight size={18} />{/if}
      </button>
    {/each}
  </section>
  {#if filtered.length > 6}<div class="pager">
      <button class="icon" aria-label="Anterior" disabled={!offset} onclick={() => (page = offset - 6)}>
        <ChevronLeft />
      </button>
      {offset + 1}–{Math.min(offset + 6, filtered.length)} de {filtered.length}
      <button
        class="icon"
        aria-label="Próxima"
        disabled={offset + 6 >= filtered.length}
        onclick={() => (page = offset + 6)}
      >
        <ChevronRight />
      </button>
    </div>{/if}
  {#if problem}<p class="alert" role="alert">{problem}</p>{/if}
  <div class="foot">
    <button class="link" disabled={busy} onclick={oncancel}>Cancelar</button>
    <button class="link" disabled={busy} onclick={clearFile}> Trocar arquivo </button>
    {#if plan.counts.review}
      <button class="primary" onclick={() => edit(plan.changes.find((c) => c.kind === 'review')!)}>
        Revisar pendência <ArrowRight size={18} />
      </button>
    {:else}
      <button class="primary" disabled={busy} onclick={finish}>
        <Check size={19} />{busy
          ? 'Salvando…'
          : changed
            ? 'Confirmar importação'
            : 'Concluir sem alterações'}
      </button>
    {/if}
  </div>
{/if}
{#if selected}
  <Dialog title={'Linha ' + selected.line} close={() => (selected = undefined)}>
    {#if selected.issue}<p class="caution">{selected.issue}</p>{/if}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        resolve();
      }}
    >
      {#if selected.candidates}
        <label for="association">Associar a</label>
        <select id="association" bind:value={target} required>
          <option value="">Escolha o cadastro</option>
          {#each selected.candidates as candidate}
            <option value={candidate.id}>
              {candidate.name} · {detail(candidate)}{candidate.active ? '' : ' · Inativo'}
            </option>
          {/each}
          <option value="new">Criar outro cadastro</option>
        </select>
      {/if}
      <StudentFields bind:entry {required} />
      <button class="primary wide">Atualizar prévia</button>
    </form>
  </Dialog>
{/if}

<style>
  .mapping {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
    column-gap: 15px;
  }
  .mapping > div {
    min-width: 0;
  }
  .format {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 10px;
  }
  .setup,
  .sub {
    overflow-wrap: anywhere;
  }
  .setup .foot .link {
    margin-top: 0;
  }
  .bar {
    margin-bottom: 22px;
    overflow-wrap: anywhere;
  }
  .bar small {
    text-align: right;
    max-width: 55%;
  }
  h1 {
    font-size: clamp(1.7rem, 2.55vw, 2.15rem);
    letter-spacing: -0.05em;
    margin-top: 5px;
  }
  .suggestions {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
    margin-top: 12px;
  }
  .suggestions button {
    padding: 7px 12px;
    color: var(--muted);
    font-size: 0.9rem;
    border-radius: 10px;
    background: var(--soft);
    border: 1px solid var(--edge);
    overflow-wrap: anywhere;
  }
  .suggestions button:hover,
  .suggestions button[aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
    background: var(--subtle);
  }
  .setup {
    max-width: 680px;
    margin: auto;
    padding: clamp(20px, 4vw, 36px);
  }
  .setup .link {
    margin-top: 21px;
    font-size: 16px;
  }
  .mode {
    display: grid;
    grid-template-columns: 1fr 1fr;
    background: var(--soft);
    border: 1px solid var(--edge);
    padding: 5px;
    border-radius: 14px;
    margin: 24px 0 9px;
  }
  .mode button {
    height: 42px;
    border-radius: 10px;
    color: var(--muted);
  }
  .mode .chosen,
  .counts .chosen,
  .counts .chosen.attention {
    color: var(--surface);
    background: var(--accent);
  }
  .drop {
    position: relative;
    padding: 34px 12px 30px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 11px;
    color: var(--accent);
    border: 1.5px dashed #adade5;
    border-radius: 19px;
    cursor: pointer;
    background: #f7f7ff;
    margin: 23px 0 0;
  }
  .drop span {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 18px;
    font-weight: 750;
    color: var(--ink);
  }
  .drop small {
    margin: 0;
  }
  .drop:focus-within,
  .drop:hover {
    background: var(--subtle);
    border-color: var(--accent);
  }
  .drop input[type='file'] {
    position: absolute;
    inset: 0;
    opacity: 0;
    height: 100%;
    cursor: pointer;
  }
  .counts,
  .foot,
  .pager {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .counts {
    margin: 21px 0 14px;
  }
  .counts button {
    font-size: 16px;
    border: 1px solid var(--edge);
    background: var(--surface);
    border-radius: 24px;
    padding: 9px 15px;
  }
  .attention {
    color: var(--warning);
  }
  .rows {
    margin-top: 15px;
  }
  .item {
    font-size: 16px;
    font-weight: 400;
    width: 100%;
    text-align: left;
    padding: 15px 20px;
  }
  .item:disabled {
    opacity: 1;
    cursor: default;
  }
  .item:focus-visible {
    outline-offset: -4px;
  }
  .item:hover:not(:disabled) {
    background: var(--soft);
  }
  .pager {
    margin-top: 8px;
    justify-content: center;
    color: var(--muted);
    font-size: 15px;
  }
  .foot {
    margin-top: 24px;
    gap: 21px;
  }
  .foot .primary {
    margin-left: auto;
  }
  @media (max-width: 620px) {
    .foot {
      justify-content: space-between;
    }
    .foot .primary {
      width: 100%;
      order: -1;
    }
    .item {
      padding: 14px;
      font-size: 14px;
      gap: 8px;
    }
    .counts button {
      font-size: 14px;
      padding: 8px 10px;
    }
  }
</style>
