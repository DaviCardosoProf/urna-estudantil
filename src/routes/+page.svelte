<script lang="ts">
  import { page } from '$app/state';
  import {
    ArrowLeft,
    ArrowRight,
    CircleCheck,
    Clock3,
    MonitorCheck,
    FlaskConical,
    LockKeyhole,
    RefreshCw,
    ShieldCheck,
    Vote,
  } from '@lucide/svelte';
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
{:else}
  <div class="entry">
    <header class="entry-header">
      <Brand />
      {#if signIn}
        <a href="/" class="header-link"><ArrowLeft size={17} />Início</a>
      {:else if data.local}
        <a href="/urna/teste" class="header-link"><FlaskConical size={17} />Simular votação</a>
      {:else}
        <a class="header-link" href="/validacao"><MonitorCheck size={17} />Testar equipamento</a>
      {/if}
    </header>
    {#if signIn}
      <AccessPanel
        {create}
        {confirm}
        initialEmail={data.confirmationEmail ?? ''}
        resent={!!form && 'resent' in form && !!form.resent}
        local={data.local}
        pending={!!data.pending && !form}
        message={form && 'message' in form ? form.message : undefined}
      />
    {:else}
      <main class="landing">
        <p class="kicker">Democracia na escola</p>
        <h1>Sua voz. Sua escola. <span>Sua escolha.</span></h1>
        <p class="invitation">Participe da eleição do Grêmio Estudantil.</p>
        <div class="gateways">
          <a class="gateway card" href="/urna">
            <span class="symbol"><Vote /></span>
            <strong>Entrar na urna</strong>
            <span class="hint">Votar em um dispositivo autorizado.</span>
            <span class="next"><span>Acessar</span><ArrowRight size={18} /></span>
          </a>
          <a class="gateway card admin" href={data.signedIn ? '/painel' : '/?acesso=entrar'}>
            <span class="symbol"><LockKeyhole /></span>
            <strong>Administração</strong>
            <span class="hint">Organizar e acompanhar a eleição.</span>
            <span class="next">
              <span>{data.signedIn ? 'Abrir painel' : 'Gerenciar'}</span><ArrowRight size={18} />
            </span>
          </a>
        </div>
      </main>
      <footer>
        <span><ShieldCheck size={17} />Voto secreto. A urna não pede identificação.</span>
        {#if !data.local}<a
            class="link"
            href="https://davicardosoprof.github.io/urna-estudantil/#como-usar"
            target="_blank"
            rel="noopener noreferrer"
          >
            Como usar
          </a>{/if}
      </footer>
    {/if}
  </div>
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
  .landing {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: clamp(20px, 4svh, 54px) 4vw;
    text-align: center;
  }
  .landing .kicker {
    font-size: clamp(0.7rem, 1.08vw, 0.825rem);
    font-weight: 760;
    letter-spacing: 0.115em;
    margin-bottom: clamp(11px, 1.8svh, 18px);
  }
  .landing h1 {
    font-size: clamp(2.5rem, min(5.8vw, 9.4svh), 4.65rem);
    line-height: 1.01;
    font-weight: 810;
    letter-spacing: -0.052em;
    text-wrap: balance;
  }
  .landing h1 span {
    display: block;
    width: fit-content;
    margin-inline: auto;
    color: var(--accent);
    background: var(--brand-gradient);
    background-clip: text;
    -webkit-text-fill-color: transparent;
    padding: 0 0.06em 0.055em 0;
  }
  @media (forced-colors: active) {
    .landing h1 span {
      -webkit-text-fill-color: currentColor;
    }
  }
  .invitation {
    font-size: clamp(1rem, 1.55vw, 1.2rem);
    color: var(--muted);
    text-wrap: balance;
    margin-top: clamp(12px, 2svh, 22px);
    letter-spacing: -0.015em;
  }
  .gateways {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(16px, 1.75vw, 24px);
    width: min(100%, clamp(670px, 64vw, 840px));
    margin-top: clamp(28px, 5svh, 52px);
  }
  .gateway {
    --hue: var(--accent);
    --tint: var(--subtle);
    flex-direction: column;
    gap: 0;
    padding: clamp(24px, 4.2svh, 40px) 12px;
    border-radius: var(--card-radius);
    box-shadow: var(--shadow-raised);
    transition:
      border-color 0.17s,
      transform 0.17s,
      box-shadow 0.17s;
  }
  .admin {
    --hue: var(--teal);
    --tint: var(--teal-soft);
  }
  .symbol {
    width: clamp(56px, 5.65vw, 76px);
    aspect-ratio: 1;
    border-radius: 29%;
    display: grid;
    place-items: center;
    background: var(--tint);
    color: var(--hue);
    margin-bottom: clamp(12px, 2svh, 21px);
  }
  .symbol :global(svg) {
    width: 50%;
    height: 50%;
  }
  .gateway strong {
    font-size: clamp(1.3rem, 2.32vw, 1.8rem);
    letter-spacing: -0.042em;
    line-height: 1.2;
    font-weight: 765;
  }
  .hint {
    margin-top: 6px;
    color: var(--muted);
    font-size: clamp(0.88rem, 1.36vw, 1.03rem);
    font-weight: 420;
    letter-spacing: -0.012em;
  }
  .next {
    display: inline-flex;
    align-items: center;
    color: var(--hue);
    gap: 8px;
    margin-top: clamp(16px, 2.8svh, 27px);
    font-size: clamp(0.9rem, 1.35vw, 1.03rem);
    font-weight: 670;
  }
  .next :global(svg) {
    transition: transform 0.17s;
  }
  .gateway:is(:hover, :focus-visible) {
    border-color: color-mix(in srgb, var(--hue) 44%, white);
    box-shadow: 0 14px 32px #26346519;
  }
  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .gateway:hover {
      transform: translateY(-3px);
    }
    .gateway:hover .next :global(svg) {
      transform: translateX(3px);
    }
  }
  footer {
    min-height: clamp(62px, 9svh, 90px);
    padding: 12px 18px 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: clamp(0.78rem, 1.15vw, 0.92rem);
    color: var(--muted);
    text-align: center;
    text-wrap: balance;
  }
  footer {
    flex-wrap: wrap;
  }
  footer span {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  footer a {
    padding: 6px 8px;
  }
  footer :global(svg) {
    color: var(--accent);
  }
  @media (max-width: 650px) {
    .entry-header {
      min-height: 60px;
      gap: 6px;
    }
    .header-link {
      gap: 5px;
      font-size: clamp(0.725rem, 3.1vw, 0.85rem);
    }
    .landing {
      padding: 18px 4.7vw;
    }
    .landing .kicker {
      font-size: 0.65rem;
    }
    .landing h1 {
      font-size: clamp(1.68rem, 8.3vw, 2.9rem);
      line-height: 1.07;
    }
    .invitation {
      font-size: 0.93rem;
      margin-top: 10px;
    }
    .gateways {
      grid-template-columns: minmax(0, 1fr);
      gap: 13px;
      max-width: 420px;
      margin-top: 25px;
    }
    .gateway {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      grid-template-rows: auto auto;
      gap: 5px clamp(8px, 3.2vw, 15px);
      text-align: left;
      padding: 19px clamp(11px, 3.5vw, 20px);
      min-height: 106px;
      align-content: center;
    }
    .symbol,
    .next {
      grid-row: 1 / 3;
      margin: 0;
    }
    .symbol {
      grid-column: 1;
      width: 46px;
    }
    .next {
      grid-column: 3;
    }
    .next span {
      display: none;
    }
    .hint {
      font-size: 0.8125rem;
      line-height: 1.38;
      margin: 0;
    }
    .gateway strong {
      font-size: clamp(1.06rem, 4.8vw, 1.25rem);
    }
    footer {
      min-height: 56px;
      font-size: 0.75rem;
      padding: 10px 12px 18px;
      gap: 6px;
    }
  }
  @media (max-width: 360px) {
    .entry-header {
      flex-wrap: wrap;
    }
    .entry-header :global(.brand) {
      font-size: 0.9rem;
    }
    .gateway {
      padding-block: 14px;
      min-height: 98px;
    }
    .symbol {
      width: 40px;
    }
    .hint {
      font-size: 0.77rem;
    }
    footer {
      font-size: 0.69rem;
      padding-inline: 8px;
    }
  }
  @media (max-height: 640px) {
    .entry-header {
      min-height: 56px;
    }
    .landing {
      padding-block: 10px;
    }
    footer {
      min-height: 46px;
      padding-block: 8px 12px;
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
