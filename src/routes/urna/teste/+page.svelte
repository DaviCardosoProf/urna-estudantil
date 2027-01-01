<script lang="ts">
  import { ArrowLeft, ArrowRight, Users, RefreshCw, Pause, Play, FlaskConical } from '@lucide/svelte';
  import { enhance } from '$app/forms';
  import { invalidateAll } from '$app/navigation';
  import { onMount } from 'svelte';
  import Brand from '../../../lib/Brand.svelte';
  import Dialog from '../../../lib/Dialog.svelte';
  import SchoolScene from '../../../lib/SchoolScene.svelte';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
  let school = $state(''),
    query = $state(''),
    refreshing = $state(false),
    message = $state('');
  let selected = $derived(data.schools.find((item) => item.slug === school));
  let names = $derived(
    Array.from(
      { length: selected?.eligible ?? 0 },
      (_, i) => 'Estudante ' + String(i + 1).padStart(3, '0'),
    ).filter((name) => name.toLowerCase().includes(query.trim().toLowerCase())),
  );
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    try {
      await invalidateAll();
      message = '';
    } catch {
      message = 'Falha ao atualizar. Confira a conexão.';
    } finally {
      refreshing = false;
    }
  }
  onMount(() => {
    const update = () => {
      if (!document.hidden) void refresh();
    };
    const timer = setInterval(update, 8000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  });
</script>

<svelte:head><title>Simular votação · Urna Estudantil</title></svelte:head>
<header class="top">
  <div class="inner"><Brand /><a href="/" class="back"><ArrowLeft size={17} />Início</a></div>
</header>
<main>
  <div class="kicker"><FlaskConical size={15} />Ensaio local</div>
  <div class="line">
    <h1>Simular votação</h1>
    <button class="link" disabled={refreshing} onclick={refresh}>
      <RefreshCw size={16} />Atualizar
    </button>
  </div>
  <p class="sub">
    Escolha uma urna para testar. Os dados são fictícios e ficam separados das suas escolas.
  </p>
  {#if message}<p class="alert" role="alert">{message}</p>{/if}
  <div class="schools">
    {#each data.schools as item (item.slug)}
      <article class="card">
        <SchoolScene slug={item.slug} />
        <div class="details">
          <div class="line">
            <h2>{item.name}</h2>
            <span class={{ paused: item.phase === 'paused' }}>
              {item.phase === 'paused' ? 'Pausada' : 'Em votação'}
            </span>
          </div>
          <p class="slates">{item.slates.length} chapas · Em branco · Nulo</p>
          <div class="stats">
            <div><b>{item.received}</b>{item.received === 1 ? 'Cédula' : 'Cédulas'}</div>
            <div>
              <b>{item.attendance.length}</b>{item.attendance.length === 1 ? 'Presença' : 'Presenças'}
            </div>
            <div><b>{item.eligible}</b>Aptos</div>
          </div>
          <form method="POST" data-sveltekit-reload>
            <input type="hidden" name="school" value={item.slug} />
            <label><input type="checkbox" name="loss" />Simular perda da resposta ao confirmar</label>
            <button
              class="primary wide"
              name="action"
              value="enter"
              disabled={item.phase !== 'open'}
              aria-label={'Abrir urna da ' + item.name}
            >
              Abrir urna <ArrowRight size={19} />
            </button>
          </form>
          <div class="line controls">
            <button
              class="link"
              onclick={() => {
                school = item.slug;
                query = '';
              }}
            >
              <Users size={17} />Chamada
            </button>
            <form method="POST" {@attach enhance()}>
              <input type="hidden" name="school" value={item.slug} />
              {#if item.phase === 'paused'}<button name="action" value="resume">
                  <Play size={16} />Retomar
                </button>
              {:else}<button name="action" value="pause"><Pause size={16} />Pausar</button>{/if}
            </form>
          </div>
        </div>
      </article>
    {/each}
  </div>
  <p class="foot">
    Para acompanhar as duas escolas ao mesmo tempo, abra esta página em outra aba. A chamada é manual.
  </p>
</main>
{#if selected}
  <Dialog title="Chamada de teste" close={() => (school = '')}>
    <p class="sub">{selected.name} · {selected.attendance.length} de {selected.eligible} presentes</p>
    <label for="search">Buscar estudante</label>
    <input type="search" id="search" bind:value={query} placeholder="Ex. 001" />
    <div class="names">
      {#each names as name (name)}
        <form
          class="line student"
          method="POST"
          {@attach enhance(
            () =>
              async ({ update }) =>
                update({ reset: false }),
          )}
        >
          <input type="hidden" name="school" value={selected.slug} />
          <input type="hidden" name="action" value="mark" />
          <input type="hidden" name="id" value={name} />
          <input type="hidden" name="present" value={String(!selected.attendance.includes(name))} />
          {name}
          <button class="link" disabled={selected.phase !== 'open'}>
            {selected.attendance.includes(name) ? 'Desfazer presença' : 'Marcar presença'}
          </button>
        </form>
      {:else}<p class="sub">Nenhum estudante encontrado.</p>{/each}
    </div>
  </Dialog>
{/if}

<style>
  .inner,
  main {
    max-width: 990px;
    width: min(92vw, 990px);
    margin: auto;
  }
  main {
    padding: clamp(24px, 5vh, 54px) 0 34px;
  }
  .kicker {
    margin-bottom: 12px;
  }
  .schools {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 24px;
    margin-top: 26px;
  }
  article {
    overflow: hidden;
  }
  .details {
    padding: 24px 26px 21px;
  }
  h2 {
    font-size: clamp(20px, 2vw, 25px);
  }
  .details .line {
    gap: 8px;
    flex-wrap: wrap;
  }
  span {
    background: #def6e9;
    color: #14614e;
    padding: 5px 10px;
    border-radius: 30px;
    font-size: 12px;
    font-weight: 750;
  }
  span.paused {
    background: #fff0c5;
    color: #795115;
  }
  .slates,
  .foot,
  .back,
  .controls {
    color: var(--muted);
    font-size: 14px;
  }
  .slates {
    margin-top: 6px;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    margin-top: 22px;
    padding: 15px 0;
    border: solid var(--edge);
    border-width: 1px 0;
    color: var(--muted);
    font-size: 14px;
  }
  .stats div {
    text-align: center;
  }
  .stats div + div {
    border-left: 1px solid var(--edge);
  }
  b {
    font: 800 25px var(--headline);
    color: var(--ink);
    display: block;
    margin-bottom: 4px;
  }
  label {
    font-weight: 550;
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 19px 0 8px;
    font-size: 14px;
  }
  input[type='checkbox'] {
    width: 17px;
    height: 17px;
    accent-color: var(--accent);
    margin: 0;
  }
  .wide {
    margin-top: 10px;
  }
  .controls {
    margin-top: 17px;
  }
  .foot {
    text-align: center;
    margin: 22px auto 0;
  }
  .names {
    max-height: 42vh;
    overflow: auto;
    margin-top: 12px;
  }
  .student {
    padding: 15px 0;
    gap: 7px;
    border-bottom: 1px solid var(--edge);
    font-size: 14px;
  }
  @media (max-width: 760px) {
    .schools {
      grid-template-columns: 1fr;
      margin-top: 20px;
    }
    .inner,
    main {
      max-width: 500px;
    }
    .details {
      padding: 20px;
    }
    .back,
    .link {
      font-size: 13px;
    }
    .line {
      gap: 7px;
    }
    h1 {
      font-size: 25px;
    }
  }
</style>
