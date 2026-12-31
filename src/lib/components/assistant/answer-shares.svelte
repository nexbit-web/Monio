<script lang="ts">
	/**
	 * Категории полосками в ответе Помощника: название, доля и сумма, под ними
	 * полоска — её длина и есть доля от всех трат. Полоски вырастают слева
	 * направо по очереди. Навёл на строку — подсказка: сколько операций и
	 * средняя сумма (для экранного диктора она в тексте строки).
	 */
	import type { Share } from '$lib/assistant';

	let { shares }: { shares: Share[] } = $props();

	let active = $state<number | null>(null);
</script>

<ul class="m-0 flex list-none flex-col gap-2.5 p-0">
	{#each shares as share, i (i)}
		<li
			class="relative flex flex-col gap-1.5"
			style:--i={i}
			onpointerenter={() => (active = i)}
			onpointerleave={() => (active = null)}
		>
			<div class="flex items-baseline gap-2 text-[14px] leading-5">
				<span class="min-w-0 flex-1 truncate">{share.label}</span>
				<span class="shrink-0 text-[12px] text-muted-foreground tabular-nums">
					{share.share}&nbsp;%
				</span>
				<span class="shrink-0 font-medium whitespace-nowrap tabular-nums">{share.text}</span>
			</div>
			<div aria-hidden="true" class="h-1.5 overflow-hidden rounded-full bg-fill">
				<span
					class="chart-grow-x block h-full rounded-full transition-colors duration-150 {i === 0 ||
					active === i
						? 'bg-foreground'
						: 'bg-soft'}"
					style:width="{Math.max(2, share.share)}%"
				></span>
			</div>
			{#if share.hint}
				<span class="sr-only">{share.hint}</span>
				{#if active === i}
					<span
						aria-hidden="true"
						class="chart-tip pointer-events-none absolute right-0 bottom-full z-10 mb-1 rounded-[8px] bg-foreground px-2 py-1 text-[12px] leading-4 whitespace-nowrap text-background shadow-[0_4px_14px_rgba(0,0,0,0.18)]"
					>
						{share.hint}
					</span>
				{/if}
			{/if}
		</li>
	{/each}
</ul>
