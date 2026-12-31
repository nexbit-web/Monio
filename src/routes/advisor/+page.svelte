<script lang="ts">
	/**
	 * Наставник по макету: сколько отложено в этом месяце
	 * из цели, одна фраза — что делать сейчас, «Как это посчитано», совет по
	 * среднему месяцу и итоги прошлых месяцев. Отложить и поменять цель (сумму
	 * и валюту) можно прямо здесь; после — тост с «Отменить».
	 */
	import { invalidateAll } from '$app/navigation';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import { goalMoney, sameGoal, type GoalSetting } from '$lib/goal';
	import { monthPrep } from '$lib/date';
	import { splitAmount } from '$lib/accounts-view';
	import {
		breakdown,
		firstSummary,
		goalLine,
		headline,
		historyRow,
		suggestion,
		tip
	} from '$lib/mentor';
	import { grayButton, h2, linkButton, primaryButton } from '$lib/ui';
	import { useMoney } from '$lib/money-context';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleMinus from '@lucide/svelte/icons/circle-minus';
	import SaveDialog from './save-dialog.svelte';
	import GoalDialog from './goal-dialog.svelte';

	let { data } = $props();
	const money = useMoney();
	/** Сумма внутри фразы: значок валюты не отрывается от числа. */
	const inText = (kop: number) => money(kop).replace(/ (\S+)$/, '\u00a0$1');

	const a = $derived(data.advice);
	const g = $derived(a.goal);
	const m = $derived(a.month);

	const saved = $derived(Math.max(0, m.saved));
	const savedParts = $derived(splitAmount(money(saved)));
	const progress = $derived(g.amount > 0 ? Math.min(1, saved / g.amount) : 0);
	const suggest = $derived(suggestion(a));
	const rows = $derived(breakdown(a, money));
	const advice = $derived(tip(a, inText));

	let saveOpen = $state(false);
	let goalOpen = $state(false);

	const post = (goal: GoalSetting) =>
		postAction('goal', { value: String(goal.value), currency: goal.currency });

	/** Новая цель сразу, с «Отменить» в тосте. Вернёт текст ошибки или null. */
	async function setGoal(next: GoalSetting): Promise<string | null> {
		const prev = { value: g.value, currency: g.currency };
		if (sameGoal(next, prev)) return null;
		const result = await post(next);
		if (result.type !== 'success') return actionError(result, 'Не получилось сохранить цель');
		await invalidateAll();
		toast.snack(`Цель: ${goalMoney(next)} в месяц`, {
			mark: 'check',
			undo: async () => {
				const back = await post(prev);
				if (back.type !== 'success') {
					toast.snack(actionError(back, 'Не получилось отменить'), { mark: 'warning' });
					return;
				}
				await invalidateAll();
				toast.snack(`Цель снова ${goalMoney(prev)} в месяц`, { mark: 'check' });
			}
		});
		return null;
	}

	async function applyTip(value: number) {
		const failed = await setGoal({ value, currency: g.currency });
		if (failed) toast.snack(failed, { mark: 'warning' });
	}

	/** Подпись внизу: что пришлёт бот, и куда идти, чтобы это поменять. */
	const footer = $derived.by(() => {
		const r = data.reports;
		const href = '/settings#reports';
		if (!r.telegram)
			return {
				text: 'Подключи Telegram: откладывать можно будет одной командой, а бот пришлёт итог месяца 1-го числа.',
				link: 'Подключить Telegram',
				href: '/settings#telegram'
			};
		if (r.monthly && r.weekly)
			return {
				text: 'Бот пришлёт итог месяца 1-го числа, а отчёт за неделю по воскресеньям.',
				link: 'Настроить отчёты',
				href
			};
		if (r.monthly)
			return { text: 'Бот пришлёт итог месяца 1-го числа.', link: 'Настроить отчёты', href };
		if (r.weekly)
			return {
				text: 'Бот пришлёт отчёт за неделю в воскресенье. Итог месяца выключен.',
				link: 'Настроить отчёты',
				href
			};
		return { text: 'Отчёты бота выключены.', link: 'Включить отчёты', href };
	});

	const card = 'rounded-[12px] bg-block';
	const chip =
		'min-h-11 rounded-full bg-fill px-3.5 text-[14px] font-medium text-foreground transition-colors hover:bg-fill-hover sm:min-h-8';
</script>

<svelte:head><title>Наставник · FinTrack</title></svelte:head>

<PageTitle title="Наставник" />

