<script lang="ts">
  import { goto } from '$app/navigation';
  import {
    ArrowLeft,
    ArrowRight,
    Download,
    FileText,
    Table2,
    ClipboardList,
    ShieldCheck,
    History,
    LockKeyhole,
    LoaderCircle,
  } from '@lucide/svelte';
  import Attendance from './Attendance.svelte';
  import Turnout from './Turnout.svelte';
  import { reportBase, roundLabel, type ReportRound, type Presence } from './reports';
  import { schoolPage, workspace, type Edition } from './navigation';
  let {
    school,
    election,
    rounds,
    current,
    rows,
  }: {
    school: string;
    election: Edition;
    rounds: ReportRound[];
    current?: ReportRound;
    rows: Presence[] | null;
  } = $props();
  const base = $derived(reportBase(school, election.id));
  const path = $derived(schoolPage(school, 'relatorios', election.id));
  const last = $derived(rounds.at(-1));
  const mismatch = $derived(last?.outcome === 'mismatch');
  const ready = $derived(election.finished && last?.confirmed && !mismatch);
  const query = $derived('?turno=' + current?.id);
  const turnLink = (id: string) => path + '&turno=' + id;
  const inArchive = $derived(election.phase === 'archived');
  let pending = $state(''),
    problem = $state('');
  async function download(event: MouseEvent, url: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (pending) return;
    pending = url;
    problem = '';
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(30000) });
      if (!res.ok || !res.headers.get('content-disposition')?.includes('attachment')) {
        problem =
          res.status === 409
            ? 'O turno mudou. Atualize os relatórios.'
            : 'Não foi possível baixar o arquivo. Confira o acesso à eleição.';
        return;
      }
      const blob = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.download =
        res.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'relatorio';
      a.href = blob;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blob), 30000);
    } catch {
      problem = 'Falha no download. Confira sua conexão e tente novamente.';
    } finally {
      pending = '';
    }
  }
</script>

