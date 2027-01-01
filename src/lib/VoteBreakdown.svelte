<script lang="ts">
  import { Flag, File, CircleSlash, CircleCheck, CircleX } from '@lucide/svelte';
  import { participationLabel, type Station } from './polling';
  import type { Score } from './results';
  import Emblem from './Emblem.svelte';
  let { rows, total, slates }: { rows: Score[]; total: number; slates?: Station['slates'] } = $props();
  const other = (r: Score) => r.kind === 'blank' || r.kind === 'null';
  const entries = $derived(
    rows.map((row) => ({ row, slate: slates?.find((s) => s.id === row.slate) })),
  );
  const valid = $derived(rows.reduce((sum, row) => sum + (other(row) ? 0 : row.votes), 0));
  const share = (votes: number) => (total ? (100 * votes) / total : 0);
</script>

<div class="count">
  <strong>{total} {total === 1 ? 'cédula' : 'cédulas'}</strong>
  <span>{valid} {valid === 1 ? 'voto válido' : 'votos válidos'}</span>
</div>
<div class="distribution">
  {#each entries as { row, slate }}
    <div class={{ score: true, other: other(row) }}>
      {#if slate && row.kind === 'slate'}
        <Emblem avatar={slate.avatar} number={slate.number} size="var(--diameter)" />
      {:else}
        <span class="symbol" aria-hidden="true">
          {#if row.kind === 'blank'}<File size={18} />{:else if row.kind === 'null'}<CircleSlash
              size={19}
            />{:else if row.kind === 'approve'}<CircleCheck
              size={20}
            />{:else if row.kind === 'reject'}<CircleX size={20} />{:else}<Flag size={18} />{/if}
        </span>
      {/if}
      <div class="bar">
        <div class="caption">
          <strong>{row.kind === 'blank' ? 'Em branco' : row.label}</strong>
          <span>{participationLabel(share(row.votes))}</span>
          <b>{row.votes}</b>
        </div>
        <div class="track"><div style:width={share(row.votes) + '%'}></div></div>
      </div>
    </div>
  {/each}
</div>
<small>Percentuais sobre o total de cédulas do turno.</small>

<style>
  .count,
  .score,
  .caption,
  .symbol {
    display: flex;
    align-items: center;
  }
  .count {
    gap: 4px 14px;
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 15px;
    margin: 16px 0 6px;
  }
  .count strong {
    color: var(--ink);
    font-size: 18px;
    letter-spacing: -0.03em;
  }
  .distribution {
    container-type: inline-size;
  }
  .score {
    --diameter: 44px;
    --tone: var(--accent);
    gap: 16px;
    padding: 13px 0;
    font-variant-numeric: tabular-nums;
  }
  .score.other {
    --tone: #78839b;
  }
  .other:not(.other + .other) {
    border-top: 1px solid var(--edge);
    margin-top: 8px;
    padding-top: 20px;
  }
  .symbol {
    flex: none;
    width: var(--diameter);
    height: var(--diameter);
    border-radius: 50%;
    color: var(--accent-dark);
    font-weight: 730;
    justify-content: center;
    background: var(--subtle);
    font-size: 15px;
  }
  .other .symbol {
    background: var(--soft);
    color: var(--muted);
  }
  .bar {
    flex: 1;
    min-width: 0;
  }
  .caption {
    gap: 15px;
  }
  .caption strong {
    flex: 1;
    min-width: 0;
    font-size: 17px;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  .caption span,
  small {
    color: var(--muted);
    font-size: 14px;
  }
  .caption b {
    min-width: 2ch;
    text-align: right;
    font-size: 21px;
    letter-spacing: -0.035em;
  }
  .track {
    border-radius: 10px;
    overflow: hidden;
    background: #edf0f7;
    margin-top: 6px;
  }
  .track div {
    height: 9px;
    border-radius: inherit;
    background: var(--tone);
  }
  small {
    margin-top: 12px;
  }
  @container (max-width:460px) {
    .score {
      --diameter: 34px;
      gap: 9px;
    }
    .caption {
      gap: 8px;
    }
    .caption strong {
      font-size: 15px;
    }
    .caption b {
      font-size: 18px;
    }
    .caption span {
      font-size: 13px;
    }
    .symbol {
      font-size: 12px;
    }
  }
  @container (max-width:290px) {
    .score .symbol,
    .score :global(.seal) {
      display: none;
    }
  }
</style>
