<script lang="ts">
	/**
	 * Главная по макету. Сверху — сколько можно тратить в
	 * день, полоса Наставника, итоги месяца; ниже последние операции, счета и
	 * куда уходят деньги. Когда в прошлом месяце были траты — ещё темп.
	 */
	import { navigating } from '$app/state';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import MonthNav from '$lib/components/ds/month-nav.svelte';
	import StateCard from '$lib/components/ds/state-card.svelte';
	import PaceLine from '$lib/components/ds/pace-line.svelte';
	import TxGlyph from '$lib/components/ds/tx-glyph.svelte';
	import SourceIcon from '$lib/components/ds/source-icon.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { useTxDialog, signOf } from '$lib/tx-dialog.svelte';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { currencySymbol } from '$lib/countries';
	import { daysInMonth, monthGen, monthName, monthPrep, monthTitle } from '$lib/date';
	import { compareBasis, paceKind, sameAmount, spendPerDay, whenLabel } from '$lib/home';
	import { SOURCE_LABEL } from '$lib/tx-list';
	import { block, bone, grayButton, h2, linkButton, primaryButton } from '$lib/ui';
	import Sprout from '@lucide/svelte/icons/sprout';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';

	let { data } = $props();
	const money = useMoney();
	const currency = useCurrency();
	const dialog = useTxDialog();

	const saved = $derived(data.totals.income - data.totals.expense);

	/** В месяце ни одной записи. */
	const emptyMonth = $derived(
		data.totals.income === 0 && data.totals.expense === 0 && data.recent.length === 0
	);

	// ── Можно тратить в день ─────────────────────────────────────────────
	const spend = $derived(
		spendPerDay({
			income: data.totals.income,
			expense: data.totals.expense,
			saved: data.coach?.saved ?? 0,
			goal: data.coach?.goal ?? 0,
			day: data.dayOfMonth,
			days: daysInMonth(data.month)
		})
	);
	const perDayText = $derived(money(spend.perDay, { symbol: false }));

	const todayNote = $derived.by(() => {
		if (data.totals.income === 0) return 'Доходов в этом месяце пока нет. Запиши их, и посчитаю';
		if (spend.left <= 0 && data.coach) return 'Траты и цель уже больше доходов месяца';
		return data.todayExpense
			? `Сегодня потрачено ${money(data.todayExpense)}, это уже учтено`
			: 'Сегодня трат пока нет';
	});

	const progress = $derived(
		data.coach && data.coach.goal > 0
			? Math.max(0, Math.min(1, data.coach.saved / data.coach.goal))
			: 0
	);

	// ── Сравнение с прошлым месяцем ──────────────────────────────────────
	const basis = $derived(
		compareBasis({
			isCurrent: data.isCurrent,
			day: data.dayOfMonth,
			prevDays: daysInMonth(data.prevMonth),
			prevMonthIndex: Number(data.prevMonth.slice(5)) - 1,
			prevMonthPrep: monthPrep(data.prevMonth)
		})
	);

	const pace = $derived.by(() => {
		const cur = data.chart.current.at(-1)?.total ?? 0;
		const upTo = data.isCurrent
			? Math.min(data.dayOfMonth, data.chart.previous.length)
			: data.chart.previous.length;
		const prev = data.chart.previous[upTo - 1]?.total ?? 0;
		const kind = paceKind(cur, prev);
		const diff = money(Math.abs(cur - prev));
		return {
			title:
				kind === 'calm'
					? 'Темп спокойный'
					: kind === 'fast'
						? `Тратишь быстрее, чем в ${monthPrep(data.prevMonth)}`
						: `Темп как в ${monthPrep(data.prevMonth)}`,
			text:
				kind === 'same'
					? `Потрачено столько же, сколько ${basis.same}`
					: `Потрачено на ${diff} ${kind === 'calm' ? 'меньше' : 'больше'}, чем ${basis.phrase}`
		};
	});

	/** «131,48 € меньше, чем к 18 ноября» под категорией. */
	function catCompare(amount: number, prevAmount: number): string {
		if (sameAmount(amount, prevAmount)) return `столько же, сколько ${basis.same}`;
		return `${money(Math.abs(amount - prevAmount))} ${amount < prevAmount ? 'меньше' : 'больше'}, чем ${basis.phrase}`;
	}

	const spentCats = $derived(data.expenses.filter((c) => c.amount > 0));
	const maxCat = $derived(Math.max(1, ...spentCats.map((c) => c.amount)));

	// ── Строки операций ──────────────────────────────────────────────────
	type Recent = (typeof data.recent)[number];
	const title = (r: Recent) =>
		r.type === 'TRANSFER'
			? 'Перевод'
			: r.type === 'DEPOSIT'
				? 'Внесение'
				: (r.category?.name ?? 'Без категории');
	const under = (r: Recent) =>
		[
			r.note,
			r.type === 'TRANSFER' ? `${r.account.name} → ${r.toAccount?.name ?? '?'}` : r.account.name
		]
			.filter(Boolean)
			.join(' · ');

	function edit(r: Recent) {
		dialog.show({
			id: r.id,
			type: r.type,
			amount: r.amount,
			categoryId: r.category?.id,
			accountId: r.account.id,
			toAccountId: r.toAccount?.id,
			occurredAt: r.occurredAt,
			note: r.note,
			source: r.source
		});
	}

	const txHref = (params: Record<string, string>) =>
		`/transactions?${new URLSearchParams({ m: data.month, ...params })}`;

	// Пока грузится другой месяц дольше 0,2 с — серые плашки вместо цифр.
	let loading = $state(false);
	$effect(() => {
		const to = navigating.to;
		if (!to || to.url.pathname !== '/') {
			loading = false;
			return;
		}
		const timer = setTimeout(() => (loading = true), 200);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head><title>Обзор · FinTrack</title></svelte:head>

<PageTitle title="Обзор">
	{#snippet center()}
		<MonthNav month={data.month} current={data.thisMonth} href={(m) => `/?m=${m}`} />
	{/snippet}
</PageTitle>

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	{#if loading}
		<div class="flex flex-col gap-6" aria-busy="true" aria-label="Загружаем главную">
			<div class="{bone} h-24 w-72 max-w-full rounded-[12px]"></div>
			<div class="{bone} h-12 rounded-[12px]"></div>
			<div class="grid gap-6 @min-[720px]/page:grid-cols-[1.35fr_1fr]">
				<div class="{bone} h-60 rounded-[12px]"></div>
				<div class="{bone} h-40 rounded-[12px]"></div>
			</div>
		</div>
	{:else if emptyMonth && data.firstVisit}
		<!-- самый первый вход -->
		<StateCard
			large
			title="Запиши первую операцию"
			text="Напиши боту в Telegram «атб 320» или добавь её здесь. После этого появится, сколько можно тратить в день."
		>
			<button type="button" class={grayButton} onclick={() => dialog.show({ type: 'INCOME' })}>
				Добавить доход
			</button>
			<button type="button" class={primaryButton} onclick={() => dialog.show({ type: 'EXPENSE' })}>
				Добавить расход
			</button>
		</StateCard>
	{:else if emptyMonth && !data.isCurrent}
		<StateCard text="В {monthPrep(data.month)} операций не было">
			<a href="/" class={grayButton}>Вернуться к текущему месяцу</a>
		</StateCard>
	{:else if emptyMonth}
		<StateCard
			title="В {monthPrep(data.month)} операций пока нет"
			text="Запиши доход или трату — и появится, сколько можно тратить в день."
		>
			<button type="button" class={grayButton} onclick={() => dialog.show({ type: 'INCOME' })}>
				Добавить доход
			</button>
			<button type="button" class={primaryButton} onclick={() => dialog.show({ type: 'EXPENSE' })}>
				Добавить расход
			</button>
		</StateCard>
	{:else}
		{#if data.isCurrent}
			<!-- Можно тратить в день -->
			<section class="flex flex-col gap-5" aria-label="Можно тратить в день">
				<div class="flex flex-wrap items-end justify-between gap-6">
					<!-- «Добавить доход / расход» — в меню слева («Новая операция») -->
					<div class="flex min-w-0 flex-col gap-1.5">
						<span class="text-[14px] text-muted-foreground">Можно тратить в день</span>
						<p
							class="text-[44px] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap tabular-nums sm:text-[56px]"
						>
							<span class="text-soft">≈</span>
							{perDayText}
							<span class="text-soft">{currencySymbol(currency())}</span>
						</p>
						<span class="pt-1 text-[14px] text-muted-foreground">{todayNote}</span>
					</div>
				</div>

				{#if data.coach}
					{@const c = data.coach}
					<a
						href="/advisor"
						class="flex min-h-12 items-center gap-3 rounded-[12px] bg-block py-1.5 pr-3 pl-3.5 transition-colors outline-none hover:bg-fill/60 focus-visible:ring-2 focus-visible:ring-ring/50"
					>
						<Sprout size={18} strokeWidth={1.7} class="shrink-0" aria-hidden="true" />
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="text-[14px] font-semibold">Наставник</span>
							<span class="text-[12px] text-muted-foreground">
								{#if c.status === 'done'}
									Цель на {monthName(data.month).toLowerCase()} выполнена: отложено {money(c.saved)}
								{:else}
									Отложено {money(Math.max(0, c.saved))} из {money(c.goal)}
								{/if}
							</span>
						</span>
						<span
							class="h-1.5 shrink-0 basis-15 overflow-hidden rounded-full bg-fill sm:basis-48"
							role="progressbar"
							aria-label="Отложено из цели"
							aria-valuenow={Math.round(progress * 100)}
							aria-valuemin={0}
							aria-valuemax={100}
						>
							<span class="block h-full rounded-full bg-good" style:width="{progress * 100}%"
							></span>
						</span>
						<ChevronRight
							size={16}
							strokeWidth={2}
							class="shrink-0 text-muted-foreground"
							aria-hidden="true"
						/>
					</a>
				{/if}
			</section>
		{/if}

		<!-- Итоги месяца -->
		<section class="flex flex-col gap-2.5" aria-label={monthName(data.month)}>
			<div class="flex items-center justify-between gap-4 px-1">
				<h2 class={h2}>{data.isCurrent ? monthName(data.month) : monthTitle(data.month)}</h2>
				<a href="/reports" class={linkButton}>Аналитика</a>
			</div>
			<div class="flex flex-col gap-3.5 px-1">
				{#if data.totals.income || data.totals.expense}
					<div
						class="flex h-2 gap-1"
						role="img"
						aria-label="Расходы {money(data.totals.expense)}, сэкономлено {money(
							Math.max(0, saved)
						)}"
					>
						{#if data.totals.expense}
							<span
								class="min-w-2 basis-0 rounded-full bg-chart-expense"
								style:flex-grow={data.totals.expense}
							></span>
						{/if}
						{#if saved > 0}
							<span class="min-w-2 basis-0 rounded-full bg-good" style:flex-grow={saved}></span>
						{/if}
					</div>
				{/if}
				<dl class="flex flex-wrap gap-x-8 gap-y-3">
					<div class="flex flex-col gap-0.5">
						<dt class="text-[13px] text-muted-foreground">Доходы</dt>
						<dd class="text-[16px] font-semibold tracking-[-0.01em] tabular-nums">
							{money(data.totals.income)}
						</dd>
					</div>
					<div class="flex flex-col gap-0.5">
						<dt class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
							Расходы <span class="size-2 rounded-full bg-chart-expense"></span>
						</dt>
						<dd class="text-[16px] font-semibold tracking-[-0.01em] tabular-nums">
							{money(data.totals.expense)}
						</dd>
					</div>
					<div class="flex flex-col gap-0.5">
						<dt class="flex items-center gap-1.5 text-[13px] text-muted-foreground">
							Сэкономлено <span class="size-2 rounded-full bg-good"></span>
						</dt>
						<dd class="text-[16px] font-semibold tracking-[-0.01em] tabular-nums">
							{money(saved)}
						</dd>
					</div>
				</dl>
			</div>
		</section>

		{#if data.hasPrevious && data.chart.current.length}
			<!-- Темп трат -->
			<section class="flex flex-col gap-2.5" aria-label="Темп трат">
				<div class="flex flex-col gap-0.5 px-1">
					<h2 class={h2}>{pace.title}</h2>
					<p class="text-[13px] text-muted-foreground">{pace.text}</p>
				</div>
				<PaceLine
					current={data.chart.current}
					previous={data.chart.previous}
					days={daysInMonth(data.month)}
					currentLabel={monthName(data.month)}
					previousLabel={monthName(data.prevMonth)}
					label={pace.text}
					dayTitle={(d) => `${d} ${monthGen(data.month)}`}
				/>
			</section>
		{/if}
	{/if}

	{#if !loading}
		<div
			class="grid items-start gap-x-6 gap-y-8 {emptyMonth
				? ''
				: '@min-[720px]/page:grid-cols-[1.35fr_1fr]'}"
		>
			{#if !emptyMonth}
				<!-- Последние операции -->
				<section class="flex min-w-0 flex-col gap-1.5" aria-label="Последние операции">
					<div class="flex items-center justify-between gap-4 px-1">
						<h2 class={h2}>Последние операции</h2>
						<a href={txHref({})} class={linkButton}>Все операции</a>
					</div>
					<ul class="{block} divide-y divide-border overflow-clip">
						{#each data.recent as r (r.id)}
							<li>
								<button
									type="button"
									class="flex min-h-12 w-full items-center gap-2.5 px-3.5 py-1.5 text-left leading-5 transition-colors outline-none hover:bg-fill focus-visible:bg-fill/60"
									onclick={() => edit(r)}
								>
									<TxGlyph type={r.type} icon={r.category?.icon} size={18} />
									<span class="flex min-w-0 flex-1 flex-col">
										<span
											class="truncate text-[14px] font-medium {r.category ||
											r.type === 'TRANSFER' ||
											r.type === 'DEPOSIT'
												? ''
												: 'text-muted-foreground'}"
										>
											{title(r)}
										</span>
										<span class="flex items-center gap-1.5 text-[12px] text-muted-foreground">
											<span class="min-w-0 truncate">{under(r)}</span>
											<span class="flex shrink-0" title="через {SOURCE_LABEL[r.source]}">
												<SourceIcon source={r.source} />
											</span>
										</span>
									</span>
									<span class="flex shrink-0 flex-col items-end tabular-nums">
										<span
											class="text-[14px] font-medium whitespace-nowrap {r.type === 'INCOME'
												? 'text-income'
												: r.type === 'TRANSFER'
													? 'text-muted-foreground'
													: ''}"
										>
											{signOf(r.type)}{money(r.amount, { fixed: true })}
										</span>
										<span class="text-[12px] whitespace-nowrap text-muted-foreground">
											{whenLabel(new Date(r.occurredAt), data.tz)}
										</span>
									</span>
								</button>
							</li>
						{/each}
					</ul>
				</section>
			{/if}

			<div class="flex min-w-0 flex-col gap-6">
				<!-- Счета -->
				<section class="flex flex-col gap-1.5" aria-label="Счета">
					<div class="flex items-center justify-between gap-4 px-1">
						<h2 class={h2}>Счета</h2>
						<a href="/accounts" class={linkButton}>Все счета</a>
					</div>
					<ul class="{block} divide-y divide-border">
						{#each data.accounts as a (a.id)}
							<li class="flex min-h-9 items-center gap-2.5 px-3.5 text-[14px]">
								<LineIcon icon={a.icon} size={18} />
								<span class="min-w-0 flex-1 truncate font-medium">{a.name}</span>
								<span
									class="font-medium whitespace-nowrap tabular-nums {a.balance === 0
										? 'text-muted-foreground'
										: ''}"
								>
									{money(a.balance)}
								</span>
							</li>
						{/each}
						<li
							class="flex min-h-9 items-center justify-between gap-4 px-3.5 text-[14px] font-semibold"
						>
							Всего
							<span class="whitespace-nowrap tabular-nums">{money(data.totalBalance)}</span>
						</li>
					</ul>
				</section>

				{#if spentCats.length}
					<!-- Куда уходят деньги -->
					<section class="flex flex-col gap-1.5" aria-label="Куда уходят деньги">
						<h2 class="{h2} px-1">Куда уходят деньги</h2>
						<ul class="{block} py-1">
							{#each spentCats as c (c.id ?? 'none')}
								<li>
									<a
										href={txHref({ type: 'EXPENSE', cat: c.id ?? 'none' })}
										class="flex items-center gap-2.5 px-3.5 py-2 transition-colors outline-none hover:bg-fill focus-visible:bg-fill/60"
									>
										<TxGlyph type="EXPENSE" icon={c.icon} size={18} />
										<span class="flex min-w-0 flex-1 flex-col gap-1">
											<span class="flex justify-between gap-3 text-[14px] font-medium">
												<span class="truncate">{c.name}</span>
												<span class="whitespace-nowrap tabular-nums">{money(c.amount)}</span>
											</span>
											<span class="h-1 overflow-hidden rounded-full bg-fill">
												<span
													class="block h-full rounded-full bg-chart-expense"
													style:width="{(c.amount / maxCat) * 100}%"
												></span>
											</span>
											{#if data.hasPrevious}
												<span class="text-[12px] text-muted-foreground">
													{catCompare(c.amount, c.prevAmount)}
												</span>
											{/if}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
			</div>
		</div>
	{/if}
</div>
