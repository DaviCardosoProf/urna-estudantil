<script lang="ts">
  import { onMount } from 'svelte';
  import { replaceState } from '$app/navigation';
  import { groupCall, errorCode } from './testSync';
  import { page } from '$app/state';
  import {
    Activity,
    Wifi,
    Volume2,
    RefreshCw,
    Check,
    RotateCcw,
    Users,
    ArrowRight,
    Timer,
    TriangleAlert,
  } from '@lucide/svelte';
  import { ballotFeedback, type Cue } from './feedback';
  import { qrImage, readFrame } from './qr';
  import {
    assessment,
    clockProbe,
    readReport,
    encodeReport,
    goodNetwork,
    punctual,
    measure,
    simulateReturn,
    validity,
    type TestReport,
  } from './validationRun';
  import { terminalPollMs } from './availability';
  import Dialog from './Dialog.svelte';
  let report = $state<TestReport>({
    id: '',
    group: 0,
    at: 0,
    passed: 0,
    slowest: 0,
    sound: 0,
    recovery: 0,
  });
  let qr = $state(''),
    qrError = $state(false),
    busy = $state(true),
    networkError = $state(''),
    joining = $state(false),
    syncing = $state(false),
    code = $state(''),
    joinError = $state('');
  let waiting = $state(0),
    online = $state(true),
    watching = $state(false),
    lost = $state(false),
    recovering = $state(false),
    storageOK = $state(false);
  let playing = $state(false),
    listened = $state(false),
    audioIssue = $state(false);
  let disposed = false,
    official = false,
    anchor = 0,
    runId = 0,
    lagging = false;
  let alarm: ReturnType<typeof setInterval> | undefined,
    monitor: ReturnType<typeof setInterval> | undefined,
    limit: ReturnType<typeof setTimeout> | undefined;
  let failures = 0,
    watchId = 0;
  let expired = $state(false);
  const feedback = ballotFeedback();
  const sounds: ReturnType<typeof setTimeout>[] = [];
  const now = () => performance.now() + anchor;
  let ready = $derived(!busy && !waiting && !watching && online && report.at > 0 && !networkError);
  let result = $derived(ready ? encodeReport(report) : '');
  const localKey = 'ue-validacao:terminal';
  let memberKey = '',
    delivery = $state(''),
    retry: ReturnType<typeof setTimeout> | undefined;
  let lastSent = '',
    generation = 0;
  function savedMember(text: string) {
    try {
      const data = JSON.parse(sessionStorage.getItem(localKey) ?? 'null');
      if (data?.code === text && typeof data.key === 'string' && data.key.length === 36)
        return data as { code: string; key: string; report: string };
    } catch {}
  }
  function keep(payload: string) {
    try {
      sessionStorage.setItem(
        localKey,
        JSON.stringify({ code: report.code, key: memberKey, report: payload }),
      );
    } catch {}
  }
  function detach() {
    ++generation;
    clearTimeout(retry);
    lastSent = '';
    delivery = '';
    memberKey = '';
    if (report.code) {
      report.id = crypto.randomUUID().slice(0, 8).toUpperCase();
      report.code = undefined;
      report.revision = undefined;
      if (page.url.searchParams.has('grupo')) replaceState('/validacao', {});
    }
  }
  // Guarda a versão mais nova antes do envio. A própria resposta pode se perder.
  function publish() {
    if (!memberKey || !report.code || !report.at) return;
    const value = encodeReport(report);
    keep(value);
    clearTimeout(retry);
    const current = ++generation;
    const request = { action: 'send' as const, code: report.code, key: memberKey, report: value };
    if (value === lastSent) {
      delivery = 'sent';
      return;
    }
    delivery = 'sending';
    async function send(wait: number) {
      if (disposed || current !== generation) return;
      if (now() / 1000 >= report.group + validity) {
        delivery = 'closed';
        return;
      }
      try {
        await groupCall(request);
        if (disposed || current !== generation) return;
        lastSent = value;
        delivery = 'sent';
      } catch (e) {
        if (disposed || current !== generation) return;
        if (['closed', 'invalid', 'stale'].includes(errorCode(e))) {
          delivery = 'closed';
          return;
        }
        delivery = 'retry';
        retry = setTimeout(() => void send(Math.min(15000, wait * 2)), wait);
      }
    }
    void send(1500);
  }
  function changed() {
    if (report.code && report.at) {
      report.revision = (report.revision ?? 0) + 1;
      publish();
    }
  }
  const fmt = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');

  $effect(() => {
    const payload = result;
    qr = '';
    qrError = false;
    if (!payload) return;
    let active = true;
    void (async () => {
      try {
        const url = await qrImage(payload);
        const image = new Image();
        image.src = url;
        await image.decode();
        const read = await readFrame();
        if (read(image, image.width, image.height) !== payload) throw Error();
        if (active) qr = url;
      } catch {
        if (active) qrError = true;
      }
    })();
    return () => {
      active = false;
    };
  });

  async function test(group = 0) {
    expired = false;
    const current = ++runId;
    clearInterval(alarm);
    waiting = 0;
    busy = true;
    networkError = '';
    if (!group) detach();
    report.group = group;
    const started = Math.floor(now() / 1000);
    try {
      const metrics = await measure(official);
      if (disposed || current !== runId) return;
      report.at = metrics.at ? Math.floor(metrics.at / 1000) : started;
      report.passed = metrics.passed;
      report.slowest = metrics.slowest;
      storageOK = await simulateReturn();
      if (disposed || current !== runId) return;
      if (!storageOK) report.recovery = 0;
      else if (report.recovery !== 2) report.recovery = 1;
      if (!metrics.passed) networkError = 'Sem resposta da Urna. Confira a rede e repita.';
    } catch {
      networkError = 'Não foi possível medir a conexão.';
    } finally {
      if (current === runId) {
        busy = false;
        changed();
      }
    }
  }

  async function sync() {
    const p = await clockProbe();
    anchor = p.at + p.elapsed / 2 - performance.now();
    official = p.official;
  }
  async function join(text: string) {
    if (syncing) return;
    syncing = true;
    joinError = '';
    try {
      if (!/^\d{6}$/.test(text)) {
        joinError = 'Use os seis dígitos do painel do grupo.';
        return;
      }
      const saved = savedMember(text);
      const key = saved?.key ?? crypto.randomUUID();
      if (!saved) {
        try {
          sessionStorage.setItem(localKey, JSON.stringify({ key, code: text, report: '' }));
        } catch {}
      }
      const reply = await groupCall({ action: 'join', code: text, key });
      if (!joining || disposed || !reply.id) return;
      await sync();
      if (!joining || disposed) return;
      const group = reply.slot;
      ++runId;
      ++generation;
      clearInterval(alarm);
      clearTimeout(retry);
      networkError = '';
      delivery = '';
      memberKey = key;
      lastSent = reply.report ?? '';
      const latest = [reply.report, saved?.report]
        .map((raw) => (raw ? readReport(raw, now()) : undefined))
        .filter(
          (r): r is TestReport => !!r && r.id === reply.id && r.group === group && r.code === text,
        )
        .sort((a, b) => (b.revision ?? 0) - (a.revision ?? 0))[0];
      report = latest ?? {
        id: reply.id,
        group,
        code: text,
        revision: 0,
        at: 0,
        passed: 0,
        slowest: 0,
        sound: report.sound,
        recovery: 0,
      };
      busy = false;
      joining = false;
      if (page.url.searchParams.get('grupo') !== text) replaceState('/validacao?grupo=' + text, {});
      if (latest) {
        storageOK = latest.recovery > 0;
        publish();
        if (!storageOK) storageOK = await simulateReturn();
        return;
      }
      keep('');
      const count = () => {
        waiting = Math.max(0, Math.ceil(group - now() / 1000));
        if (!waiting) void test(group);
      };
      alarm = setInterval(count, 120);
      count();
    } catch (e) {
      joinError =
        errorCode(e) === 'closed'
          ? 'Código inválido ou grupo encerrado. Confira o painel do grupo.'
          : errorCode(e) === 'full'
            ? 'Este grupo já está cheio.'
            : 'Não foi possível sincronizar. Confira a rede.';
    } finally {
      syncing = false;
    }
  }
  async function begin() {
    busy = true;
    networkError = '';
    try {
      await sync();
    } catch {
      busy = false;
      networkError = 'Sem contato com a Urna. Verifique a internet.';
      return;
    }
    if (disposed) return;
    await test();
  }

  function play() {
    if (playing) return;
    audioIssue = false;
    playing = true;
    listened = false;
    report.sound = 0;
    changed();
    const signal = (event: Cue) => {
      try {
        feedback.play(event);
      } catch {
        audioIssue = true;
      }
    };
    feedback.unlock();
    signal('start');
    for (const [delay, event] of [
      [350, 'select'],
      [640, 'back'],
      [1050, 'success'],
    ] as const)
      sounds.push(setTimeout(() => signal(event), delay));
    sounds.push(
      setTimeout(() => {
        playing = false;
        listened = true;
      }, 2150),
    );
  }
  function heard(answer: boolean) {
    listened = false;
    report.sound = answer ? 1 : 2;
    changed();
  }
  function stopWatch() {
    ++watchId;
    clearInterval(monitor);
    clearTimeout(limit);
    watching = false;
    lost = false;
    recovering = false;
    try {
      sessionStorage.removeItem('ue-validacao:rede');
    } catch {}
  }
  async function poll() {
    if (lagging || !watching) return;
    lagging = true;
    const id = watchId;
    try {
      await clockProbe(6);
      if (id !== watchId || !watching || disposed) return;
      failures = 0;
      if (!navigator.onLine) return;
      online = true;
      if (lost) {
        recovering = true;
        const ok = await simulateReturn();
        if (id !== watchId || !watching || disposed) return;
        try {
          storageOK = ok && sessionStorage.getItem('ue-validacao:rede') === report.id;
        } catch {
          storageOK = false;
        }
        if (!storageOK) {
          recovering = false;
          return;
        }
        report.recovery = 2;
        changed();
        stopWatch();
        if (!report.group && !busy) void begin();
      }
    } catch {
      if (watching && id === watchId && ++failures >= 2) {
        lost = true;
        online = false;
        report.recovery = 0;
      }
    } finally {
      lagging = false;
    }
  }
  function watch() {
    if (watching || busy || waiting) return;
    try {
      sessionStorage.setItem('ue-validacao:rede', report.id);
    } catch {
      storageOK = false;
      return;
    }
    watching = true;
    expired = false;
    failures = 0;
    limit = setTimeout(() => {
      stopWatch();
      expired = true;
    }, 180000);
    lost = false;
    report.recovery = 0;
    changed();
    monitor = setInterval(() => void poll(), terminalPollMs);
    void poll();
  }
  onMount(() => {
    report.id = crypto.randomUUID().slice(0, 8).toUpperCase();
    const disconnected = () => {
      online = false;
      if (watching) {
        lost = true;
        report.recovery = 0;
      }
    };
    const reconnect = () => {
      online = true;
      if (delivery === 'retry') publish();
      if (watching) void poll();
      else if (!waiting && !busy && !report.group) void begin();
    };
    const from = page.url.searchParams.get('grupo');
    if (from) {
      busy = false;
      code = /^\d{6}$/.test(from) ? from : '';
      joining = true;
      void join(code);
    } else void begin();
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', reconnect);
    return () => {
      disposed = true;
      ++generation;
      clearTimeout(retry);
      ++runId;
      clearInterval(alarm);
      stopWatch();
      sounds.forEach(clearTimeout);
      feedback.close();
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', reconnect);
    };
  });
