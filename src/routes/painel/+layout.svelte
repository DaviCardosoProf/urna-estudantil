<script lang="ts">
  import { onMount } from 'svelte';
  import { enhance } from '$app/forms';
  import { page } from '$app/state';
  import { afterNavigate, goto } from '$app/navigation';
  import {
    PanelLeft,
    PanelLeftOpen,
    School,
    ChevronDown,
    Check,
    Plus,
    LogOut,
    FlaskConical,
    ArrowRight,
    Pencil,
  } from '@lucide/svelte';
  import Sidebar from '../../lib/Sidebar.svelte';
  import Dialog from '../../lib/Dialog.svelte';
  import Brand from '../../lib/Brand.svelte';
  import ElectionPicker from '../../lib/ElectionPicker.svelte';
  import { schoolPage } from '../../lib/navigation';
  import type { LayoutProps } from './$types';
  import type { SubmitFunction } from './$types';

  let { data, children }: LayoutProps = $props();
  const portal = $derived(data.portal);
  const school = $derived(portal.school);
  const working = $derived(page.url.pathname !== '/painel');
  let sidebar = $state<Sidebar>();
  let collapsed = $state(false);
  let dialog = $state<'schools' | 'school' | 'account' | ''>('');
  let error = $state(''),
    busy = $state(false);
  const preference = 'urna:menu-recolhido';
  onMount(() => {
    try {
      collapsed = localStorage.getItem(preference) === '1';
    } catch {
      /* Navegação privada */
    }
  });
  function toggle() {
    collapsed = !collapsed;
    try {
      localStorage.setItem(preference, collapsed ? '1' : '0');
    } catch {
      /* A escolha fica nesta sessão. */
    }
  }
  function close() {
    dialog = '';
    error = '';
  }
  afterNavigate(close);
  const changeSchool: SubmitFunction = ({ cancel }) => {
    if (busy) {
      cancel();
      return;
    }
    busy = true;
    error = '';
    return async ({ result, update }) => {
      try {
        if (result.type === 'success') {
          close();
          await goto('/painel', { refreshAll: true });
        } else if (result.type === 'failure')
          error = String(result.data?.message ?? 'Confira os dados da escola.');
        else await update();
      } finally {
        busy = false;
      }
    };
  };
</script>

