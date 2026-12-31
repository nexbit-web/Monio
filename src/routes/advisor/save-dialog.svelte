<script lang="ts">
	/**
	 * «Отложить»: перевод на счёт «Накопления» прямо со страницы Наставника.
	 * Крупная сумма (предложенная — остаток до цели), откуда — счёт с остатком,
	 * куда — «Накопления». Больше, чем есть на счёте, отложить нельзя. После —
	 * тост «Отложено 94 € · Отменить».
	 */
	import { untrack } from 'svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { invalidateAll } from '$app/navigation';
	import { enhance } from '$lib/busy';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { parseAmount, toInputAmount } from '$lib/money';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { currencySymbol } from '$lib/countries';
	import { monthName } from '$lib/date';
	import { bigAmount, bigAmountRow, dialogButton, fieldGroup, fieldRow } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';

	type Acc = { id: string; name: string; balance: number };

	let {
		open = $bindable(false),
		accounts,
		savings,
		preset,
		remaining,
		month
	}: {
		open?: boolean;
		/** обычные счета с остатком */
		accounts: Acc[];
		/** название счёта накоплений; нет — заведём «Накопления» */
		savings: string | null;
		/** сколько предложить; 0 — пустое поле */
		preset: number;
		/** сколько осталось до цели месяца */
		remaining: number;
		/** «2026-12» */
		month: string;
	} = $props();

	const money = useMoney();
	const currency = useCurrency();

	let amountText = $state('');
	let fromId = $state('');
	let error = $state('');
	let sending = $state(false);
	let amountInput = $state<HTMLInputElement | null>(null);

	/** При открытии — предложенная сумма и счёт, на котором её хватает. */
	$effect(() => {
		if (!open) return;
		untrack(() => {
			amountText = preset > 0 ? toInputAmount(preset) : '';
			const enough = accounts.find((a) => a.balance >= preset && a.balance > 0);
			const richest = [...accounts].sort((a, b) => b.balance - a.balance)[0];
			fromId = (enough ?? richest)?.id ?? '';
			error = '';
			sending = false;
		});
	});

	const from = $derived(accounts.find((a) => a.id === fromId));
	const amount = $derived(parseAmount(amountText));
	const short = $derived(!!amount && !!from && amount > from.balance);
	const valid = $derived(!!amount && !!from && !short);

	const hint = $derived.by(() => {
		if (error) return { warn: true, text: error };
		if (short && from)
			return { warn: true, text: `На этом счёте доступно ${money(Math.max(0, from.balance))}` };
		if (!amount || remaining <= 0) return { warn: false, text: '' };
		return amount >= remaining
			? { warn: false, text: `Цель на ${monthName(month).toLowerCase()} будет выполнена` }
			: { warn: false, text: `До цели останется ${money(remaining - amount)}` };
	});

	async function undo(id: string, done: number) {
		const result = await postAction('unsave', { id });
		if (result.type !== 'success') {
			toast.snack(actionError(result, 'Не получилось отменить'), { mark: 'warning' });
			return;
		}
		await invalidateAll();
		toast.snack(`${money(done)} вернулись на счёт`, { mark: 'check' });
	}

	const submit: SubmitFunction = ({ cancel }) => {
		if (!valid || sending) return cancel();
		error = '';
		sending = true;
		const done = amount ?? 0;
		return async ({ result, update }) => {
			sending = false;
			if (result.type === 'success') {
				open = false;
				await update();
				const id = String(result.data?.transferId ?? '');
				toast.snack(`Отложено ${money(done)}`, {
					mark: 'check',
					undo: id ? () => undo(id, done) : undefined
				});
			} else if (result.type === 'failure') {
				error = String(result.data?.message ?? 'Не получилось отложить');
			} else {
				error = 'Не удалось отложить. Деньги остались на месте, попробуй ещё раз.';
			}
		};
	};

	const big = $derived(bigAmount(amountText.length));
	const select =
		'min-h-11 max-w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pr-5 text-right text-[16px] font-medium sm:min-h-8 sm:text-[14px] text-foreground outline-none [field-sizing:content] [text-align-last:right] focus-visible:underline';
</script>

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			amountInput?.focus();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>Отложить</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form method="POST" action="?/save" use:enhance={submit} class="flex flex-col gap-3.5">
			<label class={bigAmountRow}>
				<span class="sr-only">Сумма, {currencySymbol(currency())}</span>
				<input
					bind:this={amountInput}
					bind:value={amountText}
					name="amount"
					inputmode="decimal"
					autocomplete="off"
					placeholder="0"
					required
					class="{big} min-w-[1ch] bg-transparent text-right tabular-nums caret-primary outline-none placeholder:text-soft"
					style:width="{Math.max(1, amountText.length) + 0.15}ch"
				/>
				<span class="{big} shrink-0 text-soft">{currencySymbol(currency())}</span>
			</label>

			<div class={fieldGroup}>
				<label class="{fieldRow} pr-2">
					Откуда
					<span class="relative flex min-w-0 items-center">
						<select name="from" bind:value={fromId} class={select}>
							{#each accounts as a (a.id)}
								<option value={a.id}>{a.name}, {money(a.balance)}</option>
							{/each}
						</select>
						<ChevronDown
							size={16}
							strokeWidth={2}
							class="pointer-events-none absolute right-0 text-foreground"
						/>
					</span>
				</label>
				<div class="{fieldRow} pr-3">
					Куда
					<span class="truncate font-medium text-foreground">{savings ?? 'Накопления'}</span>
				</div>
			</div>

			<p
				class="-mt-1 min-h-5 text-center text-[12px] {hint.warn
					? 'text-warn'
					: 'text-muted-foreground'}"
				role={hint.warn ? 'alert' : undefined}
			>
				{hint.text}
			</p>

			<button
				type="submit"
				disabled={!valid && !sending}
				class="{dialogButton} {sending ? 'pointer-events-none' : ''}"
				style:background-color={sending ? '#004a94' : undefined}
			>
				{sending ? 'Откладываем…' : amount ? `Отложить ${money(amount)}` : 'Введи сумму'}
			</button>
		</form>
	</Dialog.Content>
</Dialog.Root>
