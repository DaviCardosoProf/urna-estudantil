<script lang="ts">
  import { School, UsersRound, ChevronRight } from '@lucide/svelte';
  import RuleOptions from './RuleOptions.svelte';
  import { sameRules, type Rules } from './preparation';
  import type { Draft, DraftCommand } from './server/preparation';
  let {
    draft,
    busy,
    save,
    showVoters,
  }: {
    draft: Draft;
    busy: boolean;
    save: (a: DraftCommand) => Promise<boolean>;
    showVoters: () => void;
  } = $props();
  let rules = $derived(draft.rules);
  let matches = $derived(sameRules(rules, draft.defaults));
  let applied = $state(false);
  async function edit(next: Rules) {
    applied = false;
    if (!sameRules(next, rules)) await save({ type: 'rules', rules: next });
  }
</script>

<div class="card rules">
  <p>As alterações são salvas só em <strong>{draft.title}</strong>.</p>
  <RuleOptions {rules} {busy} {edit} />
</div>
<div class="foot">
  {#if matches}
    <span role="status">
      <School size={17} />{applied ? 'Padrão salvo para novas eleições.' : 'Regras padrão da escola'}
    </span>
  {:else}
    <button class="link" disabled={busy} onclick={() => edit(draft.defaults)}>
      Restaurar padrão da escola
    </button>
    <button
      class="secondaryAction"
      disabled={busy}
      onclick={async () => {
        applied = await save({ type: 'defaults', previous: draft.defaults });
      }}
    >
      <School size={18} /> Salvar como padrão da escola
    </button>
  {/if}
</div>
<button class="link under" disabled={busy} onclick={showVoters}>
  <UsersRound size={19} />Turmas e exceções <ChevronRight size={17} />
</button>

<style>
  .rules {
    padding: 0 clamp(18px, 3vw, 32px);
  }
  p {
    padding: 20px 0;
    border-bottom: 1px solid var(--edge);
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  strong {
    color: var(--ink);
  }
  .foot,
  .foot span {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
  }
  .foot {
    margin-top: 22px;
  }
  .foot span {
    gap: 7px;
    color: var(--muted);
    font-size: 15px;
  }
  @media (max-width: 730px) {
    .foot .secondaryAction {
      width: 100%;
    }
  }
</style>
