<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    Check,
    Lightbulb,
    X,
    ZoomIn,
    ZoomOut,
  } from '@lucide/svelte';
  import { voting, organizing } from './guideSteps';

  let {
    close,
    admin,
    organize,
    change,
  }: {
    close: () => void;
    admin: string;
    organize: boolean;
    change: (organize: boolean) => void;
  } = $props();
  let dialog: HTMLDialogElement;
  let preview: HTMLButtonElement;
  let region: HTMLDivElement;
  let next = $state<HTMLButtonElement>();
  let index = $state(0);
  let zoom = $state(false);
  let start: Touch | undefined;
  const steps = $derived(organize ? organizing : voting);
  const step = $derived(steps[index]);
  const last = $derived(index === steps.length - 1);

  onMount(() => {
    dialog.showModal();
    return () => dialog?.close();
  });

  function go(n: number) {
    index = Math.max(0, Math.min(n, steps.length - 1));
    region.scrollTop = 0;
  }
  function switchMode(mode: boolean) {
    if (mode === organize) return;
    go(0);
    change(mode);
  }
  async function expand(show: boolean) {
    zoom = show;
    await tick();
    region.scrollTo(
      show ? (region.scrollWidth - region.clientWidth) / 2 : 0,
      show ? (region.scrollHeight - region.clientHeight) / 2 : 0,
    );
    if (!show) preview.focus({ preventScroll: true });
  }
  function key(event: KeyboardEvent) {
    if (zoom || event.altKey || event.ctrlKey || event.metaKey || !dialog.open) return;
    if (event.key === 'ArrowRight') go(index + 1);
    else if (event.key === 'ArrowLeft') go(index - 1);
    else if (event.key === 'Home') go(0);
    else if (event.key === 'End') go(steps.length - 1);
    else return;
    event.preventDefault();
    if (document.activeElement?.closest('.dots')) next?.focus({ preventScroll: true });
  }
  function swipe(event: TouchEvent) {
    const end = event.changedTouches[0];
    const from = start;
    start = undefined;
    if (zoom || !from || !end || event.touches.length || from.identifier !== end.identifier) return;
    const dx = end.clientX - from.clientX;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(end.clientY - from.clientY) * 1.6)
      go(index - Math.sign(dx));
  }
</script>

<svelte:window onkeydown={key} />
<dialog
  bind:this={dialog}
  class={['tutorial', { zoom }]}
  aria-label="Como usar a Urna Estudantil"
  oncancel={(event) => {
    event.preventDefault();
    if (zoom) expand(false);
    else close();
  }}
