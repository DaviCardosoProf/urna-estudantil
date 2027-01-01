<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/state';
  import { beforeNavigate, goto, invalidate } from '$app/navigation';
  import {
    ArrowLeft,
    Flag,
    Pencil,
    Plus,
    Check,
    CloudCheck,
    LoaderCircle,
    Trash2,
    Vote,
    ChevronRight,
  } from '@lucide/svelte';
  import Devices from './Devices.svelte';
  import { deviceUrl, fetchStation, type Control } from './polling';
  import Dialog from './Dialog.svelte';
  import BallotPaper from './BallotPaper.svelte';
  import BallotHeader from './BallotHeader.svelte';
  import BallotSuccess from './BallotSuccess.svelte';
  import { roundName } from './results';
  import DraftSummary from './DraftSummary.svelte';
  import DraftRules from './DraftRules.svelte';
  import DraftVoters from './DraftVoters.svelte';
  import { electorate, preparationStatus, ballot, nextNumber, type Slate } from './preparation';
  import type { Draft, DraftCommand } from './server/preparation';
  import { clean } from './students';

  let { initial }: { initial: Draft } = $props();
  let draft = $state.raw(untrack(() => initial));
  let voters = $derived(electorate(draft.students, draft.classrooms, draft.exceptions));
  let status = $derived(preparationStatus(voters, draft.slates));
  let choices = $derived(ballot(draft.slates, draft.rules));
  let simulated = $state(false);
  let question = $derived(
    status.approved.length === 1 && draft.rules.single === 'approval'
      ? 'Você aprova a chapa ' + status.approved[0].name + '?'
      : null,
  );
  let path = $derived('/painel/' + draft.school + '/' + draft.id);
  let rosterUrl = $derived('/painel/' + draft.school + '/estudantes?eleicao=' + draft.id);
  const headings = {
    slates: 'Chapas',
    rules: 'Regras da eleição',
    voters: 'Eleitores',
    devices: 'Urnas',
  };
  type Section = keyof typeof headings | 'summary';
  const titles = {
    identity: 'Editar eleição',
    slate: 'Nova chapa',
    remove: 'Remover chapa?',
    ballot: 'Prévia da cédula',
  };
  const links = {
    summary: '',
    rules: 'regras',
    devices: 'urnas',
    voters: 'eleitores',
    slates: 'chapas',
  };
  const section = $derived(
    (Object.keys(links) as Section[]).find(
      (key) => links[key] === page.url.searchParams.get('secao'),
    ) ?? 'summary',
  );
  let modal = $state<keyof typeof titles | ''>('');
  let busy = $state(false),
    problem = $state(''),
    stale = $state(false),
    offline = $state(false),
    denied = $state(false);
  let title = $state(''),
    year = $state<number | undefined>(0),
    identityTimer: ReturnType<typeof setTimeout> | undefined;
  import Emblem from './Emblem.svelte';
  import SlateArt from './SlateArt.svelte';
  let avatar = $state<string | null>(null),
    processing = $state(false);
  let number = $state<number | undefined>(1),
    name = $state(''),
    current = $state.raw<Slate>();
  const filter = $derived(page.url.searchParams.has('pendencias') ? 'missing' : 'all');
  let generation = 0;
  let identityChanged = $derived(
    modal === 'identity' && (clean(title) !== draft.title || year !== draft.year),
  );
  let infoValid = $derived(
    clean(title).length >= 2 && !!year && Number.isInteger(year) && year >= 1900 && year <= 9999,
  );
  let saving = $derived(busy || (identityChanged && infoValid && !problem));
  beforeNavigate(({ cancel }) => {
    if (busy || (identityChanged && !stale && !denied)) cancel();
  });
  const pairing = $derived(
    section === 'devices' && (page.shallow?.url ?? page.url).searchParams.has('adicionar'),
  );
  async function command(action: Control) {
    if (busy || stale) throw Error('Atualize o rascunho e tente novamente.');
    generation++;
    busy = true;
    problem = '';
    try {
      const current = await fetchStation(draft.station, action);
      if (current.phase !== 'draft') {
        busy = false;
        location.assign(deviceUrl(current));
        return;
      }
      draft = { ...draft, station: current };
      if (action.action === 'pair' && pairing) {
        busy = false;
        void goto(path, { replace: true });
      }
    } finally {
      busy = false;
    }
  }
  async function begin() {
    if (busy || !draft.station.ready) return;
    try {
      await command({ action: 'open', revision: draft.revision, version: draft.station.ready.version });
    } catch (ex) {
      problem = ex instanceof Error ? ex.message : 'Confira o resumo e tente de novo.';
      refresh();
    }
  }
  function show(view: Section | 'new' | 'ballot' | 'missing' | 'pair') {
    if (busy) return;
    problem = '';
    if (view === 'new') edit();
    else if (view === 'ballot') {
      simulated = false;
      modal = 'ballot';
    } else {
      const target = view === 'missing' ? 'voters' : view === 'pair' ? 'devices' : view;
      const extra = view === 'missing' ? '&pendencias' : view === 'pair' ? '&adicionar' : '';
      void goto(path + (links[target] ? '?secao=' + links[target] + extra : ''));
    }
  }
  function edit(s?: Slate) {
    current = s;
    name = s?.name ?? '';
    number = s?.number ?? nextNumber(draft.slates);
    avatar = s?.avatar ?? null;
    processing = false;
    problem = '';
    modal = 'slate';
  }
  function editIdentity() {
    title = draft.title;
    year = draft.year;
    problem = '';
    modal = 'identity';
  }
  function dismiss() {
    clearTimeout(identityTimer);
    modal = '';
    problem = '';
  }
  async function close() {
    if (busy) return;
    if (identityChanged && !stale && !(await saveIdentity())) return;
    dismiss();
  }
  function schedule() {
    clearTimeout(identityTimer);
    problem = '';
    identityTimer = setTimeout(saveIdentity, 580);
  }
  async function saveIdentity() {
    clearTimeout(identityTimer);
    if (!identityChanged) return true;
    if (!infoValid) {
      problem = 'Use um título com pelo menos dois caracteres e um ano de quatro dígitos.';
      return false;
    }
    if (busy) return false;
    const ok = await save({ type: 'identity', title, year: year! });
    if (ok && identityChanged) schedule();
    return ok && !identityChanged;
  }
  async function sync(action?: DraftCommand) {
    const token = ++generation;
    try {
      const res = await fetch(path + '/ajustes', {
        method: action ? 'POST' : 'GET',
        headers: { 'x-roster-version': draft.rosterVersion, 'content-type': 'application/json' },
        body: action ? JSON.stringify({ revision: draft.revision, action }) : undefined,
        keepalive: action?.type === 'identity',
      });
      if (token !== generation) return false;
      if ([401, 403].includes(res.status)) {
        denied = true;
        dismiss();
        return false;
      }
      const data = await res.json();
      if (token !== generation) return false;
      if (!action && res.status === 409) {
        location.replace(deviceUrl(draft.station));
        return false;
      }
      if (!res.ok) {
        if (res.status === 409) stale = true;
        if (action || stale) problem = data.message ?? 'Não foi possível salvar. Atualize a página.';
        return false;
      }
      if (!action && draft.revision !== data.revision && modal) {
        stale = true;
        problem = 'A preparação mudou em outra tela. Atualize antes de continuar.';
        return false;
      }
      const changed = draft.title !== data.title || draft.year !== data.year;
      draft = { ...data, students: data.students ?? draft.students };
      if (changed) void invalidate('urna:painel');
      offline = false;
      return true;
    } catch {
      if (token !== generation) return false;
      offline = true;
      if (action)
        problem = 'Não foi possível confirmar o ajuste. Confira a conexão e atualize a página.';
      return false;
    }
  }
  async function save(action: DraftCommand) {
    if (busy || stale || denied) return false;
    busy = true;
    problem = '';
    try {
      return await sync(action);
    } finally {
      busy = false;
    }
  }
  function refresh() {
    if (!busy && !denied && !stale && !document.hidden) void sync();
  }
  onMount(() => {
    if (section === 'slates' && page.url.searchParams.has('adicionar')) {
      edit();
      const url = new URL(page.url.href);
      url.searchParams.delete('adicionar');
      void goto(url, { shallow: true, replace: true });
    }
    const poll = setInterval(refresh, 20000);
    window.addEventListener('focus', refresh);
    return () => {
      generation++;
      clearInterval(poll);
      clearTimeout(identityTimer);
      window.removeEventListener('focus', refresh);
    };
  });
  async function saveSlate(approved: boolean) {
    if (processing) return;
    if (!number || !clean(name)) {
      problem = 'Informe o número e o nome da chapa.';
      return;
    }
    if (await save({ type: 'slate', id: current?.id, number, name, approved, avatar })) {
      dismiss();
      if (!approved) show('slates');
    }
  }