<div class={{ shell: true, collapsed, setup: !school }}>
  {#if school}
    <Sidebar bind:this={sidebar} school={school.id} selected={portal.selected} {collapsed} />
  {/if}
  <div class="stage">
    <header class="bar">
      {#if school}
        <button
          class="toggle icon"
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'}
          onclick={toggle}
        >
          {#if collapsed}<PanelLeftOpen size={21} />{:else}<PanelLeft size={21} />{/if}
        </button>
        <button
          class="hamburger icon"
          aria-label="Abrir menu"
          aria-haspopup="dialog"
          onclick={() => sidebar?.open()}
        >
          <PanelLeft size={21} />
        </button>
        <div class="divider"></div>
        <button
          class="school"
          aria-haspopup="dialog"
          aria-label={'Trocar escola, ' + school.name}
          onclick={() => (dialog = 'schools')}
        >
          <School size={19} /><span>{school.name}</span><ChevronDown size={15} />
        </button>
        {#if working}
          <div class="context">
            <ElectionPicker
              school={school.id}
              selected={portal.selected}
              elections={portal.elections}
              detail
            />
          </div>
        {/if}
      {:else}
        <Brand />
      {/if}
      <button
        class="profile"
        aria-haspopup="dialog"
        aria-label={'Minha conta, ' + portal.me.email}
        onclick={() => (dialog = 'account')}
      >
        <span class="avatar">{portal.me.email[0].toUpperCase()}</span>
      </button>
    </header>
    <div class="content">
      {#key working ? school?.id + ':' + portal.selected?.id : school?.id}
        {@render children()}
      {/key}
    </div>
  </div>
</div>

{#if dialog === 'schools' && school}
  <Dialog title="Minhas escolas" {close}>
    {#each portal.schools as other}
      <form method="POST" action="/painel?/update" {@attach enhance(changeSchool)}>
        <input type="hidden" name="action" value="switch" />
        <input type="hidden" name="school" value={other.id} />
        <button class={{ choice: true, chosen: other.id === school.id }} disabled={busy}>
          <School size={18} /><span>{other.name}</span>
          {#if school.id === other.id}<Check size={19} />{/if}
        </button>
      </form>
    {/each}
    {#if error}<p role="alert" class="alert">{error}</p>{/if}
    <a
      class="choice"
      href={schoolPage(school.id, 'configuracoes', portal.selected?.id)}
      onclick={close}
    >
      <Pencil size={17} />Editar escola
    </a>
    <button class="primary wide" disabled={busy} onclick={() => (dialog = 'school')}>
      <Plus size={18} />Nova escola
    </button>
  </Dialog>
{:else if dialog === 'school'}
  <Dialog title="Nova escola" {close}>
    <form method="POST" action="/painel?/update" {@attach enhance(changeSchool)}>
      <input type="hidden" name="action" value="school" />
      <label for="new-school">Nome da escola</label>
      <input
        required
        id="new-school"
        name="name"
        minlength="2"
        maxlength="100"
        placeholder="Ex. Escola Horizonte"
      />
      {#if error}<p role="alert" class="alert">{error}</p>{/if}
      <button class="primary wide" disabled={busy}>Criar escola <ArrowRight size={18} /></button>
    </form>
  </Dialog>
{:else if dialog === 'account'}
  <Dialog title="Minha conta" {close}>
    <p class="sub">{portal.me.email}</p>
    {#if portal.local}
      <small>Ambiente local · Use dados fictícios</small>
      <a class="choice" href="/urna/teste"><FlaskConical size={18} />Simular votação</a>
    {/if}
    <form method="POST" action="/painel?/logout">
      <button class="secondaryAction wide"><LogOut size={18} />Sair</button>
    </form>
  </Dialog>
{/if}

<style>
  .shell {
    --rail: clamp(210px, 19vw, 258px);
    --bar: clamp(68px, 8svh, 78px);
    display: grid;
    grid-template-columns: var(--rail) minmax(0, 1fr);
    min-height: var(--screen-height, 100svh);
    background:
      radial-gradient(ellipse at 5% 0%, #eeeeff, transparent 52%),
      radial-gradient(ellipse at 96% 97%, #eaf6f8, transparent 48%), var(--floor);
  }
  .collapsed {
    --rail: 74px;
  }
  .setup {
    display: block;
  }
  .stage {
    min-width: 0;
  }
  .bar {
    display: flex;
    align-items: center;
    min-height: var(--bar);
    padding: 0 clamp(17px, 2.2vw, 38px);
    gap: clamp(10px, 1.3vw, 24px);
    background: white;
    border-bottom: 1px solid var(--edge);
    position: sticky;
    top: 0;
    z-index: 4;
  }
  .divider {
    height: 22px;
    width: 1px;
    background: var(--edge);
  }
  .toggle,
  .hamburger,
  .profile {
    height: 44px;
    min-width: 44px;
  }
  .hamburger {
    display: none;
  }
  .profile {
    margin-left: auto;
    border-radius: 50%;
  }
  .profile:hover .avatar {
    border-color: var(--accent);
  }
  .school {
    font-size: clamp(0.9rem, 1.22vw, 1.04rem);
    min-width: 0;
    min-height: 44px;
    letter-spacing: -0.025em;
  }
  .school :global(svg:first-child) {
    color: var(--accent);
  }
  .school span {
    white-space: nowrap;
    text-overflow: ellipsis;
    overflow: hidden;
  }
  .school:hover {
    color: var(--accent-dark);
  }
  .context {
    display: contents;
  }
  .content {
    width: min(100%, 1200px);
    margin: auto;
    padding-inline: clamp(18px, 3vw, 46px);
  }
  .choice {
    margin-top: 10px;
    min-height: 48px;
    width: 100%;
    border-radius: 11px;
    padding: 10px 12px;
    text-align: left;
    justify-content: flex-start;
    gap: 12px;
  }
  .choice span {
    overflow-wrap: anywhere;
    flex: 1;
  }
  .chosen,
  .choice:hover {
    background: var(--subtle);
    color: var(--accent-dark);
  }
  :global(.shell main) {
    scroll-margin-top: var(--bar);
  }
  @media (max-width: 800px) {
    .shell {
      display: block;
      --bar: 59px;
    }
    .bar {
      padding-inline: 9px;
      gap: 9px;
      flex-wrap: wrap;
      row-gap: 0;
    }
    .school {
      max-width: calc(100% - 118px);
      font-size: 0.875rem;
      gap: 6px;
    }
    .toggle {
      display: none;
    }
    .hamburger {
      display: inline-flex;
    }
    .context {
      order: 5;
      display: block;
      width: 100%;
      padding: 0 9px;
    }
    .bar:has(.context :global(.edition)) {
      padding-top: 5px;
    }
    .avatar {
      width: 33px;
      height: 33px;
    }
    .content {
      padding-inline: clamp(13px, 3.6vw, 24px);
    }
    .setup .bar {
      padding-inline: 16px;
    }
  }
</style>
