<script lang="ts">
	/**
	 * Перевод между счетами. Меньше тревоги: крупная сумма сверху, быстрые
	 * суммы (от остатка счёта «откуда») и «Всё», у обоих счетов — каким станет
	 * остаток, на кнопке — точная сумма. После перевода — тост с «Отменить».
	 *
	 * `preset` — с какими счетами открыть: «Отложить сумму» у накоплений
	 * открывает перевод сразу на них.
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
	import { quickAmounts } from '$lib/accounts-view';
	import { bigAmount, bigAmountRow, dialogButton } from '$lib/ui';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';

	type Acc = { id: string; name: string; balance: number; isDefault: boolean };

	let {
		open = $bindable(false),
		accounts,
		preset = {}
	}: {
		open?: boolean;
		/** активные счета */
		accounts: Acc[];
		preset?: { from?: string; to?: string };
	} = $props();

	const money = useMoney();
	const currency = useCurrency();

	let amountText = $state('');
	let fromId = $state('');
	let toId = $state('');
	let error = $state('');
	let amountInput = $state<HTMLInputElement | null>(null);

	/**
	 * При открытии — чистая сумма и счета: из preset, иначе с основного на
	 * первый другой. Только при открытии: обновление данных страницы не сбивает
	 * то, что уже набрано.
	 */
	$effect(() => {
		if (!open) return;
		untrack(() => {
			const main = accounts.find((a) => a.isDefault) ?? accounts[0];
			const to = preset.to ?? accounts.find((a) => a.id !== (preset.from ?? main?.id))?.id;
			const from =
				preset.from ?? (main?.id !== to ? main?.id : accounts.find((a) => a.id !== to)?.id);
			fromId = from ?? '';
			toId = to ?? '';
			amountText = '';
			error = '';
		});
	});

	const from = $derived(accounts.find((a) => a.id === fromId));
	const to = $derived(accounts.find((a) => a.id === toId));
	const amount = $derived(parseAmount(amountText));
	const quick = $derived(quickAmounts(from?.balance ?? 0));

	function setAmount(kop: number) {
		amountText = toInputAmount(kop);
		amountInput?.focus();
	}

	const chip =
		'min-h-11 rounded-full bg-fill px-3.5 text-[13px] font-medium text-foreground tabular-nums transition-colors hover:bg-fill-hover sm:min-h-8';

	function swap() {
		[fromId, toId] = [toId, fromId];
	}

	/** Больше, чем лежит на счёте «откуда», перевести нельзя. */
	const short = $derived(!!amount && !!from && amount > from.balance);
	const valid = $derived(!!amount && !!from && !!to && from.id !== to.id && !short);

	let sending = $state(false);
	let failed = $state(false);

	$effect(() => {
		if (open) untrack(() => ((sending = false), (failed = false)));
	});

	async function undo(id: string) {
		const result = await postAction('untransfer', { id });
		if (result.type !== 'success') {
			toast.snack(actionError(result, 'Не получилось отменить'), { mark: 'warning' });
			return;
		}
		await invalidateAll();
		toast.snack('Перевод отменён', { mark: 'check' });
	}

	const submit: SubmitFunction = ({ cancel }) => {
		if (!valid || sending) return cancel();
		error = '';
		failed = false;
		sending = true;
		const done = amount ?? 0;
		return async ({ result, update }) => {
			sending = false;
			if (result.type === 'success') {
				open = false;
				await update();
				const id = String(result.data?.transferId ?? '');
				toast.snack(`Переведено ${money(done)}`, {
					mark: 'check',
					undo: id ? () => undo(id) : undefined
				});
			} else if (result.type === 'failure') {
				error = String(result.data?.message ?? 'Не получилось перевести');
			} else {
				failed = true;
				error = 'Не удалось перевести. Деньги остались на месте, попробуй ещё раз.';
			}
		};
	};

	const hint = $derived(
		error || (short && from ? `На этом счёте доступно ${money(Math.max(0, from.balance))}` : '')
	);
	const label = $derived(
		sending
			? 'Переводим…'
			: failed
				? 'Повторить'
				: amount
					? `Перевести ${money(amount)}`
					: 'Введи сумму'
	);

	const big = $derived(bigAmount(amountText.length));
	const select =
		'-ml-1 min-h-8 max-w-41 cursor-pointer appearance-none truncate bg-transparent pr-5 text-[16px] font-semibold sm:min-h-7 sm:text-[14px] text-foreground outline-none [field-sizing:content] focus-visible:underline';
</script>

{#snippet account(
	label: string,
	name: string,
	get: () => string,
	set: (v: string) => void,
	other: string,
	value: number
)}
	<div class="flex min-h-14 items-center justify-between gap-3 py-1.5 pr-14 pl-3 sm:pr-12">
		<label class="flex min-w-0 flex-col gap-0.5 text-[12px] text-muted-foreground">
			{label}
			<span class="relative flex items-center">
				<select {name} bind:value={get, set} class={select}>
					{#each accounts as a (a.id)}
						<option value={a.id} disabled={a.id === other}>{a.name}</option>
					{/each}
				</select>
				<ChevronDown
					size={16}
					strokeWidth={2}
					class="pointer-events-none absolute right-0 text-foreground"
				/>
			</span>
		</label>
		<span
			class="flex shrink-0 flex-col gap-0.5 text-right text-[12px] text-muted-foreground tabular-nums"
		>
			Станет
			<span class="text-[14px] leading-8 font-medium text-foreground">{money(value)}</span>
		</span>
	</div>
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			amountInput?.focus();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>Перевод</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form method="POST" action="?/transfer" use:enhance={submit} class="flex flex-col gap-3.5">
			<!-- Сумма: поле растёт по ширине цифр, значок валюты — следом, приглушённый -->
			<label class={bigAmountRow}>
				<span class="sr-only">Сумма перевода, {currencySymbol(currency())}</span>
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

			{#if quick.length || (from && from.balance > 0)}
				<div class="flex flex-wrap justify-center gap-1.5">
					{#each quick as q (q)}
						<button type="button" class={chip} onclick={() => setAmount(q)}>{money(q)}</button>
					{/each}
					{#if from && from.balance > 0}
						<button type="button" class={chip} onclick={() => setAmount(from.balance)}>Всё</button>
					{/if}
				</div>
			{/if}

			<!-- Откуда и куда: у каждого — каким станет остаток -->
			<div class="relative divide-y divide-popover rounded-[10px] bg-fill">
				{@render account(
					'Откуда',
					'from',
					() => fromId,
					(v) => (fromId = v),
					toId,
					(from?.balance ?? 0) - (amount ?? 0)
				)}
				{@render account(
					'Куда',
					'to',
					() => toId,
					(v) => (toId = v),
					fromId,
					(to?.balance ?? 0) + (amount ?? 0)
				)}
				<button
					type="button"
					aria-label="Поменять счета местами"
					class="absolute top-1/2 right-1.5 -mt-5.5 grid size-11 place-items-center rounded-full bg-fill text-link transition-colors hover:bg-fill-hover sm:-mt-4 sm:size-8"
					onclick={swap}
				>
					<ArrowUpDown size={16} strokeWidth={2} />
				</button>
			</div>

			<p class="-mt-2 min-h-5 text-center text-[12px] text-warn" role="alert">{hint}</p>

			<button
				type="submit"
				disabled={!valid && !sending}
				class="{dialogButton} {sending ? 'pointer-events-none' : ''}"
				style:background-color={sending ? '#004a94' : undefined}
			>
				{label}
			</button>
		</form>
	</Dialog.Content>
</Dialog.Root>