</script>

<svelte:head><title>{draft.title} · Urna Estudantil</title></svelte:head>

{#snippet failure()}
  {#if problem || stale}
    <div class="alert" role="alert">
      {problem || 'Atualize para conferir as alterações mais recentes.'}
      {#if stale || offline}<button
          class="link"
          onclick={() => {
            dismiss();
            location.reload();
          }}
        >
          Atualizar
        </button>{/if}
    </div>
  {/if}
{/snippet}
<main class="workspace">
  {#if denied}
    <section class="card block">
      <h1>Acesso indisponível</h1>
      <p class="sub">Entre com a conta que criou a escola.</p>
      <a class="primary wide" href="/painel">Voltar ao painel</a>
    </section>
  {:else}
    <div class="line meta">
      {#if section === 'summary'}<div class="kicker">Preparação · {draft.year}</div>
      {:else}<button class="link" onclick={() => show('summary')} disabled={busy}>
          <ArrowLeft size={18} />Resumo
        </button>{/if}
      <span class="saved" role="status">
        {#if stale}Atualize a página{:else if offline}Sem conexão{:else if saving}<LoaderCircle
            size={16}
          />Salvando…{:else if !problem}<CloudCheck size={17} />Salvo{/if}
      </span>
    </div>
    <div class="line heading">
      {#if section === 'summary'}
        <div class="draftTitle">
          <h1>
            {draft.title}
          </h1>
          <button aria-label="Editar título e ano" class="icon" onclick={editIdentity}>
            <Pencil size={19} />
          </button>
        </div>
      {:else}
        <div class="grow">
          <h1>{headings[section]}</h1>
          <small>{draft.title}</small>
        </div>
        {#if section === 'slates'}
          <button class="primary" disabled={busy} onclick={() => edit()}>
            <Plus size={18} />Nova chapa
          </button>
        {/if}
      {/if}
    </div>
    {#if !modal}{@render failure()}{/if}
    {#if section === 'summary'}
      <DraftSummary {draft} {status} open={show} {rosterUrl} {begin} {busy} />
    {:else if section === 'devices'}
      <Devices
        station={draft.station}
        {busy}
        {command}
        initial={pairing}
        oncancel={() => {
          if (pairing) void goto(path + '?secao=urnas', { shallow: true, replace: true });
        }}
      />
    {:else if section === 'rules'}
      <DraftRules {draft} {save} {busy} showVoters={() => show('voters')} />
    {:else if section === 'voters'}
      {#key filter}<DraftVoters
          {draft}
          {save}
          {busy}
          {voters}
          {rosterUrl}
          initialFilter={filter}
        />{/key}
    {:else if section === 'slates'}
      <section class="card rows">
        {#if draft.slates.length}
          <div class="line slateHeading">
            <strong>
              {status.approved.length}
              {status.approved.length === 1 ? 'aprovada' : 'aprovadas'}{status.pending
                ? ' · ' + status.pending + ' para revisar'
                : ''}
            </strong>
            {#if choices.length}<button class="link" onclick={() => show('ballot')}>
                <Vote size={17} />Ver cédula
              </button>{/if}
          </div>
        {/if}
        {#each draft.slates as s (s.id)}
          <div class="row slateLine">
            <button class="grow slate" disabled={busy} onclick={() => edit(s)}>
              <Emblem number={s.number} avatar={s.avatar} size="48px" />
              <span class="number">{String(s.number).padStart(2, '0')}</span>
              <span class="grow">
                {s.name}<small class={{ approved: s.approved }}>
                  {s.approved ? 'Aprovada' : 'Aguardando aprovação'}
                </small>
              </span>
              <Pencil size={17} />
            </button>
            {#if !s.approved}
              <button
                class="link"
                disabled={busy}
                onclick={() => save({ type: 'slate', ...s, approved: true })}
              >
                <Check size={18} />Aprovar
              </button>
            {/if}
          </div>
        {:else}
          <div class="blank">
            <Flag size={38} />
            <h2>Quem vai concorrer?</h2>
            <p>Cadastre a primeira chapa para montar a cédula. O número é sugerido automaticamente.</p>
          </div>
        {/each}
      </section>
    {/if}
  {/if}
</main>

{#if modal && !denied}
  {#snippet previewHeader(closeButton: import('svelte').Snippet)}
    <BallotHeader school={draft.schoolName}>{@render closeButton()}</BallotHeader>
  {/snippet}
  <Dialog
    title={modal === 'slate' && current ? 'Editar chapa' : titles[modal]}
    {close}
    header={modal === 'ballot' ? previewHeader : undefined}
  >
    {@render failure()}
    {#if modal === 'slate'}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void saveSlate(true);
        }}
      >
        <div class="fields">
          <div>
            <label for="number">Número</label><input
              id="number"
              type="number"
              inputmode="numeric"
              min="1"
              max="9999"
              required
              bind:value={number}
            />
          </div>
          <div>
            <label for="name">Nome da chapa</label><input
              id="name"
              bind:value={name}
              maxlength="80"
              required
              placeholder="Ex. Voz Estudantil"
            />
          </div>
        </div>
        <SlateArt {number} bind:avatar bind:processing />
        <button class="primary wide" disabled={busy || processing}>
          <Check size={20} />{current?.approved
            ? 'Salvar alterações'
            : current
              ? 'Salvar e aprovar'
              : 'Cadastrar e aprovar'}
        </button>
        <div class="line extra">
          <button
            class="link"
            type="button"
            disabled={busy || processing}
            onclick={() => saveSlate(false)}
          >
            {current?.approved ? 'Voltar para análise' : 'Salvar para revisar'}
          </button>
          {#if current}<button
              class="icon"
              type="button"
              aria-label="Remover chapa"
              disabled={busy}
              onclick={() => (modal = 'remove')}
            >
              <Trash2 size={19} />
            </button>{/if}
        </div>
      </form>
    {:else if modal === 'remove' && current}
      <p class="sub">{current.name} sairá desta eleição.</p>
      <button
        class="primary danger wide"
        disabled={busy}
        onclick={async () => {
          if (current && (await save({ type: 'remove', id: current.id }))) dismiss();
        }}
      >
        Remover chapa
      </button>
    {:else if modal === 'ballot'}
      <div class="simulation">
        {#if simulated}
          <BallotSuccess
            again={() => {
              simulated = false;
            }}
          />
        {:else}
          <BallotPaper
            {choices}
            {question}
            caption={draft.title + ' · ' + roundName()}
            confirm={() => {
              simulated = true;
            }}
          />
        {/if}
      </div>
      <div class="preview-tools">
        {#if status.pending}<small>Somente as chapas aprovadas estão na prévia.</small>{/if}
        <button
          class="link"
          onclick={() => {
            dismiss();
            show('rules');
          }}
        >
          Personalizar regras <ChevronRight size={17} />
        </button>
      </div>
    {:else if modal === 'identity'}
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void close();
        }}
      >
        <label for="title">Nome da eleição</label>
        <input
          id="title"
          maxlength="100"
          minlength="2"
          required
          bind:value={title}
          oninput={schedule}
        />
        <label for="year">Ano</label>
        <input
          type="number"
          min="1900"
          max="9999"
          id="year"
          required
          value={year}
          oninput={(e) => {
            const next = e.currentTarget.valueAsNumber;
            if (next >= 1900 && next <= 9999 && /^Grêmio Estudantil \d{4}( · \d+)?$/.test(title))
              title = title.replace(/\d{4}/, String(next));
            year = next;
            schedule();
          }}
        />
        <small role="status">
          {!infoValid
            ? 'Preencha o nome e o ano.'
            : problem
              ? 'Confira as alterações.'
              : saving
                ? 'Salvando…'
                : 'Ajustes salvos automaticamente.'}
        </small>
        <button class="primary wide" disabled={busy}>Concluir</button>
        {#if identityChanged}<button class="link under" type="button" disabled={busy} onclick={dismiss}>
            Descartar alterações não salvas
          </button>{/if}
      </form>
    {/if}
  </Dialog>
{/if}

<style>
  .workspace {
    width: 100%;
    margin: clamp(18px, 3.4vh, 42px) auto 68px;
    overflow-wrap: anywhere;
  }
  .meta {
    min-height: 25px;
  }

  .saved {
    color: var(--muted);
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 14px;
    white-space: nowrap;
  }
  .saved :global(svg),
  .approved {
    color: var(--success);
  }
  .heading {
    margin: 9px 0 25px;
  }
  .heading h1 {
    font-size: clamp(1.72rem, 2.65vw, 2.3rem);
    letter-spacing: -0.052em;
  }
  .draftTitle {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .draftTitle .icon {
    flex-shrink: 0;
  }
  @media (max-width: 385px) {
    .draftTitle h1 {
      font-size: 1.43rem;
    }
  }
  .fields {
    display: grid;
    grid-template-columns: 100px 1fr;
    gap: 14px;
  }
  .extra {
    margin-top: 20px;
  }
  .slateHeading {
    padding: 13px 22px;
    border-bottom: 1px solid var(--edge);
    color: var(--muted);
    font-size: 0.91rem;
    flex-wrap: wrap;
  }
  .slateHeading .link {
    font-size: 0.91rem;
  }
  .blank {
    text-align: center;
    padding: clamp(28px, 5vw, 60px) 20px;
  }
  .blank :global(svg) {
    color: var(--accent);
  }
  .blank h2 {
    margin: 12px 0 7px;
    font-size: 1.45rem;
  }
  .blank p {
    max-width: 390px;
    color: var(--muted);
    margin: auto;
  }
  .slate {
    text-align: left;
    justify-content: flex-start;
    gap: 15px;
    font-size: 19px;
  }
  .slate > :global(svg) {
    color: var(--muted);
  }
  .slate:hover > :global(svg) {
    color: var(--accent);
  }
  .slate small {
    font-weight: 500;
  }
  .number {
    padding: 11px 13px;
    font: 750 20px var(--headline);
    color: var(--accent-dark);
    border-radius: 13px;
    background: var(--subtle);
  }
  .block {
    padding: 30px;
  }
  .simulation {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: center;
    min-height: clamp(380px, 63svh, 574px);
    padding: clamp(13px, 2.4svh, 28px) clamp(10px, 3.4vw, 40px);
    background:
      radial-gradient(ellipse at 0 26%, #e8e8ff 0, transparent 52%),
      radial-gradient(ellipse at 100% 100%, #dff4f6, transparent 48%), var(--floor);
  }
  .preview-tools {
    display: flex;
    gap: 10px;
    justify-content: center;
    align-items: center;
    flex-wrap: wrap;
    border-top: 1px solid var(--edge);
    padding: 9px 15px;
    font-size: 14px;
  }
  .preview-tools button {
    min-height: 38px;
  }

  @media (max-height: 480px) and (orientation: landscape) {
    .simulation {
      min-height: 0;
      padding: 7px 10px;
    }
    .preview-tools {
      padding-block: 3px;
    }
  }

  @media (max-width: 560px) {
    .workspace {
      margin-top: 20px;
    }
    .heading {
      margin-bottom: 19px;
    }
    .fields {
      grid-template-columns: 85px 1fr;
      gap: 10px;
    }
    .slateLine {
      flex-wrap: wrap;
    }
    .slateLine .slate {
      flex-basis: 100%;
    }
    .slateLine .link {
      margin-left: auto;
    }
    .heading {
      flex-wrap: wrap;
    }
    .heading .grow {
      min-width: 125px;
    }
    .heading .primary {
      font-size: 0.9rem;
      padding: 10px;
    }
    .slate {
      font-size: 16px;
      gap: 10px;
    }
    .number {
      font-size: 15px;
      padding: 10px 8px;
    }
    .slate small {
      font-size: 13px;
    }

    .saved {
      font-size: 13px;
    }
  }
</style>
