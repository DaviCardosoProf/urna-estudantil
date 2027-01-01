<script lang="ts">
  import {
    ArrowRight,
    ArrowLeft,
    Check,
    CheckCircle2,
    UsersRound,
    Trophy,
    History,
    FileDown,
    Archive,
    AlertTriangle,
    Monitor,
    Play,
    ChevronRight,
    Scale,
    RefreshCw,
  } from '@lucide/svelte';
  import { schoolPage } from './navigation';
  import Dialog from './Dialog.svelte';
  import Emblem from './Emblem.svelte';
  import VoteBreakdown from './VoteBreakdown.svelte';
  import Turnout from './Turnout.svelte';
  import { ruleNames } from './preparation';
  import { outcomes, roundName, type Resolution, type Report } from './results';
  import type { Control, Station } from './polling';
  let {
    info,
    busy,
    send,
    roll,
    devices,
  }: {
    info: Station;
    busy: boolean;
    send: (action: Control) => Promise<void>;
    roll: () => void;
    devices: () => void;
  } = $props();
  let reports = $derived(info.reports ?? []);
  let current = $derived(info.tally ?? reports.at(-1));
  let plan = $derived(current?.plan);
  let stats = $derived(info.totals ?? current);
  let mismatch = $derived(!!stats && stats.received !== stats.present);
  let finished = $derived(!!info.finished);
  let waiting = $derived(!!info.waiting);
  let final = $derived(finished ? reports.at(-1) : undefined);
  let archive = $derived(info.phase === 'archived');
  let selected = $state<string[]>([]);
  let modal = $state<'archive' | 'mismatch' | ''>('');
  let detail = $state(-1);
  let rounds = $derived(info.tally ? [...reports, info.tally] : reports);
  let preview = $derived(detail >= 0 ? rounds[detail] : null);
  let choose = $derived(!finished && !waiting && plan?.kind === 'choose');
  let need = $derived(choose ? (plan?.slots ?? 1) : 0);
  let winner = $derived(final?.winner ?? (!finished && !waiting ? plan?.winner : undefined));
  let repeat = $derived(!finished && !waiting && (plan?.kind === 'empty' || plan?.kind === 'equal'));
  let next = $derived(
    !finished &&
      !waiting &&
      (plan?.kind === 'runoff' || plan?.kind === 'tie' || (choose && plan?.qualify)),
  );
  let canStart = $derived(info.canLaunch);
  let hasDecision = $derived(!finished && !waiting && !mismatch && !!plan);
  let visibleSlates = $derived((info.slates ?? []).filter((s) => plan?.candidates?.includes(s.id)));
  let recorded = $derived(reports[detail]);
  let leader = $derived(slate(winner));
  let winningCount = $derived(
    current?.scores?.find((x) => x.slate === winner && x.kind !== 'reject')?.votes,
  );
  const countLabel = $derived(winningCount === 1 ? 'voto na chapa' : 'votos na chapa');
  const rule = $derived(
    info.rules
      ? info.slates?.length === 1
        ? ruleNames[info.rules.single]
        : ruleNames[info.rules.victory]
      : '',
  );
  let message = $derived.by(() => {
    if (finished)
      return final?.outcome === 'mismatch'
        ? 'Eleição inconclusiva'
        : winner
          ? final?.outcome === 'external'
            ? 'Eleita por desempate'
            : 'Chapa eleita'
          : final
            ? 'Sem vencedora'
            : 'Resultado confirmado';
    if (waiting) return 'Próxima votação pronta';
    if (mismatch) return 'Confira a chamada';
    if (!plan) return 'Votação encerrada';
    switch (plan.kind) {
      case 'runoff':
        return 'Vamos ao 2º turno';
      case 'tie':
        return plan.qualify ? 'Empate pela classificação' : 'Empate pela vitória';
      case 'choose':
        return plan.qualify
          ? need === 2
            ? 'Escolha as duas finalistas'
            : 'Escolha a finalista'
          : 'Escolha a vencedora';
      case 'winner':
        return 'Resultado da votação';
      case 'empty':
        return 'Nenhum voto válido';
      case 'rejected':
        return 'Chapa única rejeitada';
      case 'equal':
        return 'Empate na aprovação';
      default:
        return 'Em conferência';
    }
  });
  function slate(id?: string) {
    return info.slates?.find((s) => s.id === id);
  }
  const names = (ids?: string[]) =>
    info.slates
      ?.filter((s) => ids?.includes(s.id))
      .map((s) => s.name)
      .join(' e ');
  function pick(id: string) {
    if (selected.includes(id)) selected = selected.filter((i) => i !== id);
    else if (need === 1) selected = [id];
    else if (selected.length < need) selected = [...selected, id];
  }
  async function act(operation: Resolution) {
    if (busy || !info.round) return;
    modal = '';
    await send({
      action: 'settle',
      operation,
      round: info.round,
      present: info.totals?.present ?? 0,
      selected: choose ? [...selected] : [],
    });
  }
  const date = (value: string) =>
    new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(value));
  const reason = (r: Report) => outcomes[r.outcome] + (r.winner ? ' · ' + slate(r.winner)?.name : '');
