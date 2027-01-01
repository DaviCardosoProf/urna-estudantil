<script lang="ts">
  import '../styles.css';
  import { FlaskConical } from '@lucide/svelte';
  import type { LayoutProps } from './$types';
  let { children, data }: LayoutProps = $props();
</script>

{#if data.homologation}
  <aside class="test-mode">
    <FlaskConical size={15} aria-hidden="true" />
    <strong>Homologação</strong> <span>Use apenas dados fictícios</span>
  </aside>
{/if}
{@render children()}

<style>
  .test-mode {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    background: #eeeffc;
    color: #393783;
    min-height: 32px;
    padding: 5px 8px;
    font-size: 12px;
    text-align: center;
    border-bottom: 1px solid #d9dcf4;
  }
  .test-mode span {
    padding-left: 9px;
    border-left: 1px solid #bfc3e3;
  }
  .test-mode ~ :global(*) {
    --screen-height: calc(100svh - 32px);
  }
</style>
