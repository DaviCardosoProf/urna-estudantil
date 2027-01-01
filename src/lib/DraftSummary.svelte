<script lang="ts">
  import {
    Flag,
    CircleCheck,
    CircleAlert,
    UsersRound,
    ArrowRight,
    ChevronRight,
    Vote,
    SlidersHorizontal,
    Monitor,
    Play,
    FileUp,
    Plus,
  } from '@lucide/svelte';
  import { goto } from '$app/navigation';
  import { schoolPage } from './navigation';
  import { sameRules, ruleNames, type preparationStatus } from './preparation';
  import type { Draft } from './server/preparation';
  let {
    draft,
    status,
    open,
    rosterUrl,
    begin,
    busy,
  }: {
    draft: Draft;
    status: ReturnType<typeof preparationStatus>;
    open: (
      section: 'slates' | 'new' | 'ballot' | 'voters' | 'rules' | 'missing' | 'devices' | 'pair',
    ) => void;
    rosterUrl: string;
    begin: () => void;
    busy: boolean;
  } = $props();
  let ready = $derived(draft.station.ready);
  let step = $derived(
    status.next === 'ready'
      ? !ready?.devices
        ? 'devices'
        : ready.occupied
          ? 'occupied'
          : 'ready'
      : status.next,
  );
  let headline = $derived(
    {
      add: 'Cadastre a primeira chapa',
      review: status.pending === 1 ? 'Uma chapa para revisar' : status.pending + ' chapas para revisar',
      import: 'Importe os estudantes',
      missing: status.missing === 1 ? 'Falta um RA' : status.missing + ' cadastros sem RA',
      filter: 'Escolha os eleitores',
      ready: 'Tudo pronto para votar',
      devices: 'Conecte uma urna',
      occupied: 'Outra votação em curso',
    }[step],
  );
  let detail = $derived(
    {
      add: 'O número da chapa já vem preenchido. Você pode alterá-lo.',
      review: 'Confira os dados das chapas pendentes antes de aprovar.',
      import: 'Importe a lista da escola. Os estudantes ativos entram automaticamente.',
      missing: 'A escola exige RA ou matrícula. Confira os cadastros pendentes.',
      filter: 'A seleção atual não inclui nenhum estudante.',
      ready: 'Ao abrir, a lista de eleitores e as regras ficam fixas.',
      devices: 'Autorize o aparelho que vai receber os votos.',
      occupied: 'Aguarde o encerramento da votação em andamento nesta escola.',
    }[step],
  );
  const devices = $derived(ready?.devices ?? 0);
  const votersOK = $derived(!status.missing && status.eligible > 0);
  const slatesOK = $derived(!status.pending && status.approved.length > 0);
  const completed = $derived(Number(slatesOK) + Number(votersOK) + Number(devices > 0));
  let one = $derived(status.approved.length === 1);
</script>

