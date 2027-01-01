<script lang="ts">
	/**
	 * Аналитика по макету «FinTrack - Аналитика» (размеры — из analytics.css,
	 * цвета — токены проекта, тёмная тема — графитовая палитра). Итог за
	 * период, график, категории и страны. Списка операций здесь нет: столбики,
	 * строки категорий и суммы месяцев ведут в «Операции» с готовым фильтром.
	 *
	 * Доходы зелёные, расходы — primary; сами числа чёрные или серые.
	 */
	import { navigating } from '$app/state';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { useMoney } from '$lib/money-context';
	import { formatMoney } from '$lib/money';
	import { countryName, currencySymbol } from '$lib/countries';
	import { monthGen, monthName, monthShort, monthTitle } from '$lib/date';
	import {
		dayTitle,
		isHigh,
		niceScale,
		periodLabel,
		PERIODS,
		rangeLabel,
		shareLabel
	} from '$lib/analytics';
	import PillSwitch, { type PillItem } from './pill-switch.svelte';
	import DatePicker from './date-picker.svelte';

	let { data } = $props();
	const money = useMoney();

	const year = $derived(Number(data.today.slice(0, 4)));
	const full = (v: number) => money(v, { fixed: true });

	// ── период ─────────────────────────────────────────────────────────────
	let dateOpen = $state(false);
	/**
	 * Какой пункт выбран: пока грузится новый период, плашка уже стоит на
	 * нажатом — переключатель отзывается сразу, а не после ответа сервера.
	 */
	const periodOf = (url: URL) => {
		if (url.searchParams.get('from')) return 'dates';
		const n = Number(url.searchParams.get('n'));
		return (PERIODS as readonly number[]).includes(n) ? String(n) : '6';
	};
	const picked = $derived(data.picked);
	const period = $derived(
		navigating.to?.url.pathname === '/reports'
			? periodOf(navigating.to.url)
			: picked
				? 'dates'
				: String(data.n ?? 6)
	);
	const periods = $derived<PillItem[]>([
		...PERIODS.map((p) => ({
			value: String(p),
			label: periodLabel(p),
			short: `${p}\u00a0мес`,
			href: `/reports?n=${p}`
		})),
		{
			value: 'dates',
			id: 'period-dates',
			label: picked ? rangeLabel(picked.from, picked.to, year) : 'Даты',
			short: picked ? rangeLabel(picked.from, picked.to, year, true) : 'Даты',
			calendar: true,
			expanded: dateOpen,
			onclick: () => (dateOpen = !dateOpen)
		}
	]);

	/** Пока считается (дольше 0,2 с) — серые заглушки; переключатель работает. */
	let loading = $state(false);
	$effect(() => {
		if (navigating.to?.url.pathname !== '/reports' || navigating.from?.url.pathname !== '/reports')
			return;
		const timer = setTimeout(() => (loading = true), 200);
		return () => {
			clearTimeout(timer);
			loading = false;
		};
	});

	// ── итог ───────────────────────────────────────────────────────────────
	const left = $derived(data.income - data.expense);
	const forWhat = $derived(
		picked ? rangeLabel(picked.from, picked.to, year) : periodLabel(data.n ?? 6)
	);
	const sumLabel = $derived(
		(!data.income ? 'Потрачено за ' : left < 0 ? 'Не хватило за ' : 'Сэкономлено за ') + forWhat
	);
	const any = $derived(data.income + data.expense > 0);

	// ── график ─────────────────────────────────────────────────────────────
	const scale = $derived(
		niceScale(
			Math.max(0, ...data.bars.map((b) => (data.daily ? b.expense : Math.max(b.income, b.expense))))
		)
	);
	/** Один день или дни без расходов: рисовать нечего, итог уже сверху. */
	const chartShown = $derived(data.length > 1 && !(data.daily && !data.expense));
	const chartTitle = $derived(
		data.daily
			? `Расходы по дням${data.solo ? `, ${monthName(data.solo).toLowerCase()}` : ''}`
			: 'По месяцам'
	);
	/** Место справа под подписи шкалы: крупные суммы шире. */
	const scaleRoom = $derived.by(() => {
		const widest = Math.max(...scale.ticks.map((t) => money(t).length));
		return widest > 9 ? 84 : widest > 7 ? 68 : 56;
	});
	const chartNote = $derived.by(() => {
		const paid = data.daily ? data.bars.filter((b) => b.income) : [];
		return [
			data.solo && data.solo !== data.from.slice(0, 7)
				? `До ${monthGen(data.solo)} операций не было, поэтому показаны дни.`
				: '',
			paid.length === 1 && data.length > 1
				? `Доход ${money(paid[0].income)} пришёл ${rangeLabel(paid[0].key, paid[0].key, year)}.`
				: '',
			data.deposits ? `Внесения ${money(data.deposits)} в доходы не входят.` : ''
		]
			.filter(Boolean)
			.join(' ');
	});
	/** На телефоне все подписи не помещаются: 1, 5, 10… или каждый второй месяц. */
	const minor = (i: number, key: string) =>
		data.daily
			? data.bars.length > 14 && Number(key.slice(8)) % 5 !== 0 && Number(key.slice(8)) !== 1
			: data.bars.length > 7 && (data.bars.length - 1 - i) % 2 === 1;
	const barTitle = (key: string) => (data.daily ? dayTitle(key, year) : monthTitle(key));
	const tick = (key: string) => (data.daily ? String(Number(key.slice(8))) : monthShort(key));

	// ── категории ──────────────────────────────────────────────────────────
	let kind = $state<'EXPENSE' | 'INCOME'>('EXPENSE');
	const income = $derived(kind === 'INCOME');
	const cats = $derived(income ? data.incomeCats : data.expenseCats);
	const catsTotal = $derived(cats.reduce((s, c) => s + c.total, 0));
	/** Сколько месяцев помещается, зависит от ширины страницы; где нет — доли. */
	const size = $derived(data.months.length > 7 ? 'year' : data.months.length > 3 ? 'half' : 'few');
	/** Суммы месяцев без значка; двенадцать колонок — ещё и без центов. */
	const cell = (v: number) =>
		size === 'year'
			? formatMoney(Math.round(v / 100) * 100, { code: data.currency, symbol: false })
			: formatMoney(v, { code: data.currency, fixed: true, symbol: false });
	const plain = (v: number) => formatMoney(v, { code: data.currency, fixed: true, symbol: false });
	const marked = $derived(cats.some((c) => c.values.some((v) => v && isHigh(c.values, v))));
	const catHref = (id: string | null, from: string, to: string) =>
		`/transactions?${new URLSearchParams({ type: kind, cat: id ?? 'none', from, to })}`;

	// ── страны ─────────────────────────────────────────────────────────────
	/** Операции только в одной стране — раздела нет: он повторил бы итог. */
	const lands = $derived(data.countries.length > 1 ? data.countries : []);
	const rated = $derived(
		lands.every((c) => c.inCurrent.income !== null && c.inCurrent.expense !== null)
	);
	const together = $derived.by(() => {
		if (!rated) return null;
		let inc = 0;
		let out = 0;
		for (const c of lands) {
			inc += c.inCurrent.income ?? 0;
			out += c.inCurrent.expense ?? 0;
		}
		return { income: inc, expense: out };
	});
	/** «пересчитаны в евро», «в гривны»; незнакомая валюта — кодом. */
	const INTO: Record<string, string> = {
		EUR: 'евро',
		UAH: 'гривны',
		PLN: 'злотые',
		USD: 'доллары',
		GBP: 'фунты',
		CZK: 'кроны',
		CHF: 'франки'
	};
	const own = (v: number, code: string, sign = false) =>
		formatMoney(v, { code, fixed: true, sign });
	const about = (v: number, sign = false) => `≈\u00a0${money(v, { fixed: true, sign })}`;
