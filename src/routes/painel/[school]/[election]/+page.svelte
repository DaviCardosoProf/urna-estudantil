<script lang="ts">
  import DraftWorkspace from '../../../../lib/DraftWorkspace.svelte';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
</script>

{#key data.id}<DraftWorkspace initial={data} />{/key}
