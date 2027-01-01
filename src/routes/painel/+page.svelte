<script lang="ts">
  import { enhance } from '$app/forms';
  import { invalidate } from '$app/navigation';
  import { page } from '$app/state';
  import {
    ArrowRight,
    CalendarDays,
    FileUp,
    History,
    LockKeyhole,
    FileText,
    Plus,
    Settings2,
    SlidersHorizontal,
    School,
    Vote,
  } from '@lucide/svelte';
  import { roundName } from '../../lib/results';
  import { participationLabel } from '../../lib/polling';
  import RuleOptions from '../../lib/RuleOptions.svelte';
  import ElectionPicker from '../../lib/ElectionPicker.svelte';
  import Reports from '../../lib/Reports.svelte';
  import ElectionOverview from '../../lib/ElectionOverview.svelte';
  import {
    activeSection,
    destination,
    electionSections,
    phaseLabel,
    sections,
    workspace,
    type Section,
  } from '../../lib/navigation';
  import type { Attendance } from '../../lib/access';
  import type { PageProps, SubmitFunction } from './$types';
  let { data, form }: PageProps = $props();
  const portal = $derived(data.portal);
  const school = $derived(portal.school);
  const election = $derived(portal.selected);
  const current = $derived(portal.elections.filter((e) => e.phase !== 'archived'));
  const archived = $derived(portal.elections.filter((e) => e.phase === 'archived'));
  const historyRows = $derived(
    archived.map((item) => {
      const turn = data.archive?.[item.id];
      return {
        item,
        turn,
        mismatch: turn?.outcome === 'mismatch',
        reports: destination(school!.id, item, 'relatorios'),
      };
    }),
  );
  const section = $derived(activeSection(page.url.pathname, page.url.searchParams.get('secao')));
  const settingsAction = $derived(
    '/painel?/update&' +
      new URLSearchParams({
        escola: school?.id ?? '',
        secao: 'configuracoes',
        ...(election ? { eleicao: election.id } : {}),
      }),
  );
  const specific = $derived(Object.hasOwn(electionSections, section));
  const list = $derived(section === 'relatorios' && !election ? [...current, ...archived] : current);
  const heading = $derived(
    section === 'geral' && page.url.searchParams.has('eleicao') && election?.phase === 'draft'
      ? 'Rascunho'
      : sections[section],
  );
  let busy = $state(false),
    problem = $state('');
  const link = (item: Section) => destination(school!.id, election, item);
  const submit: SubmitFunction = ({ cancel }) => {
    if (busy) return cancel();
    busy = true;
    return async ({ update }) => {
      try {
        await update({ reset: false });
      } finally {
        busy = false;
      }
    };
  };
  async function mark(row: Attendance) {
    if (busy || !school) return;
    busy = true;
    problem = '';
    try {
      const res = await fetch('/painel/' + school.id + '/' + row.election_id + '/presencas', {
        method: 'POST',
        body: new URLSearchParams({ id: row.id, present: String(!row.present) }),
      });
      if (!res.ok) problem = 'Não foi possível alterar a presença. Confira a situação da eleição.';
      await invalidate('urna:painel');
    } catch {
      problem = 'A conexão falhou. Atualize a página para conferir a presença.';
    } finally {
      busy = false;
    }
  }
  $effect(() => {
    if (
      !school ||
      !['geral', 'relatorios', 'eleicoes'].includes(section) ||
      (section === 'relatorios' && election?.phase === 'archived')
    )
      return;
    let loading = false;
    async function refresh() {
      if (document.hidden || loading || busy) return;
      loading = true;
      try {
        await invalidate('urna:painel');
      } finally {
        loading = false;
      }
    }
    const interval = current.length
      ? setInterval(refresh, election?.phase === 'open' ? 6000 : 20000)
      : undefined;
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  });
</script>

<svelte:head>
  <title>{school ? heading + ' · ' + school.name : 'Primeiro acesso'} · Urna Estudantil</title>
