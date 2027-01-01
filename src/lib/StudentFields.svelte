<script lang="ts">
  import type { Entry } from './students';
  let { entry = $bindable(), required }: { entry: Entry; required: boolean } = $props();
</script>

<label for="student-name">Nome completo</label>
<input
  id="student-name"
  bind:value={entry.name}
  required
  minlength="2"
  maxlength="150"
  autocomplete="off"
  placeholder="Ex. Ana Silva"
/>
<div class="pair">
  <div>
    <label for="class">Turma</label>
    <input id="class" bind:value={entry.classroom} required maxlength="64" placeholder="Ex. 8º A" />
  </div>
  <div>
    <label for="call">Chamada</label>
    <input
      id="call"
      bind:value={entry.call_no}
      inputmode="numeric"
      pattern={'[0-9]{1,4}'}
      maxlength="4"
      placeholder="Opcional"
    />
  </div>
</div>
<label for="ra">RA ou matrícula</label>
<input
  id="ra"
  bind:value={entry.registration}
  {required}
  maxlength="64"
  autocomplete="off"
  placeholder={required ? 'Obrigatório nesta escola' : 'Opcional'}
/>

<style>
  .pair {
    display: grid;
    grid-template-columns: 1.2fr 1fr;
    gap: 14px;
  }
  .pair > div {
    min-width: 0;
  }
</style>
