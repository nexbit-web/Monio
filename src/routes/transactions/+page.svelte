<script lang="ts">
	/**
	 * Операции по макету: месяц — в хедере;
	 * серые вкладки, в том же ряду «Фильтр» и меню «⋯» (весь период, CSV),
	 * под ними — сколько операций; дни карточками. Пустая вкладка, пустой фильтр и загрузка —
	 * свои спокойные состояния.
	 */
	import type { Snippet } from 'svelte';
	import { navigating, page } from '$app/state';
	import { DropdownMenu } from 'bits-ui';
	import TxTable, { type Row } from '$lib/components/tx-table.svelte';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import MonthNav from '$lib/components/ds/month-nav.svelte';
	import Segmented from '$lib/components/ds/segmented.svelte';
	import { useTxDialog } from '$lib/tx-dialog.svelte';
	import { currentMonthKey, dayKeyOf } from '$lib/date';
	import { plural } from '$lib/accounts-view';
	import { activeFilterCount, emptyListText } from '$lib/tx-list';
	import { bone, field, iconButton, linkButton, menuContent, menuItem } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ListFilter from '@lucide/svelte/icons/list-filter';

	let { data } = $props();
	const dialog = useTxDialog();

	const nowMonth = $derived(currentMonthKey(data.tz));
	const f = $derived(data.filters);
	/** Какой месяц показывает листалка: при «Весь период» — текущий. */
	const shownMonth = $derived(f.month && f.month !== 'all' ? f.month : nowMonth);
	const allTime = $derived(f.month === 'all');
	const filterCount = $derived(activeFilterCount(f));

	/** Ссылка на эту же страницу с изменёнными параметрами; страница сбрасывается на первую. */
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

	let showFilters = $state(false);
	// фильтр включён — панель сразу открыта
	$effect.pre(() => {
		if (filterCount > 0) showFilters = true;
	});

	const submitOnChange = (e: Event) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit();

	const groups = $derived.by(() => {
		const out: { key: string; items: Row[] }[] = [];
		for (const r of data.rows) {
			const key = dayKeyOf(r.occurredAt, data.tz);
			let g = out.at(-1);
			if (!g || g.key !== key) {
				g = { key, items: [] };
				out.push(g);
			}
			g.items.push(r);
		}
		return out;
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
</script>

<svelte:head><title>Операции · FinTrack</title></svelte:head>

{#snippet filterSelect(label: string, name: string, options: Snippet)}
	<label class="flex min-w-0 flex-[1_1_200px] flex-col gap-1.5 text-[12px] text-muted-foreground">
		{label}
		<span class="relative">
			<select
				{name}
				class="{field} cursor-pointer appearance-none truncate pr-9"
				onchange={submitOnChange}
			>
				{@render options()}
			</select>
			<ChevronDown
				size={16}
				strokeWidth={2}
				class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-foreground"
			/>
		</span>
	</label>
{/snippet}

<!-- месяц — в хедере; «Добавить» — в меню слева («Новая операция») -->
<PageTitle title="Операции">
	{#snippet center()}
		<MonthNav
			month={shownMonth}
			current={nowMonth}
			muted={allTime}
			href={(m) => withParams({ m, from: null, to: null })}
		/>
	{/snippet}
</PageTitle>

<div class="flex flex-col gap-4 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<div class="flex flex-col gap-4">
		<div class="flex flex-col gap-2.5">
			<!-- вкладки; в том же ряду «Фильтр» и «⋯»; под ними — сколько операций -->
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div class="min-w-0 max-sm:-mr-4 max-sm:w-[calc(100%+16px)]">
					<Segmented items={tabs} value={tab} label="Вид операций" />
				</div>
				<div class="flex items-center gap-1">
					<button
						type="button"
						class="inline-flex h-11 items-center gap-2 rounded-full bg-fill px-4 text-[14px] leading-5 font-medium whitespace-nowrap transition-colors outline-none hover:bg-fill-hover focus-visible:ring-2 focus-visible:ring-ring/50 sm:h-8 sm:px-3.5"
						aria-expanded={showFilters}
						onclick={() => (showFilters = !showFilters)}
					>
						<ListFilter size={16} strokeWidth={1.75} class="max-sm:hidden" />
						{filterCount ? `Фильтр: ${filterCount}` : 'Фильтр'}
					</button>
					<DropdownMenu.Root>
						<DropdownMenu.Trigger class="{iconButton} data-[state=open]:bg-fill" aria-label="Ещё">
							<Ellipsis size={16} strokeWidth={2} />
						</DropdownMenu.Trigger>
						<DropdownMenu.Portal>
							<DropdownMenu.Content align="end" sideOffset={6} class={menuContent}>
								<DropdownMenu.Item class={menuItem}>
									{#snippet child({ props })}
										<a
											{...props}
											href={withParams({ m: allTime ? null : 'all', from: null, to: null })}
											data-sveltekit-noscroll
										>
											{allTime ? 'Показать по месяцам' : 'Показать весь период'}
										</a>
									{/snippet}
								</DropdownMenu.Item>
								<DropdownMenu.Item class={menuItem}>
									{#snippet child({ props })}
										<a
											{...props}
											href="/transactions/export?{data.query}"
											data-sveltekit-reload
											download
										>
											Скачать CSV
										</a>
									{/snippet}
								</DropdownMenu.Item>
							</DropdownMenu.Content>
						</DropdownMenu.Portal>
					</DropdownMenu.Root>
				</div>
			</div>

			{#if data.count}
				<p
					role="status"
					class="px-1 text-[13px] whitespace-nowrap text-muted-foreground tabular-nums"
				>
					{countText}
				</p>
			{/if}
		</div>

		{#if showFilters}
			<!-- обычная GET-форма: работает и без JS; выбрал — список обновился -->
			<form
				method="GET"
				class="flex flex-wrap items-end gap-3"
				data-sveltekit-keepfocus
				data-sveltekit-noscroll
			>
				{#if f.month}<input type="hidden" name="m" value={f.month} />{/if}
				{#if f.from}<input type="hidden" name="from" value={f.from} />{/if}
				{#if f.to}<input type="hidden" name="to" value={f.to} />{/if}
				{#if f.type}<input type="hidden" name="type" value={f.type} />{/if}
				{#if f.q}<input type="hidden" name="q" value={f.q} />{/if}

				{#snippet accountOptions()}
					<option value="" selected={!f.account}>Все счета</option>
					{#each data.allAccounts as a (a.id)}
						<option value={a.id} selected={f.account === a.id}>
							{a.name}{a.archived ? ' (архив)' : ''}
						</option>
					{/each}
				{/snippet}
				{@render filterSelect('Счёт', 'acc', accountOptions)}

				{#snippet categoryOptions()}
					<option value="" selected={!f.category}>Все категории</option>
					<option value="none" selected={f.category === 'none'}>Без категории</option>
					<optgroup label="Расходы">
						{#each data.allCategories.filter((c) => c.kind === 'EXPENSE') as c (c.id)}
							<option value={c.id} selected={f.category === c.id}>
								{c.name}{c.archived ? ' (архив)' : ''}
							</option>
						{/each}
					</optgroup>
					<optgroup label="Доходы">
						{#each data.allCategories.filter((c) => c.kind === 'INCOME') as c (c.id)}
							<option value={c.id} selected={f.category === c.id}>
								{c.name}{c.archived ? ' (архив)' : ''}
							</option>
						{/each}
					</optgroup>
				{/snippet}
				{@render filterSelect('Категория', 'cat', categoryOptions)}

				{#snippet sourceOptions()}
					<option value="" selected={!f.source}>Все источники</option>
					<option value="TELEGRAM" selected={f.source === 'TELEGRAM'}>Telegram</option>
					<option value="APPLE_PAY" selected={f.source === 'APPLE_PAY'}>Apple Pay</option>
					<option value="WEB" selected={f.source === 'WEB'}>Сайт</option>
				{/snippet}
				{@render filterSelect('Источник', 'src', sourceOptions)}

				{#if filterCount}
					<a
						href={withParams({ acc: null, cat: null, src: null, q: null, from: null, to: null })}
						class="{linkButton} h-11 px-3 sm:h-9"
						data-sveltekit-noscroll
					>
						Сбросить
					</a>
				{/if}
			</form>
		{/if}

		{#if loading}
			<!-- Список загружается: заголовки дней и карточки — серыми плашками -->
			<div class="flex flex-col gap-4" aria-busy="true" aria-label="Список загружается">
				{#each [36, 73, 182] as h (h)}
					<div class="flex flex-col gap-1.5">
						<div class="{bone} h-[18px] w-36 rounded-full"></div>
						<div class="{bone} rounded-[12px]" style:height="{h}px"></div>
					</div>
				{/each}
			</div>
		{:else if data.rows.length === 0}
			<p class="rounded-[12px] bg-block px-4 py-7 text-center text-[14px] text-muted-foreground">
				{filterCount
					? 'По этому фильтру ничего нет'
					: emptyListText(f.type, f.month, Number(nowMonth.slice(0, 4)))}
			</p>
		{:else}
			<TxTable
				{groups}
				days={data.days}
				tz={data.tz}
				onlyTransfers={f.type === 'TRANSFER'}
				onedit={edit}
			/>

			{#if data.pages > 1}
				<nav aria-label="Страницы" class="flex items-center justify-center gap-4 text-[13px]">
					{#if data.page > 1}
						<a href="/transactions?{data.query}&page={data.page - 1}" class={linkButton}>Назад</a>
					{/if}
					<span class="text-muted-foreground tabular-nums">Стр. {data.page} из {data.pages}</span>
					{#if data.page < data.pages}
						<a href="/transactions?{data.query}&page={data.page + 1}" class={linkButton}>Дальше</a>
					{/if}
				</nav>
			{/if}
		{/if}
	</div>
</div>
