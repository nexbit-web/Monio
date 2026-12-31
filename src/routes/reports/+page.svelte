<script lang="ts">
	/**
	 * Аналитика. Сверху главное — сколько сэкономлено за
	 * период, 96 px, и полоса «потрачено / осталось». Ниже — по месяцам (или
	 * по дням, если выбраны свои даты), по категориям и по странам. Цвета:
	 * доходы зелёные, расходы серые — не красные.
	 */
	import { navigating } from '$app/state';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import Segmented, { type Segment } from '$lib/components/ds/segmented.svelte';
	import StateCard from '$lib/components/ds/state-card.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { useMoney } from '$lib/money-context';
	import { formatMoney } from '$lib/money';
	import { countryName, currencySymbol } from '$lib/countries';
	import { monthGen, monthShort, monthTitle } from '$lib/date';
	import { dayTitle, percentOf, periodLabel, rangeLabel } from '$lib/analytics';
	import { splitAmount } from '$lib/accounts-view';
	import { bone, grayButton } from '$lib/ui';
	import DateDialog from './date-dialog.svelte';
	import CalendarDays from '@lucide/svelte/icons/calendar-days';

	let { data } = $props();
	const money = useMoney();

	const year = $derived(Number(data.today.slice(0, 4)));
	const thisMonth = $derived(data.today.slice(0, 7));
	const byDays = $derived(data.mode === 'days');
	const datesLabel = $derived(data.from && data.to ? rangeLabel(data.from, data.to, year) : '');

	// ── период ─────────────────────────────────────────────────────────────
	let dateOpen = $state(false);
	const periods = $derived<Segment[]>([
		...data.periods.map((p) => ({
			value: String(p),
			label: periodLabel(p),
			short: `${p} мес`,
			href: `/reports?n=${p}`
		})),
		{
			value: 'dates',
			label: datesLabel || 'Даты',
			short: data.from && data.to ? rangeLabel(data.from, data.to, year, true) : 'Даты',
			icon: CalendarDays
		}
	]);
	const period = $derived(byDays ? 'dates' : String(data.n));

	// ── итог ───────────────────────────────────────────────────────────────
	const saved = $derived(data.income - data.expense);
	const savedParts = $derived(splitAmount(money(saved)));
	const savedShare = $derived(saved > 0 ? percentOf(saved, data.income) : null);
	const forWhat = $derived(byDays ? datesLabel : periodLabel(data.n ?? 6));
	const empty = $derived(data.income + data.expense === 0);

	// ── по месяцам ─────────────────────────────────────────────────────────
	const monthMax = $derived(Math.max(1, ...data.series.flatMap((s) => [s.income, s.expense])));
	const withData = $derived(data.series.filter((s) => s.income + s.expense > 0));
	const firstWithData = $derived(data.series.findIndex((s) => s.income + s.expense > 0));
	const history = $derived(withData.length >= 2);

	// ── по дням ────────────────────────────────────────────────────────────
	const dayMax = $derived(Math.max(1, ...data.days.map((d) => d.expense)));
	/** Подписи дней: при длинном выборе — каждая N-я, чтобы не слиплись. */
	const labelEvery = $derived(
		data.days.length > 62 ? 14 : data.days.length > 31 ? 7 : data.days.length > 16 ? 2 : 1
	);
	const daysWithOps = $derived([...data.days].filter((d) => d.income + d.expense > 0).reverse());

	// ── по категориям ──────────────────────────────────────────────────────
	let catKind = $state<'EXPENSE' | 'INCOME'>('EXPENSE');
	const cats = $derived(catKind === 'EXPENSE' ? data.expenseCats : data.incomeCats);
	const catsTotal = $derived(cats.reduce((s, c) => s + c.total, 0));
	const columnTotals = $derived(
		data.months.map((_, i) => cats.reduce((s, c) => s + (c.values[i] ?? 0), 0))
	);
	const fixed = (v: number) =>
		v ? formatMoney(v, { code: data.currency, fixed: true, symbol: false }) : '';

	function catHref(id: string | null, month?: string) {
		const p = new URLSearchParams({ type: catKind, cat: id ?? 'none' });
		if (month) p.set('m', month);
		else if (data.from && data.to) {
			p.set('from', data.from);
			p.set('to', data.to);
		}
		return `/transactions?${p}`;
	}

	// ── по странам ─────────────────────────────────────────────────────────
	const here = (c: { country: string; currency: string }) =>
		c.country === data.country && c.currency === data.currency;
	const together = $derived.by(() => {
		if (data.countries.length < 2) return null;
		let income = 0;
		let expense = 0;
		for (const c of data.countries) {
			if (c.inCurrent.income === null || c.inCurrent.expense === null) return null;
			income += c.inCurrent.income;
			expense += c.inCurrent.expense;
		}
		return { income, expense };
	});
	const inCode = (v: number, code: string) => formatMoney(v, { code, fixed: true });
	/** «примерно в евро», «в гривнах»; незнакомая валюта — значком. */
	const IN_CURRENCY: Record<string, string> = {
		EUR: 'евро',
		UAH: 'гривнах',
		PLN: 'злотых',
		USD: 'долларах',
		GBP: 'фунтах',
		CZK: 'кронах',
		CHF: 'франках'
	};
	const inCurrency = $derived(IN_CURRENCY[data.currency] ?? currencySymbol(data.currency));

	/** Пока считается (дольше 0,2 с) — серые плашки вместо цифр. */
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

	const th =
		'pb-2 pt-2.5 pl-2 text-right text-[12px] font-normal whitespace-nowrap text-muted-foreground';
	const td = 'h-9 border-t border-border pl-2 text-right tabular-nums whitespace-nowrap';
	const legendDot = 'size-2 rounded-[2px]';
