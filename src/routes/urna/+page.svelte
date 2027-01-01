<script lang="ts">
  import { onMount } from 'svelte';
  import { Monitor, ShieldOff, ArrowRight, RefreshCw } from '@lucide/svelte';
  import Ballot from '../../lib/Ballot.svelte';
  import Brand from '../../lib/Brand.svelte';
  import { qrImage } from '../../lib/qr';
  import { terminalPollMs } from '../../lib/availability';
  import { pairingData, type Terminal } from '../../lib/polling';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
  let terminal = $state.raw<Terminal>(),
    problem = $state(false),
    qr = $state(''),
    remaining = $state(0);
  let busy = false,
    expires = 0;
  async function update(reset = false) {
    if (busy) return;
    busy = true;
    try {
      const result = await fetch('/urna/estado' + (reset ? '?novo' : ''), {
        method: 'POST',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (!result.ok) throw Error();
      const next: Terminal = await result.json();
      problem = !navigator.onLine;
      if (next.state === 'new') {
        remaining = next.expires;
        expires = Date.now() + remaining * 1000;
        if (terminal?.state !== 'new' || next.code !== terminal.code) {
          qr = '';
          void qrImage(pairingData(next.code))
            .then((img) => {
              if (terminal?.state === 'new' && terminal.code === next.code) qr = img;
            })
            .catch(() => {});
        }
      }
      terminal = next;
    } catch {
      problem = true;
    } finally {
      busy = false;
    }
  }
  onMount(() => {
    void update();
    const heartbeat = setInterval(() => {
      if (!document.hidden && terminal?.state !== 'blocked') void update();
    }, terminalPollMs);
    const timer = setInterval(() => {
      if (terminal?.state === 'new') {
        remaining = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
        if (!remaining) void update();
      }
    }, 500);
    const resume = () => {
      if (!document.hidden) void update();
    };
    document.addEventListener('visibilitychange', resume);
    const offline = () => {
      problem = true;
    };
    window.addEventListener('offline', offline);
    window.addEventListener('online', resume);
    return () => {
      clearInterval(timer);
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('online', resume);
      window.removeEventListener('offline', offline);
    };
  });
</script>

<svelte:head><title>Urna de votação · Urna Estudantil</title></svelte:head>
{#if terminal && 'school' in terminal}
  {#key terminal.election}<Ballot
      live={terminal}
      offline={problem}
      refresh={() => void update()}
      data={{ name: terminal.name, slug: terminal.election, loss: false }}
    />{/key}
{:else}
  <main class="center">
    <section class="card pairing">
      <Brand />
      {#if terminal?.state === 'blocked'}
        <div class="bigicon"><ShieldOff /></div>
        <h1>Urna bloqueada</h1>
        <p class="sub">A autorização deste navegador foi encerrada.</p>
        <button class="primary wide" onclick={() => update(true)}>Gerar novo código</button>
      {:else}
        <div class="tagline"><Monitor size={17} />Urna sem vínculo</div>
        <h1>Conecte a urna</h1>
        <p class="sub">
          No painel da eleição, selecione <strong>Adicionar urna</strong> e leia o QR Code ou digite o código.
        </p>
        {#if terminal?.state === 'new'}
          {#if qr}<img src={qr} alt="QR Code de autorização desta urna" width="166" height="166" />{/if}
          <div class="code" aria-label="Código temporário">
            {terminal.code.slice(0, 4)}
            {terminal.code.slice(4)}
          </div>
          <small>
            {remaining
              ? 'Renova em ' +
                Math.floor(remaining / 60) +
                ':' +
                String(remaining % 60).padStart(2, '0')
              : 'Renovando…'}
          </small>
        {:else if !problem}<p class="sub">Gerando código…</p>{/if}
        <div><a class="link under" href="/validacao">Testar equipamento</a></div>
        {#if data.local}<a class="terminal" href="/urna/teste">
            Simular votação <ArrowRight size={16} />
          </a>{/if}
      {/if}
      {#if problem}<button class="link under" onclick={() => update()}>
          <RefreshCw size={16} />Reconectar
        </button>{/if}
    </section>
  </main>
{/if}

<style>
  .pairing {
    padding: clamp(20px, 4vh, 36px) clamp(20px, 4vw, 44px);
    text-align: center;
    width: min(470px, 92vw);
  }
  .tagline {
    color: var(--accent);
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    font-size: 15px;
    margin: 25px 0 10px;
  }
  h1 {
    font-size: clamp(28px, 4vw, 36px);
  }
  img {
    display: block;
    width: auto;
    height: clamp(135px, 24vh, 200px);
    border-radius: 17px;
    margin: 20px auto 0;
    box-shadow: 0 0 30px #161f410e;
  }
  .code {
    font: 900 clamp(23px, 6.7vw, 34px) var(--headline);
    letter-spacing: 0.06em;
    color: var(--accent);
    margin-top: 18px;
    user-select: all;
  }
  .terminal {
    font-size: 15px;
    padding-top: 17px;
    margin-top: 18px;
  }
  main {
    padding: 13px;
  }
</style>
