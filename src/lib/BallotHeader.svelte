<script lang="ts">
  import { MonitorCheck, FlaskConical } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  let { school, device, children }: { school: string; device?: string; children: Snippet } = $props();
</script>

<header>
  <div class={['bar', { paired: !!device }]}>
    <img src="/marca.svg" alt="" width="35" height="39" />
    <div class="school"><strong>{school}</strong><small>Urna Estudantil</small></div>
    <span class={{ demo: !device }}>
      {#if device}<MonitorCheck size={16} />{device}{:else}<FlaskConical size={15} />Simulação{/if}
    </span>
    {@render children()}
  </div>
</header>

<style>
  header {
    background: white;
    border-bottom: 1px solid #dde2f1;
    container-type: inline-size;
  }
  .bar {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) fit-content(36%) auto;
    align-items: center;
    gap: 10px;
    width: min(91%, 1210px);
    min-height: 71px;
    margin: auto;
    padding: 13px 0;
    overflow-wrap: anywhere;
    line-height: 1.25;
  }
  .school strong {
    display: block;
    font-weight: 750;
    font-size: 16px;
    letter-spacing: -0.025em;
  }
  small,
  span {
    color: #545f79;
    font-size: 12px;
  }
  span {
    display: flex;
    align-items: center;
    gap: 6px;
    font-weight: 650;
  }
  .demo {
    background: var(--subtle);
    color: var(--accent-dark);
    padding: 7px 11px;
    border-radius: 30px;
  }
  @container (max-width: 520px) {
    .demo {
      padding: 5px 8px;
      font-size: 0.7rem;
    }
    .bar {
      width: 93%;
      min-height: 60px;
      gap: 6px;
      padding: 9px 0;
    }
    .school strong {
      font-size: 14px;
    }
    img {
      width: 27px;
      height: 30px;
    }
    span :global(svg),
    .paired small {
      display: none;
    }
    .paired {
      grid-template-columns: auto minmax(0, 1fr) auto;
      row-gap: 2px;
    }
    .paired img,
    .paired :global(button) {
      grid-row: 1 / 3;
    }
    .paired :global(button) {
      grid-column: 3;
    }
    .paired span {
      grid-area: 2 / 2;
      align-self: start;
    }
    .paired .school {
      align-self: end;
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .bar {
      min-height: 52px;
      padding-block: 4px;
    }
  }
</style>
