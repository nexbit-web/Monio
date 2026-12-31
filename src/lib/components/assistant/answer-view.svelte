<script lang="ts">
	/**
	 * Ответ Помощника: сверху —
	 * свёрнутый список «Как посчитано» (Trace: какие подсчёты сделал сервер и
	 * писал ли фразу ИИ), потом подпись, главное число 28 px, график,
	 * категории полосками и расчёт, одна фраза, по каким операциям посчитано
	 * и два следующих вопроса. Все числа пришли с сервера; текст — обычный,
	 * не HTML.
	 *
	 * Графики появляются плавно (вырастают по очереди) и отвечают на
	 * наведение: столбец — день и сумма, категория — сколько операций.
	 */
	import type { Answer, StepKind } from '$lib/assistant';
	import { plural, splitAmount } from '$lib/accounts-view';
	import { useMoney } from '$lib/money-context';
	import * as Trace from '$lib/components/ui/trace/index.js';
	import AnswerBars from './answer-bars.svelte';
	import AnswerShares from './answer-shares.svelte';

	let {
		answer,
		onask,
		disabled = false
	}: {
		answer: Answer;
		/** нажали следующий вопрос */
		onask: (text: string) => void;
		/** идёт другой ответ — вопросы пока не нажать */
		disabled?: boolean;
	} = $props();

	const money = useMoney();

	/** «178» ярко, «,65 €» приглушённо; знак валюты не отрывается от числа */
	const parts = $derived(
		answer.value === undefined
			? null
			: splitAmount(money(answer.value).replace(/ (\S+)$/, '\u00a0$1'))
	);

	const bars = $derived(answer.visual?.kind === 'bars' ? answer.visual.bars : []);
	/** полоска «расходы | сэкономлено»: доли для подписи под ней */
	const split = $derived.by(() => {
		if (answer.visual?.kind !== 'split' || answer.visual.saved <= 0) return null;
		const { expense, saved } = answer.visual;
		const spentPct = Math.round((expense / (expense + saved)) * 100);
		return { expense, saved, spentPct, savedPct: 100 - spentPct };
	});

	const steps = $derived(answer.steps ?? []);
	/** сколько подсчётов (без шага «фразу написал ИИ») */
	const counted = $derived(steps.filter((s) => s.kind !== 'ai').length);

	/** Значки шагов — тем же штрихом, что готовые вопросы. */
	const STEP_ICONS: Record<StepKind, string> = {
		summary: 'M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9.5 8.5h5M9.5 12.5h5',
		days: 'M5 20v-7M12 20V5M19 20v-10',
		top: 'M12 3a9 9 0 1 0 9 9h-9zM15.5 3.7a9 9 0 0 1 4.8 4.8h-4.8z',
		left: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7.5V12l3 2',
		search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14M20.5 20.5l-5-5',
		report: 'M7 3.5h7l4 4v13H7zM14 3.5v4h4M10 16.5v-3M13 16.5v-6M16 16.5v-1.5',
		ai: 'M12 3.5l1.9 4.6 4.6 1.9-4.6 1.9-1.9 4.6-1.9-4.6-4.6-1.9 4.6-1.9zM18.5 15.5l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z'
	};
</script>

