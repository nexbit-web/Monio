<script lang="ts">
	/**
	 * Хедер страницы: слева
	 * название 17 px, в центре — управление страницей (месяц или период),
	 * справа — Помощник (белая капсула с тенью-обводкой, как «Фильтр» в
	 * «Операциях»: кружок 28 px, на телефоне 36; зона нажатия 44; открыт —
	 * серая заливка).
	 * Высота 44 px, закреплён сверху при прокрутке; фон — цвет страницы на 88 %
	 * с размытием, линии и тени снизу нет, в том числе при прокрутке.
	 *
	 * Узкая страница (меньше 640 px — телефон или открытый чат) — переключатель
	 * второй строкой на всю ширину.
	 */
	import type { Snippet } from 'svelte';
	import { useAssistant } from '$lib/assistant.svelte';

	let {
		title,
		center
	}: {
		title: string;
		/** в центре хедера: листалка месяцев или переключатель периода */
		center?: Snippet;
	} = $props();

	const assistant = useAssistant();
</script>

<header
	class="page-header sticky top-0 z-30 -mx-4 grid min-h-11 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-4 sm:-mx-8 sm:px-8 @max-[640px]/page:min-h-0 @max-[640px]/page:grid-cols-[minmax(0,1fr)_auto] @max-[640px]/page:content-start @max-[640px]/page:gap-y-2.5 @max-[640px]/page:pt-2.5 @max-[640px]/page:pb-2"
>
	<h1 class="truncate text-[17px] leading-[22px] font-semibold tracking-[-0.015em]">{title}</h1>

	{#if center}
		<div
			class="flex min-w-0 justify-center @max-[640px]/page:col-span-full @max-[640px]/page:row-start-2"
		>
			{@render center()}
		</div>
	{:else}
		<span class="@max-[640px]/page:hidden"></span>
	{/if}

	{#if assistant}
		<button
			type="button"
			class="relative grid size-7 place-items-center justify-self-end rounded-full text-foreground shadow-pill transition-[transform,background-color] duration-150 outline-none select-none after:absolute after:-inset-2 hover:bg-pill-on focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-95 max-sm:size-9 max-sm:after:-inset-1 @max-[640px]/page:col-start-2 @max-[640px]/page:row-start-1 {assistant.open
				? 'bg-pill-on'
				: 'bg-pill'}"
			aria-label="Помощник"
			title="Помощник"
			aria-expanded={assistant.open}
			aria-controls="assistant"
			onclick={() => assistant.toggle()}
		>
			<svg
				aria-hidden="true"
				width="16"
				height="16"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.7"
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<path
					d="M12 4.5c4.7 0 8.5 3.1 8.5 7s-3.8 7-8.5 7c-1 0-2-.1-2.9-.4L5 20l.9-3.3c-1.5-1.3-2.4-3.1-2.4-5.2 0-3.9 3.8-7 8.5-7z"
				/>
			</svg>
		</button>
	{/if}
</header>
