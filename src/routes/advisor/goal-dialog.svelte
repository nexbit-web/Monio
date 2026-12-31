<script lang="ts">
	/**
	 * «Цель на месяц»: сколько и в какой валюте откладывать. Крупная сумма со
	 * значком валюты, быстрые суммы (как 50 / 100 / 200 $, только в выбранной
	 * валюте), выбор валюты и подсказка — сколько это в валюте учёта и сколько
	 * обычно остаётся. Цель действует с этого месяца и дальше, пока её не
	 * поменяют. Сохранение — onsave, тост с «Отменить» — у страницы.
	 */
	import { untrack } from 'svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import CurrencyPicker from '$lib/components/currency-picker.svelte';
	import { currencySymbol, currencyTitle } from '$lib/countries';
	import { monthGen } from '$lib/date';
	import { goalAmount, goalMoney, parseGoalValue, quickGoals, type GoalSetting } from '$lib/goal';
	import { useMoney } from '$lib/money-context';
	import { bigAmount, bigAmountRow, dialogButton, fieldGroup, fieldRow } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';

	let {
		open = $bindable(false),
		goal,
		ledger,
		rates,
		usual,
		month,
		onsave
	}: {
		open?: boolean;
		/** цель сейчас */
		goal: GoalSetting;
		/** валюта страны, где ведётся учёт: в ней откладывают */
		ledger: string;
		/** сколько валюты учёта за единицу каждой валюты, которую можно выбрать */
		rates: Record<string, number>;
		/** сколько обычно остаётся за месяц; null — оценивать рано */
		usual: number | null;
		/** «2026-12» — с какого месяца новая цель */
		month: string;
		/** сохраняет цель; вернёт текст ошибки или null */
		onsave: (goal: GoalSetting) => Promise<string | null>;
	} = $props();

	const money = useMoney();

	let text = $state('');
	let currency = $state('USD');
	/** сумму вводили сами — при смене валюты её не пересчитываем */
	let touched = $state(false);
	let error = $state('');
	let sending = $state(false);
	let input = $state<HTMLInputElement | null>(null);

	$effect(() => {
		if (!open) return;
		untrack(() => {
			text = String(goal.value);
			currency = goal.currency;
			touched = false;
			error = '';
			sending = false;
		});
	});

	const codes = $derived(Object.keys(rates));
	const popular = $derived([
		...new Set([ledger, goal.currency, 'USD', 'EUR', 'UAH', 'PLN', 'GBP', 'CHF'])
	]);
	const value = $derived(parseGoalValue(text));
	const rate = $derived(rates[currency] ?? null);
	const valid = $derived(value !== null && rate !== null);
	/** «Быстрый выбор» — круглые суммы около 50, 100 и 200 долларов в этой валюте */
	const quick = $derived(quickGoals(rates.USD && rate ? rates.USD / rate : 1));

	const hint = $derived.by(() => {
		if (error) return error;
		if (value === null) return text.trim() ? 'Цель — целая сумма от 1' : '';
		const usualText = usual === null ? '' : ` Обычно остаётся ${money(usual)}.`;
		if (currency === ledger || rate === null) return usualText.trim();
		return `Это ${money(goalAmount(value, rate))} в месяц.${usualText}`;
	});

	function pick(n: number) {
		text = String(n);
		touched = true;
		input?.focus();
	}

	/** Другая валюта: свою сумму не трогаем, а прежнюю цель переводим — «100 $» → «88 CHF». */
	function changeCurrency(next: string) {
		const from = rates[currency];
		const to = rates[next];
		if (!touched && value !== null && from && to)
			text = String(Math.max(1, Math.round((value * from) / to)));
		currency = next;
		error = '';
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!valid || sending) return;
		sending = true;
		const failed = await onsave({ value: value!, currency });
		sending = false;
		if (failed) error = failed;
		else open = false;
	}

	const big = $derived(bigAmount(text.length + currencySymbol(currency).length));
	const chip =
		'min-h-11 rounded-full bg-fill px-3.5 text-[13px] font-medium text-foreground tabular-nums transition-colors hover:bg-fill-hover sm:min-h-8';
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			input?.focus();
			input?.select();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>Цель на месяц</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form class="flex flex-col gap-3.5" onsubmit={submit}>
			<label class={bigAmountRow}>
				<span class="sr-only">Сколько откладывать в месяц, {currencyTitle(currency)}</span>
				<input
					bind:this={input}
					bind:value={text}
					oninput={() => {
						error = '';
						touched = true;
					}}
					inputmode="numeric"
					autocomplete="off"
					placeholder="0"
					maxlength={10}
					class="{big} min-w-[1ch] bg-transparent text-right tabular-nums caret-primary outline-none placeholder:text-soft"
					style:width="{Math.max(1, text.length) + 0.15}ch"
				/>
				<span class="{big} shrink-0 text-soft">{currencySymbol(currency)}</span>
			</label>

			<div class="flex justify-center gap-1.5" role="group" aria-label="Быстрый выбор">
				{#each quick as n (n)}
					<button type="button" class={chip} onclick={() => pick(n)}>
						{goalMoney({ value: n, currency })}
					</button>
				{/each}
			</div>

			<div class={fieldGroup}>
				<CurrencyPicker value={currency} {codes} {popular} onchange={changeCurrency}>
					{#snippet trigger({ props, open: listOpen })}
						<button
							{...props}
							type="button"
							class="{fieldRow} w-full pr-2 text-left outline-none focus-visible:bg-fill-hover"
						>
							Валюта
							<span class="flex min-w-0 items-center gap-1.5 text-foreground">
								<span class="truncate font-medium">{currencyTitle(currency)}</span>
								<span class="shrink-0 text-[13px] text-muted-foreground">{currency}</span>
								<ChevronDown
									size={16}
									strokeWidth={2}
									class="shrink-0 transition-transform {listOpen ? 'rotate-180' : ''}"
								/>
							</span>
						</button>
					{/snippet}
				</CurrencyPicker>
			</div>

			<p
				class="-mt-1 min-h-5 text-center text-[12px] text-pretty {error ||
				(value === null && text.trim())
					? 'text-warn'
					: 'text-muted-foreground'}"
				role={error ? 'alert' : undefined}
			>
				{hint}
			</p>

			<button
				type="submit"
				disabled={!valid}
				class="{dialogButton} {sending ? 'pointer-events-none' : ''}"
			>
				{sending ? 'Сохраняем…' : 'Сохранить'}
			</button>

			<Dialog.Description class="-mt-1 text-center text-[12px] text-pretty">
				Цель будет действовать с {monthGen(month)} и дальше, пока не поменяешь. Итоги прошлых месяцев
				не изменятся.
			</Dialog.Description>
		</form>
	</Dialog.Content>
</Dialog.Root>
