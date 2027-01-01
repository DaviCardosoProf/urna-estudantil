<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import {
    ArrowRight,
    ArrowUpRight,
    BookOpen,
    FlaskConical,
    Info,
    LayoutDashboard,
    LockKeyhole,
    Maximize,
    Minimize,
    MonitorCheck,
    ShieldCheck,
    Vote,
  } from '@lucide/svelte';
  import Brand from './Brand.svelte';
  import Dialog from './Dialog.svelte';
  import HomeGuide from './HomeGuide.svelte';

  let { local, signedIn }: { local: boolean; signedIn: boolean } = $props();
  const admin = $derived(signedIn ? '/painel' : '/?acesso=entrar');
  let ready = $state(false);
  let canExpand = $state(false);
  let expanded = $state(false);
  let screenError = $state(false);
  const overlay = $derived(ready ? (page.state.homeDialog ?? page.url.hash) : '');

  onMount(() => {
    ready = true;
    canExpand = !!document.fullscreenEnabled;
    const update = () => {
      expanded = !!document.fullscreenElement;
      screenError = false;
    };
    update();
    document.addEventListener('fullscreenchange', update);
    return () => document.removeEventListener('fullscreenchange', update);
  });

  async function toggleScreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      screenError = true;
    }
  }

  function open(hash: string, replace = false) {
    // A navegação rasa preserva a página ao fundo. Links diretos não têm uma entrada anterior da Urna.
    return goto(hash || page.url.pathname + page.url.search, {
      shallow: true,
      replace,
      state: { homeDialog: hash, returnHome: !replace || !!page.state.returnHome },
    });
  }
  function close() {
    if (page.state.returnHome) history.back();
    else void open('', true);
  }
</script>