>
  <header>
    <h2><BookOpen size={25} />Como usar</h2>
    {#if !zoom}
      <div class="mode" role="group" aria-label="Escolha o guia">
        <button aria-pressed={!organize} onclick={() => switchMode(false)}>Votar</button>
        <button aria-pressed={organize} onclick={() => switchMode(true)}>Organizar eleição</button>
      </div>
    {/if}
    <button class="icon" aria-label="Fechar guia" title="Fechar guia" onclick={close}>
      <X size={22} />
    </button>
  </header>
  <div
    class="stage"
    role="group"
    aria-label="Ilustração e instruções"
    bind:this={region}
    ontouchstart={(e) => (start = e.touches.length === 1 ? e.touches[0] : undefined)}
    ontouchend={swipe}
    ontouchcancel={() => (start = undefined)}
  >
    <button
      class="preview"
      bind:this={preview}
      aria-label={zoom ? 'Reduzir imagem' : 'Ampliar imagem'}
      aria-pressed={zoom}
      onclick={() => expand(!zoom)}
    >
      {#key step.image}
        <img src={'/guia/' + step.image + '.png'} alt={step.alt} draggable="false" />
      {/key}
      <span>
        {#if zoom}<ZoomOut size={21} />{:else}<ZoomIn size={21} />{/if}
      </span>
    </button>
    {#if !zoom}
      <section aria-live="polite" aria-atomic="true">
        <div class="label">Etapa {index + 1} de {steps.length}</div>
        <h3>{step.heading}</h3>
        <p>{step.text}</p>
        <p class="tip"><Lightbulb size={20} />{step.tip}</p>
        {#if last}<a class="link" href={organize ? admin : '/urna'}>
            {organize ? 'Administração' : 'Entrar na urna'}
            <ArrowRight size={18} />
          </a>{/if}
      </section>
    {/if}
  </div>
  {#if !zoom}
    <footer>
      <button
        class="prev"
        disabled={index === 0}
        aria-label="Etapa anterior"
        onclick={() => go(index - 1)}
      >
        <ArrowLeft size={19} /><span>Anterior</span>
      </button>
      <div class="dots" role="group" aria-label="Etapas">
        {#each steps as item, i (item.image)}
          <button
            aria-label={'Etapa ' + (i + 1) + '. ' + item.heading}
            title={item.heading}
            aria-current={i === index ? 'step' : undefined}
            onclick={() => go(i)}
          ></button>
        {/each}
      </div>
      <button
        class="next"
        bind:this={next}
        aria-label={last ? 'Concluir guia' : 'Próxima etapa'}
        onclick={() => (last ? close() : go(index + 1))}
      >
        {#if last}<span>Concluir</span><Check size={20} />{:else}<span>Próxima</span><ArrowRight
            size={20}
          />{/if}
      </button>
    </footer>
  {/if}
</dialog>

<style>
  :global(html:has(dialog.tutorial[open])) {
    overflow: hidden;
  }
  dialog[open] {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    width: min(1100px, 95vw);
    max-width: 95vw;
    height: min(625px, 94dvh);
    max-height: 94dvh;
    padding: 0;
    overflow: hidden;
    border-radius: 24px;
    background: #f8faff;
    box-shadow: 0 28px 88px #07172e33;
    color: #131e43;
  }
  dialog::backdrop {
    background: #0b163caa;
  }
  header,
  footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    background: white;
    padding: 16px clamp(16px, 2.3vw, 28px);
  }
  header {
    border-bottom: 1px solid var(--edge);
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 12px;
    line-height: 1.15;
  }
  h2 :global(svg),
  .tip :global(svg) {
    color: var(--accent);
  }
  .mode {
    display: flex;
    align-items: stretch;
    background: var(--subtle);
    border-radius: 12px;
    padding: 4px;
    margin-left: auto;
  }
  .mode button {
    color: #4b5472;
    border-radius: 9px;
    min-height: 38px;
    padding: 6px 18px;
    font-size: 0.93rem;
  }
  .mode button[aria-pressed='true'] {
    background: #fff;
    color: var(--accent-dark);
    box-shadow: 0 2px 4px #27367c19;
  }
  .icon {
    background: #f2f4fa;
    border-radius: 50%;
    min-width: 42px;
    height: 42px;
  }
  .stage {
    display: grid;
    grid-template-columns: minmax(0, 1.46fr) minmax(0, 1fr);
    align-items: safe center;
    gap: clamp(18px, 2.5vw, 32px);
    padding: clamp(18px, 2.6vw, 32px);
    overflow: auto;
    overscroll-behavior: contain;
    touch-action: pan-y pinch-zoom;
  }
  .preview {
    display: block;
    position: relative;
    width: 100%;
    aspect-ratio: 16/10;
    cursor: zoom-in;
    border: 1px solid #dbe0f0;
    background: #fff;
    border-radius: 16px;
    box-shadow: 0 10px 24px #17295c14;
  }
  .preview img {
    display: block;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: inherit;
  }
  .preview span {
    background: #152347ea;
    color: white;
    display: grid;
    place-items: center;
    border-radius: 50%;
    width: 39px;
    height: 39px;
    position: absolute;
    top: 10px;
    right: 10px;
    box-shadow: 0 2px 5px #19345d33;
  }
  .preview:hover span {
    background: var(--accent);
  }
  .label {
    font-size: 0.78rem;
    font-weight: 760;
    text-transform: uppercase;
    letter-spacing: 0.095em;
    color: var(--accent-dark);
  }
  h3 {
    font-size: clamp(1.6rem, 2.5vw, 2rem);
    letter-spacing: -0.047em;
    line-height: 1.12;
    margin: 13px 0 0;
  }
  p {
    color: #344461;
    font-size: clamp(0.99rem, 1.42vw, 1.12rem);
    margin-top: 14px;
    line-height: 1.48;
    font-weight: 480;
  }
  .tip {
    background: #e9edff;
    color: #25355f;
    display: flex;
    gap: 9px;
    font-size: 0.94rem;
    font-weight: 550;
    padding: 14px;
    border-radius: 13px;
    margin-top: 18px;
  }
  .link {
    margin-top: 12px;
    min-height: 42px;
  }
  footer {
    border-top: 1px solid var(--edge);
  }
  .prev,
  .next {
    min-height: 48px;
    min-width: 130px;
    border-radius: 13px;
    padding: 10px 18px;
  }
  .prev {
    background: #f5f6ff;
    border: 1px solid #e0e3f7;
    color: var(--accent-dark);
  }
  .next {
    color: #fff;
    background: var(--accent);
  }
  .next:hover {
    background: var(--accent-dark);
  }
  .prev:hover:enabled,
  .icon:hover {
    background: #e3e6fc;
  }
  .dots {
    display: flex;
    min-width: 0;
    justify-content: center;
  }
  .dots button {
    height: 40px;
    width: clamp(24px, 3.1vw, 38px);
    border-radius: 8px;
  }
  .dots button::after {
    content: '';
    width: 10px;
    height: 10px;
    background: #9aa6bf;
    border-radius: 10px;
  }
  .dots button:hover::after {
    background: #7173cd;
  }
  .dots button[aria-current]::after {
    width: 72%;
    background: var(--accent);
  }
  dialog.zoom {
    width: 96vw;
    height: 94dvh;
  }
  .zoom .stage {
    display: block;
    padding: 0;
    touch-action: auto;
  }
  .zoom .preview {
    min-width: min(1040px, 300vw);
    min-height: 100%;
    border: 0;
    border-radius: 0;
    aspect-ratio: auto;
    cursor: zoom-out;
  }
  .zoom img {
    position: static;
    height: auto;
  }
  .zoom span {
    position: fixed;
    right: calc(2.5vw + 26px);
    top: calc(3dvh + 88px);
  }
  @media (max-width: 760px) {
    dialog[open] {
      width: 95vw;
      height: min(810px, 96dvh);
      max-height: 96dvh;
      border-radius: 19px;
    }
    header {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 7px;
      padding: 10px 15px;
    }
    .mode {
      grid-area: 2/1/3/-1;
      width: 100%;
    }
    .mode button {
      flex: 1;
      min-height: 35px;
      font-size: 0.86rem;
      padding: 4px 3px;
    }
    .mode button:last-child {
      flex: 1.35;
    }
    h2 {
      font-size: 1.25rem;
      gap: 8px;
    }
    .stage {
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: 18px;
      padding: 15px;
    }
    .preview {
      max-width: 460px;
      justify-self: center;
    }
    .preview span {
      top: 6px;
      right: 6px;
      width: 34px;
      height: 34px;
    }
    .zoom .preview {
      justify-self: start;
      max-width: none;
    }
    .zoom .preview span {
      top: calc((100dvh - min(810px, 96dvh)) / 2 + 78px);
      right: 6vw;
    }
    .label {
      font-size: 0.7rem;
    }
    h3 {
      font-size: 1.49rem;
      margin-top: 7px;
    }
    p {
      font-size: 0.96rem;
      line-height: 1.4;
      margin-top: 9px;
    }
    .tip {
      margin-top: 12px;
      font-size: 0.86rem;
      padding: 11px;
    }
    footer {
      padding: 10px clamp(8px, 2.5vw, 12px);
      gap: 3px;
    }
    .next,
    .prev {
      padding: 0;
      min-width: 43px;
      min-height: 43px;
    }
    footer span {
      display: none;
    }
    .dots button {
      width: clamp(24px, 7.6vw, 35px);
    }
  }
  @media (max-width: 760px) and (max-height: 720px) and (orientation: portrait) {
    header {
      padding-block: 5px;
      gap: 3px;
    }
    .stage {
      padding: 10px 12px;
      gap: 11px;
    }
    dialog:not(.zoom) .preview {
      max-width: min(100%, 34dvh);
    }
    h3 {
      font-size: 1.23rem;
    }
    p,
    .tip {
      font-size: 0.84rem;
      line-height: 1.35;
      margin-top: 7px;
    }
    .tip {
      padding: 8px;
      gap: 5px;
    }
    footer {
      padding-block: 6px;
    }
  }
  @media (min-width: 500px) and (max-height: 550px) and (orientation: landscape) {
    header {
      display: flex;
      padding: 5px 14px;
      gap: 9px;
    }
    .mode {
      width: auto;
    }
    .mode button {
      padding: 4px 12px;
      flex: auto;
      white-space: nowrap;
      min-height: 30px;
    }
    .stage {
      grid-template-columns: 45% 1fr;
      padding: 14px;
      align-content: start;
    }
    h2 {
      font-size: 1.12rem;
    }
    h2 :global(svg) {
      display: none;
    }
    h3 {
      font-size: 1.2rem;
      margin-top: 5px;
    }
    p,
    .tip {
      font-size: 0.85rem;
      margin-top: 7px;
    }
    footer {
      padding: 4px 14px;
    }
    .next,
    .prev {
      min-height: 40px;
    }
  }
</style>
