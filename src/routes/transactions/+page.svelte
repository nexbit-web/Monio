<script lang="ts">
	/**
	 * Операции по макету «Таблица операций»: месяц — в хедере белой
	 * капсулой; ниже вкладки и в том же ряду «Фильтр» и «···»; таблица по
	 * дням; под ней — «9 операций» или «Найдено 5».
	 *
	 * Загрузка — серые заглушки на местах дней и строк, вкладки и фильтр на
	 * месте. Пусто по фильтру, на вкладке и в месяце — своя надпись.
	 * Окно операции — общее (tx-dialog): удаление с «Отменить» — там.
	 */
	import { navigating, page } from '$app/state';
	import OpsTable, { type Row } from './ops-table.svelte';
	import OpsTools from './ops-tools.svelte';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import MonthNav from '$lib/components/ds/month-nav.svelte';
	import Segmented from '$lib/components/ds/segmented.svelte';
	import { useTxDialog } from '$lib/tx-dialog.svelte';
	import { currentMonthKey } from '$lib/date';
	import { plural } from '$lib/accounts-view';
	import { activeFilterCount, emptyListText, nextSort } from '$lib/tx-list';

	let { data } = $props();
	const dialog = useTxDialog();

	const nowMonth = $derived(currentMonthKey(data.tz));
	const f = $derived(data.filters);
	/** Какой месяц показывает листалка: при «Весь период» — текущий. */
	const shownMonth = $derived(f.month && f.month !== 'all' ? f.month : nowMonth);
	const allTime = $derived(f.month === 'all');
	const filterCount = $derived(activeFilterCount(f));

	/** Эта же страница с изменёнными параметрами; порция — снова первая. */
	function withParams(patch: Record<string, string | null>) {
		const p = new URLSearchParams(page.url.searchParams);
		p.delete('page');
		for (const [k, v] of Object.entries(patch)) {
			if (v === null || v === '') p.delete(k);
			else p.set(k, v);
		}
		const qs = p.toString();
		return qs ? `/transactions?${qs}` : '/transactions';
	}

	/** «Сначала новые» — как без параметра. */
	const sortHref = (column: 'time' | 'sum') => {
		const next = nextSort(data.sort, column);
		return withParams({ sort: next === 'new' ? null : next });
	};

	const TABS = [
		{ type: '', label: 'Все' },
		{ type: 'EXPENSE', label: 'Расходы' },
		{ type: 'INCOME', label: 'Доходы' },
		{ type: 'DEPOSIT', label: 'Внесения' },
		{ type: 'TRANSFER', label: 'Переводы' }
	] as const;

	const tabs = $derived(
		TABS.map((t) => ({ value: t.type, label: t.label, href: withParams({ type: t.type || null }) }))
	);

	/**
	 * Активная вкладка. Пока грузится следующая — уже она: плашка едет сразу
	 * по нажатию, а не после ответа сервера.
	 */
	const tab = $derived.by(() => {
		const to = navigating.to?.url;
		return (to?.pathname === '/transactions' ? to.searchParams.get('type') : f.type) ?? '';
	});

	/** Список грузится дольше 0,2 с — вместо старых строк спокойные заглушки. */
	let loading = $state(false);
	$effect(() => {
		const to = navigating.to?.url.pathname;
		const from = navigating.from?.url.pathname;
		if (to !== '/transactions' || from !== '/transactions') return;
		const timer = setTimeout(() => (loading = true), 200);
		return () => {
			clearTimeout(timer);
			loading = false;
		};
	});

	function edit(r: Row) {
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

	const countText = $derived(
		filterCount ? `Найдено ${data.count}` : plural(data.count, ['операция', 'операции', 'операций'])
	);

	/** Заглушки: ширина названия дня и строк — как у настоящих, чтобы не прыгало. */
	const BONES = [
		{ day: 72, rows: [118] },
		{ day: 56, rows: [92, 130] },
		{ day: 150, rows: [104, 88, 120] }
	];
</script>

<svelte:head><title>Операции · FinTrack</title></svelte:head>

<!-- месяц — в хедере; «Добавить» — в меню слева («Новая операция») -->
<PageTitle title="Операции">
	{#snippet center()}
		<MonthNav
			raised
			month={shownMonth}
			current={nowMonth}
			muted={allTime}
			href={(m) => withParams({ m, from: null, to: null })}
		/>
	{/snippet}
</PageTitle>

<div class="ops">
	<div class="bar">
		<Segmented raised items={tabs} value={tab} label="Вид операций" />
		<OpsTools
			filters={f}
			accounts={data.allAccounts}
			categories={data.allCategories}
			{allTime}
			href={withParams}
			csvHref="/transactions/export?{data.query}"
		/>
	</div>

	{#if loading}
		<div class="wait" role="status" aria-label="Загружаем операции">
			{#each BONES as b, i (i)}
				<div class="wait-day">
					<span class="bone" style:width="{b.day}px"></span>
					<span class="bone" style:width="96px"></span>
				</div>
				{#each b.rows as w, j (j)}
					<div class="wait-row">
						<span class="bone"></span>
						<span class="bone" style:width="{w}px"></span>
						<span class="bone"></span>
					</div>
				{/each}
			{/each}
		</div>
	{:else if data.rows.length === 0}
		<div class="none" role="status">
			{#if filterCount}
				<strong>По этому фильтру ничего нет</strong>
				<a
					href={withParams({ acc: null, cat: null, src: null, q: null, from: null, to: null })}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
				>
					Сбросить фильтр
				</a>
			{:else}
				<strong>{emptyListText(f.type, f.month, Number(nowMonth.slice(0, 4)))}</strong>
			{/if}
		</div>
	{:else}
		<OpsTable
			rows={data.rows}
			days={data.days}
			tz={data.tz}
			sort={data.sort}
			withYear={allTime}
			onlyTransfers={f.type === 'TRANSFER'}
			{sortHref}
			onedit={edit}
		/>

		<p class="status" role="status">{countText}</p>

		{#if data.pages > 1}
			<nav class="pages" aria-label="Порции списка">
				{#if data.page > 1}
					<a href="/transactions?{data.query}&sort={data.sort}&page={data.page - 1}">Назад</a>
				{/if}
				<span>{data.page} из {data.pages}</span>
				{#if data.page < data.pages}
					<a href="/transactions?{data.query}&sort={data.sort}&page={data.page + 1}">Дальше</a>
				{/if}
			</nav>
		{/if}
	{/if}
</div>

<style>
	/* Размеры — из operations.css дизайнера. */
	.ops {
		padding-top: 20px;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		margin-bottom: 16px;
	}

	.status {
		margin: 0;
		padding-top: 16px;
		font-size: 12px;
		line-height: 16px;
		text-align: center;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.pages {
		display: flex;
		justify-content: center;
		align-items: center;
		gap: 16px;
		padding-top: 12px;
		font-size: 13px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.pages a {
		color: var(--link);
		font-weight: 500;
	}

	/* ---------- пусто ---------- */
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
	.none a {
		margin-top: 12px;
		height: 32px;
		padding: 0 14px;
		border-radius: 16px;
		display: inline-flex;
		align-items: center;
		background: var(--pill);
		box-shadow: var(--pill-ring);
		color: var(--foreground);
		font-size: 13px;
		font-weight: 500;
		text-decoration: none;
	}
	.none a:focus-visible,
	.pages a:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}

	/* ---------- загрузка ---------- */
	.wait {
		padding-top: 29px;
	}
	.bone {
		display: block;
		height: 12px;
		border-radius: 6px;
		background: var(--skeleton);
		animation: bone 1.4s ease-in-out infinite alternate;
	}
	@keyframes bone {
		to {
			opacity: 0.55;
		}
	}
	.wait-day {
		display: flex;
		justify-content: space-between;
		align-items: center;
		height: 20px;
		padding: 16px 0 8px;
	}
	.wait-row + .wait-day {
		padding-top: 32px;
	}
	.wait-day .bone:first-child {
		height: 14px;
	}
	.wait-row {
		height: 36px;
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.wait-row .bone:first-child {
		width: 20px;
		height: 20px;
	}
	.wait-row .bone:last-child {
		margin-left: auto;
		width: 64px;
	}

	@media (hover: hover) {
		.none a:hover {
			background: var(--pill-on);
		}
	}

	/* ---------- телефон ---------- */
	@container page (max-width: 640px) {
		.ops {
			padding-top: 16px;
		}
		.none a {
			height: 44px;
			border-radius: 22px;
			padding: 0 18px;
		}
		.wait {
			padding-top: 0;
		}
		.wait-day:first-child {
			padding-top: 0;
		}
		.wait-row {
			height: 52px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bone {
			animation: none;
		}
	}
</style>
