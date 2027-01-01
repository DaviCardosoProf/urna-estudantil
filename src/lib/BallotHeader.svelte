<script lang="ts">
  import { MonitorCheck, FlaskConical } from '@lucide/svelte';
  import type { Snippet } from 'svelte';
  let { school, device, children }: { school: string; device?: string; children: Snippet } = $props();
</script>

<header>
  <div class="bar">
    <div class="school">
      <img src="/marca.svg" alt="" width="35" height="39" />
      <div><strong>{school}</strong><small>Urna Estudantil</small></div>
    </div>
    <div class="tools">
      <span class={{ demo: !device }}>
        {#if device}<MonitorCheck size={16} />{device}{:else}<FlaskConical size={15} />Simulação{/if}
      </span>
      {@render children()}
    </div>
  </div>
</header>

<style>
  header {
    background: white;
    border-bottom: 1px solid #dde2f1;
    container-type: inline-size;
  }
  .bar,
  .school,
  .tools,
  span {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .bar {
    width: min(91%, 1210px);
    min-height: 71px;
    justify-content: space-between;
    margin: auto;
    padding: 13px 0;
  }
  .school {
    min-width: 0;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }
  .school strong {
    display: block;
    font-weight: 750;
    font-size: 16px;
    letter-spacing: -0.035em;
  }
  .school small,
  span {
    color: #545f79;
    font-size: 12px;
  }
  .tools {
    max-width: 49%;
    justify-content: flex-end;
  }
  span {
    gap: 6px;
    min-width: 0;
    font-weight: 650;
    overflow-wrap: anywhere;
  }
  .demo {
    background: var(--subtle);
    color: var(--accent-dark);
    padding: 7px 11px;
    border-radius: 30px;
  }
  @container (max-width:520px) {
    .demo {
      padding: 5px 8px;
      font-size: 0.7rem;
    }
    .bar {
      width: 93%;
      min-height: 60px;
      padding: 9px 0;
    }
    .school,
    .tools {
      gap: 6px;
    }
    .school strong {
      font-size: 14px;
    }
    .school img {
      width: 27px;
      height: 30px;
    }
    span :global(svg) {
      display: none;
    }
  }
  @container (max-width:298px) {
    .bar {
      flex-wrap: wrap;
    }
    .tools {
      max-width: 100%;
      margin-left: auto;
    }
  }
</style>
