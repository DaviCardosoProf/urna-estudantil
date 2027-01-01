<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    Check,
    CircleCheck,
    CircleSlash,
    CircleX,
    File,
    LockKeyhole,
    Undo2,
    X,
  } from '@lucide/svelte';
  import Emblem from './Emblem.svelte';
  import { ballotGroups, choiceLabel, type Choice } from './voting';

  let {
    choices,
    question,
    caption,
    disabled = false,
    confirm,
    cancel,
    cue,
  }: {
    choices: Choice[];
    question?: string | null;
    caption: string;
    disabled?: boolean;
    confirm: (choice: Choice) => void;
    cancel?: () => void;
    cue?: (event: 'select' | 'back') => void;
  } = $props();
  const id = $props.id();
  const groups = $derived(ballotGroups(choices));
  const entries = $derived(groups.entries);
  const subject = $derived(groups.approval);
  let selected = $state.raw<Choice | null>(null);
  let title: HTMLHeadingElement;
  const buttons: Record<string, HTMLButtonElement> = {};

  // O foco inicial é neutro. Nenhuma chapa começa destacada.
  onMount(() => title.focus({ preventScroll: true }));
  async function pick(option: Choice) {
    if (selected) return;
    cue?.('select');
    selected = option;
    await tick();
    title.focus({ preventScroll: true });
    title.scrollIntoView({ block: 'nearest' });
  }
  async function correct() {
    if (!selected) return;
    const previous = selected.id;
    cue?.('back');
    selected = null;
    await tick();
    buttons[previous]?.focus();
  }
</script>

