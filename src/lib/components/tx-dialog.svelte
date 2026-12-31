<script lang="ts">
	/**
	 * Окно «Операция» — одно на весь сайт: добавить и изменить. Сверху вид
	 * (расход, доход, внесение), крупная сумма, под ней поля списком, как в
	 * настройках iPhone. На телефоне выезжает снизу.
	 *
	 * После каждого действия — тёмный тост снизу с «Отменить»: удаляем без
	 * вопроса «Вы уверены?». Сервер не ответил — окно остаётся открытым,
	 * введённое на месте, в тосте «Повторить».
	 */
	import { untrack, type Snippet } from 'svelte';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { goto, invalidateAll } from '$app/navigation';
	import { enhance, markBusy } from '$lib/busy';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import { useTxDialog, type TxType } from '$lib/tx-dialog.svelte';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { currencySymbol } from '$lib/countries';
	import { amountError as amountProblem, parseAmount } from '$lib/money';
	import { recordedVia, submitLabel } from '$lib/tx-list';
	import { bigAmount, bigAmountRow, dialogButton, fieldGroup, fieldRow } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';

	type Ref = { id: string; name: string; icon: string };

	let {
		categories,
		accounts
	}: {
		categories: (Ref & { kind: 'EXPENSE' | 'INCOME' })[];
		accounts: (Ref & { isDefault: boolean })[];
	} = $props();

	const dialog = useTxDialog();
	const money = useMoney();
	// запись — в валюте страны, где сейчас ведётся учёт
	const currency = useCurrency();

	/** Где живут действия операций — окно открывается с любой страницы. */
	const PAGE = '/transactions';

	const TYPES: { value: TxType; label: string }[] = [
		{ value: 'EXPENSE', label: 'Расход' },
		{ value: 'INCOME', label: 'Доход' },
		{ value: 'DEPOSIT', label: 'Внесение' }
	];

	/** Как плитка перетекает по дорожке — так же, как на «Категориях». */
	const MOTION =
		'duration-[320ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none';

	let error = $state('');
	let form = $state<HTMLFormElement | null>(null);
	let amountEl = $state<HTMLInputElement | null>(null);
	/** Показан тост «Не удалось сохранить» — закрыли окно, убираем и его. */
	let failing = false;

	type Fields = {
		id: string;
		type: TxType;
		amount: string;
		categoryId: string;
		accountId: string;
		toAccountId: string;
		occurredAt: string;
		note: string;
	};
	/** Поля, как они были при открытии: для «Отменить» после правки. */
	let before: Fields | null = null;

	const fields = (): Fields => ({
		id: dialog.id ?? '',
		type: dialog.type,
		amount: dialog.amount,
		categoryId: dialog.type === 'EXPENSE' || dialog.type === 'INCOME' ? dialog.categoryId : '',
		accountId: dialog.accountId,
		toAccountId: dialog.type === 'TRANSFER' ? dialog.toAccountId : '',
		occurredAt: dialog.occurredAt,
		note: dialog.note.trim()
	});

	const unchanged = (a: Fields, b: Fields) =>
		parseAmount(a.amount) === parseAmount(b.amount) &&
		(['type', 'categoryId', 'accountId', 'toAccountId', 'occurredAt', 'note'] as const).every(
			(k) => a[k] === b[k]
		);

	const transfer = $derived(dialog.type === 'TRANSFER');
	const typeIndex = $derived(
		Math.max(
			0,
			TYPES.findIndex((t) => t.value === dialog.type)
		)
	);
	const visibleCategories = $derived(categories.filter((c) => c.kind === dialog.type));
	const amount = $derived(parseAmount(dialog.amount));
	const amountError = $derived(amountProblem(dialog.amount));
	const canSave = $derived(
		amount !== null &&
			!!dialog.accountId &&
			(!transfer || (!!dialog.toAccountId && dialog.toAccountId !== dialog.accountId))
	);
	const title = $derived(
		transfer ? (dialog.id ? 'Перевод' : 'Новый перевод') : dialog.id ? 'Операция' : 'Новая операция'
	);

	const firstOther = (id: string) => accounts.find((a) => a.id !== id)?.id ?? '';

	/** Новая операция сразу с категорией — первой в списке, как в макете. */
	function pickDefaults() {
		if (dialog.id) return;
		if ((dialog.type === 'EXPENSE' || dialog.type === 'INCOME') && !dialog.categoryId) {
			dialog.categoryId = visibleCategories[0]?.id ?? '';
		}
		if (dialog.type === 'TRANSFER' && !dialog.toAccountId) {
			dialog.toAccountId = firstOther(dialog.accountId);
		}
	}

	function setType(t: TxType) {
		if (t === dialog.type) return;
		dialog.type = t;
		dialog.categoryId = '';
		pickDefaults();
	}

	$effect(() => {
		if (dialog.open) {
			untrack(() => {
				error = '';
				pickDefaults();
				before = dialog.id ? fields() : null;
			});
		} else if (failing) {
			failing = false;
			toast.dismiss('snack');
		}
	});

	/** Дата из поля; время записи остаётся прежним. */
	function setDate(value: string) {
		if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
			dialog.occurredAt = value + dialog.occurredAt.slice(10);
		}
	}

	function failed(text: string, retry: () => unknown) {
		failing = true;
		toast.snack(text, {
			mark: 'warning',
			duration: Infinity,
			actions: [{ label: 'Повторить', run: retry }]
		});
	}

	async function refresh(text: string) {
		await invalidateAll();
		toast.snack(text, { mark: 'check' });
	}

	/** «Отменить» после записи: новая операция стирается. */
	async function undoCreate(id: string) {
		const result = await postAction('delete', { id }, PAGE);
		if (result.type === 'success') await refresh('Отменено');
		else toast.snack(actionError(result, 'Не получилось отменить'), { mark: 'warning' });
	}

	/** «Отменить» после правки: поля возвращаются, как были при открытии. */
	async function undoEdit(prev: Fields) {
		const result = await postAction('save', prev, PAGE);
		if (result.type === 'success') await refresh('Отменено');
		else toast.snack(actionError(result, 'Не получилось отменить'), { mark: 'warning' });
	}

	/** «Отменить» после удаления: операция возвращается с тем же id. */
	async function restore(snapshot: unknown) {
		const result = await postAction('restore', { snapshot: JSON.stringify(snapshot) }, PAGE);
		if (result.type === 'success') await refresh('Отменено');
		else toast.snack(actionError(result, 'Не получилось вернуть'), { mark: 'warning' });
	}

	const submit: SubmitFunction = ({ cancel }) => {
		error = '';
		const now = fields();
		if (!canSave) return cancel();
		// ничего не поменяли — просто закрываем, без пустого «Сохранено»
		if (before && unchanged(now, before)) {
			dialog.open = false;
			return cancel();
		}
		const prev = before;
		const sum = money(amount ?? 0);

		return async ({ result }) => {
			if (result.type === 'success') {
				failing = false;
				dialog.open = false;
				await invalidateAll();
				const id = String(result.data?.id ?? '');
				if (prev) {
					toast.snack('Изменения сохранены', { mark: 'check', undo: () => undoEdit(prev) });
				} else {
					toast.snack(`Записано: ${sum}`, {
						mark: 'check',
						undo: id ? () => undoCreate(id) : undefined
					});
				}
			} else if (result.type === 'failure') {
				// ошибка в полях — причина под ними, без тоста
				error = String(result.data?.message ?? 'Проверь поля');
			} else if (result.type === 'redirect') {
				await goto(result.location);
			} else {
				failed('Не удалось сохранить', () => form?.requestSubmit());
			}
		};
	};

	let deleting = false;

	async function remove(event?: MouseEvent) {
		const id = dialog.id;
		if (!id || deleting) return;
		deleting = true;
		error = '';
		const button = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null;
		const release = button ? markBusy(button) : undefined;
		try {
			const result = await postAction('delete', { id }, PAGE);
			if (result.type === 'success') {
				failing = false;
				const snapshot = result.data?.snapshot;
				dialog.open = false;
				await invalidateAll();
				toast.snack('Операция удалена', {
					mark: 'trash',
					undo: snapshot ? () => restore(snapshot) : undefined
				});
			} else if (result.type === 'failure') {
				error = String(result.data?.message ?? 'Не получилось удалить');
			} else {
				failed('Не удалось удалить', () => remove());
			}
		} finally {
			deleting = false;
			release?.();
		}
	}

	const select =
		'min-h-11 max-w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pr-5 text-right text-[16px] font-medium sm:min-h-8 sm:text-[14px] text-foreground outline-none [field-sizing:content] [text-align-last:right] focus-visible:underline';
	const input =
		'min-h-11 min-w-0 bg-transparent text-right text-[16px] font-medium sm:min-h-8 sm:text-[14px] text-foreground outline-none placeholder:font-normal placeholder:text-muted-foreground focus-visible:underline';
	const big = $derived(bigAmount(dialog.amount.length));