</script>

<svelte:head><title>Аналитика · FinTrack</title></svelte:head>

<PageTitle title="Аналитика">
	{#snippet center()}
		<div class="period">
			<PillSwitch items={periods} value={period} label="Период" wide />
			<DatePicker
				bind:open={dateOpen}
				today={data.today}
				earliest={data.earliest}
				activeDays={data.activeDays}
				from={picked?.from ?? null}
				to={picked?.to ?? null}
				trigger="period-dates"
			/>
		</div>
	{/snippet}
</PageTitle>

<div class="analytics">
	{#if loading}
		<div class="wait" role="status" aria-label="Считаем аналитику">
			<span class="bone w-label"></span>
			<span class="bone w-sum"></span>
			<span class="bone w-chart"></span>
			{#each [96, 140, 112] as w (w)}
				<div class="w-row">
					<span class="bone"></span><span class="bone" style:width="{w}px"></span><span class="bone"
					></span>
				</div>
			{/each}
		</div>
	{:else if !data.hasAny}
		<div class="none" role="status">
			<strong>Пока нечего считать</strong>
			<span>Запиши первую операцию, например в Telegram: «атб 320». Аналитика появится сразу.</span>
		</div>
	{:else if !any}
		<div class="none" role="status">
			<strong>{picked ? 'За эти дни операций нет' : 'За это время операций нет'}</strong>
			<span>Выбери другие даты. В календаре точкой отмечены дни, когда были операции.</span>
		</div>
	{:else}
		<section class="sum" aria-label="Итог">
			<div>
				<div class="sum-label">{sumLabel}</div>
				<div class="sum-total">{full(Math.abs(left))}</div>
			</div>
			<dl>
				<div>
					<dt>
						{#if !data.daily}<i class="key in" aria-hidden="true"></i>{/if}Доходы
					</dt>
					<dd>{full(data.income)}</dd>
				</div>
				<div>
					<dt>
						{#if !data.daily}<i class="key out" aria-hidden="true"></i>{/if}Расходы
					</dt>
					<dd>{full(data.expense)}</dd>
				</div>
				{#if left > 0}
					<div>
						<dt>От доходов осталось</dt>
						<dd>{shareLabel(left, data.income)}</dd>
					</div>
				{/if}
				{#if data.perDay !== null}
					<div>
						<dt>Расходы в день</dt>
						<dd>{full(data.perDay)}</dd>
					</div>
				{:else if data.perMonth !== null}
					<div>
						<dt>Расходы в месяц</dt>
						<dd>{full(data.perMonth)}</dd>
					</div>
				{/if}
			</dl>
		</section>

		{#if chartShown}
			<section class="chart" aria-label={chartTitle}>
				<h2>{chartTitle}</h2>
				<div class="plot">
					<div class="lines" aria-hidden="true">
						{#each scale.ticks as t (t)}
							<div style:bottom="{(t / scale.roof) * 100}%"><b>{money(t)}</b></div>
						{/each}
					</div>
					<div class="bars" class:days={data.daily} style:right="{scaleRoom}px">
						{#each data.bars as b, i (b.key)}
							{@const used = !!(b.income || b.expense)}
							{#snippet inside()}
								<span class="pair" aria-hidden="true">
									{#if !data.daily && data.income}
										<span class="b-in" style:height="{(b.income / scale.roof) * 100}%"></span>
									{/if}
									{#if data.daily || data.expense}
										<span class="b-out" style:height="{(b.expense / scale.roof) * 100}%"></span>
									{/if}
								</span>
								<span class="tick" class:minor={minor(i, b.key)} aria-hidden="true"
									>{tick(b.key)}</span
								>
								<span class="tip" class:right={i >= data.bars.length / 2} aria-hidden="true">
									<b>{barTitle(b.key)}</b>
									<span><i class="key in"></i>Доходы<em>{money(b.income)}</em></span>
									<span><i class="key out"></i>Расходы<em>{money(b.expense)}</em></span>
								</span>
							{/snippet}
							<!-- пустой день или месяц открывать незачем: не ссылка, Tab его пропускает -->
							{#if used}
								<a
									class="bar used"
									href="/transactions?from={b.from}&to={b.to}"
									aria-label="{barTitle(b.key)}: доходы {money(b.income)}, расходы {money(
										b.expense
									)}. Открыть операции"
								>
									{@render inside()}
								</a>
							{:else}
								<div class="bar">{@render inside()}</div>
							{/if}
						{/each}
					</div>
				</div>
			</section>
		{/if}
		{#if chartNote}<p class="foot">{chartNote}</p>{/if}

		<section class="block" aria-labelledby="h-cat">
			<div class="head">
				<h2 id="h-cat">По категориям</h2>
				<PillSwitch
					items={[
						{ value: 'EXPENSE', label: 'Расходы' },
						{ value: 'INCOME', label: 'Доходы' }
					]}
					value={kind}
					label="Что показать"
					onselect={(v) => (kind = v as 'EXPENSE' | 'INCOME')}
				/>
			</div>

			{#if cats.length === 0}
				<p class="empty">{income ? 'Доходов' : 'Расходов'} за это время не было</p>
			{:else}
				<!-- доли: по дням всегда, по месяцам — там, где месяцы не помещаются -->
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<table
					class="list shares {data.daily ? '' : `spare for-${size}`}"
					class:income
					role="table"
					aria-labelledby="h-cat"
				>
					<!-- svelte-ignore a11y_no_redundant_roles -->
					<thead role="rowgroup">
						<!-- svelte-ignore a11y_no_redundant_roles -->
						<tr role="row">
							<th scope="col" role="columnheader" class="c-op">Категория</th>
							<th scope="col" role="columnheader" class="c-share">Доля</th>
							<th scope="col" role="columnheader" class="c-num">Операций</th>
							<th scope="col" role="columnheader" class="c-num c-avg">В среднем</th>
							<th scope="col" role="columnheader" class="c-sum">Сумма</th>
						</tr>
					</thead>
					<!-- svelte-ignore a11y_no_redundant_roles -->
					<tbody role="rowgroup">
						{#each cats as c, i (c.id ?? 'none')}
							{@const mean = Math.round(c.total / c.count)}
							<!-- svelte-ignore a11y_no_redundant_roles -->
							<tr class="row" class:gray={i % 2 === 0} role="row">
								<th scope="row" role="rowheader" class="c-op">
									<a
										class="open"
										href={catHref(c.id, data.from, data.to)}
										aria-label="{c.name}, {full(c.total)}. Открыть операции"
									>
										{@render icon(c.icon)}
										<span class="what">
											<span class="name">{c.name}</span>
											<span class="sub">{c.count} × {money(mean)}</span>
										</span>
									</a>
								</th>
								<td role="cell" class="c-share">
									<span class="share">
										<span class="track"
											><span style:width="{(c.total / catsTotal) * 100}%"></span></span
										>
										{shareLabel(c.total, catsTotal)}
									</span>
								</td>
								<td role="cell" class="c-num">{c.count}</td>
								<td role="cell" class="c-num c-avg">{full(mean)}</td>
								<td role="cell" class="c-sum">
									<span class="sum-cell">{full(c.total)}</span>
									<span class="sub">{shareLabel(c.total, catsTotal)}</span>
								</td>
							</tr>
						{/each}
					</tbody>
				</table>

				{#if !data.daily}
					<div class="months-wrap is-{size}">
						<table class="list months" aria-label="По категориям и месяцам">
							<thead>
								<tr>
									<th scope="col" class="c-op">Категория</th>
									{#each data.months as m (m.key)}
										<th scope="col" class="c-m">{monthShort(m.key)}</th>
									{/each}
									<th scope="col" class="c-sum">Всего,{'\u00a0'}{currencySymbol(data.currency)}</th>
								</tr>
							</thead>
							<tbody>
								{#each cats as c, i (c.id ?? 'none')}
									<tr class="row" class:gray={i % 2 === 0}>
										<th scope="row" class="c-op">
											<a
												class="open"
												href={catHref(c.id, data.from, data.to)}
												aria-label="{c.name}, {full(c.total)}. Открыть операции"
											>
												{@render icon(c.icon)}
												<span class="what"><span class="name">{c.name}</span></span>
											</a>
										</th>
										{#each c.values as v, n (data.months[n].key)}
											{@const m = data.months[n]}
											{@const high = !!v && isHigh(c.values, v)}
											<td class="c-m">
												{#if v}
													<a
														class="cell"
														class:high
														href={catHref(c.id, m.from, m.to)}
														title={size === 'year' ? full(v) : undefined}
														aria-label="{c.name}, {monthTitle(m.key)}: {full(v)}{high
															? ', больше обычного'
															: ''}. Открыть операции">{cell(v)}</a
													>
												{/if}
											</td>
										{/each}
										<td class="c-sum"><span class="sum-cell">{plain(c.total)}</span></td>
									</tr>
								{/each}
							</tbody>
							<tfoot>
								<tr>
									<th scope="row" class="c-op">Всего</th>
									{#each data.months as m (m.key)}
										{@const v = income ? m.income : m.expense}
										<td class="c-m">{v ? cell(v) : ''}</td>
									{/each}
									<td class="c-sum">{plain(catsTotal)}</td>
								</tr>
							</tfoot>
						</table>
						{#if marked}
							<p class="foot">
								Выделены месяцы, когда {income ? 'получено' : 'потрачено'} заметно больше обычного.
							</p>
						{/if}
					</div>
				{/if}
			{/if}
		</section>

		{#if lands.length}
			<section class="block" aria-labelledby="h-land">
				<div class="head"><h2 id="h-land">По странам</h2></div>
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<table class="list lands" role="table" aria-labelledby="h-land">
					<!-- svelte-ignore a11y_no_redundant_roles -->
					<thead role="rowgroup">
						<!-- svelte-ignore a11y_no_redundant_roles -->
						<tr role="row">
							<th scope="col" role="columnheader" class="c-op">Страна</th>
							<th scope="col" role="columnheader" class="c-land">Доходы</th>
							<th scope="col" role="columnheader" class="c-land">Расходы</th>
							<th scope="col" role="columnheader" class="c-sum">Сэкономлено</th>
						</tr>
					</thead>
					<!-- svelte-ignore a11y_no_redundant_roles -->
					<tbody role="rowgroup">
						{#each lands as c, i (c.country + c.currency)}
							{@const net = c.income - c.expense}
							{@const conv = !c.here && rated}
							<!-- svelte-ignore a11y_no_redundant_roles -->
							<tr class="row" class:gray={i % 2 === 0} role="row">
								<th scope="row" role="rowheader" class="c-op">
									<span class="two">
										<b>{countryName(c.country)}</b>
										{#if c.here}<small>сейчас здесь</small>{/if}
									</span>
								</th>
								<td role="cell" class="c-land">
									<span class="two">
										{own(c.income, c.currency)}
										{#if conv}<small>{about(c.inCurrent.income ?? 0)}</small>{/if}
									</span>
								</td>
								<td role="cell" class="c-land">
									<span class="two">
										{own(c.expense, c.currency)}
										{#if conv}<small>{about(c.inCurrent.expense ?? 0)}</small>{/if}
									</span>
								</td>
								<td role="cell" class="c-sum">
									<span class="two">
										<b>{own(net, c.currency, true)}</b>
										{#if conv}
											<small
												>{about(
													(c.inCurrent.income ?? 0) - (c.inCurrent.expense ?? 0),
													true
												)}</small
											>
										{/if}
									</span>
								</td>
							</tr>
						{/each}
					</tbody>
					{#if together}
						<!-- svelte-ignore a11y_no_redundant_roles -->
						<tfoot role="rowgroup">
							<!-- svelte-ignore a11y_no_redundant_roles -->
							<tr role="row">
								<th scope="row" role="rowheader" class="c-op">Вместе</th>
								<td role="cell" class="c-land">{about(together.income)}</td>
								<td role="cell" class="c-land">{about(together.expense)}</td>
								<td role="cell" class="c-sum">{about(together.income - together.expense, true)}</td>
							</tr>
						</tfoot>
					{/if}
				</table>
				<p class="foot">
					Каждая страна в своей валюте.{#if rated}{' '}Суммы со знаком ≈ пересчитаны в {INTO[
							data.currency
						] ?? data.currency} по сегодняшнему курсу.{/if}
				</p>
			</section>
		{/if}
	{/if}
</div>

{#snippet icon(key: string | null)}
	<span class="ic" aria-hidden="true"
		>{#if key}<LineIcon icon={key} size={20} />{/if}</span
	>
{/snippet}

<style>
	/* Цвета макета через токены проекта; свои — только линии, полосы строк и наведение. */
	.analytics {
		--thin: rgb(0 0 0 / 0.065);
		--stripe: rgb(0 0 0 / 0.038);
		--hover: rgb(0 0 0 / 0.085);
		--lift: 0 0 0 0.5px rgb(0 0 0 / 0.12), 0 24px 64px rgb(0 0 0 / 0.24);
		padding-top: 20px;
		font-size: 14px;
		line-height: 20px;
	}
	:global(.dark) .analytics {
		--thin: rgb(255 255 255 / 0.09);
		--stripe: rgb(255 255 255 / 0.075);
		--hover: rgb(255 255 255 / 0.14);
		--lift: 0 0 0 0.5px rgb(255 255 255 / 0.16), 0 24px 64px rgb(0 0 0 / 0.6);
	}
	.period {
		position: relative;
	}
	.analytics a {
		color: inherit;
		text-decoration: none;
	}
	.analytics :focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	h2 {
		margin: 0;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}

	/* ---------- итог ---------- */
	.sum {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 20px 32px;
		margin-bottom: 36px;
	}
	.sum-label {
		font-size: 13px;
		line-height: 24px;
		color: var(--muted-foreground);
	}
	.sum-total {
		font-size: 32px;
		line-height: 38px;
		font-weight: 600;
		letter-spacing: -0.03em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.sum dl {
		margin: 0;
		display: flex;
	}
	.sum dl > div {
		position: relative;
		padding: 0 20px;
	}
	.sum dl > div:first-child {
		padding-left: 0;
	}
	.sum dl > div:last-child {
		padding-right: 0;
	}
	.sum dl > div + div::before {
		content: '';
		position: absolute;
		left: 0;
		top: 6px;
		bottom: 4px;
		width: 1px;
		background: var(--thin);
	}
	.sum dt {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		line-height: 18px;
		color: var(--muted-foreground);
		white-space: nowrap;
	}
	.sum dd {
		margin: 0;
		font-size: 17px;
		line-height: 24px;
		font-weight: 600;
		letter-spacing: -0.015em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.key {
		flex: 0 0 8px;
		width: 8px;
		height: 8px;
		border-radius: 2.5px;
	}
	.key.in {
		background: var(--good);
	}
	.key.out {
		background: var(--primary);
	}

	/* ---------- график ---------- */
	.chart h2 {
		padding: 4px 0;
	}
	.plot {
		position: relative;
		height: 204px;
		margin-top: 20px;
	}
	.lines {
		position: absolute;
		inset: 0 0 24px 0;
	}
	.lines div {
		position: absolute;
		left: 0;
		right: 0;
		border-top: 0.5px solid var(--thin);
	}
	.lines b {
		position: absolute;
		right: 0;
		top: -8px;
		padding-left: 8px;
		background: var(--background);
		font-size: 12px;
		line-height: 16px;
		font-weight: 400;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.bars {
		position: absolute;
		top: 0;
		bottom: 0;
		left: 0;
		display: flex;
		gap: 8px;
	}
	.bars.days {
		gap: 1px;
	}
	.bar {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		border-radius: 8px;
		display: flex;
		flex-direction: column;
	}
	a.bar:hover,
	a.bar:focus-visible {
		background: var(--stripe);
	}
	.pair {
		flex: 1 1 0;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		gap: 3px;
	}
	.pair span {
		width: 42%;
		max-width: 14px;
		border-radius: 4px 4px 0 0;
	}
	.b-in {
		background: var(--good);
	}
	.b-out {
		background: var(--primary);
	}
	.tick {
		height: 24px;
		line-height: 28px;
		font-size: 12px;
		text-align: center;
		white-space: nowrap;
		color: var(--muted-foreground);
	}
	.bar.used .tick {
		color: var(--foreground);
		font-weight: 600;
	}
	.tip {
		display: none;
		position: absolute;
		z-index: 5;
		bottom: calc(100% - 28px);
		left: 0;
		min-width: 168px;
		padding: 10px 12px;
		border-radius: 14px;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: var(--lift);
		font-size: 13px;
		line-height: 20px;
		white-space: nowrap;
		pointer-events: none;
		flex-direction: column;
		gap: 2px;
	}
	.tip.right {
		left: auto;
		right: 0;
	}
	a.bar:hover .tip,
	a.bar:focus-visible .tip {
		display: flex;
	}
	.tip b {
		font-weight: 600;
	}
	.tip > span {
		display: flex;
		align-items: center;
		gap: 7px;
		color: var(--muted-foreground);
	}
	.tip em {
		margin-left: auto;
		padding-left: 16px;
		font-style: normal;
		font-weight: 500;
		color: var(--foreground);
		font-variant-numeric: tabular-nums;
	}
	/* на сенсорном экране карточки нет: нажатие сразу открывает операции */
	@media (hover: none) {
		.tip {
			display: none !important;
		}
	}

	.foot {
		margin: 12px 0 0;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	.block {
		margin-top: 44px;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 28px;
		margin-bottom: 8px;
	}
	.empty {
		margin: 0;
		padding: 24px 0;
		box-shadow: 0 -1px 0 var(--border);
		text-align: center;
		color: var(--muted-foreground);
	}

	/* ---------- таблицы: как в «Операциях» и «Счетах» ---------- */
	.list {
		width: 100%;
		table-layout: fixed;
		border-collapse: separate;
		border-spacing: 0;
	}
	.list th,
	.list td {
		box-sizing: content-box;
		padding: 0;
		text-align: left;
		font-weight: 400;
	}
	.list thead th {
		position: sticky;
		top: 44px;
		z-index: 3;
		height: 28px;
		background: var(--background);
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
		box-shadow: 0 1px 0 var(--border);
	}
	.list thead th:first-child {
		box-shadow:
			0 1px 0 var(--border),
			-12px 0 0 var(--background);
	}
	.list thead th:last-child {
		box-shadow:
			0 1px 0 var(--border),
			12px 0 0 var(--background);
	}
	.list thead th + th::before {
		content: '';
		position: absolute;
		left: -10px;
		top: 7px;
		height: 14px;
		width: 1px;
		background: var(--line-strong);
	}
	.list tbody::before,
	.list tfoot::before {
		content: '';
		display: block;
		height: 6px;
	}
	.list .c-num,
	.list .c-land,
	.list .c-m,
	.list .c-sum {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.list .c-num,
	.list .c-land {
		padding-right: 20px;
	}
	.list tfoot th,
	.list tfoot td {
		height: 40px;
		box-shadow: inset 0 1px 0 var(--border);
		font-weight: 600;
		white-space: nowrap;
	}
	.c-share {
		width: 22%;
	}
	.c-num {
		width: 13%;
	}
	.c-sum {
		width: 15%;
	}
	.lands .c-land,
	.lands .c-sum {
		width: 22%;
	}

	/* строка: серая, белая, серая… Нажимается вся */
	.row {
		position: relative;
	}
	.row td {
		height: 36px;
		color: var(--muted-foreground);
		white-space: nowrap;
	}
	.open {
		min-height: 36px;
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.open::after {
		content: '';
		position: absolute;
		inset: 0 -12px;
		border-radius: 8px;
	}
	.row.gray .open::after {
		background: var(--stripe);
	}
	.row:hover .open::after {
		background: var(--hover);
	}
	.analytics .open:focus-visible {
		outline: none;
	}
	.open:focus-visible::after {
		outline: 2px solid var(--link);
		outline-offset: -2px;
	}
	.ic {
		flex: 0 0 20px;
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
	}
	.what {
		flex: 1 1 0;
		min-width: 0;
		padding-right: 20px;
	}
	.name {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 500;
	}
	.sub {
		display: none;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	.sum-cell {
		display: block;
		font-weight: 500;
		color: var(--foreground);
	}
	.share {
		display: flex;
		align-items: center;
		gap: 10px;
		font-variant-numeric: tabular-nums;
	}
	.track {
		width: 96px;
		height: 4px;
		border-radius: 2px;
		background: var(--line-strong);
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--primary);
	}
	.income .track span {
		background: var(--good);
	}

	/* по месяцам: сумма в ячейке — отдельная ссылка */
	.months .c-m {
		width: 9%;
		padding-right: 12px;
		font-size: 13px;
	}
	.months .c-sum {
		width: 12%;
	}
	.months thead .c-m {
		font-size: 12px;
	}
	.months thead th + th::before {
		display: none;
	}
	.months tfoot td {
		font-size: 13px;
	}
	.cell {
		position: relative;
		z-index: 1;
		display: inline-block;
		margin-right: -8px;
		padding: 3px 8px;
		border-radius: 8px;
	}
	.cell.high {
		background: var(--pill-on);
		color: var(--foreground);
		font-weight: 600;
	}
	.cell:hover {
		background: var(--primary);
		color: #ffffff;
	}
	.is-year .months .c-m {
		width: 4.7%;
		padding-right: 8px;
	}
	.is-year .cell {
		margin-right: -6px;
		padding: 3px 6px;
	}
	.is-year .what {
		padding-right: 0;
	}
	/* доли вместо месяцев — только там, где месяцы не помещаются */
	.shares.spare {
		display: none;
	}

	/* по странам */
	.lands .row td {
		height: 52px;
	}
	.lands .row.gray th::after {
		content: '';
		position: absolute;
		inset: 0 -12px;
		border-radius: 8px;
		background: var(--stripe);
		pointer-events: none;
		z-index: -1;
	}
	.lands tbody {
		isolation: isolate;
	}
	.two {
		display: flex;
		flex-direction: column;
	}
	.two b {
		font-weight: 500;
		color: var(--foreground);
	}
	.two small {
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}

	/* ---------- загрузка, пусто ---------- */
	.none {
		padding: 72px 16px 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		text-align: center;
		color: var(--muted-foreground);
	}
	.none strong {
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
		color: var(--foreground);
	}
	.none span {
		max-width: 420px;
		text-wrap: balance;
	}
	.bone {
		display: block;
		height: 12px;
		border-radius: 6px;
		background: var(--skeleton);
		animation: bone 1.4s ease-in-out infinite alternate;
	}
	@keyframes bone {
		from {
			opacity: 1;
		}
		to {
			opacity: 0.55;
		}
	}
	.w-label {
		width: 150px;
	}
	.w-sum {
		width: 190px;
		height: 28px;
		margin: 10px 0 40px;
		border-radius: 8px;
	}
	.w-chart {
		height: 180px;
		margin-bottom: 48px;
		border-radius: 12px;
	}
	.w-row {
		height: 36px;
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.w-row .bone:first-child {
		width: 20px;
		height: 20px;
	}
	.w-row .bone:last-child {
		width: 64px;
		margin-left: auto;
	}
	@media (prefers-reduced-motion: reduce) {
		.bone {
			animation: none;
		}
	}

	/* ---------- узкое место: открыт чат, планшет ---------- */
	@container page (max-width: 860px) {
		.is-year {
			display: none;
		}
		.shares.spare.for-year {
			display: table;
		}
	}
	@container page (max-width: 760px) {
		.is-half {
			display: none;
		}
		.shares.spare.for-half {
			display: table;
		}
		.c-avg {
			display: none;
		}
		.c-share {
			width: 22%;
		}
		.c-sum {
			width: 17%;
		}
		.track {
			width: 52px;
		}
	}
	@container page (max-width: 640px) {
		.analytics {
			padding-top: 16px;
		}
		/* хедер здесь в две строки — закреплённые названия колонок ушли бы под него */
		.list thead th {
			position: static;
		}
		.tick.minor {
			visibility: hidden;
		}
		.period {
			width: 100%;
		}
	}
	/* ---------- телефон: строка в два этажа ---------- */
	@container page (max-width: 600px) {
		.months-wrap {
			display: none;
		}
		.shares.spare {
			display: table;
		}
		.shares,
		.shares.spare,
		.lands,
		.list tbody {
			display: block;
		}
		.list thead,
		.list tbody::before,
		.list tfoot::before,
		.c-share,
		.c-num,
		.c-land {
			display: none;
		}
		.row {
			display: flex;
		}
		.row .c-op {
			flex: 1 1 0;
			min-width: 0;
		}
		.row .c-sum {
			flex: 0 0 auto;
			width: auto !important;
			height: 52px;
			display: flex;
			flex-direction: column;
			justify-content: center;
		}
		.open {
			min-height: 52px;
		}
		.open::after,
		.lands .row.gray th::after {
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
		.lands .row .c-op {
			display: flex;
			align-items: center;
		}
		.lands tfoot {
			display: block;
		}
		.lands tfoot tr {
			display: flex;
			justify-content: space-between;
			box-shadow: inset 0 1px 0 var(--border);
		}
		.lands tfoot th,
		.lands tfoot .c-sum {
			width: auto;
			display: flex;
			align-items: center;
			box-shadow: none;
		}
		.block {
			margin-top: 36px;
		}
		.sum {
			gap: 14px;
			margin-bottom: 28px;
		}
		.sum dl {
			width: 100%;
		}
		.sum dl > div {
			flex: 1 1 0;
			padding: 0 12px;
		}
		.sum dd {
			font-size: 15px;
		}
		.sum dl:has(> :nth-child(4)) {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			row-gap: 12px;
		}
		.sum dl > div:nth-child(3):not(:last-child) {
			padding-left: 0;
		}
		.sum dl > div:nth-child(3):not(:last-child)::before {
			display: none;
		}
	}
</style>
