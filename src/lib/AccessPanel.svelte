<script lang="ts">
  import { enhance } from '$app/forms';
  import { afterNavigate } from '$app/navigation';
  import {
    ArrowLeft,
    ArrowRight,
    Eye,
    EyeOff,
    LoaderCircle,
    LockKeyhole,
    Mail,
    MailCheck,
    ShieldCheck,
    UserPlus,
  } from '@lucide/svelte';

  let {
    create,
    local,
    pending,
    message,
    confirm,
    initialEmail,
    resent,
  }: {
    create: boolean;
    local: boolean;
    pending: boolean;
    message?: string;
    confirm: boolean;
    initialEmail: string;
    resent: boolean;
  } = $props();

  const minimum = $derived(create && !local ? 12 : 8);
  let busy = $state(false);
  let show = $state(false);
  let email = $state('');
  let codeInput: HTMLInputElement | undefined = $state();
  afterNavigate(() => {
    if (confirm && initialEmail) codeInput?.focus();
    show = false;
  });
</script>

<main class="access">
  <div class="access-card card">
    <div class="illustration" aria-hidden="true">
      <div class="headline">Tecnologia a favor da <span>democracia.</span></div>
      <p>Organize a eleição do Grêmio Estudantil, do cadastro à apuração.</p>
    </div>

    <section aria-labelledby="access-heading">
      {#if confirm}
        <div class="notice">
          <span class="mail-icon"><MailCheck size={31} /></span>
          <h1 id="access-heading">Confirme seu e-mail</h1>
          <p class="sub">
            {initialEmail ? 'Cole o código enviado para' : 'Informe seu e-mail e o código recebido.'}
          </p>
          {#if initialEmail}<strong class="recipient">{initialEmail}</strong>{/if}
        </div>
        <form
          method="POST"
          class={{ paired: !initialEmail }}
          aria-busy={busy}
          {@attach enhance(({ cancel }) => {
            if (busy) return cancel();
            busy = true;
            return async ({ update }) => {
              try {
                await update({ reset: false });
                codeInput?.select();
              } finally {
                busy = false;
              }
            };
          })}
        >
          <input type="hidden" name="mode" value="verify" />
          {#if initialEmail}
            <input type="hidden" name="email" value={initialEmail} />
          {:else}
            <label for="email">E-mail</label>
            <div class="field">
              <Mail size={19} /><input
                id="email"
                name="email"
                type="email"
                required
                maxlength="254"
                autocomplete="email"
                placeholder="seu@email.com"
              />
            </div>
          {/if}
          <label for="codigo">Código de confirmação</label>
          <div class="field code">
            <input
              bind:this={codeInput}
              id="codigo"
              name="token"
              type="text"
              inputmode="numeric"
              autocomplete="one-time-code"
              required
              maxlength="24"
              spellcheck="false"
              aria-describedby="ajuda-codigo"
              oninput={(e) => {
                e.currentTarget.value = e.currentTarget.value.replace(/[\s-]/g, '');
              }}
            />
          </div>
          {#if message}<p class="alert" role="alert">{message}</p>
          {:else if resent}<p class="sub" role="status">
              Confira sua caixa de entrada e use o código mais recente.
            </p>{/if}
          <button type="submit" disabled={busy} class="primary wide">
            {#if busy}<LoaderCircle class="spinner" size={19} />Aguarde…
            {:else}Confirmar e entrar<ArrowRight size={19} />{/if}
          </button>
        </form>
        <div class="help" id="ajuda-codigo">
          {#if initialEmail}
            <form
              method="POST"
              {@attach enhance(({ cancel }) => {
                if (busy) return cancel();
                busy = true;
                return async ({ update }) => {
                  try {
                    await update();
                    codeInput?.focus();
                  } finally {
                    busy = false;
                  }
                };
              })}
            >
              <input type="hidden" name="mode" value="resend" />
              <input type="hidden" name="email" value={initialEmail} />
              <button type="submit" class="link" disabled={busy}>Reenviar código</button>
            </form>
          {:else}
            <span>Confira também a pasta de spam.</span>
          {/if}
          <a class="link" href="/?acesso=entrar"><ArrowLeft size={16} />Voltar ao acesso</a>
        </div>
      {:else}
        <div class="kicker">
          {#if create}<UserPlus size={16} />{:else}<LockKeyhole size={16} />{/if}
          Administração
        </div>
        <h1 id="access-heading">{create ? 'Crie sua conta' : 'Entrar no painel'}</h1>

        {#if pending}
          <p class="alert" role="alert">
            O link expirou ou foi aberto em outro navegador. Se já confirmou o e-mail, entre com sua
            senha.
          </p>
        {/if}
        <form
          method="POST"
          class="paired"
          aria-busy={busy}
          {@attach enhance(({ cancel }) => {
            if (busy) return cancel();
            busy = true;
            return async ({ update }) => {
              try {
                await update({ reset: false });
              } finally {
                busy = false;
              }
            };
          })}
        >
          <input type="hidden" name="mode" value={create ? 'create' : 'login'} />
          <label for="email">E-mail</label>
          <div class="field">
            <Mail size={19} />
            <input
              id="email"
              name="email"
              bind:value={email}
              required
              type="email"
              maxlength="254"
              autocomplete="email"
              placeholder="seu@email.com"
            />
          </div>
          <div class="password-label">
            <label for="senha">Senha</label>
            {#if create}<span id="regra-senha">{minimum} a 128 caracteres</span>{/if}
          </div>
          <div class="field">
            <LockKeyhole size={19} />
            {#key create}
              <input
                id="senha"
                type={show ? 'text' : 'password'}
                name="password"
                autocomplete={create ? 'new-password' : 'current-password'}
                minlength={minimum}
                maxlength="128"
                required
                aria-describedby={create ? 'regra-senha' : undefined}
                placeholder={create ? 'Crie uma senha' : 'Digite sua senha'}
              />
            {/key}
            <button
              class="icon"
              type="button"
              aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
              aria-controls="senha"
              onclick={() => (show = !show)}
            >
              {#if show}<EyeOff size={19} />{:else}<Eye size={19} />{/if}
            </button>
          </div>
          {#if message}
            <p class="alert" role="alert">{message}</p>
          {/if}
          <button type="submit" disabled={busy} class="primary wide">
            {#if busy}
              <LoaderCircle class="spinner" size={19} />Aguarde…
            {:else}
              {create ? 'Criar conta' : 'Entrar'}<ArrowRight size={19} />
            {/if}
          </button>
        </form>
        <div class="prompt">
          {create ? 'Já tem uma conta?' : 'Ainda não tem uma conta?'}
          <a href={create ? '/?acesso=entrar' : '/?acesso=criar'} class="link">
            {create ? 'Entrar' : 'Criar conta'}
          </a>
        </div>
        {#if !local && !create}
          <a class="link resume" href="/?acesso=confirmar">Já tenho um código</a>
        {/if}
      {/if}
    </section>
  </div>
  {#if local}
    <small class="environment"><ShieldCheck size={15} />Ambiente local · Use dados fictícios</small>
  {/if}
</main>

<style>
  .access {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: 22px 4vw clamp(30px, 8svh, 80px);
  }
  .access-card {
    width: min(100%, 988px);
    display: grid;
    grid-template-columns: 48% minmax(0, 1fr);
    overflow: hidden;
    border-radius: 28px;
    box-shadow:
      0 8px 18px #243a6905,
      0 26px 70px #28346715;
  }
  .illustration {
    position: relative;
    overflow: hidden;
    isolation: isolate;
    min-height: clamp(500px, 65svh, 560px);
    padding: clamp(38px, 4vw, 56px) clamp(28px, 3.55vw, 48px) 220px;
    background:
      radial-gradient(ellipse at 100% 110%, #165883 0, transparent 62%),
      linear-gradient(138deg, #5350dc, #363796 62%, #222760);
    color: white;
  }
  .illustration::before {
    content: '';
    position: absolute;
    width: 70%;
    aspect-ratio: 1;
    top: -18%;
    right: -35%;
    border-radius: 50%;
    box-shadow:
      0 0 0 45px #ffffff0a,
      0 0 0 90px #ffffff06;
    z-index: -1;
  }
  .illustration::after {
    content: '';
    position: absolute;
    inset: auto 0 0;
    height: 48%;
    background: url('/escola.svg') center bottom / 100% auto no-repeat;
    z-index: -1;
  }
  .headline {
    font-size: clamp(2.45rem, 4.15vw, 3.4rem);
    line-height: 1.025;
    font-weight: 790;
    letter-spacing: -0.045em;
    text-wrap: balance;
  }
  .headline span {
    display: block;
    color: #a7f1ee;
  }
  .illustration p {
    margin-top: 20px;
    font-size: clamp(0.97rem, 1.4vw, 1.1rem);
    color: #efefff;
    text-wrap: pretty;
    max-width: 34ch;
  }
  section {
    padding: clamp(36px, 5vw, 66px);
    align-self: center;
    min-width: 0;
  }
  .kicker {
    gap: 7px;
    margin-bottom: 12px;
    font-weight: 740;
  }
  h1 {
    letter-spacing: -0.044em;
    font-size: clamp(1.88rem, 3.5vw, 2.5rem);
    font-weight: 780;
  }
  form {
    margin-top: 28px;
  }
  label {
    font-size: 0.94rem;
  }
  .password-label {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0 8px;
  }
  .password-label span {
    color: var(--muted);
    font-size: 0.81rem;
    font-weight: 450;
  }
  .field {
    height: 52px;
    padding-right: 4px;
  }
  .field input {
    font-size: 1rem;
  }
  .field:focus-within {
    color: var(--accent);
  }
  .icon {
    min-width: 44px;
    height: 44px;
  }
  .prompt {
    margin-top: 19px;
    font-size: 0.93rem;
    display: flex;
    gap: 0 5px;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
  }
  .prompt .link {
    min-height: 38px;
  }
  .link:hover {
    text-decoration: underline;
    text-underline-offset: 4px;
  }
  .notice {
    text-align: center;
  }
  .mail-icon {
    display: inline-grid;
    place-items: center;
    border-radius: 20px;
    width: 56px;
    aspect-ratio: 1;
    margin-bottom: 14px;
    color: var(--teal);
    background: var(--teal-soft);
  }
  .notice h1 {
    font-size: clamp(1.6rem, 3vw, 2.1rem);
  }
  .recipient {
    display: block;
    overflow-wrap: anywhere;
    font-weight: 650;
  }
  .code {
    padding: 0 8px;
  }
  .code input {
    font-size: clamp(1.1rem, 4.8vw, 1.4rem);
    font-variant-numeric: tabular-nums;
    letter-spacing: 0.15em;
    text-align: center;
    font-weight: 650;
  }
  .help {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 14px;
    flex-wrap: wrap;
    margin-top: 12px;
    font-size: 0.88rem;
  }
  .help form {
    margin: 0;
  }
  .help .link,
  .resume {
    min-height: 44px;
    font-size: 0.9rem;
  }
  .resume {
    display: flex;
    justify-content: center;
  }
  .help a,
  .resume {
    color: var(--muted);
  }
  .access :global(.spinner) {
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @media (max-width: 800px) {
    .access-card {
      display: block;
      max-width: 460px;
      border-radius: var(--card-radius);
    }
    .illustration {
      display: none;
    }
    section {
      padding: clamp(23px, 6vw, 40px);
    }
    .access {
      padding: 18px 4vw 40px;
    }
    .environment {
      font-size: 0.76rem;
    }
    .prompt {
      font-size: 0.875rem;
      margin-top: 14px;
    }
    .prompt .link {
      min-height: 44px;
    }
    form {
      margin-top: 23px;
    }
  }
  @media (max-height: 720px) {
    .access {
      padding-block: 8px 14px;
      gap: 8px;
    }
    .illustration {
      min-height: 0;
      padding-block: 30px min(20vw, 208px);
    }
    .headline {
      font-size: clamp(2.3rem, 4vw, 2.7rem);
    }
    .illustration p {
      margin-top: 14px;
      font-size: 1rem;
    }
    section {
      padding-block: 22px;
    }
    form {
      margin-top: 18px;
    }
    label {
      margin-top: 14px;
    }
    .prompt {
      margin-top: 10px;
    }
    .wide {
      margin-top: 18px;
    }
  }
  @media (max-height: 480px) and (orientation: landscape) {
    .access-card {
      display: block;
      max-width: 620px;
    }
    .illustration,
    .mail-icon,
    .kicker {
      display: none;
    }
    section {
      padding: 16px 24px;
    }
    h1,
    .notice h1 {
      font-size: 1.45rem;
    }
    section > form,
    .wide,
    label {
      margin-top: 10px;
    }
    .prompt,
    .help {
      margin-top: 4px;
    }
    .field {
      height: 46px;
    }
  }
  @media (min-width: 560px) and (max-height: 480px) and (orientation: landscape) {
    .paired {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: end;
      column-gap: 14px;
      margin-top: 0;
    }
    .paired .field {
      grid-row: 2;
    }
    .paired .wide,
    .paired .alert {
      grid-column: 1 / -1;
    }
  }
</style>
