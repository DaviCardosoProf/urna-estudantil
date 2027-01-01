<script lang="ts">
  import { ClipboardCheck, Vote, UsersRound } from '@lucide/svelte';
  import { participationLabel, type Station } from './polling';

  let { stats }: { stats: NonNullable<Station['totals']> } = $props();
  const percent = $derived(stats.eligible ? (100 * stats.present) / stats.eligible : 0);
</script>

<div class="turnout">
  <div class="numbers">
    <div><ClipboardCheck size={18} /><span>Presenças</span><strong>{stats.present}</strong></div>
    <div><UsersRound size={18} /><span>Aptos</span><strong>{stats.eligible}</strong></div>
    <div>
      <Vote size={18} /><span>Cédulas</span><strong>{stats.received}</strong>
    </div>
  </div>
  <div class="rate">
    <div><span>Participação</span><b>{participationLabel(percent)}</b></div>
    <progress max="100" value={percent} aria-label="Participação"></progress>
  </div>
</div>

<style>
  .turnout {
    display: flex;
    gap: 24px;
    align-items: center;
    flex-wrap: wrap;
    font-size: 14px;
    font-weight: 550;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .numbers {
    display: flex;
    flex: 1 1 300px;
    gap: 12px;
    justify-content: space-between;
  }
  .numbers div {
    display: grid;
    align-items: center;
    column-gap: 6px;
    grid-template-columns: auto 1fr;
  }
  .numbers :global(svg) {
    color: var(--accent);
  }
  strong {
    grid-column: 1/-1;
    font-size: 26px;
    line-height: 1.1;
    margin-top: 6px;
    color: var(--ink);
    letter-spacing: -0.04em;
  }
  .rate {
    flex: 1.1 1 190px;
    max-width: 100%;
  }
  .rate div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
  .rate b {
    color: var(--teal);
    font-size: 21px;
    letter-spacing: -0.035em;
  }
  progress {
    appearance: none;
    background: var(--soft);
    height: 9px;
    border: 0;
    width: 100%;
    display: block;
    margin: 9px 0 5px;
    border-radius: 20px;
    overflow: hidden;
  }
  progress::-webkit-progress-bar {
    background: var(--soft);
  }
  progress::-webkit-progress-value {
    background: var(--teal);
    border-radius: 20px;
  }
  progress::-moz-progress-bar {
    background: var(--teal);
    border-radius: 20px;
  }
  @container (max-width:610px) {
    .turnout {
      gap: 12px;
    }
    .numbers {
      flex-basis: 100%;
    }
  }
  @container (max-width:370px) {
    .numbers :global(svg) {
      display: none;
    }
    .numbers {
      font-size: 13px;
      gap: 4px;
    }
    .numbers div {
      display: block;
    }
    .numbers strong {
      display: block;
      font-size: 23px;
    }
  }
</style>
