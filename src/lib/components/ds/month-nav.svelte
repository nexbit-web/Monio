<script lang="ts">
	/**
	 * Листалка месяцев в центре хедера: серая пилюля 28 px, стрелки 28 × 22
	 * (зона нажатия 44), «Декабрь 2026» 13 px посередине. На телефоне —
	 * пилюля 36 px, стрелки 44 × 30. Дальше текущего
	 * месяца не листается — стрелка бледная. На узкой странице — во всю
	 * ширину, стрелки по краям.
	 *
	 * `raised` — белая капсула с тенью-обводкой (страница «Операции»).
	 */
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { monthTitle, shiftMonth } from '$lib/date';

	let {
		month,
		current,
		href,
		muted = false,
		raised = false
	}: {
		month: string;
		/** текущий месяц — дальше листать незачем */
		current: string;
		href: (month: string) => string;
		/** месяц не выбран (показан весь период) — подпись бледнее */
		muted?: boolean;
		/** белая капсула с тенью вместо серой */
		raised?: boolean;
	} = $props();

	const next = $derived(shiftMonth(month, 1));
	const arrow = $derived(
		`relative grid h-[22px] w-7 shrink-0 place-items-center rounded-full text-foreground transition-colors outline-none after:absolute after:inset-x-0 after:-inset-y-[11px] focus-visible:ring-2 focus-visible:ring-ring/50 max-sm:h-[30px] max-sm:w-11 max-sm:after:-inset-y-1.5 ${raised ? 'hover:bg-pill-on' : 'hover:bg-thumb'}`
	);
</script>

<div
	class="flex h-7 items-center rounded-full p-[3px] max-sm:h-9 @max-[640px]/page:w-full @max-[640px]/page:justify-between {raised
		? 'bg-pill shadow-pill'
		: 'bg-fill'}"
>
	<a
		href={href(shiftMonth(month, -1))}
		class={arrow}
		aria-label="Предыдущий месяц"
		data-sveltekit-noscroll
	>
		<ChevronLeft size={16} strokeWidth={2} />
	</a>
	<span
		class="min-w-[106px] text-center text-[13px] leading-5 font-semibold whitespace-nowrap tabular-nums {muted
			? 'text-muted-foreground'
			: ''}"
		role="status"
	>
		{monthTitle(month)}
	</span>
	{#if next <= current}
		<a href={href(next)} class={arrow} aria-label="Следующий месяц" data-sveltekit-noscroll>
			<ChevronRight size={16} strokeWidth={2} />
		</a>
	{:else}
		<span class="{arrow} pointer-events-none opacity-30" aria-hidden="true">
			<ChevronRight size={16} strokeWidth={2} />
		</span>
	{/if}
</div>