{#snippet save(file: string, label: string, primary = false)}
  <a
    class={primary ? 'primary' : 'secondaryAction'}
    aria-label={label}
    aria-disabled={!!pending}
    href={base + file}
    download
    onclick={(e) => download(e, base + file)}
  >
    {#if pending === base + file}<LoaderCircle class="loading" size={17} />Baixando…{:else}<Download
        size={17}
      />Baixar {primary ? 'PDF' : 'CSV'}{/if}
  </a>
{/snippet}
<div class="reports">
  {#if problem}<p class="alert" role="alert">{problem}</p>{/if}
  {#if current}
    {#if rows}
      <div class="reportLine">
        <a class="link" href={turnLink(current.id)}><ArrowLeft size={17} />Voltar aos relatórios</a>
        {@render save('presencas.csv' + query, 'Baixar lista de presença')}
      </div>
      <h2>Lista de presença</h2>
      <p class="muted">{election.title} · {roundLabel(current)}</p>
    {:else}
      <section class="card report">
        <div class="intro">
          <div class="kicker">
            <FileText size={17} />{ready
              ? 'Resultado confirmado'
              : mismatch
                ? 'Eleição inconclusiva'
                : 'Resultado da eleição'}
          </div>
          <h2>{election.title}</h2>
          <p>
            {ready
              ? 'O PDF reúne a apuração de todos os turnos.'
              : mismatch
                ? 'A divergência foi preservada. Não há resultado confirmado.'
                : 'O PDF ficará disponível ao confirmar o resultado.'}
          </p>
          <div class="buttons">
            {#if ready}{@render save('resultado.pdf', 'Baixar resultado em PDF', true)}{/if}
            <a class="link" href={workspace(school, election)}>
              {election.phase === 'open'
                ? 'Acompanhar votação'
                : election.finished
                  ? 'Ver resultado'
                  : 'Ir à conferência'}<ArrowRight size={16} />
            </a>
          </div>
        </div>
        <div class="paper" aria-hidden="true"><FileText size={74} strokeWidth={1.35} /><b>PDF</b></div>
      </section>
    {/if}
    {#if rounds.length > 1 || !rows}<div class="reportLine turn">
        {#if rounds.length > 1}
          <select
            aria-label="Selecionar turno"
            value={current.id}
            onchange={(e) => goto(turnLink(e.currentTarget.value) + (rows ? '&lista=1' : ''))}
          >
            {#each rounds as r}<option value={r.id}>Rodada {r.number} · {roundLabel(r)}</option>{/each}
          </select>
        {:else if !rows}<h3>{roundLabel(current)}</h3>{/if}
        {#if !rows}<span class="status">
            {#if current.confirmed}<LockKeyhole size={15} />Lista consolidada{:else}Dados provisórios{/if}
          </span>{/if}
      </div>{/if}
    {#if rows}
      {#key current.id}<Attendance snapshot={{ round: current, rows }} />{/key}
    {:else}
      <section class="card files">
        <div class="summary"><Turnout stats={current} /></div>
        <div class="file">
          <span class="tile"><Table2 size={22} /></span>
          <div class="grow">
            <h3>Participação por turma</h3>
            <small>Aptos, presenças, ausências e percentual.</small>
          </div>
          {@render save('participacao.csv' + query, 'Baixar participação por turma')}
        </div>
        <div class="file">
          <span class="tile blue"><ClipboardList size={22} /></span>
          <div class="grow">
            <h3>Lista de presença</h3>
            <small>Estudantes, turmas e presenças.</small>
          </div>
          <div class="buttons">
            <a class="link" data-sveltekit-preload-data="off" href={turnLink(current.id) + '&lista=1'}>
              Consultar lista
            </a>
            {@render save('presencas.csv' + query, 'Baixar lista de presença')}
          </div>
        </div>
      </section>
    {/if}
    <div class="reportLine foot">
      <span><ShieldCheck size={17} />A lista nominal não identifica votos.</span>
      {#if inArchive}<a class="link" href={schoolPage(school, 'historico', election.id)}>
          <History size={16} />Histórico
        </a>{/if}
    </div>
  {:else}
    <section class="card report">
      <div>
        <h2>{election.title}</h2>
        <p>Não há turnos com registros de presença para esta edição.</p>
      </div>
    </section>
  {/if}
</div>

<style>
  .reports {
    container-type: inline-size;
    overflow-wrap: anywhere;
  }
  .muted {
    margin-bottom: 16px;
  }
  .reportLine,
  .buttons,
  .report,
  .file,
  .status,
  .foot span {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .reportLine,
  .report {
    justify-content: space-between;
  }
  .report {
    background: var(--feature);
    padding: clamp(22px, 4cqw, 38px);
  }
  .intro {
    min-width: 0;
  }
  .report h2 {
    font-size: clamp(24px, 3.3cqw, 33px);
    letter-spacing: -0.05em;
  }
  .kicker {
    margin-bottom: 11px;
    letter-spacing: 0.08em;
  }
  p {
    color: var(--muted);
    font-size: 15px;
    margin-top: 9px;
  }
  .report .buttons {
    margin-top: 20px;
    gap: 18px;
  }
  .paper {
    margin: 0 5%;
    color: var(--accent);
    position: relative;
    transform: rotate(7deg);
    background: white;
    flex: none;
    border: 1px solid #d7daf9;
    padding: 16px;
    border-radius: 21px;
    box-shadow: var(--shadow-raised);
  }
  .paper b {
    position: absolute;
    right: 7px;
    bottom: 15px;
    letter-spacing: 0.08em;
    font-size: 12px;
    background: var(--accent);
    color: white;
    padding: 4px 9px;
    border-radius: 7px;
  }
  .reportLine,
  .buttons {
    flex-wrap: wrap;
  }
  .reportLine {
    margin-bottom: 16px;
  }

  .turn {
    margin: 23px 0 13px;
  }
  h3 {
    font-size: 17px;
    letter-spacing: -0.025em;
    margin: 0;
  }
  .turn > h3 {
    font-size: 20px;
  }
  .status,
  .foot {
    color: var(--muted);
    font-weight: 540;
    font-size: 14px;
    gap: 7px;
  }
  .foot {
    margin: 17px 0;
  }
  .foot span {
    gap: 7px;
  }
  select {
    font-weight: 620;
    width: min(100%, 355px);
    font-size: 15px;
    height: 44px;
  }
  .summary {
    padding: 21px 3cqw;
    container-type: inline-size;
  }
  .file {
    padding: 19px 3cqw;
    border-top: 1px solid var(--edge);
  }
  .tile {
    height: 45px;
    width: 45px;
    background: var(--teal-soft);
    color: var(--teal);
    border-radius: 14px;
    display: grid;
    place-items: center;
    flex: none;
  }
  .tile.blue {
    background: var(--subtle);
    color: var(--accent);
  }
  .file small {
    margin-top: 3px;
    font-size: 14px;
  }
  a.secondaryAction,
  .link {
    font-size: 14px;
  }
  a.secondaryAction {
    padding: 9px 15px;
    min-height: 42px;
  }
  [aria-disabled='true'] {
    opacity: 0.65;
    cursor: wait;
  }
  @container (max-width:705px) {
    .file {
      flex-wrap: wrap;
      padding: 17px;
    }
    .file .grow {
      flex: 1 1 calc(100% - 63px);
    }
    .file .buttons {
      width: 100%;
      justify-content: space-between;
    }
    .summary {
      padding: 18px;
    }
    .paper {
      display: none;
    }
  }
  @container (max-width:460px) {
    .report .buttons {
      gap: 14px;
    }
    .report .buttons a {
      width: 100%;
    }
    .buttons {
      gap: 8px;
    }
    .file > a.secondaryAction {
      width: 100%;
    }
    .file :global(a.secondaryAction) {
      padding: 9px 12px;
    }
    .file h3 {
      font-size: 16px;
    }
    .file small {
      font-size: 13px;
    }
    .kicker {
      font-size: 11px;
    }
    .turn {
      gap: 6px;
    }
    .file {
      gap: 12px;
    }
  }
</style>