<section class="card hero">
  <div class="intro">
    <div class="kicker">{step === 'ready' ? 'Preparação concluída' : 'Próximo passo'}</div>
    <h2>{headline}</h2>
    <p>{detail}</p>
    {#if step === 'add'}
      <button class="primary" onclick={() => open('new')}><Plus size={20} />Cadastrar chapa</button>
    {:else if step === 'review'}
      <button class="primary" onclick={() => open('slates')}>
        Revisar chapas <ArrowRight size={19} />
      </button>
    {:else if step === 'import'}
      <a class="primary" href={rosterUrl + '&importar'}><FileUp size={18} />Importar estudantes</a>
    {:else if step === 'devices'}
      <button class="primary" onclick={() => open('pair')}><Monitor size={20} />Adicionar urna</button>
    {:else if step === 'ready'}
      <button class="primary" disabled={busy} onclick={begin}><Play size={20} />Abrir votação</button>
    {:else if step === 'occupied'}
      <a class="secondaryAction" href={schoolPage(draft.school, 'geral')}>
        Acompanhar votação <ArrowRight size={18} />
      </a>
    {:else}
      <button class="primary" onclick={() => open(step === 'missing' ? 'missing' : 'voters')}>
        {step === 'missing' ? 'Ver pendências' : 'Ajustar lista'}
        <ArrowRight size={19} />
      </button>
    {/if}
  </div>
  <img width="268" height="192" src="/urna-painel.svg" alt="" />
</section>
<div class="line heading">
  <h2>Conferência</h2>
  {#if status.approved.length}
    <button class="link" onclick={() => open('ballot')}><Vote size={17} />Ver cédula</button>
  {/if}
</div>
<section class="card checklist" aria-label="Preparação da eleição">
  <div class="progress">
    <span>{completed} de 3 requisitos atendidos</span>
    <progress max="3" value={completed} aria-label="Requisitos atendidos"></progress>
  </div>
  {#snippet mark(ok: boolean, label: string)}
    <span class={{ outcome: true, ok }}>
      {#if ok}<CircleCheck size={16} />{:else}<CircleAlert size={16} />{/if}
      {label}
    </span>
  {/snippet}
  <button class="row" onclick={() => open(draft.slates.length ? 'slates' : 'new')}>
    <span class="symbol"><Flag size={20} /></span>
    <span class="grow">
      Chapas
      <small>
        {status.pending
          ? 'Revise as chapas que aguardam aprovação.'
          : slatesOK
            ? 'Confira os números, nomes e imagens.'
            : 'Cadastre quem vai concorrer.'}
      </small>
    </span>
    {@render mark(
      slatesOK,
      status.pending
        ? status.pending + (status.pending === 1 ? ' pendente' : ' pendentes')
        : slatesOK
          ? status.approved.length + (one ? ' aprovada' : ' aprovadas')
          : 'Cadastrar',
    )}
    <ChevronRight size={17} />
  </button>
  <button
    class="row"
    onclick={() =>
      !draft.students.length
        ? goto(rosterUrl + '&importar')
        : open(status.missing ? 'missing' : 'voters')}
  >
    <span class="symbol"><UsersRound size={21} /></span>
    <span class="grow">
      Eleitores
      <small>
        {status.missing
          ? 'Confira a identificação dos estudantes.'
          : !draft.students.length
            ? 'Importe a lista da escola.'
            : draft.classrooms === null
              ? 'Todas as turmas · Sincronização automática'
              : 'Turmas selecionadas · Sincronização automática'}
      </small>
    </span>
    {@render mark(
      votersOK,
      status.missing
        ? status.missing + ' sem RA'
        : votersOK
          ? status.eligible + (status.eligible === 1 ? ' apto' : ' aptos')
          : draft.students.length
            ? 'Ajustar lista'
            : 'Importar',
    )}
    <ChevronRight size={17} />
  </button>
  <button class="row" onclick={() => open(devices ? 'devices' : 'pair')}>
    <span class="symbol"><Monitor size={20} /></span>
    <span class="grow">Urnas<small>Autorização exclusiva para esta eleição.</small></span>
    {@render mark(
      !!devices,
      devices ? devices + (devices === 1 ? ' autorizada' : ' autorizadas') : 'Autorizar',
    )}
    <ChevronRight size={17} />
  </button>
  <button class="row" onclick={() => open('rules')}>
    <span class="symbol"><SlidersHorizontal size={20} /></span>
    <span class="grow">
      Regras da eleição
      <small>
        {one
          ? ruleNames[draft.rules.single]
          : ruleNames[draft.rules.victory] + ' · ' + ruleNames[draft.rules.tie]}
      </small>
    </span>
    <span class="outcome">
      {sameRules(draft.rules, draft.defaults) ? 'Padrão da escola' : 'Personalizadas'}
    </span>
    <ChevronRight size={17} />
  </button>
</section>
{#if ready?.occupied && step !== 'occupied'}
  <a class="conflict" href={schoolPage(draft.school, 'geral')}>
    <CircleAlert size={17} /> Há outra votação em curso nesta escola. <ArrowRight size={16} />
  </a>
{/if}

<style>
  .hero {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    background: var(--feature);
    padding: clamp(22px, 2.6vw, 38px) clamp(22px, 3.2vw, 46px);
  }
  .hero img {
    object-fit: contain;
    height: auto;
    width: clamp(140px, 25%, 245px);
    margin-right: 4%;
  }
  .hero h2 {
    font-size: clamp(1.6rem, 2.4vw, 2.1rem);
    letter-spacing: -0.045em;
    margin: 7px 0;
  }
  .hero p {
    color: var(--muted);
    font-size: 0.96rem;
    margin-bottom: 19px;
  }
  .heading {
    margin: 24px 0 12px;
    flex-wrap: wrap;
    gap: 6px;
  }
  .heading h2 {
    font-size: 1.18rem;
    letter-spacing: -0.03em;
  }
  .heading button {
    font-size: 0.93rem;
  }
  .progress {
    display: flex;
    gap: 16px;
    align-items: center;
    color: var(--muted);
    font-size: 0.84rem;
    font-weight: 550;
    padding: 15px clamp(14px, 2vw, 24px);
    border-bottom: 1px solid var(--edge);
  }
  progress {
    height: 6px;
    border: 0;
    border-radius: 6px;
    overflow: hidden;
    flex: 1;
    width: 100%;
    background: var(--soft);
    accent-color: var(--teal);
  }
  progress::-webkit-progress-bar {
    background: var(--soft);
  }
  progress::-webkit-progress-value {
    background: var(--teal);
    border-radius: 6px;
  }
  .checklist {
    overflow: hidden;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 14px;
    width: 100%;
    text-align: left;
    outline-offset: -4px;
    padding: 14px clamp(14px, 2vw, 24px);
  }
  .row:hover {
    background: var(--floor);
  }
  .symbol {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--subtle);
    color: var(--accent);
  }
  .row small {
    font-size: 0.86rem;
    font-weight: 430;
    margin-top: 2px;
  }
  .row > :global(svg) {
    color: var(--muted);
  }
  .outcome {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    background: var(--soft);
    color: var(--muted);
    font-size: 0.82rem;
    font-weight: 600;
    padding: 5px 10px;
    border-radius: 20px;
  }
  .outcome:has(:global(svg)) {
    color: var(--warning);
    background: #fff5e1;
  }
  .row .outcome.ok {
    color: var(--success);
    background: var(--success-bg);
  }
  .conflict {
    font-size: 0.9rem;
    color: var(--warning);
    margin-top: 16px;
  }
  @media (max-width: 1000px) {
    .row {
      gap: 9px;
    }
    .hero img {
      margin: 0;
    }
  }
  @media (max-width: 640px) {
    .hero img,
    .row small {
      display: none;
    }
    .hero :global(.primary) {
      width: 100%;
    }
    .heading h2 {
      font-size: 1.06rem;
    }
    .outcome {
      font-size: 0.76rem;
      padding: 5px 8px;
      gap: 4px;
    }
    .row {
      font-size: 0.94rem;
      gap: 7px;
      padding: 13px 10px;
    }
    .symbol {
      width: 32px;
      height: 34px;
      border-radius: 9px;
    }
  }
  @media (max-width: 385px) {
    .outcome :global(svg),
    .row > :global(svg) {
      display: none;
    }
    .row {
      font-size: 0.865rem;
    }
    .outcome {
      font-size: 0.72rem;
    }
  }
</style>
