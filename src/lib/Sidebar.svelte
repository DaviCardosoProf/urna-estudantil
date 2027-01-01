<script lang="ts">
  import { afterNavigate } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount } from 'svelte';
  import {
    LayoutDashboard,
    GraduationCap,
    Vote,
    History,
    SlidersHorizontal,
    UsersRound,
    Flag,
    ListChecks,
    Monitor,
    Clock3,
    ClipboardList,
    ClipboardCheck,
    ChartColumn,
    FileText,
    X,
  } from '@lucide/svelte';
  import Brand from './Brand.svelte';
  import {
    schoolSections,
    electionSections,
    activeSection,
    destination,
    sections,
    type Section,
    type Edition,
  } from './navigation';

  let {
    school,
    selected,
    collapsed,
  }: { school: string; selected: Edition | null; collapsed: boolean } = $props();
  const icons = {
    geral: LayoutDashboard,
    estudantes: GraduationCap,
    eleicoes: Vote,
    historico: History,
    configuracoes: SlidersHorizontal,
    eleitores: UsersRound,
    chapas: Flag,
    regras: ListChecks,
    urnas: Monitor,
    turnos: Clock3,
    participacao: ClipboardCheck,
    apuracao: ChartColumn,
    relatorios: FileText,
  };
  const preparing = $derived(selected?.phase === 'draft');
  const labels = $derived(
    preparing
      ? { ...sections, turnos: 'Preparação' }
      : selected?.phase === 'open' && !selected.legacy
        ? { ...sections, participacao: 'Chamada', apuracao: 'Parciais' }
        : sections,
  );
  const groups = $derived([
    { name: 'Escola', items: Object.keys(schoolSections) as Section[] },
    {
      name: 'Eleição',
      items: (preparing
        ? ['turnos', ...Object.keys(electionSections).filter((k) => k !== 'turnos')]
        : Object.keys(electionSections).filter((k) => k !== 'regras')) as Section[],
    },
  ]);
  let drawer: HTMLDialogElement;
  let hint = $state<{ name: string; top: number } | null>(null);
  const active = $derived(activeSection(page.url.pathname, page.url.searchParams.get('secao')));
  function identify(el: HTMLAnchorElement, name: string) {
    const rect = el.getBoundingClientRect();
    hint = { name, top: Math.min(window.innerHeight - 22, Math.max(22, rect.top + rect.height / 2)) };
  }
  function reposition(event: Event) {
    const el = document.activeElement;
    if (
      collapsed &&
      el instanceof HTMLAnchorElement &&
      event.currentTarget instanceof HTMLElement &&
      event.currentTarget.contains(el) &&
      el.matches(':focus-visible')
    ) {
      identify(el, el.getAttribute('aria-label') ?? '');
    } else hint = null;
  }
  export function open() {
    drawer.showModal();
  }
  function close() {
    drawer?.close();
    hint = null;
  }
  afterNavigate(close);
  onMount(() => {
    const narrow = window.matchMedia('(max-width: 800px)');
    narrow.addEventListener('change', close);
    return () => narrow.removeEventListener('change', close);
  });
</script>