</script>

{#if preview}
  <div class="line back">
    <button
      class="link"
      onclick={() => {
        detail = -1;
        window.scrollTo(0, 0);
      }}
    >
      <ArrowLeft size={17} />Resumo
    </button>
    <span>Rodada {detail + 1} de {rounds.length}</span>
  </div>
  <section class="card board">
    <div class="line boardHead">
      <h2>{roundName(preview.mode, preview.number)}</h2>
      {#if recorded}<small>{date(recorded.at)}</small>{/if}
    </div>
    {#if preview.scores && preview.plan.kind !== 'mismatch'}
      <VoteBreakdown rows={preview.scores} total={preview.received} slates={info.slates} />
      {#if rule}<p class="note">{rule}</p>{/if}
    {:else}
      <p class="note">{preview.received} cédulas · {preview.present} presenças</p>
    {/if}
    {#if recorded}
      <p class="decision">{reason(recorded)}</p>
      {#if recorded.selected.length}<p class="note">
          Critério da escola · {names(recorded.selected)}
        </p>{/if}
      {#if recorded.next}<p class="note">Próxima cédula · {names(recorded.next.ids)}</p>{/if}
      {#if recorded.outcome === 'mismatch'}<p class="note">
          A diferença entre cédulas e presenças foi preservada.
        </p>{/if}
    {/if}
  </section>
  {#if rounds.length > 1}<div class="line pager">
      <button class="link" disabled={detail === 0} onclick={() => detail--}>
        <ArrowLeft size={16} />Anterior
      </button>
      <button class="link" disabled={detail === rounds.length - 1} onclick={() => detail++}>
        Próxima<ArrowRight size={16} />
      </button>
    </div>{/if}
{:else}
  <section class={['card result', { won: !!winner, warn: mismatch }]}>
    <div class="intro">
      <div class="kicker">
        {#if archive}<Archive size={16} />Histórico · {info.year}
        {:else if finished}<CheckCircle2 size={16} />Resultado confirmado
        {:else}<Scale size={16} />{roundName(info.mode, info.number)} · {mismatch
            ? 'Conferência'
            : 'Apuração'}{/if}
      </div>
      <h2>{message}</h2>
      {#if winner}
        {#if leader}<div class="winner">
            <Emblem avatar={leader.avatar} number={leader.number} size="clamp(86px,14vh,124px)" />
            <div>
              <span>Chapa {String(leader.number).padStart(2, '0')}</span><strong>{leader.name}</strong>
            </div>
          </div>{/if}
      {/if}
      {#if mismatch && stats}
        <p>
          {stats.received}
          {stats.received === 1 ? 'cédula' : 'cédulas'} e {stats.present}
          {stats.present === 1 ? 'presença' : 'presenças'}. {finished
            ? 'A diferença foi preservada. Nenhuma chapa foi declarada vencedora.'
            : 'A apuração está bloqueada até os totais coincidirem.'}
        </p>
      {:else if finished}
        {#if final && !winner}<p>{reason(final)}</p>{/if}
        {#if final}<p>
            {#if info.archivedAt && date(info.archivedAt) === date(final.at)}
              Confirmado e arquivado em {date(final.at)}
            {:else}
              Confirmado em {date(final.at)}{#if info.archivedAt}{' · Arquivado em ' +
                  date(info.archivedAt)}{/if}
            {/if}
          </p>{/if}
      {:else if waiting}
        <p>
          {info.nextMode
            ? roundName(info.nextMode, (info.number ?? 1) + 1)
            : 'Próxima votação preparada.'}
        </p>
      {:else if plan}
        {#if choose}
          <p>
            {#if plan.reserved?.length}{names(plan.reserved) + ' já se classificou. '}{/if}Aplique o
            critério da escola. O placar original será mantido.
          </p>
        {:else if plan.kind === 'runoff'}
          <p>Sem maioria absoluta. As duas chapas mais votadas disputam o segundo turno.</p>
        {:else if plan.kind === 'tie'}
          <p>
            {#if plan.reserved?.length}{names(plan.reserved) + ' já se classificou. '}{/if}Somente as
            chapas empatadas disputam {plan.qualify
              ? plan.slots === 2
                ? 'as duas vagas'
                : 'a vaga restante'
              : 'a vitória'}.
          </p>
        {:else if repeat}
          <p>Você pode repetir esta votação ou concluir sem vencedora.</p>
        {:else if plan.kind === 'rejected'}
          <p>A eleição termina sem vencedora. A rejeição não permite repetir a votação.</p>
        {:else if winner}
          <p>{current?.valid} {current?.valid === 1 ? 'voto válido' : 'votos válidos'} · {rule}</p>
        {/if}
      {:else}<p>Confira as presenças antes de confirmar o resultado.</p>{/if}
      {#if !waiting && !finished && visibleSlates.length > 0}
        <div class="candidates">
          {#each visibleSlates as c}
            {#if choose}
              <button
                class="entry"
                aria-pressed={selected.includes(c.id)}
                disabled={busy || (need > 1 && selected.length === need && !selected.includes(c.id))}
                onclick={() => pick(c.id)}
              >
                <Emblem number={c.number} avatar={c.avatar} size="48px" />{String(c.number).padStart(
                  2,
                  '0',
                )} · {c.name}
                {#if selected.includes(c.id)}<Check size={18} />{/if}
              </button>
            {:else}
              <div class="entry">
                <Emblem number={c.number} avatar={c.avatar} size="45px" />{c.name}
              </div>
            {/if}
          {/each}
        </div>
      {/if}
      {#if !finished && (waiting || next || repeat) && !info.canLaunch}<p class="notice">
          {info.occupied
            ? 'A escola já tem outra votação em andamento.'
            : 'Autorize uma urna para abrir a próxima votação.'}
        </p>{/if}
      {#if !archive}
        <div class="cta">
          {#if finished}
            <button class="primary" disabled={busy} onclick={() => (modal = 'archive')}>
              <Archive size={19} />Arquivar eleição
            </button>
          {:else if mismatch}
            {#if info.attendanceOpen}<button class="primary" onclick={roll}>
                <UsersRound size={18} />Conferir presenças
              </button>{/if}
            <button class="link" disabled={busy} onclick={() => (modal = 'mismatch')}>
              Arquivar como inconclusiva
            </button>
          {:else if waiting}
            <button class="primary" disabled={busy || !info.canLaunch} onclick={() => act('launch')}>
              <Play size={19} />Abrir votação
            </button>
          {:else if hasDecision}
            {#if next || repeat}
              <button
                class="primary"
                disabled={busy || selected.length !== need}
                onclick={() => act(canStart ? 'advance' : 'prepare')}
              >
                {#if repeat}<RefreshCw size={17} />{canStart
                    ? 'Repetir votação'
                    : 'Preparar nova votação'}
                {:else}<Play size={18} />{!canStart
                    ? 'Preparar próxima votação'
                    : plan?.kind === 'tie'
                      ? 'Abrir desempate'
                      : choose
                        ? 'Confirmar e abrir 2º turno'
                        : 'Abrir 2º turno'}{/if}
              </button>
            {/if}
            {#if !next}
              <button
                class={repeat ? 'secondaryAction' : 'primary'}
                disabled={busy || selected.length !== need}
                onclick={() => act('finish')}
              >
                <Check size={19} />{repeat ? 'Arquivar sem vencedora' : 'Confirmar e arquivar'}
              </button>
              <button
                class="link"
                disabled={busy || selected.length !== need}
                onclick={() => act('confirm')}
              >
                {repeat ? 'Concluir sem vencedora' : 'Apenas confirmar'}
              </button>
            {/if}
          {/if}
        </div>
        {#if hasDecision && !next}<small>
            Você também pode confirmar agora e arquivar depois.
          </small>{/if}
      {/if}
    </div>
    {#if stats && (mismatch || (winner && winningCount != null))}
      <div class="stamp">
        {#if mismatch}<AlertTriangle size={47} />{:else}<Trophy size={58} />{/if}
        <strong>{mismatch ? Math.abs(stats.received - stats.present) : winningCount}</strong>
        <span>
          {mismatch ? 'Diferença' : countLabel}
        </span>
      </div>
    {/if}
  </section>
  {#if stats}
    <section class="card totals" aria-label="Totais do turno">
      <Turnout {stats} />
    </section>
  {/if}
  <div class="shortcuts">
    {#if reports.length}
      <a class="card jump" href={schoolPage(info.school, 'relatorios', info.id)}>
        <FileDown size={22} /><span>
          Relatórios<small>
            {finished && !mismatch ? 'Resultado e presenças' : 'Presenças por turno'}
          </small>
        </span><ChevronRight size={18} />
      </a>
    {/if}
    {#if rounds.length && (!mismatch || (rounds.length > 1 && finished))}
      <button
        class="card jump"
        onclick={() => {
          detail = rounds.length - (mismatch ? 2 : 1);
          window.scrollTo(0, 0);
        }}
      >
        <History size={23} /><span>
          {rounds.length > 1 ? 'Ver rodadas e votos' : 'Ver placar'}<small>
            {rounds.length === 1 ? 'Contagem por opção' : rounds.length + ' rodadas'}
          </small>
        </span><ChevronRight size={18} />
      </button>
    {/if}
    {#if info.attendanceOpen && !mismatch}<button class="card jump" onclick={roll}>
        <UsersRound size={22} /><span>Chamada<small>Conferir presenças</small></span><ChevronRight
          size={18}
        />
      </button>{/if}
    {#if !finished && (next || repeat || waiting || !info.totals)}
      <button class="card jump" onclick={devices}>
        <Monitor size={22} /><span>Urnas<small>Gerenciar dispositivos</small></span><ChevronRight
          size={18}
        />
      </button>
    {/if}
  </div>
{/if}
{#if modal}
  <Dialog
    title={modal === 'mismatch' ? 'Arquivar sem resultado?' : 'Arquivar eleição?'}
    close={() => (modal = '')}
  >
    <p>
      {modal === 'mismatch'
        ? 'A eleição ficará inconclusiva. A diferença entre cédulas e presenças será mantida. Não haverá vencedora.'
        : 'O resultado confirmado e os totais de cada rodada serão preservados.'}
    </p>
    <p>As urnas perderão a autorização para esta eleição.</p>
    <button
      class="primary wide"
      disabled={busy}
      onclick={() => act(modal === 'mismatch' ? 'inconclusive' : 'archive')}
    >
      {modal === 'mismatch' ? 'Arquivar como inconclusiva' : 'Arquivar'}
    </button>
    <button class="link under" onclick={() => (modal = '')}>Voltar</button>
  </Dialog>
{/if}

<style>
  .result,
  .board {
    padding: clamp(22px, 3.6vw, 42px);
    margin-top: 19px;
  }
  .result {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 28px;
    overflow: hidden;
    background: var(--feature);
  }
  .result.won {
    background: linear-gradient(115deg, white, var(--success-bg));
  }
  .intro {
    min-width: 0;
    flex: 1;
  }
  .kicker,
  .cta,
  .winner,
  .candidates,
  .entry,
  .jump,
  .shortcuts,
  .pager,
  .boardHead {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .kicker,
  .boardHead,
  .cta,
  .candidates,
  .shortcuts {
    flex-wrap: wrap;
  }
  .result h2 {
    font-size: clamp(26px, 3vw, 38px);
    margin: 13px 0;

    line-height: 1.09;
  }
  .winner {
    gap: 22px;
    margin: 22px 0;
  }
  .winner strong {
    font: 900 clamp(26px, 3vw, 37px)/1.03 var(--headline);
    display: block;
    letter-spacing: -0.045em;
  }
  .winner span,
  .decision {
    color: var(--accent);
    font-weight: 800;
  }
  p {
    color: var(--muted);
    line-height: 1.46;
    max-width: 580px;
    margin: 13px 0;
  }
  .stamp {
    position: relative;
    flex: none;
    display: grid;
    place-items: center;
    align-content: center;
    width: 193px;
    height: 193px;
    gap: 4px;
    border-radius: 50%;
    background: var(--surface);
    box-shadow:
      0 0 0 7px #fff7,
      var(--shade);
    margin-right: 16px;
    color: var(--success);
  }
  .stamp strong {
    font: 750 36px var(--headline);
    line-height: 1.05;
    color: var(--ink);
  }
  .stamp span {
    font-size: 14px;
    color: var(--muted);
  }
  .won .stamp,
  .warn .stamp,
  .notice {
    color: var(--accent);
  }
  .cta:not(:empty),
  .shortcuts,
  .candidates,
  .pager {
    margin-top: 24px;
  }
  .cta {
    gap: 17px;
  }
  .cta .link {
    font-size: 15px;
  }
  .result small {
    margin-top: 15px;
    display: block;
    font-size: 14px;
  }
  .entry {
    align-items: center;
    font-weight: 750;
    border-radius: 16px;
    padding: 10px 16px;
    background: var(--surface);
    border: 1px solid var(--edge);
    max-width: 100%;
    text-align: left;
  }
  .entry[aria-pressed='true'],
  button.entry:hover,
  .jump:hover {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
  }
  .jump {
    flex: 1 1 200px;
    padding: 18px;
    justify-content: space-between;
    text-align: left;
    color: var(--accent);
  }
  .jump span {
    flex: 1;
    font: 800 19px var(--headline);
    color: var(--ink);
  }
  .jump small {
    display: block;
    margin-top: 4px;
    font: 500 15px var(--headline);
  }
  .totals {
    padding: 21px clamp(16px, 3vw, 32px);
    margin-top: 16px;
    container-type: inline-size;
  }
  .winner > div {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .warn .stamp {
    color: var(--warning);
  }
  .back,
  .note {
    font-size: 16px;
    color: var(--muted);
    margin-top: 22px;
  }
  .decision {
    margin-bottom: 0;
  }
  @container (max-width: 715px) {
    .result {
      display: grid;
      gap: 14px;
      padding: 20px;
      grid-template-columns: minmax(0, 1fr);
    }
    .stamp {
      width: 100%;
      height: auto;
      min-height: 56px;
      display: flex;
      border-radius: 14px;
      gap: 10px;
      justify-content: center;
      box-shadow: none;
      margin: 0;
      background: #ffffffb3;
    }
    .stamp :global(svg) {
      width: 25px;
      height: 25px;
    }
    .stamp strong {
      font-size: 25px;
    }
    .winner :global(.seal) {
      width: 65px;
      height: 65px;
    }
    .winner strong {
      font-size: 24px;
    }
    .cta {
      gap: 8px;
    }
    .cta .link {
      line-height: 1.25;
    }
    .intro {
      display: contents;
    }
    .result .kicker,
    .result h2,
    .result .winner,
    .result p,
    .result small,
    .result .cta {
      margin: 0;
    }
    .result .kicker {
      grid-row: 1;
    }
    .result h2 {
      grid-row: 2;
    }
    .result .winner {
      grid-row: 3;
    }
    .result.won .stamp {
      grid-row: 4;
    }
    .result .cta {
      margin-top: 5px;
    }
    .winner {
      gap: 15px;
    }
    .cta {
      flex-direction: column;
    }
    .cta button {
      width: 100%;
      min-height: 43px;
    }
    .entry {
      width: 100%;
      justify-content: flex-start;
    }
    .shortcuts {
      gap: 12px;
      margin-top: 16px;
    }
    .jump {
      flex-basis: 100%;
    }
    .note {
      font-size: 15px;
    }
    .back {
      font-size: 14px;
    }
  }
  @media (min-width: 1100px) and (max-height: 770px) {
    .result,
    .board {
      padding: 24px 30px;
    }
    .boardHead {
      margin: 0;
    }
    .winner {
      margin: 15px 0;
    }
    .cta:not(:empty),
    .shortcuts,
    .candidates {
      margin-top: 16px;
    }
    .jump {
      padding: 13px 16px;
    }
    .result h2 {
      margin: 8px 0;
    }
  }
</style>
