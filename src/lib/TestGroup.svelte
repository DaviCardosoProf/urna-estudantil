<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    ScanLine,
    Download,
    Timer,
    ImagePlus,
    Check,
    RefreshCw,
    Monitor,
    ArrowRight,
    CameraOff,
  } from '@lucide/svelte';
  import { readCamera, readFrame, qrImage } from './qr';
  import {
    clockProbe,
    assessment,
    readReport,
    encodeReport,
    validity,
    groupWait,
    reportCSV,
    type TestReport,
  } from './validationRun';
  import { groupCall, errorCode } from './testSync';
  import Dialog from './Dialog.svelte';
  let reports = $state<TestReport[]>([]),
    slot = $state(0),
    left = $state(0),
    link = $state(''),
    qr = $state('');
  let alert = $state(''),
    notice = $state(''),
    online = $state(false),
    busy = $state(true),
    confirm = $state(false);
  let camera = $state(false),
    video = $state<HTMLVideoElement>()!,
    fileInput = $state<HTMLInputElement>()!;
  let reader: AbortController | undefined,
    offset = 0,
    disposed = false;
  const key = 'ue-validacao:painel-v2';
  let code = $state(''),
    owner = '',
    enrolled = $state<string[]>([]),
    ended = $state(false),
    pending = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined,
    version = 0;
  const time = () => performance.now() + offset;
  let members = $derived(reports.filter((r) => r.code === code && r.group === slot && slot > 0));
  let verified = $derived(members.filter((r) => assessment(r) === 'Conferido').length);
  let waitingFor = $derived(enrolled.filter((id) => !members.some((r) => r.id === id)));
  let total = $derived(members.length + waitingFor.length);
  let goal = $derived(Math.max(6, total));
  function store() {
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({ code, owner, slot, enrolled, reports: reports.map(encodeReport) }),
      );
    } catch {
      notice = 'Aba sem armazenamento. Baixe o CSV antes de sair.';
    }
  }
  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
      if (
        !saved ||
        !/^\d{6}$/.test(saved.code) ||
        typeof saved.owner !== 'string' ||
        saved.owner.length !== 36 ||
        !Number.isSafeInteger(saved.slot) ||
        saved.slot < time() / 1000 - validity ||
        saved.slot > time() / 1000 + groupWait + 3 ||
        !Array.isArray(saved.reports) ||
        !Array.isArray(saved.enrolled)
      )
        return;
      code = saved.code;
      owner = saved.owner;
      slot = saved.slot;
      enrolled = saved.enrolled
        .filter((id: unknown) => typeof id === 'string' && /^[A-F0-9]{8}$/.test(id))
        .slice(0, 100);
      for (const raw of saved.reports.slice(0, 100)) {
        if (typeof raw === 'string') collect(raw, true);
      }
    } catch {}
  }
  function update() {
    left = Math.max(0, Math.ceil(slot - time() / 1000));
  }
  let fetching = false;
  async function refresh() {
    clearTimeout(timer);
    if (fetching || disposed || ended || !slot || document.hidden || busy) return;
    const current = version;
    fetching = true;
    try {
      const reply = await groupCall({ action: 'read', code, key: owner });
      if (current !== version || disposed) return;
      online = true;
      const list = reply.members ?? [];
      const ids = list.map((m) => m.id).sort();
      if (enrolled.join() !== ids.join()) enrolled = ids;
      for (const m of list) if (m.report) collect(m.report, true);
      store();
    } catch (e) {
      if (current !== version || disposed) return;
      online = false;
      if (errorCode(e) === 'closed' || time() / 1000 >= slot + validity) ended = true;
    } finally {
      if (current === version) {
        fetching = false;
        if (!disposed && !ended && !document.hidden)
          timer = setTimeout(refresh, online ? (verified === total && total > 0 ? 8000 : 3000) : 5000);
      }
    }
  }
  async function prepare(reset = false) {
    if (pending) return;
    pending = true;
    busy = true;
    alert = '';
    notice = '';
    confirm = false;
    stop();
    clearTimeout(timer);
    version++;
    fetching = false;
    const previous = slot ? { code, key: owner } : null;
    try {
      const p = await clockProbe();
      if (disposed) return;
      offset = p.at + p.elapsed / 2 - performance.now();
      if (!reset && !slot) restore();
      if (reset || !slot) {
        const next = crypto.randomUUID();
        const g = await groupCall({ action: 'create', key: next });
        if (disposed) return;
        slot = g.slot;
        code = g.code;
        owner = next;
        reports = [];
        enrolled = [];
        ended = false;
        store();
        if (previous) void groupCall({ action: 'close', ...previous }).catch(() => {});
      }
      update();
      link = location.origin + '/validacao?grupo=' + code;
      qr = await qrImage(link).catch(() => '');
      online = true;
    } catch {
      online = false;
      alert = 'Não foi possível abrir o grupo. Confira a rede e tente de novo.';
    } finally {
      busy = false;
      pending = false;
      if (slot) void refresh();
    }
  }
  function collect(text: string, auto = false) {
    const r = readReport(text, time());
    if (!r) {
      if (!auto) alert = 'Use o QR Code de resultado do teste. Nenhuma autorização será feita.';
      return;
    }
    if (r.group && (r.group !== slot || r.code !== code)) {
      if (!auto) alert = 'Este resultado é de outro grupo.';
      return;
    }
    const index = reports.findIndex((item) => item.id === r.id);
    if (index !== -1) {
      const prior = reports[index];
      if (prior.group && !r.group) {
        if (!auto) alert = 'Este aparelho já tem medição do grupo.';
        return;
      }
      if (
        (prior.group && r.group && (prior.revision ?? 0) >= (r.revision ?? 0)) ||
        (!r.group && prior.at > r.at) ||
        encodeReport(prior) === text
      ) {
        if (!auto) {
          alert = '';
          notice = 'Já recebido · ' + r.id;
        }
        return;
      }
      reports[index] = r;
    } else {
      if (reports.length >= 100) {
        alert = 'Baixe o relatório e inicie um novo grupo.';
        return;
      }
      reports.push(r);
    }
    if (!auto) {
      alert = '';
      notice = (index < 0 ? 'Lido' : 'Atualizado') + ' · ' + r.id + ' · ' + assessment(r);
      store();
    }
  }
  function stop() {
    reader?.abort();
    reader = undefined;
    camera = false;
  }
  async function scan() {
    if (camera) {
      stop();
      return;
    }
    alert = '';
    notice = '';
    camera = true;
    const active = (reader = new AbortController());
    const failed = () => {
      if (!active.signal.aborted) {
        stop();
        alert = 'Câmera indisponível. Permita o acesso ou escolha uma foto do QR Code.';
      }
    };
    try {
      await tick();
      await readCamera(video, active.signal, collect, failed);
    } catch {
      failed();
    }
  }
  async function photo(file?: File) {
    if (!file) return;
    stop();
    alert = '';
    notice = '';
    try {
      if (file.size > 16 * 1024 * 1024) throw Error();
      const image = await createImageBitmap(file);
      try {
        const decode = await readFrame();
        const text = decode(image, image.width, image.height);
        if (!text) throw Error();
        collect(text);
      } finally {
        image.close();
      }
    } catch {
      alert = 'Não consegui ler a foto. Aproxime o QR Code ou escolha outra imagem.';
    }
  }
  function save() {
    const url = URL.createObjectURL(new Blob([reportCSV(reports)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'teste-urnas-' + code + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  onMount(() => {
    void prepare();
    const timer = setInterval(update, 250);
    const hide = () => {
      if (document.hidden) {
        stop();
        clearTimeout(timer);
      } else void refresh();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('online', refresh);
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener('online', refresh);
      stop();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hide);
    };
  });
</script>

<div class="card hub">
  <section>
    <div class="line">
      <h2>{left ? 'Sincronizar urnas' : 'Coleta automática'}</h2>
      {#if slot && !busy}<button
          class="link"
          onclick={() => {
            if (reports.length || left || enrolled.length) confirm = true;
            else void prepare(true);
          }}
        >
          <RefreshCw size={15} />Novo grupo
        </button>{/if}
    </div>
    {#if busy}<p class="sub">Sincronizando relógios…</p>
    {:else if slot}
      {#if left}
        <p class="sub">
          Em cada urna, abra <b>Testar equipamento</b>, escolha <b>Entrar no grupo</b> e digite o código.
        </p>
        <div class="ticket">
          <strong>{code}</strong><span>
            <Timer size={17} />Início em {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </span>
        </div>
        <p class="sub">Mantenha as telas abertas. Os resultados chegam aqui automaticamente.</p>
      {:else}
        <p class="sub">
          {verified === goal
            ? 'Todas as urnas participantes foram conferidas. Baixe o relatório do grupo.'
            : 'Em cada urna, confira os sons e teste a queda de rede. Os resultados aparecem aqui em alguns segundos.'}
        </p>
      {/if}
      <p role="status" class={{ sync: true, paused: !online }}>
        {ended
          ? 'Grupo encerrado. Baixe o CSV ou inicie outro grupo.'
          : !online
            ? 'Sem atualização. Tentando reconectar…'
            : left
              ? total + ' de ' + goal + ' urnas no grupo'
              : members.length + ' de ' + goal + ' resultados recebidos'}
      </p>
      <details
        class="backup"
        ontoggle={(e) => {
          if (!e.currentTarget.open) stop();
        }}
      >
        <summary>Adicionar por QR Code</summary>
        <div class="tools">
          <button class="primary" onclick={scan}>
            {#if camera}<CameraOff size={18} />Fechar câmera{:else}<ScanLine size={20} />Ler resultados{/if}
          </button>
          <button class="secondaryAction" onclick={() => fileInput.click()}>
            <ImagePlus size={18} />Usar foto
          </button>
          <input
            hidden
            bind:this={fileInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="Foto do QR Code"
            onchange={(e) => {
              void photo(e.currentTarget.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>
      </details>
    {:else}<button class="link" onclick={() => void prepare()}>Tentar novamente</button>{/if}
    {#if notice}<p role="status" class="notice">{notice}</p>{/if}
    {#if alert}<p role="alert" class="alert">{alert}</p>{/if}
  </section>
  <aside>
    {#if camera}
      <video muted playsinline bind:this={video}></video>
      <p>Aponte para o QR Code do resultado.</p>
    {:else if left && qr}
      <img src={qr} width="172" height="172" alt="QR Code para entrar no grupo" />
      <a href={link} target="_blank" rel="noopener noreferrer">
        Abrir teste do grupo <ArrowRight size={16} />
      </a>
    {:else}
      <Monitor size={32} /><span class="big">{verified} / {goal}</span><b>Urnas conferidas</b>
      <progress value={verified} max={goal} aria-label="Urnas conferidas"></progress>
    {/if}
  </aside>
</div>
<div class="card list">
  <div class="line">
    <h2>Resultados{slot ? ' · ' + code : ''}</h2>
    <button class="link" disabled={!reports.length} onclick={save}>
      <Download size={17} />Baixar CSV
    </button>
  </div>
  {#each reports as r (r.id)}
    <div class="device">
      <strong>{r.id}</strong><span>
        {r.group ? 'Grupo' : 'Individual'} · {r.passed}/3 · {r.slowest} ms
      </span>
      <span class={{ outcome: true, done: assessment(r) === 'Conferido' }}>
        {#if assessment(r) === 'Conferido'}<Check size={15} />{/if}{assessment(r)}
      </span>
    </div>
  {/each}
  {#each waitingFor as id (id)}
    <div class="device awaiting">
      <strong>{id}</strong><span>{left ? 'No grupo' : 'Aguardando resultado'}</span>
    </div>
  {/each}
  {#if !reports.length && !waitingFor.length}<p class="sub">
      As urnas aparecem aqui quando entram no grupo.
    </p>{/if}
</div>
{#if confirm}<Dialog title="Iniciar novo grupo?" close={() => (confirm = false)}>
    <p>
      O código e os resultados desta tela serão substituídos. Baixe o CSV antes de continuar se precisar
      guardá-los.
    </p>
    <button class="primary wide" onclick={() => void prepare(true)}>Criar novo grupo</button>
  </Dialog>{/if}

<style>
  .sync {
    margin: 16px 0 0;
    color: var(--success);
    font-weight: 650;
    font-size: 15px;
  }
  .sync.paused {
    color: var(--warning);
  }
  .backup {
    margin-top: 14px;
    font-size: 14px;
    color: var(--muted);
  }
  summary {
    cursor: pointer;
    font-weight: 600;
    min-height: 26px;
  }
  .awaiting {
    min-height: 42px;
  }
  progress {
    width: min(220px, 90%);
    height: 9px;
    accent-color: var(--accent);
  }
  .hub {
    display: grid;
    grid-template-columns: 1.55fr 1fr;
    overflow: hidden;
    padding: 0;
  }
  section,
  .list {
    padding: clamp(21px, 3.3vw, 32px);
  }
  h2 {
    font-size: 21px;
  }
  .line,
  .tools,
  .ticket,
  .device {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .ticket {
    justify-content: space-between;
    margin: 16px 0 6px;
    gap: 4px;
  }
  .ticket strong {
    font-size: 44px;
    letter-spacing: 0.13em;
    font-variant-numeric: tabular-nums;
    color: var(--accent-dark);
  }
  .ticket span,
  .outcome {
    display: flex;
    align-items: center;
    gap: 6px;
    border-radius: 12px;
    background: var(--subtle);
    color: var(--accent-dark);
    font-weight: 630;
    font-size: 14px;
    padding: 7px 12px;
    font-variant-numeric: tabular-nums;
  }
  .tools {
    margin-top: 21px;
  }
  .tools button {
    font-size: 15px;
  }
  .link {
    font-size: 14px;
    min-height: 38px;
  }
  .sub,
  .notice {
    font-size: 15px;
  }
  aside {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    padding: 21px;
    text-align: center;
    color: var(--accent-dark);
    background: linear-gradient(145deg, #f1f1ff, #e9f8fa);
  }
  aside p,
  aside a {
    font-size: 14px;
  }
  img {
    border-radius: 16px;
    border: 1px solid var(--edge);
  }
  video {
    display: block;
    background: var(--ink);
    width: 100%;
    max-height: 300px;
    border-radius: 14px;
  }
  .big {
    font-size: 46px;
    font-weight: 720;
    line-height: 1;
  }
  .list {
    margin-top: 18px;
  }
  .device {
    border-top: 1px solid var(--edge);
    margin-top: 12px;
    padding-top: 12px;
    color: var(--muted);
    font-size: 14px;
  }
  .device strong {
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }
  .outcome {
    margin-left: auto;
    background: #fff1df;
    color: var(--warning);
  }
  .done,
  .notice {
    background: var(--success-bg);
    color: var(--success);
  }
  .notice {
    padding: 10px;
    border-radius: 12px;
    margin-top: 15px;
  }
  @media (max-width: 730px) {
    .hub {
      grid-template-columns: 1fr;
    }
    .tools button {
      flex: 1 1 auto;
    }
    .device {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 4px 8px;
    }
    .device > span:not(.outcome) {
      grid-area: 2/1;
      font-size: 13px;
    }
    .outcome {
      grid-area: 1/2/3;
      margin: 0;
      text-align: center;
      max-width: 9em;
      font-size: 13px;
    }
    aside {
      padding: 18px;
    }
    .line {
      gap: 3px;
    }
  }
</style>