</svelte:head>
{#snippet draft(secondary = false)}
  <form method="POST" action="/painel?/update" {@attach enhance(submit)}>
    <input type="hidden" name="action" value="draft" />
    <input type="hidden" name="school" value={school?.id} />
    <button class={secondary ? 'secondaryAction' : 'primary'} disabled={busy}>
      <Plus size={18} />Nova eleição
    </button>
  </form>
{/snippet}
<main>
  {#if form && 'message' in form}<p class="alert" role="alert">{form.message}</p>{/if}
  {#if problem}<p class="alert" role="alert">{problem}</p>{/if}
  {#if !school}
    <section class="welcome">
      <div>
        <div class="kicker">Primeiro acesso</div>
        <h1>Vamos começar<br />pela sua escola?</h1>
        <p>Cadastre a escola para organizar a eleição do grêmio. Só você terá acesso ao painel dela.</p>
        <form method="POST" action="/painel?/update" {@attach enhance(submit)}>
          <input type="hidden" name="action" value="school" />
          <label for="initial">Nome da escola</label>
          <input
            id="initial"
            name="name"
            required
            minlength="2"
            maxlength="100"
            placeholder="Ex. Escola Horizonte"
          />
          <button class="primary wide" disabled={busy}>Criar escola <ArrowRight size={19} /></button>
        </form>
      </div>
      <div class="welcomeArt"><School aria-hidden="true" /></div>
    </section>
  {:else}
    <div class="line heading">
      <h1>{heading}</h1>
      {#if section === 'eleicoes' && list.length}{@render draft()}
      {:else if section !== 'historico'}
        <ElectionPicker
          reports={section === 'relatorios'}
          school={school.id}
          selected={election}
          elections={portal.elections}
        />
      {/if}
    </div>
    {#if section === 'configuracoes'}
      <section class="card settings">
        <h2>Dados da escola</h2>
        <form method="POST" action={settingsAction} {@attach enhance(submit)}>
          <input type="hidden" name="action" value="rename" />
          <input type="hidden" name="school" value={school.id} />
          <label for="rename">Nome da escola</label>
          <div class="line edit">
            <input id="rename" name="name" required minlength="2" maxlength="100" value={school.name} />
            <button class="primary" disabled={busy}>Salvar</button>
          </div>
          {#if form && 'notice' in form && !form.defaults}<p class="alert good" role="status">
              {form.notice}
            </p>{/if}
        </form>
        <a href={link('estudantes') + (election ? '&' : '?') + 'preferencias'} class="shortcut">
          <Settings2 size={21} /><span class="grow">
            Preferências do cadastro<small>RA ou matrícula dos estudantes</small>
          </span><ArrowRight size={18} />
        </a>
        {#if election?.phase === 'draft'}
          <a href={link('regras')} class="shortcut">
            <SlidersHorizontal size={20} /><span class="grow">
              Regras desta eleição<small>{election.title}</small>
            </span><ArrowRight size={18} />
          </a>
        {/if}
      </section>
      <section class="card settings defaults">
        <div class="line">
          <h2>Padrões para novas eleições</h2>
          <small role="status">
            {busy ? 'Salvando…' : form && 'notice' in form && form.defaults ? 'Padrão salvo' : ''}
          </small>
        </div>
        <p class="sub">
          Cada nova eleição começa com estas regras. As eleições já criadas mantêm suas escolhas.
        </p>
        <form method="POST" action={settingsAction} {@attach enhance(submit)}>
          <input type="hidden" name="action" value="defaults" />
          <input type="hidden" name="school" value={school.id} />
          <input type="hidden" name="oldVictory" value={school.defaults.victory} />
          <input type="hidden" name="oldTie" value={school.defaults.tie} />
          <input type="hidden" name="oldSingle" value={school.defaults.single} />
          <RuleOptions rules={school.defaults} {busy} />
        </form>
      </section>
    {:else if section === 'historico'}
      <section class="card rows archives">
        {#each historyRows as { item, turn, mismatch, reports } (item.id)}
          <article class="row">
            <div class="grow">
              <div class={['archive-state', { mismatch }]}>
                <LockKeyhole size={14} />{mismatch ? 'Inconclusiva' : 'Arquivada'}
                {#if item.archivedAt}<time datetime={new Date(item.archivedAt).toISOString()}>
                    {new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(
                      new Date(item.archivedAt),
                    )}
                  </time>{/if}
              </div>
              <h2>{item.title}{item.title.includes(String(item.year)) ? '' : ' · ' + item.year}</h2>
              {#if turn}
                <small>
                  {roundName(turn.mode, turn.number)} · {turn.present} de {turn.eligible} presentes
                </small>
              {/if}
            </div>
            {#if turn && turn.eligible}
              <a
                class="turnout-link"
                href={reports + '&turno=' + turn.id + '&lista=1'}
                data-sveltekit-preload-data="off"
                aria-label={'Ver lista de presença de ' +
                  item.title +
                  ' · Participação de ' +
                  participationLabel((100 * turn.present) / turn.eligible)}
              >
                <span>
                  Participação <b>{participationLabel((100 * turn.present) / turn.eligible)}</b>
                </span>
                <progress aria-hidden="true" max={turn.eligible} value={turn.present}></progress>
                <span class="see-list">Ver lista <ArrowRight size={14} /></span>
              </a>
            {/if}
            <div class="archive-links">
              <a class="link" href={workspace(school.id, item)}>
                {mismatch ? 'Conferência' : 'Resultado'}
                <ArrowRight size={16} />
              </a>
              <a class="secondaryAction" href={reports}><FileText size={17} /> Relatórios</a>
            </div>
          </article>
        {:else}
          <div class="blank">
            <History size={35} />
            <h2>Nenhuma eleição arquivada</h2>
            <p class="sub">Após arquivar, consulte aqui o resultado e as presenças de cada turno.</p>
          </div>
        {/each}
      </section>
    {:else if list.length && (section === 'eleicoes' || !election)}
      {#if section === 'geral' || specific}<h2 class="choose">Escolha a eleição</h2>{/if}
      <section class="card rows">
        {#each list as item}
          <div class="row">
            <div class="avatar"><CalendarDays size={19} /></div>
            <div class="grow">
              <strong>{item.title}</strong><small>{item.year} · {phaseLabel(item)}</small>
            </div>
            <a
              class="link"
              href={specific ? destination(school.id, item, section) : workspace(school.id, item)}
            >
              {specific
                ? 'Abrir'
                : item.finished || item.phase === 'archived'
                  ? 'Resultado'
                  : item.phase === 'draft'
                    ? 'Preparar'
                    : item.phase === 'closed'
                      ? 'Conferir'
                      : 'Acompanhar'}
              <ArrowRight size={17} />
            </a>
          </div>
        {/each}
      </section>
    {:else if section === 'eleicoes' || !election}
      <section class="card start">
        <div>
          <div class="kicker">Grêmio estudantil</div>
          <h2>{archived.length ? 'Prepare a próxima eleição' : 'Prepare a primeira eleição'}</h2>
          <p class="sub">
            {portal.enrolled
              ? portal.enrolled +
                (portal.enrolled === 1
                  ? ' estudante ativo na escola.'
                  : ' estudantes ativos na escola.')
              : 'Comece pela lista de estudantes ou crie um rascunho.'}
          </p>
          <div class="actions">
            {#if !portal.enrolled}<a
                class="primary"
                href={'/painel/' + school.id + '/estudantes?importar'}
              >
                <FileUp size={18} />Importar estudantes
              </a>{/if}
            {@render draft(!portal.enrolled)}
          </div>
        </div>
        <img src="/urna-painel.svg" alt="" />
      </section>
    {:else if election.legacy && ['participacao', 'eleitores'].includes(section)}
      <section class="card rows">
        {#each data.attendance as row}
          <div class="row">
            <div class="grow">
              <strong>{row.name}</strong><small>{row.present ? 'Presente' : 'Presença pendente'}</small>
            </div>
            {#if section === 'participacao'}<button
                class="link"
                disabled={busy}
                onclick={() => mark(row)}
              >
                {row.present ? 'Desfazer presença' : 'Marcar presença'}
              </button>{/if}
          </div>
        {:else}<p class="row">Nenhuma presença registrada.</p>{/each}
      </section>
    {:else if specific && election.phase === 'draft'}
      <section class="card blank">
        <Vote size={35} />
        <h2>{election.title}</h2>
        <p class="sub">Esta seção fica disponível após a abertura do primeiro turno.</p>
        <a class="primary" href={workspace(school.id, election)}>
          Continuar preparação <ArrowRight size={18} />
        </a>
      </section>
    {:else if section === 'relatorios' && data.reports}
      <Reports school={school.id} {election} {...data.reports} />
    {:else if portal.summary}
      <ElectionOverview
        {election}
        school={school.id}
        summary={portal.summary}
        enrolled={portal.enrolled}
        active={current.find((e) => e.phase === 'open' && e.id !== election.id)}
      />
    {/if}
  {/if}
</main>

<style>
  main {
    padding: clamp(20px, 3.7svh, 42px) 0 48px;
    overflow-wrap: anywhere;
  }
  .archives .row {
    flex-wrap: wrap;
    gap: 24px;
    padding: clamp(18px, 2.4vw, 30px);
  }
  .archives .grow {
    flex: 1 1 208px;
  }
  .archives h2 {
    font-size: clamp(1.14rem, 1.6vw, 1.4rem);
    letter-spacing: -0.04em;
    margin: 9px 0 1px;
  }
  .archive-state,
  .archive-links,
  .turnout-link span {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .archive-state {
    color: var(--accent-dark);
    font-size: 13px;
    font-weight: 650;
  }
  .archive-state.mismatch {
    color: var(--warning);
  }
  time {
    border-left: 1px solid var(--edge);
    color: var(--muted);
    padding-left: 10px;
    margin-left: 4px;
    font-weight: 450;
  }
  .turnout-link {
    width: clamp(166px, 16vw, 210px);
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    min-height: 44px;
    gap: 6px;
    color: var(--muted);
    font-size: 14px;
  }
  .turnout-link:hover span {
    color: var(--teal);
    text-decoration: underline;
  }
  .turnout-link span {
    justify-content: space-between;
  }
  .turnout-link .see-list {
    justify-content: flex-end;
    color: var(--accent-dark);
    font-size: 13px;
    font-weight: 600;
    gap: 4px;
  }
  .turnout-link b {
    color: var(--teal);
    font-size: 16px;
  }
  progress {
    width: 100%;
    height: 7px;
    border: 0;
    appearance: none;
    border-radius: 9px;
    background: var(--soft);
    overflow: hidden;
  }
  progress::-webkit-progress-bar {
    background: var(--soft);
  }
  progress::-webkit-progress-value {
    background: var(--teal);
    border-radius: 9px;
  }
  progress::-moz-progress-bar {
    background: var(--teal);
    border-radius: 9px;
  }
  .archive-links {
    gap: 18px;
    margin-left: auto;
  }
  .archives .archive-links a {
    font-size: 14px;
    min-height: 44px;
  }
  @media (max-width: 660px) {
    .archives .row {
      gap: 12px;
    }
    .archive-links,
    .archives .turnout-link {
      width: 100%;
      justify-content: space-between;
    }
    .archive-links {
      border-top: 1px solid var(--edge);
      padding-top: 14px;
      gap: 6px;
    }
  }
  .heading {
    margin-bottom: clamp(16px, 2.6svh, 27px);
    flex-wrap: wrap;
    gap: 10px;
  }
  h1 {
    font-size: clamp(1.72rem, 2.65vw, 2.3rem);
    letter-spacing: -0.052em;
  }
  .start {
    padding: clamp(26px, 4.4vw, 60px);
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    background: var(--feature);
  }
  .start img {
    width: 30%;
    max-width: 260px;
  }
  .start h2 {
    font-size: clamp(1.7rem, 3vw, 2.6rem);
    text-wrap: balance;
  }
  .actions {
    display: flex;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 25px;
  }
  .settings {
    padding: clamp(20px, 3vw, 36px);
    padding-bottom: 10px;
  }
  .settings h2 {
    font-size: 1.3rem;
    letter-spacing: -0.035em;
  }
  .defaults {
    margin-top: 18px;
  }
  .defaults form {
    margin-bottom: 0;
  }
  .defaults p {
    font-size: 0.93rem;
    margin: 6px 0 4px;
  }
  .defaults small {
    color: var(--teal);
    flex-shrink: 0;
  }
  .edit button {
    flex-shrink: 0;
  }
  .edit {
    align-items: stretch;
  }
  .settings form {
    margin-bottom: 25px;
  }
  .shortcut {
    padding: 18px 0;
    width: 100%;
    border-top: 1px solid var(--edge);
    justify-content: flex-start;
    text-align: left;
    gap: 15px;
  }
  .shortcut:hover,
  .shortcut :global(svg),
  .blank :global(svg) {
    color: var(--accent);
  }
  .shortcut small {
    font-weight: 450;
  }
  .blank {
    padding: clamp(30px, 6vw, 85px) 20px;
    text-align: center;
  }
  .blank h2 {
    margin-top: 12px;
  }
  .blank a {
    margin-top: 22px;
  }
  .blank a :global(svg) {
    color: white;
  }
  .choose {
    font-size: 1rem;
    color: var(--muted);
    font-weight: 550;
    margin-bottom: 15px;
    letter-spacing: 0;
  }
  @media (max-width: 800px) {
    main {
      padding-top: 14px;
    }
    .heading {
      margin-bottom: 12px;
    }
    h1 {
      font-size: clamp(1.24rem, 4.2vw, 1.6rem);
    }
    .start img {
      display: none;
    }
    .edit {
      flex-wrap: wrap;
    }
    .actions > a,
    .actions form,
    .actions button {
      width: 100%;
    }
  }
</style>
