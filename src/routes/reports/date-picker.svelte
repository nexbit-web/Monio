<script lang="ts">
	/**
	 * «Даты» по макету «Аналитика»: окошко 300 px под переключателем периода
	 * (на телефоне — во всю ширину). Готовые периоды, месяц с понедельника,
	 * точкой — дни с операциями. Первое нажатие — начало, второе — конец,
	 * порядок не важен, можно один день. Период меняется только кнопкой
	 * «Показать 8–17 декабря». Будущие дни не нажимаются, назад — последние
	 * 12 месяцев.
	 *
	 * Закрывается крестиком, нажатием мимо, повторным нажатием на «Даты» и
	 * Escape — период остаётся прежним. Нажатие мимо только закрывает окошко:
	 * то, что под курсором, не срабатывает. Фокус при открытии — на выбранном
	 * дне или на сегодня, стрелки двигают по дням и неделям, после закрытия
	 * фокус возвращается на «Даты».
	 */
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { addDaysToKey, monthTitle, shiftMonth } from '$lib/date';
	import { dayCount, daysBetween, monthGrid, quickRanges, rangeLabel } from '$lib/analytics';

	let {
		open = $bindable(false),
		today,
		earliest,
		activeDays,
		from = null,
		to = null,
		/** id кнопки «Даты» — на неё возвращается фокус */
		trigger
	}: {
		open?: boolean;
		today: string;
		/** первый день, который можно выбрать */
		earliest: string;
		activeDays: string[];
		/** уже выбранные даты — с ними окошко и открывается */
		from?: string | null;
		to?: string | null;
		trigger: string;
	} = $props();

	const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
	const year = $derived(Number(today.slice(0, 4)));
	const nowMonth = $derived(today.slice(0, 7));
	const firstMonth = $derived(earliest.slice(0, 7));
	const busy = $derived(new Set(activeDays));

	let a = $state<string | null>(null);
	let b = $state<string | null>(null);
	let month = $state('');
	/** день, на который заходит Tab; дальше по сетке — стрелками */
	let focusKey = $state('');
	let box = $state<HTMLElement | null>(null);

	const end = $derived(b ?? a);
	const weeks = $derived(month ? monthGrid(month) : []);
	const ready = $derived(quickRanges(today));
	const tabDay = $derived(focusKey.slice(0, 7) === month ? focusKey : `${month}-01`);

	/** Открыли — начинаем с того, что выбрано сейчас. */
	$effect(() => {
		if (!open) return;
		a = from;
		b = to;
		month = (to ?? today).slice(0, 7);
		focusKey = to ?? today;
		tick().then(focusDay);
	});

	function focusDay() {
		box?.querySelector<HTMLElement>('.grid [tabindex="0"]')?.focus({ preventScroll: true });
	}

	function close(back = true) {
		open = false;
		if (back) document.getElementById(trigger)?.focus({ preventScroll: true });
	}

	function pick(day: string) {
		if (!a || b) {
			a = day;
			b = null;
		} else if (day < a) {
			b = a;
			a = day;
		} else {
			b = day;
		}
		focusKey = day;
	}

	function preset(r: { from: string; to: string }) {
		a = r.from;
		b = r.to;
		month = r.to.slice(0, 7);
		focusKey = r.to;
	}

	function show() {
		if (!a || !end) return;
		const href = `/reports?from=${a}&to=${end}`;
		close();
		goto(href, { noScroll: true, keepFocus: true });
	}

	function keys(e: KeyboardEvent) {
		const day = (e.target as HTMLElement).dataset.day;
		const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
		if (!day || !step) return;
		e.preventDefault();
		const next = addDaysToKey(day, step);
		if (next > today || next < earliest) return;
		focusKey = next;
		month = next.slice(0, 7);
		tick().then(focusDay);
	}

	/** Нажали мимо: окошко закрывается, а то, что под курсором, не срабатывает. */
	$effect(() => {
		if (!open) return;
		const down = (e: PointerEvent) => {
			const t = e.target as Element | null;
			if (t?.closest('.period')) return;
			close(false);
			const eat = (c: Event) => {
				c.stopPropagation();
				c.preventDefault();
			};
			document.addEventListener('click', eat, { capture: true, once: true });
			setTimeout(() => document.removeEventListener('click', eat, true), 400);
		};
		const esc = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.preventDefault();
				close();
			}
		};
		document.addEventListener('pointerdown', down);
		document.addEventListener('keydown', esc);
		return () => {
			document.removeEventListener('pointerdown', down);
			document.removeEventListener('keydown', esc);
		};
	});

	/** Фокус ушёл из переключателя и окошка (Tab дальше) — закрываем, фокус не трогаем. */
	function leave(e: FocusEvent) {
		const next = e.relatedTarget as Node | null;
		if (next && !box?.closest('.period')?.contains(next)) close(false);
	}

	const inside = (d: string) => !!a && !!end && d >= a && d <= end;