</script>

<div class="card equipment">
  <section>
    <div class="line">
      <h2>Verificações</h2>
      <button
        class="link"
        disabled={watching || !!waiting || busy}
        onclick={() => {
          code = '';
          joinError = '';
          joining = true;
        }}
      >
        <Users size={17} />Entrar no grupo
      </button>
    </div>
    <div class="check">
      <span class={{ badge: true, ok: ready && goodNetwork(report) && punctual(report) }}>
        <Wifi />
      </span>
      <div class="body">
        <strong>Conexão simultânea</strong>
        <p aria-live="polite">
          {waiting
            ? 'Aguardando o grupo'
            : busy
              ? 'Medindo a rede…'
              : networkError ||
                (!online
                  ? 'Sem comunicação'
                  : report.at
                    ? report.passed + ' de 3 respostas · até ' + report.slowest + ' ms'
                    : 'Sem medição')}
        </p>
        {#if report.group && !waiting && !busy && !punctual(report)}<p class="warn">
            Medição fora do horário do grupo.
          </p>
        {:else if ready && !goodNetwork(report)}<p class="warn">
            Confira o sinal e a internet da escola.
          </p>{/if}
      </div>
      <button
        title="Repetir teste individual"
        aria-label="Repetir teste individual"
        disabled={busy || !!waiting || watching}
        class="icon"
        onclick={() => void begin()}
      >
        <RefreshCw size={18} />
      </button>
    </div>
    <div class="check">
      <span class={{ badge: true, ok: report.sound === 1 }}><Volume2 /></span>
      <div class="body">
        <strong>Efeitos sonoros</strong>
        <p aria-live="polite">
          {playing
            ? 'Tocando os quatro sinais…'
            : listened
              ? 'Ouviu os quatro sons?'
              : report.sound === 1
                ? 'Audição confirmada'
                : report.sound === 2 || audioIssue
                  ? 'Confira o volume e a saída de áudio.'
                  : 'Início, seleção, correção e confirmação.'}
        </p>
        {#if listened}
          <div class="actions">
            <button class="primary" onclick={() => heard(true)}>
              <Check size={17} />Ouvi os sons
            </button><button class="link" onclick={() => heard(false)}>Não ouvi</button>
          </div>
        {:else if !playing}<button class="link" onclick={play}>
            {report.sound ? 'Ouvir novamente' : 'Testar sons'}
          </button>{/if}
      </div>
    </div>
    <div class="check">
      <span class={{ badge: true, ok: report.recovery === 2 }}><RotateCcw /></span>
      <div class="body">
        <strong>Recuperação da conexão</strong>
        <p role="status">
          {watching
            ? recovering
              ? 'Conferindo a retomada…'
              : lost
                ? 'Queda detectada. Religue o Wi-Fi e aguarde.'
                : 'Desconecte só este aparelho da internet. Mantenha a aba aberta.'
            : expired
              ? 'Tempo esgotado. Inicie o teste de queda novamente.'
              : busy || waiting
                ? 'Aguardando a medição'
                : report.recovery === 2
                  ? 'Reconectou e preservou a sessão de teste.'
                  : report.recovery === 1
                    ? 'Simulação concluída. Falta interromper a rede.'
                    : !storageOK && online
                      ? 'Confira a rede e permita o armazenamento da aba.'
                      : 'Teste pendente.'}
        </p>
        {#if watching}<button class="link" onclick={stopWatch}>Cancelar teste de queda</button>
        {:else if !waiting && !busy && storageOK}<button class="link" onclick={watch}>
            {report.recovery === 2 ? 'Repetir teste de queda' : 'Testar queda de rede'}
          </button>{/if}
      </div>
    </div>
  </section>
  <aside>
    {#if waiting}
      <div class="test-id"><Timer size={18} />Grupo {report.code}</div>
      <div class="count">{fmt(waiting)}</div>
      <p>O teste começa automaticamente. Mantenha esta tela aberta.</p>
      <button
        class="link"
        onclick={() => {
          clearInterval(alarm);
          waiting = 0;
          void begin();
        }}
      >
        Sair do grupo
      </button>
    {:else if watching || busy || !online || networkError}
      <div class="mark">
        {#if !online || networkError}<TriangleAlert size={42} />{:else}<Activity size={44} />{/if}
      </div>
      <h2>{watching ? 'Teste de queda' : busy ? 'Verificando…' : 'Rever conexão'}</h2>
      <p>
        {watching
          ? 'O teste usa apenas este navegador. Nenhum voto será enviado.'
          : busy
            ? 'Aguarde a resposta do serviço.'
            : 'Confira o Wi-Fi e mantenha esta aba aberta.'}
      </p>
      {#if !watching && !busy}<button class="secondaryAction" onclick={() => void begin()}>
          Tentar novamente
        </button>{/if}
    {:else}
      <div class="test-id">
        {report.group ? 'Grupo ' + report.code : 'Individual'} · {report.id}
      </div>
      {#snippet showQR()}
        {#if qr}<img width="206" height="206" src={qr} alt="QR Code do resultado de teste" />
        {:else if qrError}<p role="alert">Não foi possível exibir o QR Code. Atualize a página.</p>
        {:else}<p>Preparando QR Code…</p>{/if}
      {/snippet}
      {#if report.code}
        <div class={{ mark: true, sent: delivery === 'sent' }}>
          {#if delivery === 'sent'}<Check size={44} />{:else}<Activity size={40} />{/if}
        </div>
        <h2>{assessment(report)}</h2>
        <p role="status">
          {delivery === 'sent'
            ? 'Resultado enviado ao painel.'
            : delivery === 'closed'
              ? 'O grupo não aceitou a atualização. Confira o painel ou use o QR Code.'
              : delivery === 'retry'
                ? 'Aguardando conexão. A Urna tentará enviar de novo.'
                : 'Enviando ao painel…'}
        </p>
        <details><summary>Mostrar QR Code</summary>{@render showQR()}</details>
      {:else}
        {@render showQR()}
        <h2>{assessment(report)}</h2>
        <p>Entre no grupo para enviar o resultado automaticamente ou use este QR Code no celular.</p>
      {/if}
    {/if}
  </aside>
</div>
{#if joining}
  <Dialog
    title="Entrar no grupo"
    close={() => {
      joining = false;
      if (!report.at) void begin();
    }}
  >
    <form
      onsubmit={(e) => {
        e.preventDefault();
        void join(code);
      }}
    >
      <label for="group-code">Código de seis dígitos</label>
      <input
        bind:value={code}
        id="group-code"
        inputmode="numeric"
        autocomplete="off"
        maxlength="6"
        pattern={'[0-9]{6}'}
        placeholder="000000"
        required
      />
      <p class="sub">Use o código exibido no aparelho que está organizando o teste.</p>
      {#if joinError}<p role="alert" class="alert">{joinError}</p>{/if}
      <button class="primary wide" disabled={syncing}>Sincronizar<ArrowRight size={18} /></button>
    </form>
  </Dialog>
{/if}

<style>
  .mark.sent {
    background: var(--success-bg);
    color: var(--success);
  }
  summary {
    cursor: pointer;
    font-size: 14px;
    font-weight: 650;
    color: var(--accent-dark);
    padding: 10px;
  }
  details {
    max-width: 100%;
  }

  .equipment {
    display: grid;
    grid-template-columns: 1.36fr 1fr;
    overflow: hidden;
    padding: 0;
  }
  section {
    padding: clamp(20px, 3.3vw, 38px);
    min-width: 0;
  }
  .line {
    margin-bottom: 14px;
    flex-wrap: wrap;
    gap: 4px;
  }
  .line h2 {
    font-size: 21px;
  }
  .check {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    border-top: 1px solid var(--edge);
    padding: 21px 0 10px;
  }
  .check:last-child {
    padding-bottom: 0;
  }
  .badge,
  .mark {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    background: var(--subtle);
    color: var(--accent);
    border-radius: 14px;
    flex-shrink: 0;
  }
  .ok {
    background: var(--success-bg);
    color: var(--success);
  }
  .body {
    flex: 1;
    min-width: 0;
  }
  strong {
    font-size: 17px;
  }
  .body p,
  aside p {
    font-size: 14px;
    color: var(--muted);
    margin-top: 4px;
  }
  .body .warn {
    color: var(--warning);
  }
  .link {
    font-size: 14px;
    min-height: 42px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 10px;
  }
  .actions .primary {
    font-size: 14px;
    min-height: 42px;
    padding: 9px 14px;
  }
  aside {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 32px 20px;
    gap: 16px;
    background: linear-gradient(150deg, #f1f1ff, #edf9fa);
    border-left: 1px solid var(--edge);
    text-align: center;
  }
  aside p {
    max-width: 31ch;
    margin-top: 0;
  }
  aside h2 {
    font-size: 23px;
  }
  .mark {
    width: 86px;
    height: 86px;
    border-radius: 24px;
    background: white;
  }
  .test-id {
    display: flex;
    align-items: center;
    color: var(--accent-dark);
    font-weight: 690;
    gap: 8px;
    font-size: 14px;
  }
  img {
    max-width: 100%;
    height: auto;
    border: 1px solid var(--edge);
    border-radius: 16px;
    box-shadow: var(--shade);
  }
  .count {
    font-size: clamp(52px, 7vw, 68px);
    font-weight: 760;
    letter-spacing: -0.045em;
    font-variant-numeric: tabular-nums;
  }
  @media (max-width: 720px) {
    .equipment {
      grid-template-columns: 1fr;
    }
    aside {
      border-left: none;
      border-top: 1px solid var(--edge);
      padding: 24px 15px;
    }
    .check {
      padding-top: 16px;
      gap: 10px;
    }
    .badge {
      width: 38px;
      height: 38px;
    }
    .badge :global(svg) {
      width: 20px;
    }
    .line {
      margin-bottom: 8px;
    }
    .body strong {
      font-size: 16px;
    }
  }
</style>