{#snippet emblem(option: Choice)}
  <Emblem avatar={option.avatar} number={option.number} size="var(--badge)" />
  {#if option.number != null}<span class="number">
      Chapa {String(option.number).padStart(2, '0')}
    </span>{/if}
{/snippet}
{#snippet identity(option: Choice)}
  {#if option.kind === 'slate'}
    {@render emblem(option)}
  {:else if option.kind === 'approve'}
    <CircleCheck size={42} />
  {:else if option.kind === 'reject'}
    <CircleX size={42} />
  {:else if option.kind === 'blank'}
    <File size={42} />
  {:else}
    <CircleSlash size={42} />
  {/if}
  <strong>{choiceLabel(option)}</strong>
{/snippet}

<div class="paper">
  <div
    class={{
      stage: true,
      multirow: entries.length >= 4 && !selected,
      review: !!selected,
      approval: !!subject,
    }}
  >
    <div class="caption">{caption}</div>
    {#if subject && !selected}
      <div class="subject">{@render emblem(subject)}</div>
    {/if}
    <h1 {id} tabindex="-1" bind:this={title} aria-describedby={selected ? id + '-choice' : undefined}>
      {selected
        ? 'Confira seu voto'
        : subject
          ? question || 'Você aprova esta chapa?'
          : 'Escolha sua chapa'}
    </h1>
    {#if selected}
      <div id={id + '-choice'} class="chosen">
        {#if subject && (selected.kind === 'approve' || selected.kind === 'reject')}
          <div class="subject">{@render emblem(subject)}</div>
          <p>{question || 'Você aprova esta chapa?'}</p>
        {/if}
        {@render identity(selected)}
      </div>
      <div class="options">
        <button type="button" onclick={correct}><Undo2 size={19} />Corrigir</button>
        <button
          type="button"
          class="confirm"
          {disabled}
          onclick={() => selected && !disabled && confirm(selected)}
        >
          <Check size={20} />Confirmar
        </button>
      </div>
    {:else}
      <div
        role="group"
        aria-labelledby={id}
        class={{ slates: true, solo: entries.length === 1, triple: groups.columns === 3 }}
      >
        {#each entries as option (option.id)}
          <button
            type="button"
            class="slate"
            bind:this={buttons[option.id]}
            onclick={() => pick(option)}
          >
            {@render identity(option)}
          </button>
        {/each}
      </div>
      {#if groups.extras.length}
        <div class="options">
          {#each groups.extras as option (option.id)}
            <button type="button" bind:this={buttons[option.id]} onclick={() => pick(option)}>
              {#if option.kind === 'blank'}<File size={18} />{:else}<CircleSlash size={18} />{/if}
              {choiceLabel(option)}
            </button>
          {/each}
        </div>
      {/if}
    {/if}
    <footer>
      <span><LockKeyhole size={15} />Seu voto é secreto</span>
      {#if cancel && !selected}
        <button type="button" onclick={cancel}><X size={16} />Cancelar voto</button>
      {/if}
    </footer>
  </div>
</div>

<style>
  .paper {
    container-type: inline-size;
    text-align: center;
    overflow-wrap: anywhere;
    color: var(--ink);
    font: 500 0.94rem/1.4 var(--headline);
    letter-spacing: -0.012em;
  }
  .stage {
    --badge: clamp(78px, 15svh, 102px);
    margin: auto;
    max-width: 830px;
  }
  .caption,
  .number {
    color: var(--accent);
    font-weight: 760;
    font-size: 0.75rem;
    letter-spacing: 0.103em;
    text-transform: uppercase;
  }
  .caption {
    margin-bottom: 8px;
  }
  .number {
    color: var(--accent-dark);
    margin: 15px 0 4px;
    max-width: 100%;
  }
  h1 {
    font-size: clamp(1.65rem, 5.7cqw, 3rem);
    font-weight: 790;
    line-height: 1.1;
    letter-spacing: -0.035em;
    margin: 0 0 clamp(16px, 3.4svh, 27px);
    text-wrap: balance;
    outline: none;
    scroll-margin: 32px;
  }
  .multirow h1,
  .approval h1,
  .review h1 {
    font-size: clamp(1.6rem, 4.6cqw, 2.32rem);
    margin-bottom: 18px;
  }
  .slates,
  .options {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: clamp(9px, 2.4cqw, 18px);
    grid-auto-rows: 1fr;
  }
  /* Uma chapa ocupa duas faixas para centralizar a última fila sem aumentar os cartões. */
  .slate {
    grid-column: span 2;
    gap: 0;
  }
  .slate:nth-child(odd):last-child {
    grid-column: 2 / span 2;
  }
  .slates.solo {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    max-width: 410px;
    margin: auto;
  }
  .solo .slate:only-child {
    grid-column: 1;
  }
  @container (min-width:520px) {
    .slates.triple {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .triple .slate:nth-child(odd):last-child {
      grid-column: span 2;
    }
    .triple .slate:nth-child(3n + 1):nth-last-child(2) {
      grid-column: 2 / span 2;
    }
    .triple .slate:nth-child(3n + 1):last-child {
      grid-column: 3 / span 2;
    }
  }
  .slate,
  .chosen,
  .options button {
    background: white;
    color: #161d35;
    border: 1px solid #dbe1f0;
    border-radius: 19px;
    box-shadow:
      0 3px 6px #243a6905,
      0 9px 26px #243a6909;
    min-width: 0;
    transition:
      box-shadow 0.15s,
      border-color 0.15s,
      transform 0.15s,
      background 0.15s;
  }
  .slate,
  .chosen,
  .subject {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
  }
  .slate,
  .chosen {
    padding: clamp(19px, 4svh, 32px) 14px;
    min-height: clamp(190px, 34svh, 240px);
    text-align: center;
  }
  strong {
    overflow-wrap: anywhere;
    max-width: 100%;
    font-size: clamp(1.1rem, 3.5cqw, 1.8rem);
    font-weight: 760;
    line-height: 1.15;
    letter-spacing: -0.04em;
    color: var(--ink);
    text-wrap: balance;
  }
  .triple strong,
  .multirow strong {
    font-size: clamp(1.04rem, 2.9cqw, 1.38rem);
  }
  .triple,
  .multirow .slates {
    gap: 12px;
  }
  .multirow .slates {
    --badge: clamp(52px, 9svh, 66px);
  }
  .multirow .slate {
    padding: 11px 9px;
    min-height: 142px;
  }
  .multirow .number {
    font-size: 0.7rem;
    margin-top: 7px;
  }
  .subject {
    --badge: 68px;
    margin: 12px auto 8px;
  }
  .subject .number {
    margin: 8px 0 0;
  }
  .approval,
  .review {
    max-width: 650px;
  }
  .approval .slate {
    min-height: 138px;
    padding: 20px 10px;
  }
  .approval .slate > :global(svg),
  .chosen > :global(svg) {
    color: var(--accent);
    margin-bottom: 12px;
  }
  .chosen {
    --badge: 94px;
    min-height: 194px;
    padding: 24px 18px;
  }
  .chosen p {
    color: var(--muted);
    font-size: 1.05rem;
    margin: 0 0 20px;
  }
  .chosen .subject {
    margin-top: 0;
  }
  .options {
    margin: 16px auto 0;
    max-width: 684px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .options button {
    min-height: 54px;
    font-size: 1.02rem;
    font-weight: 650;
    gap: 9px;
    padding: 11px 7px;
    border-radius: 14px;
  }
  .multirow .options {
    margin-top: 12px;
  }
  .multirow .options button {
    min-height: 48px;
  }
  .options .confirm {
    color: white;
    background: var(--accent);
    border-color: var(--accent);
    box-shadow: 0 4px 12px #5250d92a;
  }
  @media (hover: hover) {
    .slate:hover,
    .options button:enabled:hover {
      border-color: #8f8ef0;
      box-shadow: 0 6px 20px #303b8c19;
      transform: translateY(-2px);
    }
    .options .confirm:enabled:hover {
      background: var(--accent-dark);
    }
    footer button:hover {
      color: var(--accent);
    }
  }
  .slate:active,
  .options button:enabled:active {
    transform: translateY(1px);
  }
  footer,
  footer span {
    display: flex;
    align-items: center;
    justify-content: center;
  }
  footer {
    flex-wrap: wrap;
    color: var(--muted);
    font-size: 0.81rem;
    gap: 0 24px;
    margin-top: clamp(12px, 3svh, 28px);
  }
  footer span,
  footer button {
    gap: 7px;
  }
  footer button {
    color: inherit;
    min-height: 44px;
    padding: 0 6px;
    border-radius: 10px;
  }
  @container (max-width:589px) {
    .stage {
      --badge: 68px;
    }
    .slates,
    .options {
      gap: 10px;
    }
    .slate {
      min-height: 170px;
      padding: 18px 7px;
    }
    .number {
      font-size: 0.67rem;
      margin: 11px 0 4px;
    }
    .caption {
      font-size: 0.66rem;
      letter-spacing: 0.075em;
    }
    strong {
      font-size: clamp(1rem, 4.9cqw, 1.34rem);
    }
    h1,
    .approval h1,
    .multirow h1,
    .review h1 {
      font-size: clamp(1.55rem, 7cqw, 2.05rem);
      margin-bottom: 16px;
    }
    .multirow .slates,
    .triple {
      --badge: 52px;
      gap: 9px;
    }
    .multirow .slate,
    .triple .slate {
      padding: 10px 5px;
      min-height: 124px;
    }
    .multirow .number,
    .triple .number {
      margin: 7px 0 3px;
      font-size: 0.65rem;
    }
    .multirow strong,
    .triple strong {
      font-size: clamp(0.95rem, 4.45cqw, 1.18rem);
    }
    .options {
      margin-top: 11px;
    }
    .options button {
      gap: 6px;
      font-size: 0.94rem;
      padding: 10px 4px;
      min-height: 49px;
    }
    .chosen strong {
      font-size: 1.35rem;
    }
    .subject {
      --badge: 58px;
    }
    .approval .slate {
      min-height: 114px;
    }
    footer {
      font-size: 0.76rem;
      gap: 0 13px;
      margin-top: 10px;
    }
  }
  @container (max-width:355px) {
    .stage {
      --badge: 58px;
    }
    .slate {
      padding-inline: 4px;
      min-height: 145px;
    }
    .slates,
    .options {
      gap: 8px;
    }
    .options button {
      font-size: 0.86rem;
    }
    footer {
      gap: 0 5px;
    }
    footer button {
      padding-inline: 3px;
    }
  }
  @container (max-width:247px) {
    .slates,
    .options {
      grid-template-columns: minmax(0, 1fr);
    }
    .slates > .slate,
    .slates > .slate:nth-child(odd):last-child {
      grid-column: 1;
    }
  }
  @media (max-height: 720px) and (max-width: 640px) {
    .multirow .slates,
    .triple {
      --badge: 48px;
    }
    .multirow .slate {
      min-height: 110px;
      padding-block: 8px;
    }
    .chosen {
      min-height: 155px;
      padding-block: 17px;
    }
    .caption {
      margin-bottom: 5px;
    }
    footer {
      margin-top: 9px;
    }
  }
  @media (max-height: 560px) {
    .stage {
      --badge: 53px;
    }
    .slate,
    .chosen {
      min-height: 130px;
      padding-block: 11px;
    }
    .number {
      margin-top: 7px;
    }
    h1,
    .approval h1,
    .multirow h1,
    .review h1 {
      font-size: 1.52rem;
      margin-bottom: 12px;
    }
    .options button {
      min-height: 45px;
    }
    .subject {
      --badge: 44px;
    }
  }
  @media (max-height: 620px) and (max-width: 640px) {
    .multirow .slates {
      --badge: 42px;
      gap: 7px;
    }
    .multirow .slate {
      min-height: 99px;
      padding-block: 6px;
    }
    .multirow .options {
      margin-top: 8px;
    }
    .multirow .options button {
      min-height: 44px;
    }
    .multirow h1 {
      margin-bottom: 10px;
    }
    .multirow footer {
      margin-top: 3px;
    }
    .multirow .number {
      margin: 4px 0 2px;
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .caption {
      font-size: 0.68rem;
      margin-bottom: 3px;
    }
    h1,
    .approval h1,
    .multirow h1,
    .review h1 {
      font-size: 1.32rem;
      margin-bottom: 7px;
    }
    .slates,
    .multirow .slates {
      gap: 6px;
      --badge: clamp(34px, 10svh, 46px);
    }
    .slate,
    .multirow .slate,
    .approval .slate {
      flex-direction: row;
      gap: 8px;
      min-height: clamp(52px, 16svh, 74px);
      padding: 5px 7px;
      border-radius: 13px;
    }
    .slate:has(.number) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      grid-template-rows: auto auto;
      align-content: center;
      gap: 2px 8px;
      text-align: left;
    }
    .slate :global(.seal) {
      grid-row: 1 / 3;
    }
    .slate .number {
      margin: 0;
      font-size: 0.64rem;
    }
    .slate strong {
      font-size: clamp(0.9rem, 2.3cqw, 1.1rem);
      letter-spacing: -0.02em;
    }
    .approval .slate > :global(svg) {
      margin: 0;
      width: 30px;
      height: 30px;
    }
    .options,
    .multirow .options {
      margin-top: 6px;
    }
    .options button,
    .multirow .options button {
      min-height: 44px;
      padding-block: 6px;
    }
    .subject {
      margin: 4px auto;
    }
    .chosen {
      --badge: 48px;
      min-height: 106px;
      padding-block: 10px;
    }
    .chosen strong {
      font-size: 1.18rem;
    }
    footer,
    .multirow footer {
      margin-top: 3px;
    }
    .review footer {
      margin-top: 9px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .paper button {
      transform: none !important;
    }
  }
</style>