{#snippet icon(Icon: typeof Flag)}<Icon size={18} strokeWidth={1.8} />{/snippet}
{#snippet links(rail: boolean)}
  <div class="links" onscroll={reposition}>
    {#each groups as group}
      <nav aria-label={group.name}>
        <h2>{group.name}{group.name === 'Eleição' && selected ? ' ' + selected.year : ''}</h2>
        {#each group.items as key}
          <a
            href={destination(school, selected, key)}
            aria-label={labels[key]}
            aria-current={active === key ? 'page' : undefined}
            onclick={close}
            onmouseenter={(e) => rail && identify(e.currentTarget, labels[key])}
            onfocus={(e) => rail && identify(e.currentTarget, labels[key])}
            onmouseleave={() => (hint = null)}
            onblur={() => (hint = null)}
          >
            {@render icon(preparing && key === 'turnos' ? ClipboardList : icons[key])}<span>
              {labels[key]}
            </span>
          </a>
        {/each}
      </nav>
    {/each}
  </div>
{/snippet}
<aside class={{ sidebar: true, collapsed }}>
  <div class="logo">
    {#if collapsed}
      <a href="/" aria-label="Urna Estudantil, início">
        <img width="34" height="38" src="/marca.svg" alt="" />
      </a>
    {:else}<Brand />{/if}
  </div>
  {@render links(collapsed)}
  {#if collapsed && hint}
    <div aria-hidden="true" class="tip" style:top={hint.top + 'px'}>{hint.name}</div>
  {/if}
</aside>
<dialog
  bind:this={drawer}
  aria-label="Menu de navegação"
  class="drawer"
  onpointerdown={(event) => {
    if (event.target === drawer) close();
  }}
>
  <div class="drawer-content">
    <div class="logo">
      <Brand />
      <button type="button" class="icon" aria-label="Fechar menu" onclick={close}>
        <X size={21} />
      </button>
    </div>
    {@render links(false)}
  </div>
</dialog>

<style>
  .sidebar {
    position: sticky;
    top: 0;
    height: var(--screen-height, 100dvh);
    z-index: 5;
    display: flex;
    flex-direction: column;
    background: white;
    border-right: 1px solid var(--edge);
  }
  .logo {
    display: flex;
    align-items: center;
    min-height: var(--bar);
    padding: 0 clamp(14px, 1.45vw, 24px);
    border-bottom: 1px solid var(--edge);
  }
  .logo :global(.brand) {
    font-size: clamp(1rem, 1.6vw, 1.21rem);
  }
  .collapsed .logo {
    justify-content: center;
    padding: 0;
  }
  .links {
    flex: 1;
    overflow: auto;
    scrollbar-width: thin;
    overscroll-behavior: contain;
    padding: clamp(13px, 2.35svh, 24px) clamp(10px, 1.18vw, 18px) 20px;
  }
  nav + nav {
    margin-top: clamp(16px, 3.1svh, 35px);
  }
  h2 {
    margin: 0 10px 9px;
    color: #65718b;
    text-transform: uppercase;
    font: 730 clamp(0.64rem, 0.8vw, 0.72rem) var(--headline);
    letter-spacing: 0.105em;
  }
  nav a {
    width: 100%;
    justify-content: flex-start;
    color: #46546e;
    min-height: clamp(38px, 5.65svh, 46px);
    font-size: clamp(0.845rem, 1.16vw, 0.96rem);
    font-weight: 550;
    letter-spacing: -0.015em;
    gap: 12px;
    border: 1px solid transparent;
    padding: 6px 11px;
    border-radius: 11px;
  }
  nav a + a {
    margin-top: 2px;
  }
  nav a:hover {
    background: #f4f6fb;
    color: var(--accent-dark);
  }
  nav a[aria-current] {
    color: var(--accent-dark);
    background: var(--subtle);
    border-color: #ddddff;
    font-weight: 710;
  }
  nav a[aria-current]::after {
    content: '';
    width: 5px;
    height: 5px;
    background: var(--accent);
    border-radius: 50%;
    margin-left: auto;
  }
  .collapsed .links {
    padding-inline: 10px;
  }
  .collapsed h2,
  .collapsed nav span,
  .collapsed nav a::after {
    display: none;
  }
  .collapsed nav a {
    padding-inline: 0;
    justify-content: center;
  }
  .collapsed nav + nav {
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--edge);
  }
  .tip {
    position: fixed;
    left: calc(var(--rail) + 7px);
    transform: translateY(-50%);
    background: var(--ink);
    color: white;
    font-size: 14px;
    font-weight: 600;
    padding: 8px 12px;
    border-radius: 8px;
    pointer-events: none;
    box-shadow: var(--shade);
  }
  .drawer {
    margin: 0;
    inset: 0 auto 0 0;
    padding: 0;
    max-width: none;
    border: none;
    width: min(310px, 88vw);
    height: 100dvh;
    max-height: none;
    border-radius: 0 18px 18px 0;
  }
  .drawer-content {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .drawer .logo {
    justify-content: space-between;
    padding-inline: 18px 10px;
  }
  .drawer nav a,
  .drawer button {
    min-height: 44px;
    font-size: 15px;
  }
  .drawer .links {
    padding: 17px 14px 30px;
  }
  :global(body:has(dialog.drawer[open])) {
    overflow: hidden;
  }
  @media (max-width: 800px) {
    .sidebar {
      display: none;
    }
  }
</style>
