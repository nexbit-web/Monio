<script lang="ts">
	/**
	 * Темп трат: расходы нарастающим итогом по дням. Этот месяц — сплошная линия
	 * цвета текста до сегодняшнего дня с точкой на конце, прошлый — серый
	 * пунктир на весь месяц. Под курсором — день и обе суммы.
	 */
	import { useMoney } from '$lib/money-context';

	type Point = { day: number; total: number };

	let {
		current,
		previous,
		days,
		currentLabel,
		previousLabel,
		label,
		dayTitle
	}: {
		current: Point[];
		previous: Point[];
		/** дней на оси: в этом месяце */
		days: number;
		currentLabel: string;
		previousLabel: string;
		/** вывод для экранного диктора: «Потрачено на 128 € меньше, чем к 18 ноября» */
		label: string;
		/** «18 декабря» для подсказки */
		dayTitle: (day: number) => string;
	} = $props();

	const money = useMoney();

	const H = 150;
	const max = $derived(
		Math.max(1, ...current.map((p) => p.total), ...previous.map((p) => p.total)) * 1.06
	);
	const x = (day: number) => (days <= 1 ? 0 : ((day - 1) / (days - 1)) * 100);
	const y = (total: number) => H - (total / max) * H;
	const path = (points: Point[]) =>
		points
			.filter((p) => p.day <= days)
			.map((p, i) => `${i ? 'L' : 'M'}${x(p.day)} ${y(p.total)}`)
			.join(' ');

	const last = $derived(current.at(-1));

	let box = $state<HTMLElement | null>(null);
	let hover = $state<number | null>(null);

	function track(event: PointerEvent) {
		if (!box) return;
		const rect = box.getBoundingClientRect();
		const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
		hover = Math.round(ratio * (days - 1)) + 1;
	}

	const at = (points: Point[], day: number) => points.find((p) => p.day === day)?.total;
</script>

<div class="rounded-[12px] bg-block px-4 pt-4 pb-3">
	<div
		bind:this={box}
		class="relative h-45"
		role="img"
		aria-label={label}
		onpointermove={track}
		onpointerleave={() => (hover = null)}
	>
		<svg
			class="block size-full overflow-visible"
			viewBox="0 0 100 {H}"
			preserveAspectRatio="none"
			aria-hidden="true"
			fill="none"
		>
			<line
				x1="0"
				x2="100"
				y1={H}
				y2={H}
				class="stroke-border"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
			/>
			<path
				d={path(previous)}
				class="stroke-soft"
				stroke-width="2"
				stroke-dasharray="1 5"
				stroke-linecap="round"
				stroke-linejoin="round"
				vector-effect="non-scaling-stroke"
			/>
			<path
				d={path(current)}
				class="stroke-foreground"
				stroke-width="2.5"
				stroke-linecap="round"
				stroke-linejoin="round"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		{#if last}
			<span
				class="pointer-events-none absolute -mt-[5px] -ml-[5px] size-2.5 rounded-full bg-foreground shadow-[0_0_0_3px_var(--block)]"
				style:left="{x(last.day)}%"
				style:top="{(y(last.total) / H) * 100}%"
			></span>
		{/if}
		{#if hover !== null}
			{@const cur = at(current, hover)}
			{@const prev = at(previous, hover)}
			<span
				class="pointer-events-none absolute inset-y-0 w-px bg-foreground/15"
				style:left="{x(hover)}%"
			></span>
			<div
				class="pointer-events-none absolute top-0 z-10 w-max rounded-[10px] bg-popover px-2.5 py-1.5 text-[13px] shadow-[0_8px_24px_rgba(0,0,0,0.16)] dark:ring-1 dark:ring-white/8 {x(
					hover
				) > 60
					? '-translate-x-[calc(100%+12px)]'
					: 'translate-x-3'}"
				style:left="{x(hover)}%"
			>
				<p class="font-semibold">{dayTitle(hover)}</p>
				{#if cur !== undefined}
					<p class="tabular-nums">{currentLabel}: {money(cur)}</p>
				{/if}
				{#if prev !== undefined}
					<p class="text-muted-foreground tabular-nums">{previousLabel}: {money(prev)}</p>
				{/if}
			</div>
		{/if}
	</div>
	<div class="flex items-center justify-between gap-4 pt-2 text-[12px] text-muted-foreground">
		<span class="tabular-nums">1</span>
		<span class="flex flex-wrap justify-center gap-x-5 gap-y-1">
			<span class="flex items-center gap-2">
				<span class="h-[3px] w-4.5 rounded-full bg-foreground"></span>{currentLabel}
			</span>
			<span class="flex items-center gap-2">
				<span class="w-4.5 border-t-2 border-dotted border-soft"></span>{previousLabel}
			</span>
		</span>
		<span class="tabular-nums">{days}</span>
	</div>
</div>
