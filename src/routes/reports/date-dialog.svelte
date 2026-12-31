<script lang="ts">
	/**
	 * «Выбери даты»: быстрые кнопки, месяц
	 * календарём с понедельника. Первое нажатие — первый день, второе —
	 * последний; между ними — светлая полоса, края — синие круги. Точка под
	 * числом — в этот день были операции. Будущие дни не выбрать.
	 */
	import { goto } from '$app/navigation';
	import * as Dialog from '$lib/components/ui/dialog';
	import { dayCount, daysBetween, monthGrid, quickRanges, rangeLabel } from '$lib/analytics';
	import { monthGen, monthTitle, shiftMonth } from '$lib/date';
	import { dialogButton, iconButton } from '$lib/ui';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import X from '@lucide/svelte/icons/x';

	let {
		open = $bindable(false),
		today,
		activeDays,
		from = null,
		to = null
	}: {
		open?: boolean;
		today: string;
		/** дни с операциями — точки под числами */
		activeDays: string[];
		/** уже выбранные даты — с ними окно и открывается */
		from?: string | null;
		to?: string | null;
	} = $props();

	const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
	const year = $derived(Number(today.slice(0, 4)));
	const thisMonth = $derived(today.slice(0, 7));
	const active = $derived(new Set(activeDays));

	let start = $state<string | null>(null);
	let end = $state<string | null>(null);
	let month = $state('');

	$effect(() => {
		if (!open) return;
		start = from;
		end = to;
		month = (to ?? today).slice(0, 7);
	});

	const weeks = $derived(month ? monthGrid(month) : []);
	const last = $derived(end ?? start);
	const count = $derived(start && last ? daysBetween(start, last).length : 0);

	function pick(day: string) {
		if (!start || end) {
			start = day;
			end = null;
		} else if (day < start) {
			end = start;
			start = day;
		} else {
			end = day;
		}
	}

	function show(a: string, b: string) {
		open = false;
		goto(`/reports?from=${a}&to=${b}`, { noScroll: true });
	}

	const inRange = (d: string) => !!start && !!last && d >= start && d <= last;
	const isEdge = (d: string) => d === start || d === last;

	/** Полоса выбранных дней: скругляем её на краях выбора и на краях недели. */
	function band(d: string, col: number) {
		if (!inRange(d) || start === last) return '';
		const left = d === start || col === 0;
		const right = d === last || col === 6;
		return `bg-range ${left ? 'rounded-l-full' : ''} ${right ? 'rounded-r-full' : ''}`;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content showCloseButton={false} class="gap-3 sm:max-w-[360px]">
		<div class="flex items-center justify-between">
			<Dialog.Title>Выбери даты</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<div class="grid grid-cols-2 gap-1.5">
			{#each quickRanges(today) as q (q.label)}
				<button
					type="button"
					class="min-h-11 rounded-full bg-fill px-2 text-[13px] font-medium transition-colors outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring/60 sm:min-h-8"
					onclick={() => show(q.from, q.to)}
				>
					{q.label}
				</button>
			{/each}
		</div>

		<div class="-mx-2 -mb-2 flex items-center justify-between">
			<button
				type="button"
				class={iconButton}
				aria-label="Предыдущий месяц"
				onclick={() => (month = shiftMonth(month, -1))}
			>
				<ChevronLeft size={16} />
			</button>
			<span class="text-[14px] font-semibold" aria-live="polite">{month && monthTitle(month)}</span>
			<button
				type="button"
				class={iconButton}
				aria-label="Следующий месяц"
				disabled={month >= thisMonth}
				onclick={() => (month = shiftMonth(month, 1))}
			>
				<ChevronRight size={16} />
			</button>
		</div>

		<div class="grid grid-cols-7 gap-y-0.5" role="grid" aria-label="Календарь">
			{#each WEEK as w (w)}
				<span class="grid h-7 place-items-center text-[12px] text-muted-foreground">{w}</span>
			{/each}
			{#each weeks as week, wi (wi)}
				{#each week as day, col (day ?? `${wi}-${col}`)}
					<span class="grid h-11 place-items-center sm:h-9 {day ? band(day, col) : ''}">
						{#if day}
							{@const future = day > today}
							{@const edge = isEdge(day)}
							<button
								type="button"
								disabled={future}
								aria-label="{Number(day.slice(8))} {monthGen(month)}"
								aria-pressed={inRange(day)}
								class="relative size-11 rounded-full text-[14px] tabular-nums transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:text-soft/60 sm:size-9 {edge
									? 'bg-primary font-semibold text-white'
									: 'hover:bg-fill'}"
								onclick={() => pick(day)}
							>
								{Number(day.slice(8))}
								{#if active.has(day)}
									<span
										class="absolute bottom-1.25 left-1/2 size-1 -translate-x-1/2 rounded-full sm:bottom-1 {edge
											? 'bg-white'
											: 'bg-muted-foreground'}"
									></span>
								{/if}
							</button>
						{/if}
					</span>
				{/each}
			{/each}
		</div>

		<p class="min-h-5 text-center text-[12px] text-muted-foreground" aria-live="polite">
			{#if start && !end}
				Нажми последний день или покажи только этот
			{:else if count}
				{dayCount(count)}
			{/if}
		</p>

		<button
			type="button"
			class={dialogButton}
			disabled={!start}
			onclick={() => start && show(start, last ?? start)}
		>
			{start ? `Показать ${rangeLabel(start, last ?? start, year)}` : 'Выбери первый день'}
		</button>
	</Dialog.Content>
</Dialog.Root>
