<script lang="ts">
	/**
	 * Столбцы в ответе Помощника (траты по дням или месяцам). Появляются по
	 * очереди — вырастают снизу, числа над ними проявляются следом. Навёл на
	 * столбец (зона — вся высота графика, не только сам столбец) — сверху
	 * подсказка: день и сумма. С клавиатуры: Tab на график, стрелки — по
	 * столбцам. «Меньше движения» — всё сразу, без анимации.
	 *
	 * До 12 столбцов — числа над каждым и подпись под каждым; больше (месяц по
	 * дням) — столбцы уже, чисел над ними нет, подписи через одну-три, точные
	 * суммы — в подсказке.
	 */
	import type { Bar } from '$lib/assistant';

	let { bars, label = 'Траты по дням' }: { bars: Bar[]; label?: string } = $props();

	const dense = $derived(bars.length > 12);
	const peak = $derived(Math.max(1, ...bars.map((b) => b.value)));
	/** самый высокий столбец — 90 px из 112: над ним ещё число */
	const height = (value: number) => (value > 0 ? Math.max(3, (value / peak) * 90) : 0);
	/** подписи под столбцами: густо — через шаг, от последнего (он всегда подписан) */
	const step = $derived(dense ? Math.ceil(bars.length / 7) : 1);
	const labelled = (i: number) => (bars.length - 1 - i) % step === 0;

	let active = $state<number | null>(null);
	/** с клавиатуры — объявляем столбец вслух */
	let keyboard = $state(false);

	/** Две строки подсказки; у старых ответов (до подсказок) — из title. */
	function tip(bar: Bar): [string, string] {
		if (bar.caption && bar.amount) return [bar.caption, bar.amount];
		const cut = bar.title.lastIndexOf(': ');
		return cut > 0 ? [bar.title.slice(0, cut), bar.title.slice(cut + 2)] : [bar.title, ''];
	}

	function onkeydown(event: KeyboardEvent) {
		const last = bars.length - 1;
		const from = active ?? last;
		const next =
			event.key === 'ArrowRight'
				? Math.min(last, from + 1)
				: event.key === 'ArrowLeft'
					? Math.max(0, from - 1)
					: event.key === 'Home'
						? 0
						: event.key === 'End'
							? last
							: null;
		if (next === null) return;
		event.preventDefault();
		keyboard = true;
		active = next;
	}

	function onfocus() {
		keyboard = true;
		if (active === null)
			active = Math.max(
				0,
				bars.findIndex((b) => b.top)
			);
	}
</script>

<div role="presentation" onpointerleave={() => (active = null)}>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<!-- график — одна остановка Tab, по столбцам ходят стрелками (как в таблицах-сетках) -->
	<div
		role="group"
		aria-label="{label}. Стрелки влево и вправо — по столбцам"
		tabindex="0"
		class="relative flex h-[112px] items-end rounded-t-[4px] border-b border-border outline-none focus-visible:ring-2 focus-visible:ring-ring/50 {dense
			? 'gap-[2px]'
			: 'gap-[5px]'}"
		{onkeydown}
		{onfocus}
		onblur={() => {
			keyboard = false;
			active = null;
		}}
	>
		{#each bars as bar, i (i)}
			<div
				role="img"
				aria-label={bar.title}
				class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-[5px]"
				style:--i={dense ? i * 0.35 : i}
				onpointerenter={() => {
					keyboard = false;
					active = i;
				}}
			>
				{#if !dense}
					<span
						class="chart-fade text-[12px] leading-[14px] whitespace-nowrap tabular-nums {bar.top ||
						active === i
							? 'font-semibold text-foreground'
							: 'text-muted-foreground'}"
					>
						{bar.text}
					</span>
				{/if}
				<span
					class="chart-rise w-full transition-colors duration-150 {dense
						? 'rounded-t-[3px]'
						: 'rounded-t-[6px]'} {bar.top
						? 'bg-foreground'
						: active === i
							? 'bg-soft'
							: 'bg-quiet'}"
					style:height="{height(bar.value)}px"
				></span>
			</div>
		{/each}

		{#if active !== null && bars[active]}
			{@const [when, amount] = tip(bars[active])}
			{@const left = (active + 0.5) / bars.length < 0.5}
			<!-- подсказка сбоку от столбца, на уровне его верхушки: не закрывает
			     сам столбец и не вылезает из графика на сумму сверху -->
			<div
				aria-hidden="true"
				class="chart-tip pointer-events-none absolute z-10 flex flex-col rounded-[8px] bg-foreground px-2 py-1 text-[12px] leading-4 whitespace-nowrap text-background shadow-[0_4px_14px_rgba(0,0,0,0.18)] {left
					? 'items-start'
					: 'items-end'}"
				style:left={left ? `calc(${((active + 1) / bars.length) * 100}% + 4px)` : null}
				style:right={left ? null : `calc(${(1 - active / bars.length) * 100}% + 4px)`}
				style:bottom="{Math.min(Math.max(height(bars[active].value) - 19, 0), 112 - 40)}px"
			>
				<span class="opacity-70">{when}</span>
				{#if amount}<span class="font-semibold tabular-nums">{amount}</span>{/if}
			</div>
		{/if}
	</div>
	<div
		aria-hidden="true"
		class="flex pt-[7px] text-[12px] leading-4 text-muted-foreground {dense
			? 'gap-[2px]'
			: 'gap-[5px]'}"
	>
		{#each bars as bar, i (i)}
			<span
				class="min-w-0 flex-1 text-center whitespace-nowrap {active === i ? 'text-foreground' : ''}"
			>
				{#if labelled(i)}{bar.label}{/if}
			</span>
		{/each}
	</div>
	<!-- с клавиатуры: какой столбец выбран -->
	<span class="sr-only" aria-live="polite">
		{keyboard && active !== null && bars[active] ? bars[active].title : ''}
	</span>
</div>
