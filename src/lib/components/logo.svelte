<script lang="ts">
	/**
	 * Логотип FinTrack — серебряная монета, разрезанная на четыре части.
	 * Тёмная монета — в светлой теме, светлая — в тёмной (класс .dark от
	 * mode-watcher). Логотип на сайте один — в сайдбаре.
	 */
	import dark from '$lib/assets/logo-dark.webp';
	import light from '$lib/assets/logo-light.webp';

	let { size = 28, class: className = '' }: { size?: number; class?: string } = $props();
</script>

<span
	class="inline-grid shrink-0 {className}"
	style:width="{size}px"
	style:height="{size}px"
	aria-hidden="true"
>
	<img
		src={dark}
		width={size}
		height={size}
		alt=""
		draggable="false"
		class="select-none dark:hidden"
	/>
	<img
		src={light}
		width={size}
		height={size}
		alt=""
		draggable="false"
		class="hidden select-none dark:block"
	/>
</span>