</script>

<svelte:head><title>Аналитика · FinTrack</title></svelte:head>

{#snippet bar(value: number, max: number, color: string)}
	<span
		class="w-[28%] max-w-7 rounded-t-[4px]"
		style:height="{(value / max) * 100}%"
		style:background-color={color}
	></span>
{/snippet}

<!-- период — в центре хедера; «Даты» открывают календарь, как раньше -->
<PageTitle title="Аналитика">
	{#snippet center()}
		<Segmented
			items={periods}
			value={period}
			label="Период"
			compact
			onselect={(v) => v === 'dates' && (dateOpen = true)}
		/>
	{/snippet}
</PageTitle>

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<section class="flex flex-col gap-6" aria-label="Итог за период">
		{#if loading}
			<div class="flex flex-col gap-6" aria-busy="true" aria-label="Считаем аналитику">
				<div class="{bone} h-20 w-80 max-w-full rounded-[12px]"></div>
				<div class="{bone} h-2 rounded-full"></div>
				<div class="{bone} h-64 rounded-[12px]"></div>
			</div>
		{:else if !data.hasAny}
			<StateCard
				title="Пока нечего считать"
				text="Запиши первую операцию, например в Telegram: «атб 320». Аналитика появится сразу."
			/>
		{:else if byDays && empty && !data.deposits}
			<StateCard
				title="За эти дни операций нет"
				text="Выбери другие даты. В календаре точкой отмечены дни, когда были операции."
			>
				<button type="button" class={grayButton} onclick={() => (dateOpen = true)}>
					Выбрать даты
				</button>
			</StateCard>
		{:else}
			<div class="flex flex-col gap-6">
				<div class="flex flex-col gap-1.5">
					<span class="flex items-center gap-2.5 text-[14px] text-muted-foreground">
						Сэкономлено за {forWhat}
						<span class="size-2 rounded-full bg-good" aria-hidden="true"></span>
					</span>
					<p
						class="text-[44px] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap tabular-nums sm:text-[56px]"
					>
						<span>{savedParts[0]}</span><span class="text-soft">{savedParts[1]}</span>
					</p>
					{#if savedShare !== null}
						<span class="pt-1 text-[14px] text-muted-foreground">Это {savedShare} % от доходов</span
						>
					{:else if saved < 0}
						<span class="pt-1 text-[14px] text-muted-foreground">Потрачено больше, чем пришло</span>
					{/if}
				</div>

				<div class="flex flex-col gap-3">
					{#if data.income + data.expense > 0}
						<div
							class="flex h-2 gap-1"
							role="img"
							aria-label="Из доходов {money(data.income)} потрачено {money(data.expense)}{saved > 0
								? `, сэкономлено ${money(saved)}`
								: ''}"
						>
							{#if data.expense}
								<span
									class="min-w-1.5 basis-0 rounded-full bg-chart-expense"
									style:flex-grow={data.expense}
								></span>
							{/if}
							{#if saved > 0}
								<span class="min-w-1.5 basis-0 rounded-full bg-good" style:flex-grow={saved}></span>
							{/if}
						</div>
					{/if}
					<dl class="flex flex-wrap gap-x-8 gap-y-3">
						<div class="flex flex-col gap-0.5">
							<dt class="text-[13px] text-muted-foreground">Доходы</dt>
							<dd class="text-[16px] font-semibold tracking-[-0.01em] tabular-nums">
								{money(data.income)}
							</dd>
						</div>
						<div class="flex flex-col gap-0.5">
							<dt class="flex items-center gap-2 text-[13px] text-muted-foreground">
								Расходы <span class="size-2 rounded-full bg-chart-expense" aria-hidden="true"
								></span>
							</dt>
							<dd class="text-[16px] font-semibold tracking-[-0.01em] tabular-nums">
								{money(data.expense)}
							</dd>
						</div>
					</dl>
					<div class="flex flex-col gap-1.5 text-[13px] text-muted-foreground">
						{#if byDays}
							{#if data.expense}
								<p>В среднем за день: расходы {money(data.avg.dayExpense)}</p>
							{/if}
						{:else if data.avg.months}
							<p>
								В среднем за полный месяц: доходы {money(data.avg.income)}, расходы
								{money(data.avg.expense)}
							</p>
						{:else}
							<p>Средние за месяц появятся, когда закончится первый месяц учёта.</p>
						{/if}
						{#if data.deposits}
							<p>
								Внесения <span class="tabular-nums">{money(data.deposits)}</span> сюда не входят: они
								пополнили счета, но это не доход.
							</p>
						{/if}
					</div>
				</div>
			</div>
		{/if}
	</section>

	{#if !loading && data.hasAny && !(byDays && empty && !data.deposits)}
		{#if byDays}
			<!-- Расходы по дням: серые столбики, зелёная точка — день с доходом -->
			<section class="flex flex-col gap-2" aria-label="Расходы по дням">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5 px-1">
					<h2 class="text-[15px] font-semibold">Расходы по дням</h2>
					<span class="flex items-center gap-2 text-[13px] text-muted-foreground">
						<span class="size-2 rounded-full bg-good" aria-hidden="true"></span> День с доходом
					</span>
				</div>
				<div class="flex flex-col gap-2.5 rounded-[12px] bg-block px-2.5 pt-5 pb-3 sm:px-4">
					<div class="flex gap-0.5 sm:gap-1">
						{#each data.days as d, i (d.key)}
							<a
								href="/transactions?from={d.key}&to={d.key}"
								class="group relative flex min-w-0 flex-1 flex-col items-center gap-2 rounded-[12px] pb-1 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
								aria-label="{dayTitle(d.key, year)}: доходы {money(d.income)}, расходы {money(
									d.expense
								)}"
							>
								<span class="flex h-40 w-full items-end justify-center border-b border-border">
									{#if d.expense}{@render bar(d.expense, dayMax, 'var(--chart-expense)')}{/if}
								</span>
								<span
									class="min-h-5 text-[12px] tabular-nums {d.expense
										? 'font-semibold text-foreground'
										: ''}"
								>
									{i % labelEvery === 0 || d.expense ? Number(d.key.slice(8)) : ''}
								</span>
								<span class="size-2 rounded-full {d.income ? 'bg-good' : ''}" aria-hidden="true"
								></span>
								<span
									class="pointer-events-none absolute bottom-[calc(100%-20px)] z-10 hidden flex-col gap-0.5 rounded-[8px] bg-toast px-2.5 py-1.5 text-[12px] whitespace-nowrap text-[#f5f5f7] shadow-lg group-hover:flex {i >
									data.days.length / 2
										? 'right-0'
										: 'left-0'}"
								>
									<b class="font-semibold">{dayTitle(d.key, year)}</b>
									<span>Доходы {money(d.income)}</span>
									<span>Расходы {money(d.expense)}</span>
								</span>
							</a>
						{/each}
					</div>
					<p class="text-center text-[13px] text-muted-foreground">
						Дни без столбика прошли без расходов
					</p>
				</div>

				{#if daysWithOps.length}
					<table class="w-full overflow-hidden rounded-[12px] bg-block text-[14px]">
						<thead>
							<tr>
								<th class="{th} pl-3.5 text-left!">День</th>
								<th class={th}>Доходы</th>
								<th class="{th} pr-3.5">Расходы</th>
							</tr>
						</thead>
						<tbody>
							{#each daysWithOps as d (d.key)}
								<tr>
									<th class="{td} pl-3.5 text-left! font-normal">
										<a href="/transactions?from={d.key}&to={d.key}" class="hover:text-link">
											{dayTitle(d.key, year)}
										</a>
									</th>
									<td class="{td} text-income"
										>{d.income ? `+${money(d.income, { fixed: true })}` : ''}</td
									>
									<td class="{td} pr-3.5">{d.expense ? money(d.expense, { fixed: true }) : ''}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>
		{:else}
			<!-- По месяцам: зелёные доходы и серые расходы рядом -->
			<section class="flex flex-col gap-2" aria-label="По месяцам">
				<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5 px-1">
					<h2 class="text-[15px] font-semibold">По месяцам</h2>
					<div class="flex gap-5 text-[13px] text-muted-foreground">
						<span class="flex items-center gap-2"
							><i class="{legendDot} bg-chart-income"></i>Доходы</span
						>
						<span class="flex items-center gap-2"
							><i class="{legendDot} bg-chart-expense"></i>Расходы</span
						>
					</div>
				</div>
				<div class="flex flex-col gap-2.5 rounded-[12px] bg-block px-2.5 pt-5 pb-3 sm:px-4">
					<div class="flex gap-1">
						{#each data.series as s, i (s.month)}
							{@const current = s.month === thisMonth}
							<a
								href="/?m={s.month}"
								class="group relative flex min-w-0 flex-1 flex-col gap-2 rounded-[12px] pb-2 text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
								aria-label="{monthTitle(s.month)}: доходы {money(s.income)}, расходы {money(
									s.expense
								)}"
							>
								<span
									class="flex w-full items-end justify-center gap-0.5 border-b border-border {history
										? 'h-40'
										: 'h-30'}"
								>
									{#if s.income}{@render bar(s.income, monthMax, 'var(--chart-income)')}{/if}
									{#if s.expense}{@render bar(s.expense, monthMax, 'var(--chart-expense)')}{/if}
								</span>
								<span
									class="min-h-5 truncate text-center text-[12px] {current
										? 'font-semibold text-foreground'
										: ''}"
								>
									{monthShort(s.month, year)}
								</span>
								<span
									class="pointer-events-none absolute bottom-[calc(100%-20px)] z-10 hidden flex-col gap-0.5 rounded-[8px] bg-toast px-2.5 py-1.5 text-[12px] whitespace-nowrap text-[#f5f5f7] shadow-lg group-hover:flex {i >=
									data.series.length / 2
										? 'right-0'
										: 'left-0'}"
								>
									<b class="font-semibold">{monthTitle(s.month)}</b>
									<span>Доходы {money(s.income)}</span>
									<span>Расходы {money(s.expense)}</span>
								</span>
							</a>
						{/each}
					</div>
					{#if firstWithData > 0}
						<p class="text-center text-[13px] text-muted-foreground">
							До {monthGen(data.series[firstWithData].month)} операций не было
						</p>
					{/if}
				</div>

				{#if history}
					<table class="w-full overflow-hidden rounded-[12px] bg-block text-[14px]">
						<thead>
							<tr>
								<th class="{th} w-[34%] pl-3.5 text-left!">Месяц</th>
								<th class="{th} max-sm:hidden">Доходы</th>
								<th class="{th} max-sm:hidden">Расходы</th>
								<th class="{th} w-[22%] pr-3.5">Сэкономлено</th>
							</tr>
						</thead>
						<tbody>
							{#each [...withData].reverse() as s (s.month)}
								<tr>
									<th class="{td} py-1.5 pl-3.5 text-left! font-normal">
										<a href="/?m={s.month}" class="flex flex-col hover:text-link">
											<span class="font-medium">{monthTitle(s.month)}</span>
											<span class="text-[12px] text-muted-foreground sm:hidden">
												{money(s.income)} − {money(s.expense)}
											</span>
										</a>
									</th>
									<td class="{td} max-sm:hidden">{money(s.income, { fixed: true })}</td>
									<td class="{td} max-sm:hidden">{money(s.expense, { fixed: true })}</td>
									<td class="{td} pr-3.5 font-semibold">
										{money(s.income - s.expense, { sign: true, fixed: true })}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>
		{/if}

		<!-- По категориям: таблица по месяцам; за свои даты и на телефоне — список с полосами -->
		<section class="flex flex-col gap-2" aria-label="По категориям">
			<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
				<h2 class="px-1 text-[15px] font-semibold">По категориям</h2>
				<Segmented
					items={[
						{ value: 'EXPENSE', label: 'Расходы' },
						{ value: 'INCOME', label: 'Доходы' }
					]}
					value={catKind}
					label="Что показать"
					onselect={(v) => (catKind = v as 'EXPENSE' | 'INCOME')}
				/>
			</div>

			{#if cats.length === 0}
				<p class="rounded-[12px] bg-block px-4 py-7 text-center text-[14px] text-muted-foreground">
					{catKind === 'EXPENSE' ? 'Расходов за этот период нет' : 'Доходов за этот период нет'}
				</p>
			{:else}
				{#if !byDays}
					<div class="overflow-x-auto rounded-[12px] max-sm:hidden">
						<table class="w-full bg-block text-[14px]">
							<thead>
								<tr>
									<th class="{th} w-[26%] pl-3.5 text-left!">Категория</th>
									{#each data.months as m (m)}
										<th class={th}>{monthShort(m, year)}</th>
									{/each}
									<th class="{th} w-[15%] pr-3.5">Всего, {currencySymbol(data.currency)}</th>
								</tr>
							</thead>
							<tbody>
								{#each cats as c (c.id ?? 'none')}
									<tr>
										<th class="{td} py-1.5 pl-3.5 text-left! font-medium">
											<span class="flex items-center gap-2.5">
												{#if c.icon}<LineIcon icon={c.icon} size={18} />{/if}
												<span class="truncate">{c.name}</span>
											</span>
										</th>
										{#each c.values as v, i (data.months[i])}
											<td class="{td} text-[13px]">
												{#if v}
													<a
														href={catHref(c.id, data.months[i])}
														class="-ml-1 block rounded-[8px] px-2 py-2 hover:bg-fill"
														aria-label="{c.name}, {monthTitle(data.months[i])}: {money(
															v
														)}. Открыть операции"
													>
														{fixed(v)}
													</a>
												{/if}
											</td>
										{/each}
										<td class="{td} pr-3.5 font-semibold">{fixed(c.total)}</td>
									</tr>
								{/each}
							</tbody>
							<tfoot>
								<tr>
									<th class="{td} pl-3.5 text-left! font-semibold">Всего</th>
									{#each columnTotals as v, i (data.months[i])}
										<td class="{td} pr-2 text-[13px] font-semibold">{fixed(v)}</td>
									{/each}
									<td class="{td} pr-3.5 font-semibold">{fixed(catsTotal)}</td>
								</tr>
							</tfoot>
						</table>
					</div>
				{/if}
				<ul
					class="divide-y divide-border overflow-hidden rounded-[12px] bg-block {byDays
						? ''
						: 'sm:hidden'}"
				>
					{#each cats as c (c.id ?? 'none')}
						<li>
							<a href={catHref(c.id)} class="flex items-center gap-2.5 px-3.5 py-2 hover:bg-fill">
								<span class="grid w-5 shrink-0 place-items-center">
									{#if c.icon}<LineIcon icon={c.icon} size={18} />{/if}
								</span>
								<span class="flex min-w-0 flex-1 flex-col gap-1">
									<span class="flex justify-between gap-3 font-medium">
										<span class="truncate">{c.name}</span>
										<span class="tabular-nums">{money(c.total, { fixed: true })}</span>
									</span>
									<span class="block h-1.5 rounded-full bg-fill">
										<span
											class="block h-1.5 rounded-full {catKind === 'EXPENSE'
												? 'bg-chart-expense'
												: 'bg-chart-income'}"
											style:width="{(c.total / catsTotal) * 100}%"
										></span>
									</span>
									<span class="text-[12px] text-muted-foreground">
										{percentOf(c.total, catsTotal)} % {catKind === 'EXPENSE'
											? 'расходов'
											: 'доходов'}
									</span>
								</span>
							</a>
						</li>
					{/each}
				</ul>
				{#if !byDays}
					<p class="px-1 text-[12px] text-muted-foreground max-sm:hidden">
						Нажми на сумму, чтобы увидеть операции за месяц.
					</p>
				{/if}
			{/if}
		</section>

		<!-- По странам: каждая в своей валюте и, для сравнения, в валюте текущей -->
		<section id="countries" class="flex scroll-mt-6 flex-col gap-2" aria-label="По странам">
			<div class="px-1">
				<h2 class="text-[15px] font-semibold">По странам</h2>
				<p class="mt-0.5 text-[13px] text-muted-foreground">
					{#if data.countries.length > 1}
						Каждая страна в своей валюте, ниже примерно в {inCurrency} по сегодняшнему курсу.
					{:else}
						Пока все записи в одной стране. Запишешь траты в другой, и здесь появится сравнение.
					{/if}
				</p>
			</div>
			{#if data.countries.length}
				<table class="w-full overflow-hidden rounded-[12px] bg-block text-[14px]">
					<thead>
						<tr>
							<th class="{th} w-[31%] pl-3.5 text-left!">Страна</th>
							<th class="{th} max-sm:hidden">Доходы</th>
							<th class="{th} max-sm:hidden">Расходы</th>
							<th class="{th} w-[23%] pr-3.5">Сэкономлено</th>
						</tr>
					</thead>
					<tbody>
						{#each data.countries as c (c.country + c.currency)}
							{@const now = here(c)}
							{@const net = c.income - c.expense}
							{@const netCurrent =
								c.inCurrent.income !== null && c.inCurrent.expense !== null
									? c.inCurrent.income - c.inCurrent.expense
									: null}
							<tr>
								<th class="{td} py-1.5 pl-3.5 text-left! font-normal">
									<span class="flex flex-col">
										<span class="font-semibold">{countryName(c.country)}</span>
										{#if now}<span class="text-[12px] text-muted-foreground">сейчас здесь</span
											>{/if}
										<span class="text-[12px] text-muted-foreground sm:hidden">
											{formatMoney(c.income, { code: c.currency })} − {formatMoney(c.expense, {
												code: c.currency
											})}
										</span>
									</span>
								</th>
								<td class="{td} max-sm:hidden">
									<span class="flex flex-col py-1.5">
										{inCode(c.income, c.currency)}
										{#if !now && c.inCurrent.income !== null && c.income}
											<span class="text-[12px] text-muted-foreground"
												>≈ {money(c.inCurrent.income, { fixed: true })}</span
											>
										{/if}
									</span>
								</td>
								<td class="{td} max-sm:hidden">
									<span class="flex flex-col py-1.5">
										{inCode(c.expense, c.currency)}
										{#if !now && c.inCurrent.expense !== null && c.expense}
											<span class="text-[12px] text-muted-foreground"
												>≈ {money(c.inCurrent.expense, { fixed: true })}</span
											>
										{/if}
									</span>
								</td>
								<td class="{td} pr-3.5">
									<span class="flex flex-col py-1.5">
										<span class="font-semibold"
											>{formatMoney(net, { code: c.currency, sign: true, fixed: true })}</span
										>
										{#if !now && netCurrent !== null}
											<span class="text-[12px] text-muted-foreground">
												≈ {money(netCurrent, { sign: true, fixed: true })}
											</span>
										{/if}
									</span>
								</td>
							</tr>
						{/each}
					</tbody>
					{#if together}
						<tfoot>
							<tr>
								<th class="{td} pl-3.5 text-left! font-semibold">Вместе</th>
								<td class="{td} font-semibold max-sm:hidden"
									>≈ {money(together.income, { fixed: true })}</td
								>
								<td class="{td} font-semibold max-sm:hidden"
									>≈ {money(together.expense, { fixed: true })}</td
								>
								<td class="{td} pr-3.5 font-semibold">
									≈ {money(together.income - together.expense, { sign: true, fixed: true })}
								</td>
							</tr>
						</tfoot>
					{/if}
				</table>
			{/if}
		</section>
	{/if}
</div>

<DateDialog
	bind:open={dateOpen}
	today={data.today}
	activeDays={data.activeDays}
	from={data.from}
	to={data.to}
/>