{#snippet icon(path: string)}
	<svg
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.7"
		stroke-linecap="round"
		stroke-linejoin="round"
	>
		<path d={path} />
	</svg>
{/snippet}

<div class="assistant-in flex flex-col gap-3">
	{#if steps.length}
		<!-- как посчитано: свёрнуто, раскрывается по нажатию (Trace) -->
		<Trace.Root class="-mb-1">
			<Trace.Collapsible>
				<Trace.CollapsibleTrigger class="max-sm:min-h-11">
					<Trace.Line>
						<Trace.Icon>
							{@render icon('M4.5 12.5l4 4 11-11')}
						</Trace.Icon>
						<Trace.Title>Как посчитано</Trace.Title>
						{#if counted}
							<Trace.Description>
								{plural(counted, ['подсчёт', 'подсчёта', 'подсчётов'])}
							</Trace.Description>
						{/if}
					</Trace.Line>
				</Trace.CollapsibleTrigger>
				<Trace.CollapsibleContent>
					{#each steps as step, i (i)}
						<Trace.Line>
							<Trace.Icon>{@render icon(STEP_ICONS[step.kind])}</Trace.Icon>
							<Trace.Title>{step.title}</Trace.Title>
							{#if step.detail}
								<Trace.Description>{step.detail}</Trace.Description>
							{/if}
						</Trace.Line>
					{/each}
				</Trace.CollapsibleContent>
			</Trace.Collapsible>
		</Trace.Root>
	{/if}

	{#if answer.label || parts}
		<div class="flex flex-col gap-0.5">
			{#if answer.label}
				<span class="text-[13px] leading-[18px] text-muted-foreground">{answer.label}</span>
			{/if}
			{#if parts}
				<span
					class="text-[28px] leading-[1.15] font-semibold tracking-[-0.04em] whitespace-nowrap tabular-nums"
				>
					{#if answer.approx}<span class="text-soft">≈&nbsp;</span>{/if}{parts[0]}<span
						class="text-soft">{parts[1]}</span
					>
				</span>
			{/if}
		</div>
	{/if}

	{#if split}
		<!-- полоска растёт слева направо; под ней — доли словами -->
		<div class="flex flex-col gap-1.5">
			<div aria-hidden="true" class="flex h-1.5 gap-[3px]">
				{#if split.expense > 0}
					<span
						class="chart-grow-x rounded-[4px] bg-soft"
						style:flex="{split.expense} 1 0px"
						style:--i="0"
					></span>
				{/if}
				<span
					class="chart-grow-x rounded-[4px] bg-good"
					style:flex="{split.saved} 1 0px"
					style:--i="1"
				></span>
			</div>
			<p
				class="chart-fade m-0 flex flex-wrap gap-x-3 text-[12px] leading-4 text-muted-foreground tabular-nums"
				style:--i="4"
			>
				{#if split.expense > 0}
					<span class="inline-flex items-center gap-1.5">
						<span aria-hidden="true" class="size-2 rounded-full bg-soft"></span>Расходы {split.spentPct}&nbsp;%
					</span>
				{/if}
				<span class="inline-flex items-center gap-1.5">
					<span aria-hidden="true" class="size-2 rounded-full bg-good"></span>Сэкономлено {split.savedPct}&nbsp;%
				</span>
			</p>
		</div>
	{/if}

	{#if bars.length}
		<AnswerBars {bars} label={answer.label ?? 'Траты'} />
	{/if}

	{#if answer.shares?.length}
		<AnswerShares shares={answer.shares} />
	{/if}

	{#if answer.rows?.length}
		<dl class="m-0 text-[14px] leading-5">
			{#each answer.rows as row, i (i)}
				<div
					class="flex min-h-8 items-center justify-between gap-3 {row.note ? 'py-1.5' : ''} {i
						? 'border-t border-border'
						: ''}"
				>
					<dt class="flex min-w-0 flex-col text-muted-foreground">
						<span class="truncate">{row.label}</span>
						{#if row.note}
							<span class="truncate text-[12px] leading-4 text-soft">{row.note}</span>
						{/if}
					</dt>
					<dd class="m-0 font-medium whitespace-nowrap tabular-nums">{row.value}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	<p class="m-0 text-pretty whitespace-pre-line">{answer.text}</p>
	{#if answer.basis}
		<p class="m-0 -mt-1.5 text-[12px] leading-4 text-muted-foreground">{answer.basis}</p>
	{/if}

	{#if answer.followups.length}
		<div class="flex flex-wrap gap-1.5">
			{#each answer.followups as question (question)}
				<button
					type="button"
					class="min-h-[30px] rounded-[15px] px-3 text-left text-[13px] leading-[18px] text-link shadow-[inset_0_0_0_1px_var(--line-strong)] transition-[background-color,transform] duration-150 outline-none hover:bg-block focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-95 disabled:pointer-events-none disabled:opacity-50 max-sm:min-h-11 max-sm:rounded-[22px]"
					{disabled}
					onclick={() => onask(question)}
				>
					{question}
				</button>
			{/each}
		</div>
	{/if}
</div>
