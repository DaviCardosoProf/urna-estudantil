<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import { QrCode, Plus, Monitor, ShieldOff, Check, ArrowUpRight } from '@lucide/svelte';
  import Dialog from './Dialog.svelte';
  import { readCamera } from './qr';
  import { codeFormat, readPairingCode, type Control, type Station } from './polling';
  let {
    station,
    command,
    initial = false,
    oncancel,
    busy,
  }: {
    station: Station;
    command: (cmd: Control) => Promise<void>;
    initial?: boolean;
    oncancel?: () => void;
    busy: boolean;
  } = $props();
  import { untrack } from 'svelte';
  let modal = $state(untrack(() => (initial ? 'add' : ''))),
    target = $state(''),
    label = $state(''),
    code = $state(''),
    issue = $state(''),
    camera = $state(false);
  let video = $state<HTMLVideoElement>()!;
  let reader: AbortController | undefined;
  function stop() {
    reader?.abort();
    reader = undefined;
    camera = false;
  }
  function close() {
    if (busy) return;
    stop();
    modal = '';
    target = '';
    label = '';
    code = '';
    issue = '';
  }
  onDestroy(stop);
  async function scan() {
    if (camera) {
      stop();
      return;
    }
    const current = (reader = new AbortController());
    issue = '';
    camera = true;
    const failed = () => {
      if (!current.signal.aborted) {
        stop();
        issue = 'Câmera indisponível. Digite o código da urna.';
      }
    };
    try {
      await tick();
      await readCamera(
        video,
        current.signal,
        (text) => {
          const scanned = readPairingCode(text);
          if (scanned) {
            code = scanned;
            stop();
            void submit();
          } else if (text.startsWith('UE-TESTE:')) {
            issue = 'Este QR Code é de teste. Abra a urna de votação para gerar a autorização.';
          }
        },
        failed,
      );
    } catch {
      failed();
    }
  }
  async function submit() {
    if (busy) return;
    stop();
    issue = '';
    try {
      await command(
        modal === 'add'
          ? { action: 'pair', code: codeFormat(code), label }
          : { action: 'block', device: target },
      );
      await tick();
      close();
    } catch (ex) {
      issue = ex instanceof Error ? ex.message : 'Tente novamente.';
    }
  }
</script>

<div class="line deviceTop">
  <p>
    Abra <a class="link" href="/urna" target="_blank" rel="noopener noreferrer">
      Urna de votação <ArrowUpRight size={16} />
    </a>
    no aparelho dos estudantes.
    <a class="link" href="/validacao?painel=1" target="_blank" rel="noopener noreferrer">
      Testar equipamentos <ArrowUpRight size={16} />
    </a>
  </p>
  <button class="primary" onclick={() => (modal = 'add')}><Plus size={18} />Adicionar urna</button>
</div>
<section class="card rows">
  {#each station.terminals ?? [] as device (device.id)}
    <div class="row">
      <span class="avatar"><Monitor size={20} /></span>
      <div class="grow">
        <strong>{device.label}</strong><small class={{ online: device.online }}>
          {device.enabled ? (device.online ? 'Conectada' : 'Sem sinal') : 'Bloqueada'}
        </small>
      </div>
      {#if device.enabled}<button
          class="link"
          onclick={() => {
            target = device.id;
            modal = 'block';
          }}
        >
          <ShieldOff size={16} />Bloquear
        </button>{/if}
    </div>
  {:else}
    <div class="emptyDevices">
      <Monitor size={38} />
      <h2>Nenhuma urna autorizada</h2>
      <p>Em “Adicionar urna”, digite o código exibido no aparelho ou leia o QR Code.</p>
    </div>
  {/each}
</section>
<small class="note">
  A autorização vale só para esta eleição. Use outro dispositivo ou uma janela anônima, sem entrar na
  conta.
</small>
{#if modal}
  <Dialog
    title={modal === 'add' ? 'Adicionar urna' : 'Bloquear urna?'}
    close={() => {
      if (!busy) {
        close();
        oncancel?.();
      }
    }}
  >
    {#if modal === 'add'}
      <p class="sub">
        Use um aparelho sem sessão de administrador. Nele, abra <a
          class="link"
          href="/urna"
          target="_blank"
          rel="noopener noreferrer"
        >
          Urna de votação <ArrowUpRight size={15} />
        </a> e use o código de oito caracteres ou leia o QR Code com a câmera deste aparelho.
      </p>
      <form
        onsubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label for="code">Código da urna</label>
        <div class="control">
          <input
            id="code"
            spellcheck="false"
            autocomplete="off"
            placeholder="ABCD 2345"
            maxlength="12"
            required
            value={code}
            oninput={(e) => {
              code = codeFormat(e.currentTarget.value).slice(0, 8);
              e.currentTarget.value = code;
              issue = '';
            }}
          />
          <button
            type="button"
            class="secondaryAction"
            aria-label="Ler QR Code"
            title="Ler QR Code"
            disabled={busy}
            onclick={scan}
          >
            <QrCode size={24} />
          </button>
        </div>
        {#if camera}<video muted playsinline bind:this={video}></video><small>
            Aponte para o QR Code para autorizar a urna.
          </small>{/if}
        <label for="nickname">Nome <span>· Opcional</span></label>
        <input id="nickname" placeholder="Ex. Biblioteca" maxlength="48" bind:value={label} />
        {#if issue}<p role="alert" class="alert">{issue}</p>{/if}
        <button class="primary wide" disabled={busy || codeFormat(code).length !== 8}>
          <Check size={19} />Autorizar urna
        </button>
      </form>
    {:else}
      <p class="sub">
        {station.terminals?.find((d) => d.id === target)?.label} deixará de aceitar votos. Para voltar, será
        preciso autorizar um novo código.
      </p>
      {#if issue}<p role="alert" class="alert">{issue}</p>{/if}
      <button class="primary wide danger" disabled={busy} onclick={submit}>Bloquear urna</button>
    {/if}
  </Dialog>
{/if}

<style>
  .emptyDevices {
    text-align: center;
    padding: clamp(28px, 5vw, 60px) 20px;
  }
  .emptyDevices :global(svg) {
    color: var(--accent);
  }
  .emptyDevices h2 {
    margin: 12px 0 7px;
    font-size: 1.45rem;
  }
  .emptyDevices p {
    max-width: 410px;
    margin: auto;
  }
  .line {
    flex-wrap: wrap;
    margin-bottom: 19px;
  }
  p,
  .note,
  label span {
    color: var(--muted);
  }
  .note {
    margin-top: 19px;
  }
  .online {
    color: var(--success);
  }
  .control {
    display: flex;
    gap: 10px;
  }
  .control input {
    font: 800 21px var(--headline);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  video {
    width: 100%;
    max-height: 220px;
    margin-top: 15px;
    border-radius: 15px;
    background: #020b24;
  }
  .sub .link {
    display: inline;
  }
</style>
