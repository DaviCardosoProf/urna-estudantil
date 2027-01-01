<script lang="ts">
  import { page } from '$app/state';
  import { ArrowLeft, PanelsTopLeft } from '@lucide/svelte';
  import Brand from '../../lib/Brand.svelte';
  import TestGroup from '../../lib/TestGroup.svelte';
  import TestDevice from '../../lib/TestDevice.svelte';
  let panel = $derived(page.url.searchParams.get('painel') === '1');
</script>

<svelte:head><title>Teste de equipamentos · Urna Estudantil</title></svelte:head>
<div class="field-day">
  <header>
    <Brand /><a class="link" href={panel ? '/validacao' : '/'}>
      <ArrowLeft size={16} />{panel ? 'Equipamento' : 'Início'}
    </a>
  </header>
  <main>
    <div class="heading">
      <div>
        <p class="kicker">Preparação da escola</p>
        <h1>{panel ? 'Teste em grupo' : 'Teste do equipamento'}</h1>
      </div>
      {#if !panel}<a class="secondaryAction" href="/validacao?painel=1">
          <PanelsTopLeft size={18} />Organizar grupo
        </a>{/if}
    </div>
    {#if panel}<TestGroup />{:else}<TestDevice />{/if}
    <footer>
      Ambiente de teste · Nenhum voto ou autorização será registrado.
      <a class="link" href="/guia-das-seis-urnas.pdf" download="Urna-Estudantil-Guia.pdf">
        Baixar roteiro do teste (PDF)
      </a>
    </footer>
  </main>
</div>

<style>
  .field-day {
    min-height: 100svh;
    background: var(--entry-background);
    padding: 0 4% 20px;
  }
  header,
  .heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 14px;
  }
  header {
    min-height: 76px;
    max-width: 1220px;
    margin: auto;
  }
  header a {
    min-height: 44px;
    font-size: 14px;
    color: var(--muted);
  }
  main {
    max-width: 930px;
    margin: clamp(16px, 7vh, 90px) auto 0;
  }
  .heading {
    margin-bottom: 24px;
  }
  .heading a {
    font-size: 14px;
  }
  .kicker {
    margin-bottom: 8px;
  }
  h1 {
    font-size: clamp(28px, 4vw, 40px);
  }
  footer {
    color: var(--muted);
    font-size: 14px;
    text-align: center;
    margin-top: 22px;
  }
  footer a {
    display: flex;
    width: fit-content;
    min-height: 40px;
    margin: 0 auto;
  }
  @media (max-width: 650px) {
    header {
      min-height: 64px;
    }
    main {
      margin-top: 16px;
    }
    .heading {
      margin-bottom: 15px;
    }
    .heading a {
      font-size: 13px;
      min-height: 42px;
      padding: 9px 12px;
    }
    footer {
      font-size: 13px;
    }
  }
</style>