<div class="home">
  <header>
    <div class="bar">
      <Brand />
      <nav aria-label="Ferramentas">
        {#if local}
          <a
            class="tool simulation"
            href="/urna/teste"
            title="Simular votação"
            aria-label="Simular votação"
          >
            <FlaskConical size={19} /><span>Simular votação</span>
          </a>
        {/if}
        <a
          class="tool equipment"
          href="/validacao"
          title="Testar equipamento"
          aria-label="Testar equipamento"
        >
          <MonitorCheck size={20} /><span>Testar<span>{' '}equipamento</span></span>
        </a>
        <button
          class="tool"
          title="Sobre a Urna"
          aria-label="Sobre a Urna"
          aria-haspopup="dialog"
          onclick={() => open('#sobre')}
        >
          <Info size={20} /><span>Sobre</span>
        </button>
        {#if canExpand}
          <button
            class="tool full"
            aria-label={expanded ? 'Sair da tela cheia' : 'Tela cheia'}
            title={expanded ? 'Sair da tela cheia' : 'Tela cheia'}
            onclick={toggleScreen}
          >
            {#if expanded}<Minimize size={20} />{:else}<Maximize size={20} />{/if}
          </button>
        {/if}
      </nav>
      {#if screenError}<p class="screenError" role="status">
          Este navegador não permitiu a tela cheia.
        </p>{/if}
    </div>
  </header>
  <main>
    <div class="intro">
      <p class="eyebrow">Democracia na escola</p>
      <h1>Sua voz. Sua escola. <span>Sua escolha.</span></h1>
    </div>
    <div class="art" aria-hidden="true">
      <img src="/urna-inicio.svg" width="640" height="610" alt="" fetchpriority="high" />
    </div>
    <div class="choices">
      <p class="invitation">Participe da eleição do Grêmio Estudantil.</p>
      <nav aria-label="Acesso à Urna">
        <a class="vote" href="/urna"><Vote size={27} />Entrar na urna<ArrowRight size={23} /></a>
        <a class="secondary" href={admin}>
          {#if signedIn}<LayoutDashboard size={20} />Abrir painel{:else}<LockKeyhole
              size={20}
            />Administração{/if}
        </a>
        <button
          class="secondary"
          aria-haspopup="dialog"
          onclick={() => open(signedIn ? '#organizar' : '#como-usar')}
        >
          <BookOpen size={21} />Como usar
        </button>
      </nav>
      <p class="privacy"><ShieldCheck size={17} />Voto secreto. A urna não pede identificação.</p>
    </div>
  </main>
</div>

{#if overlay === '#como-usar' || overlay === '#organizar'}
  <HomeGuide
    {close}
    {admin}
    organize={overlay === '#organizar'}
    change={(organize) => open(organize ? '#organizar' : '#como-usar', true)}
  />
{:else if overlay === '#sobre'}
  <Dialog title="Sobre a Urna" {close}>
    <div class="about">
      <p>
        A <strong>Urna Estudantil</strong> organiza eleições presenciais de Grêmio Estudantil. Cada administrador
        prepara as eleições das suas escolas, autoriza os aparelhos e confere os resultados.
      </p>
      <p>
        O estudante vota sem criar conta. A escola confere a identidade na chamada e supervisiona o
        acesso. A cédula não leva o nome do eleitor.
      </p>
      <a class="help" href="/validacao">
        <MonitorCheck size={19} />Testar equipamento<ArrowRight size={17} />
      </a>
      <p>
        Desenvolvida por <a
          class="link"
          href="https://davicardosoprof.github.io/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Davi Cardoso
        </a>, professor de Matemática.
      </p>
      <div class="sources">
        <a
          href="https://davicardosoprof.github.io/urna-estudantil/"
          target="_blank"
          rel="noopener noreferrer"
        >
          Apresentação <ArrowUpRight size={16} />
        </a>
        <a
          href="https://github.com/DaviCardosoProf/urna-estudantil"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub <ArrowUpRight size={16} />
        </a>
      </div>
    </div>
  </Dialog>
{/if}

<style>
  .home {
    --navy: #131e43;
    --gutter: clamp(18px, 5vw, 96px);
    min-height: var(--screen-height, 100svh);
    display: flex;
    flex-direction: column;
    isolation: isolate;
    position: relative;
    color: var(--navy);
    background:
      radial-gradient(ellipse 52% 68% at 88% 92%, #cff4f2, transparent 80%),
      radial-gradient(ellipse 60% 92% at 76% 35%, #e1e4ff, transparent 78%),
      linear-gradient(120deg, #fbfcff, #f5f7ff);
  }
  .home::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: radial-gradient(circle, #645abc26 1.1px, transparent 1.45px) center / 25px 25px;
    mask-image: linear-gradient(to right, transparent 36%, black);
  }
  header {
    background: #ffffffbf;
    border-bottom: 1px solid #dfe3f4;
  }
  .bar {
    max-width: 1650px;
    padding: 0 var(--gutter);
    margin: auto;
    position: relative;
    min-height: clamp(66px, 8.5svh, 84px);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .bar :global(.brand) {
    font-size: clamp(1.13rem, 1.82vw, 1.52rem);
  }
  nav {
    display: flex;
    align-items: center;
  }
  .bar nav {
    gap: clamp(3px, 1vw, 16px);
  }
  .tool {
    font-size: 0.94rem;
    min-width: 44px;
    min-height: 44px;
    gap: 9px;
    color: #354463;
    font-weight: 625;
    padding: 0 12px;
    border-radius: 12px;
  }
  .tool :global(svg) {
    color: var(--accent);
  }
  .tool:hover {
    background: #eeefff;
    color: var(--accent-dark);
  }
  .full {
    padding: 0;
  }
  .screenError {
    position: absolute;
    right: var(--gutter);
    top: 100%;
    background: #fff;
    padding: 10px;
    font-size: 14px;
    z-index: 1;
  }
  main {
    flex: 1;
    width: min(86%, 1380px);
    margin: 0 auto;
    padding: clamp(28px, 5svh, 78px) 0;
    display: grid;
    align-content: center;
    grid-template-columns: 53% 47%;
    grid-template-rows: auto auto;
    grid-template-areas: 'intro art' 'actions art';
  }
  .intro {
    grid-area: intro;
    align-self: end;
  }
  .eyebrow {
    display: flex;
    align-items: center;
    gap: 12px;
    color: #007874;
    font-size: clamp(0.78rem, 1.1vw, 1rem);
    font-weight: 780;
    text-transform: uppercase;
    letter-spacing: 0.122em;
  }
  .eyebrow::before {
    content: '';
    width: clamp(29px, 3vw, 44px);
    height: 3px;
    background: currentColor;
    border-radius: 4px;
  }
  h1 {
    font-size: clamp(2.15rem, min(4.72vw, 9.7svh), 4.8rem);
    font-weight: 830;
    line-height: 1.06;
    letter-spacing: -0.04em;
    margin: clamp(15px, 2.65svh, 30px) 0 0;
  }
  h1 span {
    display: block;
    color: var(--accent);
    background: var(--brand-gradient);
    background-clip: text;
    -webkit-text-fill-color: transparent;
    width: fit-content;
    padding: 0 0.04em 0.055em 0;
  }
  .art {
    grid-area: art;
    display: grid;
    align-self: center;
    place-items: center;
  }
  .art img {
    width: 100%;
    max-width: min(79svh, 690px);
    height: auto;
  }
  .choices {
    grid-area: actions;
    align-self: start;
  }
  .invitation {
    color: #465572;
    font-size: clamp(1.02rem, 1.51vw, 1.34rem);
    font-weight: 490;
    letter-spacing: -0.02em;
    margin: clamp(12px, 2.35svh, 27px) 0 clamp(22px, 4.6svh, 46px);
  }
  .choices nav {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: clamp(10px, 1.05vw, 16px);
    width: min(100%, 38vw, 545px);
  }
  .vote,
  .secondary {
    border-radius: 16px;
    letter-spacing: -0.03em;
    font-weight: 700;
    line-height: 1.22;
    padding: 12px;
    transition:
      box-shadow 0.18s,
      transform 0.18s,
      background-color 0.18s;
  }
  .vote {
    grid-column: 1/-1;
    min-height: clamp(60px, 9svh, 78px);
    gap: 13px;
    color: white;
    font-size: clamp(1.25rem, 1.88vw, 1.7rem);
    background: linear-gradient(110deg, #5d57e8, #4845ca);
    border: 1px solid #4742ce;
    box-shadow:
      0 4px 0 #3934b2,
      0 13px 24px -8px #4344bc59;
    margin-bottom: 4px;
  }
  .vote :global(svg:last-child) {
    margin-left: 4px;
    transition: transform 0.2s;
  }
  .secondary {
    background: #ffffffed;
    border: 1px solid #cdd4ee;
    min-height: clamp(51px, 7.25svh, 64px);
    font-size: clamp(0.95rem, 1.36vw, 1.14rem);
    box-shadow: 0 4px 9px #2a337508;
  }
  .secondary :global(svg) {
    color: var(--accent);
  }
  .privacy {
    color: var(--muted);
    font-weight: 500;
    display: flex;
    gap: 7px;
    align-items: center;
    font-size: clamp(0.78rem, 1.02vw, 0.92rem);
    margin-top: clamp(18px, 3.7svh, 35px);
  }
  .privacy :global(svg) {
    color: var(--teal);
  }
  .about {
    color: #44506a;
  }
  .about a {
    color: var(--accent-dark);
    gap: 4px;
  }
  .about a:hover {
    text-decoration: underline;
  }
  .about .help {
    width: 100%;
    gap: 9px;
    min-height: 48px;
    border-radius: 12px;
    background: var(--subtle);
    margin: 20px 0 5px;
  }
  .sources {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 25px;
    margin-top: 16px;
  }
  .sources a {
    font-size: 0.9rem;
    min-height: 40px;
  }
  @media (hover: hover) {
    .secondary:hover {
      border-color: #9897ee;
      color: var(--accent-dark);
      background: #f1f2ff;
    }
    .vote:hover {
      filter: brightness(1.06);
    }
  }
  @media (hover: hover) and (prefers-reduced-motion: no-preference) {
    .vote:hover,
    .secondary:hover {
      transform: translateY(-2px);
    }
    .vote:hover :global(svg:last-child) {
      transform: translateX(4px);
    }
    .vote:active,
    .secondary:active {
      transform: translateY(1px);
    }
  }
  @media (max-width: 1040px) {
    .choices nav {
      width: min(97%, 440px);
    }
    .secondary {
      padding-inline: 5px;
      gap: 6px;
    }
    .tool.simulation span {
      display: none;
    }
    main {
      width: 90%;
    }
  }
  @media (max-width: 800px), (max-aspect-ratio: 9/10) {
    .home {
      background:
        radial-gradient(ellipse 80% 48% at 62% 43%, #e0e4ff, transparent 87%),
        linear-gradient(145deg, #fbfcff 28%, #eff9fb);
    }
    .home::before {
      mask-image: radial-gradient(ellipse 65% 38% at 56% 43%, black, transparent);
    }
    .bar {
      min-height: clamp(56px, 7.9svh, 72px);
    }
    .tool {
      padding: 0;
    }
    .tool:not(.equipment) span {
      display: none;
    }
    .tool.equipment {
      margin-right: 6px;
      font-size: 0.82rem;
    }
    main {
      width: 92%;
      padding: clamp(18px, 3svh, 42px) 0;
      grid-template-columns: 1fr;
      grid-template-rows: auto auto auto;
      grid-template-areas: 'intro' 'art' 'actions';
      justify-items: center;
      text-align: center;
    }
    .intro,
    .choices {
      width: 100%;
    }
    .eyebrow,
    .privacy {
      justify-content: center;
    }
    .eyebrow {
      font-size: clamp(0.65rem, 1.65vw, 0.84rem);
      gap: 9px;
    }
    .eyebrow::before,
    .eyebrow::after {
      content: '';
      width: 26px;
      height: 2px;
      background: currentColor;
    }
    h1 {
      font-size: clamp(1.85rem, min(8.8vw, 6.6svh), 3.55rem);
      margin-top: clamp(8px, 1.3svh, 14px);
    }
    h1 span {
      margin: auto;
    }
    .art img {
      width: min(76vw, 38svh, 410px);
      max-width: 100%;
    }
    .invitation {
      margin: 0 0 clamp(15px, 2.75svh, 26px);
      font-size: clamp(0.85rem, 3.8vw, 1.12rem);
    }
    .privacy {
      font-size: clamp(0.72rem, 2.9vw, 0.84rem);
      margin-top: clamp(16px, 2.64svh, 28px);
    }
    .choices nav {
      margin: auto;
      width: min(100%, 445px);
    }
    .vote {
      min-height: clamp(52px, 7.5svh, 67px);
    }
    .secondary {
      font-size: clamp(0.88rem, 3.6vw, 1.06rem);
    }
  }
  @media (max-width: 570px) {
    .tool.equipment span span,
    .simulation + .tool.equipment span {
      display: none;
    }
    .tool.equipment {
      gap: 5px;
      padding: 0 5px;
      margin: 0;
    }
    .bar nav {
      gap: 0;
    }
    .bar :global(.brand) {
      font-size: clamp(0.92rem, 4.45vw, 1.15rem);
    }
    .bar {
      padding: 0 3vw;
    }
  }
  @media (max-width: 380px) {
    .bar {
      flex-wrap: wrap;
      gap: 0;
    }
    .tool.equipment {
      padding: 0;
    }
    .tool {
      min-width: 37px;
    }
    .choices nav {
      gap: 9px;
    }
    .privacy {
      font-size: 0.68rem;
    }
    .secondary {
      gap: 4px;
      font-size: 0.83rem;
    }
    .secondary :global(svg) {
      width: 17px;
    }
  }
  @media (max-height: 660px) {
    .bar {
      min-height: 52px;
    }
    main {
      padding-block: 14px;
    }
    .privacy {
      margin-top: 12px;
    }
    .vote,
    .secondary {
      min-height: 46px;
      padding-block: 10px;
    }
    .choices nav {
      gap: 10px;
    }
    .invitation {
      margin-bottom: 14px;
    }
    .art img {
      max-height: 74svh;
      object-fit: contain;
    }
  }
  @media (max-width: 800px) and (max-height: 660px) {
    .art img {
      width: min(57vw, 32svh);
    }
  }
  @media (max-width: 350px) {
    .tool.equipment span {
      display: none;
    }
  }
  @media (max-width: 559px) and (max-height: 480px) and (orientation: landscape) {
    .art {
      display: none;
    }
    main {
      grid-template-areas: 'intro' 'actions';
      grid-template-rows: auto auto;
      padding-block: 8px;
    }
    .invitation {
      margin: 6px 0 10px;
    }
    .vote,
    .secondary {
      min-height: 42px;
      padding-block: 6px;
    }
    .privacy {
      margin-top: 8px;
    }
  }
  @media (min-width: 560px) and (max-height: 550px) and (orientation: landscape) {
    .bar {
      min-height: 46px;
    }
    .tool,
    .tool.equipment {
      font-size: 0.76rem;
      min-height: 40px;
    }
    main {
      width: 93%;
      grid-template-columns: 58% 42%;
      grid-template-rows: auto auto;
      grid-template-areas: 'intro art' 'actions art';
      justify-items: start;
      text-align: left;
      padding-block: 8px;
    }
    .intro,
    .choices {
      min-width: 0;
    }
    .eyebrow,
    .privacy {
      justify-content: start;
    }
    .eyebrow {
      font-size: 0.65rem;
    }
    .eyebrow::after {
      display: none;
    }
    h1 {
      font-size: min(5.3vw, 8.7svh);
      margin-top: 7px;
    }
    h1 span {
      margin: 0;
    }
    .invitation {
      font-size: 0.88rem;
      margin: 6px 0 10px;
    }
    .art img {
      width: min(37vw, 70svh);
    }
    .choices nav {
      margin: 0;
      width: min(97%, 380px);
      gap: 8px;
    }
    .privacy {
      font-size: 0.7rem;
      margin-top: 9px;
    }
    .vote,
    .secondary {
      border-radius: 12px;
      padding: 7px 4px;
      min-height: 41px;
    }
    .vote {
      font-size: 1.1rem;
    }
    .secondary {
      font-size: 0.82rem;
      gap: 5px;
    }
  }
  @media (forced-colors: active) {
    h1 span {
      -webkit-text-fill-color: inherit;
    }
  }
</style>