<div class="@container flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<!-- Цель месяца: отложено из цели, две кнопки, прогресс и что делать сейчас -->
	<section aria-label="Цель месяца" class="flex flex-col gap-5">
		<div class="flex flex-wrap items-end justify-between gap-6">
			<div class="flex min-w-0 flex-col gap-1.5">
				<span class="text-[14px] text-muted-foreground">Отложено в {monthPrep(m.key)}</span>
				<p class="flex flex-wrap items-baseline gap-x-3 tabular-nums">
					<span
						class="text-[44px] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap sm:text-[56px]"
					>
						<span>{savedParts[0]}</span><span class="text-soft">{savedParts[1]}</span>
					</span>
					<span
						class="text-[14px] font-medium whitespace-nowrap text-muted-foreground sm:text-[16px]"
					>
						из {money(g.amount)}
					</span>
				</p>
			</div>
			<div class="flex gap-2 max-sm:w-full">
				<button
					type="button"
					class="{grayButton} max-sm:flex-1 max-sm:px-2"
					onclick={() => (goalOpen = true)}
				>
					Изменить цель
				</button>
				<button
					type="button"
					class="{primaryButton} max-sm:flex-1 max-sm:px-2"
					onclick={() => (saveOpen = true)}
				>
					{suggest > 0 ? `Отложить ${money(suggest)}` : 'Отложить ещё'}
				</button>
			</div>
		</div>

		<div
			class="h-2 overflow-hidden rounded-full bg-fill"
			role="progressbar"
			aria-label="Отложено от цели"
			aria-valuenow={Math.round(progress * 100)}
			aria-valuemin={0}
			aria-valuemax={100}
		>
			<div
				class="h-full rounded-full bg-good"
				style:width="{progress > 0 ? Math.max(2, progress * 100) : 0}%"
			></div>
		</div>

		<div class="flex flex-col gap-1.5">
			<p class="text-[15px] leading-5 font-semibold text-pretty">
				{headline(a, inText)}
			</p>
			<p class="text-[13px] text-pretty text-muted-foreground">{goalLine(a, inText)}</p>
		</div>
	</section>

	<div class="grid gap-x-6 gap-y-6 sm:gap-y-8 @2xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
		<section aria-labelledby="mentor-calc" class="flex min-w-0 flex-col gap-1.5">
			<h2 id="mentor-calc" class="{h2} px-1">Как это посчитано</h2>
			<dl class="divide-y divide-border {card} text-[14px]">
				{#each rows as r (r.label)}
					<div class="flex min-h-9 items-center justify-between gap-4 px-3.5 py-1.5">
						<dt class={r.strong ? 'font-semibold' : ''}>{r.label}</dt>
						<dd
							class="text-[14px] whitespace-nowrap tabular-nums {r.strong
								? 'font-semibold'
								: 'font-medium'} {r.muted ? 'text-muted-foreground' : r.warn ? 'text-warn' : ''}"
						>
							{r.value}
						</dd>
					</div>
				{/each}
			</dl>
		</section>

		<section aria-labelledby="mentor-tip" class="flex min-w-0 flex-col gap-1.5">
			<h2 id="mentor-tip" class="{h2} px-1">Совет</h2>
			<div class="flex flex-1 flex-col gap-1.5 {card} p-3.5">
				<p class="text-[14px] leading-5 font-semibold text-pretty">{advice.title}</p>
				<p class="text-[13px] text-pretty text-muted-foreground">{advice.text}</p>
				{#if advice.setGoal}
					{@const value = advice.setGoal}
					<button type="button" class="{chip} mt-1 self-start" onclick={() => applyTip(value)}>
						Поставить {goalMoney({ value, currency: g.currency })}
					</button>
				{/if}
				{#if advice.basis}
					<p class="mt-auto pt-2 text-[12px] text-muted-foreground">{advice.basis}</p>
				{/if}
			</div>
		</section>
	</div>

	<section aria-labelledby="mentor-history" class="flex flex-col gap-1.5">
		<h2 id="mentor-history" class="{h2} px-1">Итоги месяцев</h2>
		{#if a.history.length === 0}
			<p class="{card} p-3.5 text-[14px] text-pretty text-muted-foreground">
				{firstSummary(a, inText)}
			</p>
		{:else}
			<ul class="divide-y divide-border {card}">
				{#each a.history as h (h.key)}
					{@const row = historyRow(h, inText, g)}
					<li class="flex min-h-12 items-center gap-2.5 px-3.5 py-1.5 leading-5">
						<span class="flex shrink-0 {h.met ? 'text-good' : 'text-soft'}">
							{#if h.met}
								<CircleCheck size={18} strokeWidth={1.75} aria-label="Цель выполнена" />
							{:else}
								<CircleMinus size={18} strokeWidth={1.75} aria-label="Цель не выполнена" />
							{/if}
						</span>
						<span class="flex min-w-0 flex-1 flex-col">
							<span class="text-[14px] font-medium">{row.title}</span>
							{#each row.lines as line, i (i)}
								<span class="text-[12px] text-muted-foreground">{line}</span>
							{/each}
						</span>
						<span class="flex shrink-0 flex-col items-end tabular-nums">
							<span class="text-[14px] font-medium whitespace-nowrap">
								{money(Math.max(0, h.saved))}
							</span>
							<span class="text-[12px] whitespace-nowrap text-muted-foreground">
								из {money(h.goal)}
							</span>
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="flex flex-wrap items-center justify-between gap-x-4 px-1">
			<p class="text-[13px] text-pretty text-muted-foreground">{footer.text}</p>
			<a href={footer.href} class={linkButton}>{footer.link}</a>
		</div>
	</section>
</div>

<SaveDialog
	bind:open={saveOpen}
	accounts={data.accounts}
	savings={data.savings?.name ?? null}
	preset={suggest}
	remaining={m.remaining}
	month={m.key}
/>

<GoalDialog
	bind:open={goalOpen}
	goal={{ value: g.value, currency: g.currency }}
	ledger={a.currency}
	rates={data.goalRates}
	usual={a.mode === 'none' ? null : a.free}
	month={m.key}
	onsave={setGoal}
/>
