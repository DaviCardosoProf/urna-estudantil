<script lang="ts">
  import { ImagePlus, ChevronDown, RotateCcw, Check } from '@lucide/svelte';
  import Emblem from './Emblem.svelte';
  let {
    number,
    avatar = $bindable(),
    processing = $bindable(),
  }: { number: number | undefined; avatar: string | null; processing: boolean } = $props();
  const names = [
    'Foguete',
    'Órbita',
    'Chama',
    'Raio',
    'Folha',
    'Sol',
    'Montanha',
    'Cristal',
    'Pena',
    'Bússola',
  ];
  let open = $state(false),
    problem = $state(''),
    input: HTMLInputElement;
  async function choose(file: File | undefined) {
    if (!file) return;
    input.value = '';
    problem = '';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      problem = 'Escolha PNG, JPG ou WebP de até 2 MB.';
      return;
    }
    processing = true;
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 240;
        const ratio = Math.min(240 / bitmap.width, 240 / bitmap.height);
        const w = bitmap.width * ratio,
          h = bitmap.height * ratio;
        canvas.getContext('2d')!.drawImage(bitmap, (240 - w) / 2, (240 - h) / 2, w, h);
        const data = canvas.toDataURL('image/webp', 0.84);
        if (data.length > 90000 || !data.startsWith('data:image/')) throw Error();
        avatar = data;
        open = false;
      } finally {
        bitmap.close();
      }
    } catch {
      problem = 'Não foi possível ler a imagem. Tente um arquivo menor.';
    } finally {
      processing = false;
    }
  }
</script>

<div class="art">
  <button
    type="button"
    class="choose"
    aria-expanded={open}
    disabled={processing}
    onclick={() => {
      open = !open;
      problem = '';
    }}
  >
    <Emblem number={number || 1} {avatar} size="54px" />
    <span>
      Emblema da chapa<small>
        {processing ? 'Preparando imagem…' : avatar ? 'Trocar emblema' : 'Automático · Personalizar'}
      </small>
    </span>
    <ChevronDown size={19} />
  </button>
  {#if open}
    <div class="icons">
      {#each names as name, i}
        <button
          type="button"
          disabled={processing}
          aria-label={name}
          aria-pressed={avatar === 'icon:' + i}
          onclick={() => {
            avatar = 'icon:' + i;
            open = false;
            problem = '';
          }}
        >
          <Emblem number={i + 1} size="clamp(32px,10vw,46px)" />
          {#if avatar === 'icon:' + i}<Check size={13} />{/if}
        </button>
      {/each}
    </div>
    <div class="line">
      <button class="link" type="button" disabled={processing} onclick={() => input.click()}>
        <ImagePlus size={17} />Enviar imagem
      </button>
      {#if avatar}<button
          type="button"
          class="link"
          disabled={processing}
          onclick={() => {
            avatar = null;
            open = false;
            problem = '';
          }}
        >
          <RotateCcw size={15} />Automático
        </button>{/if}
    </div>
  {/if}
  <input
    hidden
    type="file"
    accept="image/png,image/jpeg,image/webp"
    bind:this={input}
    onchange={() => choose(input.files?.[0])}
  />
  {#if problem}<small role="alert">{problem}</small>{/if}
</div>

<style>
  .art {
    margin-top: 18px;
  }
  .choose {
    width: 100%;
    padding: 10px 12px;
    background: var(--surface);
    border: 1px solid var(--edge);
    border-radius: 16px;
    gap: 13px;
    text-align: left;
  }
  .choose span {
    flex: 1;
  }
  small {
    margin-top: 4px;
    font-size: 14px;
  }
  .icons {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
    margin: 12px 0;
  }
  .icons button {
    padding: 6px 0;
    border-radius: 11px;
    position: relative;
  }
  .icons button :global(> svg) {
    position: absolute;
    bottom: 0;
    right: 2px;
    color: var(--accent);
  }
  .icons button:hover,
  .choose:hover,
  .icons button[aria-pressed='true'] {
    background: var(--subtle);
  }
  input[hidden] {
    display: none;
  }
  .line {
    flex-wrap: wrap;
    gap: 6px;
  }
  .link {
    font-size: 14px;
  }
</style>