</script>

{#snippet picker(name: string, get: () => string, set: (v: string) => void, options: Snippet)}
	<span class="relative flex min-w-0 items-center">
		<select {name} bind:value={get, set} class={select}>
			{@render options()}
		</select>
		<ChevronDown
			size={16}
			strokeWidth={2}
			class="pointer-events-none absolute right-0 text-foreground"
		/>
	</span>
{/snippet}

<Dialog.Root bind:open={dialog.open}>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			// новая — сразу печатать сумму; открытую для просмотра клавиатурой не закрываем
			if (!dialog.id) amountEl?.focus();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>{title}</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form
			bind:this={form}
			method="POST"
			action="{PAGE}?/save"
			class="flex flex-col gap-3.5"
			use:enhance={submit}
		>
			{#if dialog.id}<input type="hidden" name="id" value={dialog.id} />{/if}
			<input type="hidden" name="type" value={dialog.type} />
			<input type="hidden" name="occurredAt" value={dialog.occurredAt} />

			{#if !transfer}
				<!-- Вид операции: светлая плашка перетекает по серой дорожке -->
				<div
					role="radiogroup"
					aria-label="Вид операции"
					class="relative grid grid-cols-3 rounded-full bg-fill p-[3px]"
				>
					<span
						aria-hidden="true"
						class="absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-full bg-thumb shadow-[0_1px_3px_rgba(0,0,0,0.08)] transition-transform {MOTION}"
						style:transform="translateX({typeIndex * 100}%)"
					></span>
					{#each TYPES as t (t.value)}
						<button
							type="button"
							role="radio"
							aria-checked={dialog.type === t.value}
							class="relative min-h-[38px] rounded-full px-1 text-[14px] text-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-[26px] {dialog.type ===
							t.value
								? 'font-semibold'
								: 'font-medium'}"
							onclick={() => setType(t.value)}
						>
							{t.label}
						</button>
					{/each}
				</div>
			{/if}

			<!-- Сумма: поле растёт по ширине цифр, значок валюты — следом, приглушённый -->
			<div class="flex flex-col gap-1">
				<label class={bigAmountRow}>
					<span class="sr-only">Сумма, {currencySymbol(currency())}</span>
					<input
						bind:this={amountEl}
						bind:value={dialog.amount}
						name="amount"
						inputmode="decimal"
						autocomplete="off"
						placeholder="0"
						required
						aria-invalid={amountError ? 'true' : undefined}
						aria-describedby={amountError ? 'tx-amount-error' : undefined}
						class="{big} min-w-[1ch] bg-transparent text-right tabular-nums caret-primary outline-none placeholder:text-soft"
						style:width="{Math.max(1, dialog.amount.length) + 0.15}ch"
					/>
					<span class="{big} shrink-0 text-soft">{currencySymbol(currency())}</span>
				</label>
				{#if amountError}
					<p id="tx-amount-error" class="text-center text-[13px] text-warn">{amountError}</p>
				{/if}
			</div>

			<!-- Поля списком: подпись слева, значение справа -->
			<div class={fieldGroup}>
				{#if transfer}
					<label class="{fieldRow} pr-2">
						Откуда
						{#snippet fromOptions()}
							{#if !accounts.some((a) => a.id === dialog.accountId)}
								<option value={dialog.accountId}>Счёт в архиве</option>
							{/if}
							{#each accounts as a (a.id)}
								<option value={a.id}>{a.name}</option>
							{/each}
						{/snippet}
						{@render picker(
							'accountId',
							() => dialog.accountId,
							(v) => (dialog.accountId = v),
							fromOptions
						)}
					</label>
					<label class="{fieldRow} pr-2">
						Куда
						{#snippet toOptions()}
							{#if dialog.toAccountId && !accounts.some((a) => a.id === dialog.toAccountId)}
								<option value={dialog.toAccountId}>Счёт в архиве</option>
							{/if}
							{#each accounts as a (a.id)}
								<option value={a.id} disabled={a.id === dialog.accountId}>{a.name}</option>
							{/each}
						{/snippet}
						{@render picker(
							'toAccountId',
							() => dialog.toAccountId,
							(v) => (dialog.toAccountId = v),
							toOptions
						)}
					</label>
				{:else}
					{#if dialog.type !== 'DEPOSIT'}
						<label class="{fieldRow} pr-2">
							Категория
							{#snippet categoryOptions()}
								{#if dialog.categoryId && !visibleCategories.some((c) => c.id === dialog.categoryId)}
									<!-- категория операции в архиве: сохраняем её, пока не выбрали другую -->
									<option value={dialog.categoryId}>Категория в архиве</option>
								{/if}
								{#each visibleCategories as c (c.id)}
									<option value={c.id}>{c.name}</option>
								{/each}
								<option value="">Без категории</option>
							{/snippet}
							{@render picker(
								'categoryId',
								() => dialog.categoryId,
								(v) => (dialog.categoryId = v),
								categoryOptions
							)}
						</label>
					{/if}
					<label class="{fieldRow} pr-2">
						Счёт
						{#snippet accountOptions()}
							{#if !accounts.some((a) => a.id === dialog.accountId)}
								<option value={dialog.accountId}>Счёт в архиве</option>
							{/if}
							{#each accounts as a (a.id)}
								<option value={a.id}>{a.name}</option>
							{/each}
						{/snippet}
						{@render picker(
							'accountId',
							() => dialog.accountId,
							(v) => (dialog.accountId = v),
							accountOptions
						)}
					</label>
				{/if}

				<label class="{fieldRow} pr-3">
					Дата
					<input
						type="date"
						required
						value={dialog.occurredAt.slice(0, 10)}
						oninput={(e) => setDate(e.currentTarget.value)}
						class="{input} tabular-nums"
					/>
				</label>

				<label class="{fieldRow} pr-3">
					Комментарий
					<input
						name="note"
						bind:value={dialog.note}
						maxlength={500}
						autocomplete="off"
						placeholder="Необязательно"
						class="{input} flex-1"
					/>
				</label>
			</div>

			{#if error}
				<p class="-mt-2 text-center text-[13px] text-warn" role="alert">{error}</p>
			{:else if dialog.id && dialog.source}
				<p class="-mt-2 text-center text-[12px] text-muted-foreground">
					{recordedVia(dialog.source, dialog.time)}
				</p>
			{:else if dialog.type === 'DEPOSIT'}
				<p class="-mt-2 text-center text-[12px] text-muted-foreground">
					Остаток счёта вырастет, но в доходы и отчёты это не попадёт.
				</p>
			{/if}

			<div class="flex flex-col gap-1">
				<button type="submit" disabled={!canSave} class={dialogButton}>
					{dialog.id ? 'Сохранить' : submitLabel(dialog.type, amount ? money(amount) : null)}
				</button>

				{#if dialog.id}
					<button
						type="button"
						class="-mb-2 inline-flex min-h-11 w-full items-center justify-center rounded-full px-3 text-[13px] font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-8"
						onclick={remove}
					>
						Удалить операцию
					</button>
				{/if}
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
