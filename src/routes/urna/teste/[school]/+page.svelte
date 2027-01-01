<script lang="ts">
  import Ballot from '../../../../lib/Ballot.svelte';
  import type { PageProps } from './$types';
  let { data }: PageProps = $props();
</script>

{#key data.slug}<Ballot {data} />{/key}
