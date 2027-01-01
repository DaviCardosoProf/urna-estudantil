<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import {
    ArrowLeft,
    ArrowRight,
    RefreshCw,
    ShieldCheck,
    Volume2,
    VolumeX,
    WifiOff,
    LoaderCircle,
  } from '@lucide/svelte';
  import { canSubmit } from './availability';
  import { roundName } from './results';
  import BallotHeader from './BallotHeader.svelte';
  import BallotPaper from './BallotPaper.svelte';
  import BallotSuccess from './BallotSuccess.svelte';
  import { ballotFeedback } from './feedback';
  import { numberSlates, voteErrors, type VoteCommand, type VoteReply, type Choice } from './voting';
  import type { Terminal } from './polling';
  type Active = Extract<Terminal, { school: string }>;
  let {
    data,
    live,
    refresh,
    offline = false,
  }: {
    offline?: boolean;
    data: { name: string; slug: string; loss: boolean };
    live?: Active;
    refresh?: () => void;
  } = $props();
  let connected = $derived(!live || live.state === 'open');
  let disconnected = $state(false);
  let blocked = $derived(offline || disconnected);
  let available = $derived(canSubmit(connected, blocked, !!live?.wait));
  let suspended = $derived(
    live?.state === 'paused'
      ? 'Votação pausada'
      : live?.state === 'full'
        ? 'Todas as cédulas recebidas'
        : live?.state === 'closed'
          ? 'Votação encerrada'
          : 'Aguardando abertura',
  );
  const feedback = ballotFeedback();
  let mounted = $state(false);
  let sound = $state(true);
  function cue(event: 'start' | 'select' | 'back' | 'success') {
    if (sound) {
      feedback.unlock();
      try {
        feedback.play(event);
      } catch {
        /* Um efeito sonoro nunca interrompe a votação. */
      }
    }
  }
  function toggleSound() {
    sound = !sound;
    try {
      localStorage.setItem('urna-audio', sound ? 'on' : 'off');
    } catch {}
    if (sound) cue('select');
    else feedback.close();
  }
  let activeRevision = 0;
  let activeRound = '';
  let pulse: ReturnType<typeof setInterval> | undefined;
  let expiry: ReturnType<typeof setTimeout> | undefined;
  type Stage = 'ready' | 'voting' | 'sending' | 'unknown' | 'done' | 'problem';
  let stage = $state<Stage>('ready'),
    message = $state(''),
    busy = $state(false),
    remaining = $state(8);
  let choices = $state.raw<Choice[]>([]);
  let caption = $derived(
    (live?.title ?? 'Grêmio Estudantil') + ' · ' + roundName(live?.mode, live?.number),
  );
  let session = '',
    simulateLoss = false,
    timer: ReturnType<typeof setInterval> | undefined;
  const storageKey = () => 'urna-pending-' + data.slug;
  let card: HTMLElement;
  function move(next: Stage) {
    stage = next;
    void tick().then(() => {
      if (next !== 'voting') card?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  function reset() {
    clearTimeout(expiry);
    session = '';
    choices = [];
    message = '';
    clearInterval(timer);
    move('ready');
  }
  function forgetPending() {
    try {
      sessionStorage.removeItem(storageKey());
    } catch {
      // Se o navegador desativar o armazenamento, preservamos a resposta do servidor.
    }
  }
  function recorded() {
    forgetPending();
    clearTimeout(expiry);
    session = '';
    choices = [];
    remaining = 8;
    move('done');
    cue('success');
    const end = Date.now() + 8000;
    clearInterval(timer);
    timer = setInterval(() => {
      remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      if (!remaining) {
        reset();
        refresh?.();
      }
    }, 250);
  }
  function problem(text: string) {
    clearTimeout(expiry);
    forgetPending();
    choices = [];
    session = '';
    message = text;
    move('problem');
  }
  async function request(command: VoteCommand): Promise<VoteReply> {
    const res = await fetch(live ? '/urna/voto' : '/urna/teste/' + data.slug + '/voto', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(
        live ? { school: live.school, election: live.election, round: activeRound, command } : command,
      ),
      signal: AbortSignal.timeout(10000),
      cache: 'no-store',
    });
    if (simulateLoss && command.action === 'cast' && res.ok) {
      simulateLoss = false;
      // A transação já terminou. Descartamos a resposta sem ler a confirmação.
      await res.body?.cancel();
      throw new Error('Resposta descartada no ensaio local.');
    }
    const body = await res.json();
    if (body?.error && Object.hasOwn(voteErrors, body.error)) return { error: body.error };
    if (!res.ok) throw Error('Resposta indisponível');
    if (command.action === 'start' && body?.session && Array.isArray(body.choices)) return body;
    if (command.action !== 'start' && typeof body?.recorded === 'boolean')
      return { recorded: body.recorded };
    throw Error('Resposta inesperada');
  }
  async function start() {
    if (busy || !available) return;
    cue('start');
    activeRevision = live?.revision ?? 0;
    activeRound = live?.round ?? '';
    busy = true;
    try {
      if (sessionStorage.getItem(storageKey())) {
        recover();
        move('unknown');
        return;
      }
      const result = await request({ action: 'start' });
      if ('error' in result) return problem(voteErrors[result.error]);
      if ('session' in result) {
        session = result.session;
        clearTimeout(expiry);
        expiry = setTimeout(() => {
          if (!busy && stage === 'voting') reset();
        }, 300000);
        choices = numberSlates(result.choices);
        move('voting');
      }
    } catch {
      message = 'Não foi possível iniciar. Confira a conexão e o armazenamento da aba.';
      move('problem');
    } finally {
      busy = false;
    }
  }
  function recover() {
    const stored = sessionStorage.getItem(storageKey()) ?? '';
    if (stored && live) {
      const data = JSON.parse(stored);
      session = data.session;
      activeRound = data.round;
    } else session = stored;
  }
  $effect(() => {
    if (
      live &&
      !busy &&
      stage === 'voting' &&
      (!connected || activeRevision !== live.revision || live.round !== activeRound)
    )
      reset();
  });
  async function finish(...[action, choice]: ['cast', Choice] | ['status' | 'cancel']) {
    if (busy || !session) return;
    if (action === 'cast' && !available) return;
    busy = true;
    clearTimeout(expiry);
    choices = [];
    move('sending');
    try {
      if (action === 'cast')
        sessionStorage.setItem(
          storageKey(),
          live ? JSON.stringify({ round: activeRound, session }) : session,
        );
      let result = await request(
        action === 'cast' ? { action, session, choice: choice.id } : { action, session },
      );
      // Se a primeira requisição ainda estiver em trânsito, o cancelamento e o
      // envio concorrem pela mesma sessão. Só uma decisão pode prevalecer.
      if (action === 'status' && 'recorded' in result && !result.recorded) {
        result = await request({ action: 'cancel', session });
      }
      if ('error' in result) return problem(voteErrors[result.error]);
      if ('recorded' in result && result.recorded) return recorded();
      if (action === 'cancel') {
        forgetPending();
        reset();
        return;
      }
      problem('Nenhuma cédula foi registrada. Inicie uma nova sessão para votar.');
    } catch {
      choices = [];
      move('unknown');
    } finally {
      busy = false;
    }
  }
  // Só consulta o estado ao recuperar a conexão. Nunca repete a escolha do eleitor.
  $effect(() => {
    if (!blocked)
      untrack(() => {
        if (stage === 'unknown' && !busy) void finish('status');
      });
  });
  onMount(() => {
    try {
      sound = localStorage.getItem('urna-audio') !== 'off';
    } catch {}
    simulateLoss = data.loss;
    try {
      recover();
      if (session) void finish('status');
    } catch {
      message = 'Ative o armazenamento da aba para verificar o envio.';
      move('problem');
    }
    const setOffline = () => {
      disconnected = true;
    };
    const setOnline = () => {
      disconnected = false;
    };
    disconnected = !navigator.onLine;
    mounted = true;
    window.addEventListener('offline', setOffline);
    window.addEventListener('online', setOnline);
    pulse = setInterval(() => {
      if (stage === 'unknown' && !blocked && !busy) void finish('status');
    }, 3500);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => {
      clearInterval(timer);
      feedback.close();
      clearInterval(pulse);
      window.removeEventListener('offline', setOffline);
      window.removeEventListener('online', setOnline);
      clearTimeout(expiry);
      window.removeEventListener('pageshow', restore);
    };
  });
</script>

<svelte:head><title>{data.name} · {live ? 'Urna de votação' : 'Voto de teste'}</title></svelte:head>
<div class="ballot-shell">
  <BallotHeader school={data.name} device={live?.device}>
    <button
      class={{ sound: true, muted: !sound }}
      disabled={!mounted}
      type="button"
      aria-label={sound ? 'Silenciar efeitos sonoros' : 'Ativar efeitos sonoros'}
      title={sound ? 'Silenciar' : 'Ativar som'}
      onclick={toggleSound}
    >
      {#if sound}<Volume2 size={21} />{:else}<VolumeX size={21} />{/if}
    </button>
  </BallotHeader>
  <main class={{ wideBallot: stage === 'voting' }}>
    {#if blocked && (stage === 'voting' || stage === 'sending')}<p class="connection" role="alert">
        <WifiOff size={20} /> Sem conexão. Aguardando a rede…
      </p>{/if}
    {#if stage !== 'voting' && stage !== 'done'}<div class="election">{caption}</div>{/if}
    <section
      class="ballot"
      tabindex="-1"
      bind:this={card}
      aria-live={stage === 'voting' ? 'off' : 'polite'}
    >
      {#key stage}
        {#if live && !connected && (stage === 'ready' || stage === 'problem')}
          <div class="card content">
            <img class="art" src="/urna-painel.svg" alt="" />
            <h1>{suspended}</h1>
            {#if live.state === 'paused' || live.state === 'draft'}<p>
                A urna será liberada automaticamente.
              </p>{:else}<p>Aguarde as orientações do administrador.</p>{/if}
          </div>
        {:else if stage === 'ready'}
          <div class="card welcomeBox content">
            <img src="/urna-painel.svg" class="art" alt="" />
            <h1>
              {blocked ? 'Aguardando conexão' : live?.wait ? 'Aguarde um instante' : 'Urna disponível'}
            </h1>
            <p>
              {blocked
                ? 'A votação será liberada quando a conexão voltar.'
                : 'Escolha seu voto e confira antes de confirmar.'}
            </p>
            <button class="primary wide" disabled={!mounted || busy || !available} onclick={start}>
              {#if blocked}
                <WifiOff size={20} />Aguardando a rede…
              {:else if busy || live?.wait}
                <LoaderCircle class="loading" size={21} />{busy ? 'Iniciando…' : 'Aguarde…'}
              {:else}
                Iniciar votação <ArrowRight size={21} />
              {/if}
            </button>
            <small><ShieldCheck size={16} />Seu voto é secreto</small>
          </div>
        {:else if stage === 'voting'}
          <BallotPaper
            {choices}
            {caption}
            question={live?.question}
            disabled={!available}
            {cue}
            cancel={() => {
              cue('back');
              void finish('cancel');
            }}
            confirm={(option) => {
              if (sound) feedback.unlock();
              void finish('cast', option);
            }}
          />
        {:else if stage === 'sending'}
          <div class="content card">
            <LoaderCircle class="loading" size={34} />
            <h1>Verificando o registro…</h1>
            <p>Aguarde a confirmação do servidor.</p>
          </div>
        {:else if stage === 'unknown'}
          <div class="content card">
            {#if blocked}<WifiOff size={38} />{:else}<RefreshCw size={38} />{/if}
            <h1>Confirmação pendente</h1>
            <p>
              {blocked
                ? 'A consulta será feita quando a rede voltar.'
                : 'A urna está consultando o servidor automaticamente. Aguarde.'}
            </p>
            <button class="primary wide" disabled={blocked} onclick={() => finish('status')}>
              <RefreshCw size={18} />Verificar registro
            </button>
          </div>
        {:else if stage === 'done'}
          <BallotSuccess {remaining} available={connected && !blocked} />
        {:else}
          <div class="content card">
            <h1>Votação indisponível</h1>
            <p>{message}</p>
            <button class="primary wide" onclick={reset}>Voltar ao início</button>
          </div>
        {/if}
      {/key}
    </section>
    {#if !live && (stage === 'ready' || stage === 'problem' || stage === 'done')}
      <a class="secondary" href="/urna/teste" data-sveltekit-reload>
        <ArrowLeft size={17} />Voltar à simulação
      </a>
    {/if}
  </main>
</div>

<style>
  .connection {
    display: flex;
    gap: 10px;
    align-items: center;
    justify-content: center;
    background: #fff0f3;
    color: var(--danger);
    border-radius: 12px;
    padding: 12px;
    margin: 0 auto 16px;
    position: sticky;
    top: 6px;
    z-index: 1;
    font-weight: 650;
  }
  .ballot-shell {
    display: flex;
    flex-direction: column;
    min-height: var(--screen-height, 100svh);
    background:
      radial-gradient(ellipse at 0 26%, #e8e8ff 0, transparent 52%),
      radial-gradient(ellipse at 100% 100%, #dff4f6, transparent 48%), var(--floor);
  }
  .sound {
    border-radius: 50%;
    width: 44px;
    height: 44px;
    background: var(--subtle);
    color: var(--accent);
    flex: none;
  }
  .sound.muted {
    background: var(--soft);
    color: var(--muted);
  }
  main {
    width: min(92%, 550px);
    margin: auto;
    text-align: center;
    overflow-wrap: anywhere;
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    padding: clamp(16px, 4vh, 45px) 0;
  }
  main.wideBallot {
    width: min(93%, 890px);
    padding: clamp(14px, 3.2svh, 36px) 0;
  }
  .election {
    font-size: 13px;
    color: var(--accent);
    font-weight: 730;
    text-transform: uppercase;
    letter-spacing: 0.105em;
    margin: 0 auto 16px;
  }
  .ballot {
    outline: none;
  }
  .content {
    padding: clamp(22px, 4vw, 38px);
  }
  .welcomeBox {
    background: linear-gradient(175deg, #f0f1ff 0%, white 49%);
    box-shadow: var(--shadow-raised);
    padding-top: clamp(18px, 3svh, 32px);
  }
  .art {
    display: block;
    height: clamp(106px, 20svh, 183px);
    max-width: 88%;
    margin: 0 auto 20px;
  }
  .welcomeBox button {
    font-size: 1.1rem;
    min-height: 55px;
  }
  .content .primary {
    max-width: 360px;
  }
  .content .primary:disabled {
    opacity: 0.78;
  }
  @media (max-height: 620px) and (max-width: 640px) {
    main.wideBallot {
      padding-block: 8px;
    }
  }
  @media (max-height: 590px) {
    main:not(.wideBallot) {
      padding-block: 11px;
    }
    .welcomeBox .art {
      height: 75px;
      margin-bottom: 10px;
    }
    .welcomeBox .primary {
      margin-top: 14px;
      min-height: 48px;
    }
    .welcomeBox small {
      margin-top: 12px;
    }
  }
  p {
    margin: 10px auto 0;
    max-width: 375px;
    color: var(--muted);
  }
  h1 {
    font-size: clamp(28px, 4vw, 42px);
    letter-spacing: -0.035em;
  }
  .content h1 {
    font-size: clamp(26px, 3.4vw, 35px);
  }
  small {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    margin-top: 20px;
  }
  .secondary {
    padding: 10px 14px;
    margin: 13px auto 0;
    color: var(--muted);
    font-size: 15px;
  }
  .secondary:hover,
  .sound:hover {
    color: var(--accent);
  }
  .content > :global(svg) {
    color: var(--accent);
    margin-bottom: 15px;
  }
  @media (prefers-reduced-motion: no-preference) {
    .content {
      animation: enter 0.2s ease-out;
    }
    @keyframes enter {
      from {
        opacity: 0.2;
        transform: translateY(6px);
      }
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .art {
      display: none;
    }
    main.wideBallot {
      padding-block: 6px;
    }
    .content {
      padding: 14px 20px;
    }
    .election {
      margin-bottom: 8px;
    }
  }
</style>
