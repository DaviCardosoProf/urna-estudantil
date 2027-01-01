<script lang="ts">
  import {
    Rocket,
    Orbit,
    Flame,
    Zap,
    Leaf,
    Sun,
    Mountain,
    Gem,
    Feather,
    Compass,
  } from '@lucide/svelte';
  let {
    number = 1,
    avatar = null,
    size = '72px',
  }: { number?: number; avatar?: string | null; size?: string } = $props();
  const icons = [Rocket, Orbit, Flame, Zap, Leaf, Sun, Mountain, Gem, Feather, Compass];
  const colors = [
    ['#198baf', '#134295'],
    ['#9460cd', '#533eae'],
    ['#e05f45', '#9c2649'],
    ['#cb7b18', '#a14315'],
    ['#099778', '#00615e'],
    ['#d95082', '#88276d'],
    ['#2483be', '#32469e'],
    ['#7950c8', '#473181'],
    ['#68a634', '#176954'],
    ['#be662a', '#9a352e'],
  ];
  let index = $derived(
    avatar?.startsWith('icon:')
      ? Number(avatar.slice(5))
      : (Math.max(1, Math.floor(number || 1)) - 1) % icons.length,
  );
  let Icon = $derived(icons[index]);
  let palette = $derived(colors[index]);
  let bad = $state('');
</script>

<span
  aria-hidden="true"
  class="seal"
  style:--size={size}
  style:--from={palette[0]}
  style:--to={palette[1]}
>
  {#if avatar?.startsWith('data:image/') && avatar !== bad}
    <img src={avatar} alt="" onerror={() => (bad = avatar ?? '')} />
  {:else}
    <span class="symbol"><Icon size="52%" strokeWidth={1.8} /></span>
  {/if}
</span>

<style>
  .seal {
    display: inline-grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    width: var(--size);
    place-items: center;
    vertical-align: middle;
    flex: none;
    max-width: 100%;
    aspect-ratio: 1;
    height: auto;
  }
  img,
  .symbol {
    height: 100%;
    width: 100%;
    display: grid;
    place-items: center;
  }
  img {
    object-fit: contain;
    border-radius: 16%;
    background: white;
  }
  .symbol {
    position: relative;
    border-radius: 50%;
    color: white;
    background: linear-gradient(145deg, var(--from), var(--to));
    box-shadow: 0 5px 14px #1424501c;
  }
  .symbol:after {
    content: '';
    position: absolute;
    inset: 7%;
    border-radius: 50%;
    border: 1px solid #ffffff63;
  }
  .symbol :global(svg) {
    color: white;
    height: 52%;
  }
</style>
