<script lang="ts">
  let { slug }: { slug: string } = $props();
</script>

<svg
  aria-hidden="true"
  viewBox="0 0 500 112"
  preserveAspectRatio="xMidYMid slice"
  width="100%"
  height="112"
>
  {#if slug === 'sol'}
    <rect width="500" height="112" fill="#e9e7ff" />
    <circle cx="374" cy="63" r="39" fill="#ffce42" />
    <path d="M0 56Q65 17 140 69T308 73T510 64V115H0" fill="#b5acf7" />
    <path d="M0 85Q70 57 189 96T382 86T510 84V115H0" fill="#6e64df" />
    <path d="M0 101Q120 79 230 106T500 83V113H0" fill="#4d45b8" />
    <g fill="#fff">
      <path d="M48 36q0-9 11-9 5-21 25-10 7 4 7 12 14-4 16 7Z" /><path
        d="M233 40q1-7 9-8 3-17 19-8 5 3 5 9 9 0 11 7Z"
      />
    </g>
    <path
      d="M298 23l7 4 8-6m-34-7 6 3 6-5"
      stroke="#4b418f"
      stroke-width="2.7"
      stroke-linecap="round"
      fill="none"
    />
  {:else}
    <rect width="500" height="112" fill="#cff2f5" />
    <circle cx="137" cy="55" r="35" fill="#ffb362" />
    <path
      d="M0 71L28 61 55 70 86 69 117 75H218L298 49 326 58 359 42 414 56 474 28 500 43V115H0"
      fill="#81d5d5"
    />
    <path d="M0 76H500V115H0" fill="#3298b5" />
    <path d="M0 89Q68 78 130 97T289 86T500 93V115H0" fill="#207898" />
    <g stroke="#1a4163" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
      <path d="M360 79h72l-11 13h-50Z" fill="#fff5d2" />
      <path d="M398 79V15l-33 55h33" fill="#fff" /><path d="M406 33l20 37h-20Z" fill="#ffcd60" />
      <path d="M250 39l8 4 8-6m-39-12 6 4 6-5" fill="none" />
    </g>
    <path d="M108 80h58m-46 7h36m-28 7h19" stroke="#ffe7a4" stroke-width="3" stroke-linecap="round" />
  {/if}
</svg>

<style>
  svg {
    display: block;
  }
</style>
