<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { onMount } from 'svelte';
  let {
    remaining,
    again,
    available = true,
  }: { remaining?: number; again?: () => void; available?: boolean } = $props();
  let repeat = $state<HTMLButtonElement>();
  onMount(() => repeat?.focus());
</script>

<div class="done">
  <span><Check size={40} strokeWidth={2.25} /></span>
  {#if again}
    <h1>Simulação concluída</h1>
    <p>Nenhum voto foi registrado.</p>
    <button type="button" bind:this={repeat} onclick={again}>Simular novamente</button>
  {:else}
    <h1>Voto registrado</h1>
    <p>Você já pode sair da urna.</p>
    <div class="interval" aria-live="off">
      <progress max="8" value={8 - (remaining ?? 8)} aria-label="Intervalo entre eleitores"></progress>
      <small>{available ? 'Liberação' : 'Retorno à tela inicial'} em {remaining} s</small>
    </div>
  {/if}
</div>

<style>
  .done {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 13px;
    padding: 24px 0;
  }
  span {
    display: grid;
    place-items: center;
    background: #daf7ea;
    color: #08795f;
    width: 90px;
    height: 90px;
    box-shadow: 0 0 0 9px #e5f8f2;
    margin-bottom: 16px;
    border-radius: 50%;
  }
  h1 {
    font-size: clamp(1.75rem, 4.2vw, 2.75rem);
    letter-spacing: -0.05em;
  }
  p {
    font-size: 1.05rem;
    color: var(--muted);
    margin: 0;
  }
  button {
    border: 1px solid var(--edge);
    border-radius: 13px;
    background: white;
    box-shadow: var(--shade);
    margin-top: 12px;
    padding: 12px 22px;
    min-height: 51px;
    font-size: 15px;
  }
  button:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .interval {
    width: min(280px, 88%);
    margin-top: 12px;
  }
  small {
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
  }
  progress {
    appearance: none;
    display: block;
    width: 100%;
    height: 7px;
    border-radius: 5px;
    border: 0;
    background: #e0e6ef;
    overflow: hidden;
    margin-bottom: 10px;
    accent-color: var(--teal);
  }
  progress::-webkit-progress-bar {
    background: #e0e6ef;
  }
  progress::-webkit-progress-value {
    background: var(--teal);
    border-radius: 5px;
  }
  progress::-moz-progress-bar {
    background: var(--teal);
  }
  @media (prefers-reduced-motion: no-preference) {
    span {
      animation: seal 0.33s ease-out;
    }
    @keyframes seal {
      from {
        transform: scale(0.75);
        opacity: 0.25;
      }
      70% {
        transform: scale(1.05);
      }
    }
  }
</style>