</script>

{#if open}
	<div class="cal" role="dialog" aria-label="Выбор дат" bind:this={box} onfocusout={leave}>
		<div class="top">
			<span>Даты</span>
			<button type="button" class="x" aria-label="Закрыть" onclick={() => close()}>
				<svg
					class="i"
					width="11"
					height="11"
					viewBox="0 0 24 24"
					stroke-width="3"
					aria-hidden="true"
				>
					<path d="M5 5l14 14M19 5L5 19" />
				</svg>
			</button>
		</div>

		<div class="ready" role="group" aria-label="Готовые периоды">
			{#each ready as r (r.label)}
				<button type="button" aria-pressed={a === r.from && end === r.to} onclick={() => preset(r)}>
					{r.label}
				</button>
			{/each}
		</div>

		<div class="nav">
			<button
				type="button"
				aria-label="Предыдущий месяц"
				disabled={month <= firstMonth}
				onclick={() => (month = shiftMonth(month, -1))}
			>
				<svg
					class="i"
					width="15"
					height="15"
					viewBox="0 0 24 24"
					stroke-width="2.2"
					aria-hidden="true"
				>
					<path d="M15 5l-7 7 7 7" />
				</svg>
			</button>
			<span role="status">{month ? monthTitle(month) : ''}</span>
			<button
				type="button"
				aria-label="Следующий месяц"
				disabled={month >= nowMonth}
				onclick={() => (month = shiftMonth(month, 1))}
			>
				<svg
					class="i"
					width="15"
					height="15"
					viewBox="0 0 24 24"
					stroke-width="2.2"
					aria-hidden="true"
				>
					<path d="M9 5l7 7-7 7" />
				</svg>
			</button>
		</div>

		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="grid" onkeydown={keys}>
			{#each WEEK as w (w)}<span class="week" aria-hidden="true">{w}</span>{/each}
			{#each weeks as week, wi (wi)}
				{#each week as d, col (col)}
					{#if d}
						{@const band = a !== end && inside(d)}
						{@const edge = d === a || d === end}
						<span
							class="day"
							class:in={band}
							class:first={band && (d === a || col === 0)}
							class:last={band && (d === end || col === 6)}
						>
							<button
								type="button"
								data-day={d}
								class:edge
								class:busy={busy.has(d)}
								class:today={d === today}
								disabled={d > today || d < earliest}
								tabindex={d === tabDay ? 0 : -1}
								aria-pressed={inside(d)}
								aria-label="{rangeLabel(d, d, year)}{busy.has(d) ? ', есть операции' : ''}"
								onclick={() => pick(d)}>{Number(d.slice(8))}</button
							>
						</span>
					{:else}
						<span></span>
					{/if}
				{/each}
			{/each}
		</div>

		<p role="status">
			{#if a && !b}
				Нажми последний день или покажи только этот
			{:else if a && end}
				{dayCount(daysBetween(a, end).length)}
			{:else}
				Точкой отмечены дни с операциями
			{/if}
		</p>
		<button type="button" class="go" disabled={!a} onclick={show}>
			{a && end ? `Показать ${rangeLabel(a, end, year)}` : 'Выбери день'}
		</button>
	</div>
{/if}

<style>
	.cal {
		--cell: #f2f2f5;
		--knob: #ffffff;
		--lift: 0 0 0 0.5px rgb(0 0 0 / 0.12), 0 24px 64px rgb(0 0 0 / 0.24);
		position: absolute;
		z-index: 20;
		left: 50%;
		top: 38px;
		width: 300px;
		margin-left: -150px;
		padding: 12px;
		border-radius: 20px;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: var(--lift);
		font-size: 14px;
		line-height: 20px;
		text-align: left;
		animation: cal-in 0.16s cubic-bezier(0.32, 0.72, 0, 1);
	}
	:global(.dark) .cal {
		--cell: var(--fill);
		--knob: var(--thumb);
		--lift: 0 0 0 0.5px rgb(255 255 255 / 0.16), 0 24px 64px rgb(0 0 0 / 0.6);
	}
	@keyframes cal-in {
		from {
			opacity: 0;
			transform: scale(0.97);
		}
	}
	button {
		font: inherit;
		color: inherit;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	button:disabled {
		cursor: default;
	}
	button:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.i {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 28px;
		margin-bottom: 10px;
		padding-left: 4px;
		font-size: 15px;
		font-weight: 600;
	}
	.x {
		position: relative;
		width: 28px;
		height: 28px;
		border-radius: 14px;
		background: var(--cell);
		color: var(--muted-foreground);
		display: grid;
		place-items: center;
	}
	.x::after {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.x:hover {
		color: var(--foreground);
	}
	.ready {
		display: flex;
		padding: 3px;
		border-radius: 15px;
		background: var(--cell);
	}
	.ready button {
		flex: 1 1 auto;
		height: 24px;
		padding: 0 4px;
		border-radius: 12px;
		font-size: 12px;
		font-weight: 500;
		white-space: nowrap;
	}
	.ready button[aria-pressed='true'] {
		background: var(--knob);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.08),
			0 1px 4px rgb(0 0 0 / 0.12);
	}
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin: 10px 0 4px;
		font-size: 13px;
		font-weight: 600;
	}
	.nav button {
		width: 28px;
		height: 28px;
		border-radius: 14px;
		display: grid;
		place-items: center;
	}
	.nav button:hover:not(:disabled) {
		background: var(--cell);
	}
	.nav button:disabled {
		opacity: 0.3;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		row-gap: 1px;
	}
	.week {
		height: 22px;
		font-size: 11px;
		line-height: 20px;
		text-align: center;
		color: var(--muted-foreground);
	}
	.day {
		height: 34px;
		display: grid;
		place-items: center;
	}
	.day.in {
		background: var(--range);
	}
	.day.first {
		border-radius: 17px 0 0 17px;
	}
	.day.last {
		border-radius: 0 17px 17px 0;
	}
	.day.first.last {
		border-radius: 17px;
	}
	.day button {
		position: relative;
		width: 34px;
		height: 34px;
		border-radius: 17px;
		font-size: 13px;
		font-variant-numeric: tabular-nums;
	}
	.day button:hover:not(:disabled, .edge) {
		background: var(--cell);
	}
	.day button:disabled {
		color: var(--soft);
	}
	.day .today {
		font-weight: 600;
	}
	.day .edge {
		background: var(--primary);
		color: #ffffff;
		font-weight: 600;
	}
	.day .busy::after {
		content: '';
		position: absolute;
		left: 50%;
		bottom: 3px;
		width: 3px;
		height: 3px;
		margin-left: -1.5px;
		border-radius: 2px;
		background: var(--muted-foreground);
	}
	.day .busy.edge::after {
		background: #ffffff;
	}
	p {
		margin: 8px 0 10px;
		text-wrap: balance;
		font-size: 12px;
		line-height: 16px;
		text-align: center;
		color: var(--muted-foreground);
	}
	.go {
		width: 100%;
		height: 36px;
		border-radius: 18px;
		background: var(--primary);
		color: #ffffff;
		font-weight: 600;
	}
	.go:hover:not(:disabled) {
		background: var(--primary-hover);
	}
	.go:disabled {
		background: var(--cell);
		color: var(--muted-foreground);
	}
	@media (max-width: 640px) {
		.cal {
			left: 0;
			top: 46px;
			width: 100%;
			margin-left: 0;
		}
		.day,
		.day button {
			height: 40px;
		}
		.day button {
			width: 40px;
			border-radius: 20px;
		}
		.day.first {
			border-radius: 20px 0 0 20px;
		}
		.day.last {
			border-radius: 0 20px 20px 0;
		}
		.day.first.last {
			border-radius: 20px;
		}
		.go {
			height: 44px;
			border-radius: 22px;
		}
		.ready {
			border-radius: 20px;
		}
		.ready button {
			height: 34px;
			border-radius: 17px;
		}
		.nav button {
			width: 40px;
			height: 40px;
			border-radius: 20px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cal {
			animation: none;
		}
	}
</style>
