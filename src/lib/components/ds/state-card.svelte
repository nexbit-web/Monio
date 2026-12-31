<script lang="ts">
	/**
	 * Серый блок с текстом посередине: пустой месяц, первый вход, ничего не
	 * нашлось, не загрузилось. Отступы 56 × 24, как в макете.
	 */
	import type { Snippet } from 'svelte';

	let {
		title,
		text,
		large = false,
		children
	}: {
		title?: string;
		text?: string;
		/** заголовок 24 px — для первого входа; обычно 20 px */
		large?: boolean;
		/** кнопки под текстом */
		children?: Snippet;
	} = $props();
</script>

<section
	class="flex flex-col items-center gap-1.5 rounded-[12px] bg-block px-4 py-9 text-center"
	aria-live="polite"
>
	{#if title}
		<h2 class="font-semibold {large ? 'text-[17px] tracking-[-0.015em]' : 'text-[15px]'}">
			{title}
		</h2>
	{/if}
	{#if text}
		<p
			class="max-w-105 text-[14px] text-muted-foreground {children
				? title
					? 'mb-3'
					: 'mb-2'
				: ''}"
		>
			{text}
		</p>
	{/if}
	{#if children}
		<div class="flex flex-wrap justify-center gap-2">{@render children()}</div>
	{/if}
</section>
