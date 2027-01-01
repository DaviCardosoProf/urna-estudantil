<script lang="ts">
  import { X } from '@lucide/svelte';
  import { onMount, type Snippet } from 'svelte';
  let {
    title,
    close,
    children,
    header,
  }: { title: string; close: () => void; children: Snippet; header?: Snippet<[Snippet]> } = $props();
  let dialog: HTMLDialogElement;
  onMount(() => {
    dialog.showModal();
    return () => dialog?.close();
  });
</script>

<dialog
  bind:this={dialog}
  aria-label={header ? title : undefined}
  aria-labelledby={header ? undefined : 'dialog-title'}
  class={{ framed: !!header }}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
>
  {#snippet closeButton()}<button type="button" class="icon" onclick={close} aria-label="Fechar">
      <X size={20} />
    </button>{/snippet}
  {#if header}
    {@render header(closeButton)}
  {:else}
    <div class="line">
      <h2 id="dialog-title">{title}</h2>
      {@render closeButton()}
    </div>
  {/if}
  {@render children()}
</dialog>

<style>
  dialog.framed {
    padding: 0;
    width: min(940px, 95vw);
    max-width: 95vw;
    max-height: 94svh;
    overscroll-behavior: contain;
    border-radius: 16px;
    overflow: auto;
  }
</style>
