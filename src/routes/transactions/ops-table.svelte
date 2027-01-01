<script lang="ts" module>
	export type Ref = { id: string; name: string; icon: string } | null;
	export type Row = {
		id: string;
		type: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'DEPOSIT';
		amount: number;
		occurredAt: Date;
		note: string | null;
		source: 'WEB' | 'TELEGRAM' | 'APPLE_PAY';
		category: Ref;
		account: NonNullable<Ref>;
		toAccount: Ref;
	};
</script>

<script lang="ts">
	/**
	 * Таблица операций по макету «Таблица операций». Колонки: операция 45 %
	 * (иконка, категория, сразу за ней серым комментарий), счёт 16 %,
	 * источник 16 %, время 9 %, сумма 14 % по правому краю.
	 *
	 * Дни: крупное название, справа итог («Потрачено», «Получено»,
	 * «Внесено»), между днями линия 0,5 px — почти незаметная. Строки 36 px:
	 * серая, белая, серая… каждый день с серой; полоса шире текста на 12 с
	 * каждой стороны. Нажимается вся строка. Названия колонок и название дня
	 * прилипают под хедером.
	 *
	 * По сумме дней нет: список подряд, «Время» становится «Датой»
	 * («31 дек, 12:09»). Страница уже 760 — другие доли колонок; 640 и меньше
	 * — телефон: строка в два этажа, без колонок и сортировки.
	 *
	 * Это настоящая таблица (th, aria-sort); роли прописаны явно — на
	 * телефоне она выглядит списком, и без ролей читалка потеряла бы строки.
	 */
	import { dayHeading, dayKeyOf, formatTime, shortDayTime } from '$lib/date';
	import {
		ariaSort,
		dayTotalParts,
		isFlatSort,
		SOURCE_LABEL,
		type DayTotals,
		type TxSort
	} from '$lib/tx-list';
	import { useMoney } from '$lib/money-context';
	import { signOf } from '$lib/tx-dialog.svelte';
	import TxGlyph from '$lib/components/ds/tx-glyph.svelte';

	let {
		rows,
		days,
		tz,
		sort,
		withYear = false,
		onlyTransfers = false,
		sortHref,
		onedit
	}: {
		rows: Row[];
		days: Record<string, DayTotals>;
		tz: string;
		sort: TxSort;
		/** «Весь период»: у дней прошлых лет — год */
		withYear?: boolean;
		/** вкладка «Переводы»: у дня — сколько переведено */
		onlyTransfers?: boolean;
		/** ссылка на этот же список, отсортированный иначе */
		sortHref: (column: 'time' | 'sum') => string;
		onedit: (row: Row) => void;
	} = $props();

	const money = useMoney();
	const flat = $derived(isFlatSort(sort));

	/** По дням, в том порядке, в каком строки пришли; по сумме — одна группа без дня. */
	const groups = $derived.by(() => {
		if (flat) return [{ key: '', items: rows }];
		const out: { key: string; items: Row[] }[] = [];
		for (const r of rows) {
			const key = dayKeyOf(r.occurredAt, tz);
			let g = out.at(-1);
			if (!g || g.key !== key) {
				g = { key, items: [] };
				out.push(g);
			}
			g.items.push(r);
		}
		return out;
	});

	const title = (r: Row) =>
		r.type === 'TRANSFER'
			? 'Перевод'
			: r.type === 'DEPOSIT'
				? 'Внесение'
				: (r.category?.name ?? 'Без категории');

	const accountText = (r: Row) =>
		r.type === 'TRANSFER' ? `${r.account.name} → ${r.toAccount?.name ?? '?'}` : r.account.name;

	const amountText = (r: Row) => `${signOf(r.type)}${money(r.amount, { fixed: true })}`;
	const when = (r: Row) => (flat ? shortDayTime(r.occurredAt, tz) : formatTime(r.occurredAt, tz));
	/** вторая строка на телефоне: «Lidl · Карта · Telegram» */
	const under = (r: Row) =>
		[r.note, accountText(r), SOURCE_LABEL[r.source]].filter(Boolean).join(' · ');
</script>

