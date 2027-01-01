<script lang="ts">
  import { page } from '$app/state';
  import { ArrowLeft, CircleCheck, Clock3, RefreshCw } from '@lucide/svelte';
  import Home from '../lib/Home.svelte';
  import Brand from '../lib/Brand.svelte';
  import AccessPanel from '../lib/AccessPanel.svelte';
  import type { PageProps } from './$types';

  let { data, form }: PageProps = $props();
  const access = $derived(page.url.searchParams.get('acesso'));
  const create = $derived(access === 'criar');
  const confirm = $derived(access === 'confirmar' && !data.local);
  const signIn = $derived(confirm || create || access === 'entrar' || data.pending || !!form);
  const title = $derived(
    confirm ? 'Confirmar e-mail' : create ? 'Criar conta' : signIn ? 'Entrar' : 'Início',
  );
</script>

<svelte:head>
  <title>{title} · Urna Estudantil</title>
  {#if !signIn && !data.preparing}
    <meta
      name="description"
      content="Organize a eleição do Grêmio Estudantil. Prepare as chapas, teste as urnas e acompanhe a votação e a apuração por turno."
    />
    <meta property="og:title" content="Urna Estudantil" />
    <meta property="og:description" content="Da lista de eleitores à apuração do Grêmio Estudantil." />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:type" content="website" />
    <meta
      property="og:image"
      content="https://davicardosoprof.github.io/assets/img/urna-estudantil-capa.png"
    />
    <meta name="twitter:card" content="summary_large_image" />
  {:else}
    <meta name="robots" content="noindex, nofollow" />
  {/if}
</svelte:head>

{#if data.preparing}
  <main class="cover">
    <img class="crest" src="/marca.svg" alt="" width="70" height="78" />
    <p class="kicker">Eleição do grêmio estudantil</p>
    <h1>Urna <span>Estudantil</span></h1>
    <section class="card setup" aria-labelledby="setup-title">
      <h2 id="setup-title">Ambiente em preparação</h2>
      <p>Os testes serão liberados assim que a configuração estiver completa.</p>
      <dl>
        <div>
          <dt>Autenticação</dt>
          <dd class={{ ready: data.auth }}>
            {#if data.auth}<CircleCheck size={16} />Conectada{:else}<Clock3 size={16} />Pendente{/if}
          </dd>
        </div>
        <div>
          <dt>Banco da eleição</dt>
          <dd><Clock3 size={16} />Pendente</dd>
        </div>
      </dl>
      <a class="primary wide" href="/" data-sveltekit-reload>
        <RefreshCw size={16} />Verificar novamente
      </a>
    </section>
  </main>
{:else if signIn}
  <div class="entry">
    <header class="entry-header">
      <Brand />
      <a href="/" class="header-link"><ArrowLeft size={17} />Início</a>
    </header>
    <AccessPanel
      {create}
      {confirm}
      initialEmail={data.confirmationEmail ?? ''}
      resent={!!form && 'resent' in form && !!form.resent}
      local={data.local}
      pending={!!data.pending && !form}
      message={form && 'message' in form ? form.message : undefined}
    />
  </div>
{:else}
  <Home local={data.local} signedIn={data.signedIn} />
{/if}

<style>
  .entry {
    display: flex;
    flex-direction: column;
    min-height: var(--screen-height, 100svh);
    background: var(--entry-background);
  }
  .entry-header {
    width: min(92%, 1376px);
    margin: 0 auto;
    min-height: clamp(68px, 9svh, 90px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .header-link {
    font-size: clamp(0.8rem, 1.15vw, 0.925rem);
    font-weight: 620;
    color: var(--muted);
    min-height: 44px;
    gap: 7px;
  }
  .header-link:hover {
    color: var(--accent-dark);
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  @media (max-width: 650px) {
    .entry-header {
      min-height: 60px;
    }
  }
  .cover {
    min-height: var(--screen-height, 100svh);
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    text-align: center;
    padding: clamp(34px, 6vh, 78px) 5vw;
  }
  .crest {
    width: clamp(60px, 9vh, 84px);
    height: auto;
    filter: drop-shadow(0 6px 12px #5151ca24);
  }
  .cover .kicker {
    margin: 20px auto 10px;
  }
  .cover h1 {
    font-size: clamp(36px, 7.2vw, 76px);
    letter-spacing: -0.062em;
    line-height: 1.05;
  }
  .cover h1 span {
    color: var(--accent);
  }
  .setup {
    width: min(100%, 420px);
    margin-top: 32px;
    padding: clamp(20px, 5vw, 32px);
  }
  .setup h2 {
    font-size: 22px;
    letter-spacing: -0.035em;
  }
  .setup p {
    margin-top: 8px;
    color: var(--muted);
    font-size: 15px;
  }
  .setup dl {
    margin: 20px 0;
    font-size: 14px;
  }
  .setup dl div,
  .setup dd {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .setup dl div {
    padding: 12px 0;
    justify-content: space-between;
    border-top: 1px solid var(--edge);
  }
  .setup dd {
    margin: 0;
    font-weight: 600;
    color: var(--muted);
  }
  .setup dd.ready {
    color: var(--success);
  }
</style>
