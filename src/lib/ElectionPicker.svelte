<script lang="ts">
  import { goto } from '$app/navigation';
  import { ChevronDown } from '@lucide/svelte';
  import { phaseLabel, schoolPage, type Edition } from './navigation';
  let {
    school,
    selected,
    elections,
    reports = false,
    detail = false,
  }: {
    school: string;
    selected: Edition | null;
    elections: Edition[];
    reports?: boolean;
    detail?: boolean;
  } = $props();
  function choose(id: string) {
    if (id) void goto(schoolPage(school, reports ? 'relatorios' : 'geral', id));
  }
  const caption = $derived(
    selected
      ? detail ||
        elections.some(
          (e) =>
            e.id !== selected.id && e.year === selected.year && phaseLabel(e) === phaseLabel(selected),
        )
        ? selected.title
        : selected.year
      : 'Escolher eleição',
  );
</script>

{#if elections.length}
  <label
    class={{ edition: true, detail }}
    title={selected ? selected.title + ' · ' + phaseLabel(selected) : 'Escolher eleição'}
  >
    <span>{caption}</span>{#if selected}<b>· {phaseLabel(selected)}</b>{/if}<ChevronDown size={16} />
    <select
      aria-label="Selecionar eleição"
      value={selected?.id ?? ''}
      onchange={(event) => choose(event.currentTarget.value)}
    >
      {#if !selected}<option value="" disabled>Escolher eleição</option>{/if}
      {#each elections as item}
        <option value={item.id}>{item.title} · {phaseLabel(item)}</option>
      {/each}
    </select>
  </label>
{/if}

<style>
  .edition {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 39px;
    padding: 7px 10px 7px 14px;
    min-width: 0;
    max-width: min(50%, 390px);
    margin: 0;
    white-space: nowrap;
    color: #384660;
    background: white;
    border: 1px solid #d8dff1;
    border-radius: 11px;
    font-size: clamp(0.795rem, 1.1vw, 0.9rem);
    font-weight: 600;
    letter-spacing: -0.01em;
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
  }
  b {
    font-weight: 550;
  }
  .edition :global(svg) {
    margin-left: 5px;
  }
  select {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
    height: 100%;
    font-size: 16px;
  }
  .edition:hover {
    border-color: #9b9aee;
  }
  .edition:focus-within {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 800px) {
    .edition {
      min-height: 42px;
      font-size: 0.76rem;
      padding: 6px 8px;
      gap: 3px;
      max-width: 58%;
    }
    .edition :global(svg) {
      margin-left: 1px;
    }
    .detail {
      max-width: 100%;
      width: 100%;
      border: 0;
      background: transparent;
      padding-inline: 0;
    }
    .detail :global(svg) {
      margin-left: auto;
    }
    .detail b {
      margin-left: 3px;
    }
  }
</style>