{#snippet arrow()}
	<svg width="11" height="11" viewBox="0 0 24 24" stroke-width="2.6" aria-hidden="true">
		<path d="M6 9.5l6 6 6-6" />
	</svg>
{/snippet}

<!-- svelte-ignore a11y_no_redundant_roles -->
<table class="list" class:flat role="table" aria-label="Операции">
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<thead role="rowgroup">
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<tr role="row">
			<th scope="col" role="columnheader" class="c-op">Операция</th>
			<th scope="col" role="columnheader" class="c-acc">Счёт</th>
			<th scope="col" role="columnheader" class="c-src">Источник</th>
			<th scope="col" role="columnheader" class="c-time" aria-sort={ariaSort(sort, 'time')}>
				<a
					class="sort"
					href={sortHref('time')}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
					data-sveltekit-keepfocus
				>
					{flat ? 'Дата' : 'Время'}{@render arrow()}
				</a>
			</th>
			<th scope="col" role="columnheader" class="c-sum" aria-sort={ariaSort(sort, 'sum')}>
				<a
					class="sort"
					href={sortHref('sum')}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
					data-sveltekit-keepfocus
				>
					Сумма{@render arrow()}
				</a>
			</th>
		</tr>
	</thead>

	{#each groups as g (g.key)}
		{@const parts = g.key && days[g.key] ? dayTotalParts(days[g.key], onlyTransfers) : []}
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<tbody role="rowgroup">
			{#if g.key}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr class="day" role="row">
					<th colspan="5" scope="rowgroup" role="rowheader">
						<div>
							<span class="day-name">{dayHeading(g.key, tz, withYear)}</span>
							{#if parts.length}
								<span class="day-sum">
									{#each parts as p (p.label)}
										<span>{p.label} <b>{money(p.amount, { fixed: true })}</b></span>
									{/each}
								</span>
							{/if}
						</div>
					</th>
				</tr>
			{/if}
			{#each g.items as r, i (r.id)}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr class="row" class:gray={i % 2 === 0} role="row">
					<th scope="row" role="rowheader" class="c-op">
						<button
							type="button"
							class="open"
							aria-label="{[title(r), r.note, amountText(r)].filter(Boolean).join(', ')}. Открыть"
							onclick={() => onedit(r)}
						>
							<span class="glyph" class:none={!r.category && r.type !== 'TRANSFER'}>
								<TxGlyph type={r.type} icon={r.category?.icon} size={20} />
							</span>
							<span class="what">
								<span class="line">
									<span class="name">{title(r)}</span>
									{#if r.note}<span class="note">{r.note}</span>{/if}
								</span>
								<span class="sub">{under(r)}</span>
							</span>
						</button>
					</th>
					<td role="cell" class="c-acc"><span class="cut">{accountText(r)}</span></td>
					<td role="cell" class="c-src">{SOURCE_LABEL[r.source]}</td>
					<td role="cell" class="c-time">{when(r)}</td>
					<td role="cell" class="c-sum">
						<span class="amount" class:plus={r.type === 'INCOME'}>{amountText(r)}</span>
						<span class="sub">{when(r)}</span>
					</td>
				</tr>
			{/each}
		</tbody>
	{/each}
</table>

<style>
	/* Размеры — из operations.css дизайнера. Цвета — токены приложения;
	   полосы, наведение и линия дня — полупрозрачные, как в макете. */
	.list {
		--stripe: rgb(0 0 0 / 0.038);
		--hover: rgb(0 0 0 / 0.085);
		--day: rgb(0 0 0 / 0.065);
		/* хедер страницы прилипает сверху, высота 44 */
		--head: 44px;
		width: 100%;
		table-layout: fixed;
		border-collapse: separate;
		border-spacing: 0;
		font-size: 14px;
		line-height: 20px;
	}
	:global(.dark) .list {
		--stripe: rgb(255 255 255 / 0.075);
		--hover: rgb(255 255 255 / 0.13);
		--day: rgb(255 255 255 / 0.09);
	}
	th,
	td {
		padding: 0;
		text-align: left;
		font-weight: 400;
	}
	svg {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.c-op {
		width: 45%;
	}
	.c-acc,
	.c-src {
		width: 16%;
	}
	.c-time {
		width: 9%;
	}
	.c-sum {
		width: 14%;
		text-align: right;
	}

	/* ---------- названия колонок: прилипают под хедером ---------- */
	thead th {
		position: sticky;
		top: var(--head);
		z-index: 3;
		height: 28px;
		background: var(--background);
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
		box-shadow: 0 1px 0 var(--border);
	}
	/* фон шире колонок на 12 — под ним не просвечивают полосы строк */
	thead th:first-child {
		box-shadow:
			0 1px 0 var(--border),
			-12px 0 0 var(--background);
	}
	thead th:last-child {
		box-shadow:
			0 1px 0 var(--border),
			12px 0 0 var(--background);
	}
	thead th + th::before {
		content: '';
		position: absolute;
		left: -10px;
		top: 7px;
		height: 14px;
		width: 1px;
		background: var(--line-strong);
	}
	.sort {
		height: 28px;
		display: inline-flex;
		align-items: center;
		gap: 3px;
		color: inherit;
		text-decoration: none;
		border-radius: 4px;
	}
	.c-sum .sort {
		flex-direction: row-reverse;
	}
	.sort svg {
		opacity: 0;
		transition: transform 0.2s;
	}
	[aria-sort='ascending'] .sort,
	[aria-sort='descending'] .sort {
		color: var(--foreground);
		font-weight: 600;
	}
	[aria-sort='ascending'] .sort svg,
	[aria-sort='descending'] .sort svg {
		opacity: 1;
	}
	[aria-sort='ascending'] .sort svg {
		transform: rotate(180deg);
	}

	/* ---------- день: линия, название, итог; прилипает под колонками ---------- */
	.day th {
		position: sticky;
		top: calc(var(--head) + 6px);
		z-index: 2;
		background: var(--background);
		box-shadow:
			-12px 0 0 var(--background),
			12px 0 0 var(--background);
	}
	.day th::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 16px;
		border-top: 0.5px solid var(--day);
	}
	.day div {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0 16px;
		padding: 32px 0 8px;
	}
	tbody:first-of-type .day th {
		top: calc(var(--head) + 22px);
	}
	tbody:first-of-type .day th::before {
		display: none;
	}
	tbody:first-of-type .day div {
		padding-top: 16px;
	}
	.day-name {
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}
	.day-sum {
		display: flex;
		gap: 16px;
		font-size: 13px;
		line-height: 20px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.day-sum b {
		font-weight: 500;
		color: var(--foreground);
	}

	/* ---------- строка: серая, белая, серая… ---------- */
	.row {
		position: relative;
	}
	.row td {
		height: 36px;
		color: var(--muted-foreground);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.cut {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		padding-right: 12px;
	}
	.open {
		width: 100%;
		min-height: 36px;
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		display: flex;
		align-items: center;
		gap: 12px;
		cursor: pointer;
		outline: none;
	}
	/* нажимается вся строка; полоса шире текста на 12 с каждой стороны */
	.open::after {
		content: '';
		position: absolute;
		inset: 0 -12px;
		border-radius: 8px;
	}
	.row.gray .open::after {
		background: var(--stripe);
	}
	@media (hover: hover) {
		.row:hover .open::after {
			background: var(--hover);
		}
	}
	.open:focus-visible::after {
		outline: 2px solid var(--link);
		outline-offset: -2px;
	}
	.glyph {
		display: flex;
		color: var(--foreground);
	}
	.glyph.none {
		color: var(--muted-foreground);
	}
	.what {
		flex: 1 1 0;
		min-width: 0;
		padding-right: 20px;
	}
	.line {
		display: flex;
		gap: 10px;
		min-width: 0;
		white-space: nowrap;
	}
	/* комментарий обрезается, категория остаётся целой */
	.name {
		flex: 0 0 auto;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 500;
		color: var(--foreground);
	}
	.note {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--muted-foreground);
	}
	.sub {
		display: none;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	.amount {
		display: flex;
		justify-content: flex-end;
		font-weight: 500;
		color: var(--foreground);
	}
	.amount.plus {
		color: var(--income);
	}

	/* ---------- по сумме: дней нет, в колонке времени ещё и дата ---------- */
	.flat .c-op {
		width: 38%;
	}
	.flat .c-time,
	.flat .c-sum {
		width: 15%;
	}
	.flat tbody::before {
		content: '';
		display: block;
		height: 6px;
	}

	/* ---------- узкая страница: рядом открыт Помощник ---------- */
	@container page (max-width: 760px) {
		.c-op {
			width: 38%;
		}
		.c-time {
			width: 12%;
		}
		.c-sum {
			width: 18%;
		}
		.flat .c-op {
			width: 31%;
		}
		.flat .c-acc,
		.flat .c-src {
			width: 17%;
		}
		.flat .c-time {
			width: 18%;
		}
		.flat .c-sum {
			width: 17%;
		}
	}

	/* ---------- телефон: строка в два этажа ---------- */
	@container page (max-width: 640px) {
		.list,
		tbody,
		.day,
		.day th {
			display: block;
		}
		thead,
		.c-acc,
		.c-src,
		.c-time,
		.note {
			display: none;
		}
		.day th {
			position: relative;
			top: auto;
		}
		tbody:first-of-type .day th {
			top: auto;
		}
		tbody:first-of-type .day div {
			padding-top: 0;
		}
		.row {
			display: flex;
		}
		.row .c-op {
			flex: 1 1 0;
			min-width: 0;
			width: auto;
		}
		.row .c-sum {
			flex: 0 0 auto;
			width: auto;
			height: 52px;
			display: flex;
			flex-direction: column;
			justify-content: center;
		}
		.open {
			height: 52px;
		}
		.open::after {
			inset: 0 -8px;
		}
		.what {
			padding-right: 8px;
		}
		.sub {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.flat tbody::before {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sort svg {
			transition: none;
		}
	}
</style>
