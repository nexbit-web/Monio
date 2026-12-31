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
	 * Операции по дням. Над каждым
	 * днём — его итоги («Потрачено 7,87 €»), сам день — серая карточка
	 * (скругление 12) со строками 36 px, текст 14, значок категории 18.
	 * Шапка колонок одна на весь список: время 10 %, категория 26 %,
	 * комментарий 20 %, счёт 14 %, источник 15 %, сумма 15 %.
	 *
	 * Узко (телефон, меньше 672 px по ширине блока) колонок три: время,
	 * категория с подписью «Lidl · Карта» и значком источника под ней, сумма;
	 * строка 48 px.
	 */
	import { dayHeading, formatTime } from '$lib/date';
	import { dayTotalParts, SOURCE_LABEL, type DayTotals } from '$lib/tx-list';
	import { useMoney } from '$lib/money-context';
	import { signOf } from '$lib/tx-dialog.svelte';
	import TxGlyph from './ds/tx-glyph.svelte';
	import SourceIcon from './ds/source-icon.svelte';

	let {
		groups,
		days,
		tz,
		onlyTransfers = false,
		onedit
	}: {
		groups: { key: string; items: Row[] }[];
		days: Record<string, DayTotals>;
		tz: string;
		/** вкладка «Переводы»: над днём — сколько переведено */
		onlyTransfers?: boolean;
		onedit: (row: Row) => void;
	} = $props();
	const money = useMoney();

	/** Колонки: узко — время, категория, сумма; широко — ещё комментарий, счёт, источник. */
	const columns = 'grid grid-cols-[22fr_48fr_30fr] @2xl:grid-cols-[10fr_26fr_20fr_14fr_15fr_15fr]';
	const wide = 'hidden min-w-0 items-center pl-3 @2xl:flex';

	const title = (r: Row) =>
		r.type === 'TRANSFER'
			? 'Перевод'
			: r.type === 'DEPOSIT'
				? 'Внесение'
				: (r.category?.name ?? 'Без категории');

	const accountText = (r: Row) =>
		r.type === 'TRANSFER' ? `${r.account.name} → ${r.toAccount?.name ?? '?'}` : r.account.name;

	/** Подпись под категорией на телефоне: «Lidl · Карта». */
	const under = (r: Row) => [r.note, accountText(r)].filter(Boolean).join(' · ');
</script>

<div class="@container flex flex-col gap-4">
	<!-- шапка колонок — одна над всеми днями; на телефоне её нет -->
	<div class="{columns} -mb-2 text-[12px] text-muted-foreground @max-2xl:hidden" aria-hidden="true">
		<span class="pl-3.5">Время</span>
		<span class="pl-3">Категория</span>
		<span class={wide}>Комментарий</span>
		<span class={wide}>Счёт</span>
		<span class={wide}>Источник</span>
		<span class="pr-3.5 text-right">Сумма</span>
	</div>

	{#each groups as g (g.key)}
		{@const heading = dayHeading(g.key, tz)}
		{@const parts = days[g.key] ? dayTotalParts(days[g.key], onlyTransfers) : []}
		<section aria-label={heading} class="flex flex-col gap-1.5">
			<div
				class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 pr-1 pl-1 @2xl:pr-3.5"
			>
				<h2 class="text-[14px] font-semibold">{heading}</h2>
				{#if parts.length}
					<p
						class="flex flex-wrap gap-x-5 gap-y-0.5 text-[13px] text-muted-foreground tabular-nums"
					>
						{#each parts as p (p.label)}
							<span class="whitespace-nowrap">
								{p.label}
								<span class="font-medium {p.tone === 'plus' ? 'text-income' : 'text-foreground'}">
									{money(p.amount)}
								</span>
							</span>
						{/each}
					</p>
				{/if}
			</div>

			<ul class="divide-y divide-border overflow-hidden rounded-[12px] bg-block">
				{#each g.items as r (r.id)}
					<li>
						<button
							type="button"
							class="{columns} min-h-12 w-full items-center py-1 text-left text-[14px] leading-5 transition-colors outline-none hover:bg-fill focus-visible:bg-fill/60 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset @2xl:min-h-9 @2xl:py-0"
							onclick={() => onedit(r)}
						>
							<span class="pl-3.5 text-muted-foreground tabular-nums">
								{formatTime(r.occurredAt, tz)}
							</span>

							<span class="flex min-w-0 items-center gap-2.5 pl-3">
								<TxGlyph type={r.type} icon={r.category?.icon} size={18} />
								<span class="flex min-w-0 flex-col">
									<span
										class="truncate font-medium {r.category ||
										r.type === 'TRANSFER' ||
										r.type === 'DEPOSIT'
											? ''
											: 'text-muted-foreground'}"
									>
										{title(r)}
									</span>
									<span
										class="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground @2xl:hidden"
									>
										<span class="truncate">{under(r)}</span>
										<span class="flex shrink-0" title={SOURCE_LABEL[r.source]}>
											<SourceIcon source={r.source} />
										</span>
									</span>
								</span>
							</span>

							<span class="{wide} text-muted-foreground">
								<span class="truncate">{r.note ?? ''}</span>
							</span>
							<span class="{wide} text-muted-foreground">
								<span class="truncate">{accountText(r)}</span>
							</span>
							<span class="{wide} gap-2 text-muted-foreground">
								<SourceIcon source={r.source} size={16} />
								<span class="truncate">{SOURCE_LABEL[r.source]}</span>
							</span>

							<span
								class="pr-3.5 text-right text-[14px] font-medium whitespace-nowrap tabular-nums {r.type ===
								'INCOME'
									? 'text-income'
									: r.type === 'TRANSFER'
										? 'text-muted-foreground'
										: ''}"
							>
								{signOf(r.type)}{money(r.amount, { fixed: true })}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</div>
