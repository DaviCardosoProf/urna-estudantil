<script lang="ts">
  import { Check } from '@lucide/svelte';
  import { ruleNames, type Rules } from './preparation';
  let { rules, busy, edit }: { rules: Rules; busy: boolean; edit?: (next: Rules) => void } = $props();
  const choices = [
    { key: 'victory', label: 'Vitória', items: ['absolute', 'simple'] },
    { key: 'tie', label: 'Desempate decisivo', items: ['vote', 'school'] },
    { key: 'single', label: 'Chapa única', items: ['direct', 'approval'] },
  ] as const;
  const detail = {
    absolute: 'Mais da metade dos votos válidos. Se ninguém alcançar, haverá segundo turno.',
    simple: 'Vence a chapa com mais votos válidos.',
    vote: 'Só as empatadas disputam a vaga. Se persistir o empate, a escola decide.',
    school: 'A escola resolve o empate e você confirma a chapa na Urna.',
    direct: 'Basta um voto na chapa. A cédula também oferece branco e nulo.',
    approval: 'A chapa precisa de mais aprovações que rejeições. Também há branco e nulo.',
  };
</script>

<div class="rules">
  {#each choices as choice}
    <section>
      <h3>{choice.label}</h3>
      <div class="pair">
        {#each choice.items as item}
          <button
            type={edit ? 'button' : 'submit'}
            name={choice.key}
            value={item}
            disabled={busy || rules[choice.key] === item}
            aria-pressed={rules[choice.key] === item}
            onclick={() => edit?.({ ...rules, [choice.key]: item })}
          >
            {#if rules[choice.key] === item}<Check size={18} />{/if}{ruleNames[item]}
          </button>
        {/each}
      </div>
      <small>{detail[rules[choice.key]]}</small>
    </section>
  {/each}
</div>

<style>
  .rules {
    container-type: inline-size;
  }
  section {
    padding: 20px 0;
    display: grid;
    grid-template-columns: minmax(155px, 30%) 1fr;
    align-items: center;
    column-gap: 18px;
  }
  section + section {
    border-top: 1px solid var(--edge);
  }
  h3 {
    margin: 0;
    letter-spacing: -0.02em;
    font-size: 17px;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 7px;
  }
  .pair button {
    border-radius: 12px;
    padding: 11px 8px;
    min-height: 45px;
    color: var(--muted);
    background: var(--soft);
    border: 1px solid var(--edge);
    font-size: 15px;
  }
  .pair button:hover {
    border-color: var(--accent);
  }
  .pair button[aria-pressed='true'] {
    background: var(--subtle);
    opacity: 1;
    cursor: default;
    color: var(--accent);
    border-color: var(--accent);
    box-shadow: inset 0 0 18px #5754e309;
  }
  small {
    grid-column: 2;
    margin-top: 10px;
    line-height: 1.45;
  }
  @container (max-width:675px) {
    section {
      display: block;
      padding: 16px 0;
    }
    h3 {
      margin-bottom: 10px;
    }
    .pair button {
      font-size: 14px;
      gap: 4px;
    }
    small {
      display: block;
    }
  }
  @container (max-width:340px) {
    .pair {
      grid-template-columns: 1fr;
    }
  }
</style>
