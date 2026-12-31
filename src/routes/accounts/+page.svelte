<script lang="ts">
	/**
	 * Счета. Одна главная цифра — всего на счетах, 96 px,
	 * копейки приглушены; рядом глаз «скрыть суммы». Под ней полоса: где лежат
	 * деньги, цветом типа счёта (наличные, карта, накопления). Дальше список
	 * в серой карточке: суммы в одну колонку, их легко сравнить.
	 *
	 * Главная кнопка — «Перевести». У пустых накоплений вместо числа операций —
	 * «Отложить сумму»: перевод сразу на них. Редкое — в меню «⋯»: сделать
	 * основным, изменить, убрать в архив. Всё без вопросов «Вы уверены?» —
	 * в тосте «Отменить».
	 */
	import { invalidateAll } from '$app/navigation';
	import { DropdownMenu } from 'bits-ui';
	import { enhance, markBusy } from '$lib/busy';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import * as Dialog from '$lib/components/ui/dialog';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import IconPicker from '$lib/components/icon-picker.svelte';
	import { ACCOUNT_ICONS } from '$lib/icon-keys';
	import { toInputAmount } from '$lib/money';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { countryName, currencySymbol, flag } from '$lib/countries';
	import { percentLabel, plural, shares, splitAmount } from '$lib/accounts-view';
	import {
		dialogButton,
		field,
		grayButton,
		iconButton,
		menuContent,
		menuItem,
		primaryButton
	} from '$lib/ui';
	import { HIDE_SUMS_COOKIE } from './hide-sums';
	import TransferDialog from './transfer-dialog.svelte';
	import Eye from '@lucide/svelte/icons/eye';
	import EyeOff from '@lucide/svelte/icons/eye-off';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import X from '@lucide/svelte/icons/x';

	let { data } = $props();
	const money = useMoney();
	const currency = useCurrency();

	type Acc = (typeof data.accounts)[number];
	type AccType = Acc['type'];

	const active = $derived(data.accounts.filter((a) => !a.archived));
	const archived = $derived(data.accounts.filter((a) => a.archived));
	const share = $derived(shares(active));
	const totalParts = $derived(splitAmount(money(data.total)));
	const main = $derived(active.find((a) => a.isDefault));

	const OPS = ['операция', 'операции', 'операций'] as const;
	const MASK = '•••';

	/** Цвет счёта — по типу, как в макете: наличные зелёные, карта синяя, накопления малиновые. */
	const COLOR: Record<AccType, string> = {
		CASH: 'var(--acc-cash)',
		CARD: 'var(--acc-card)',
		SAVINGS: 'var(--acc-save)',
		OTHER: 'var(--soft)'
	};

	// ── Скрыть суммы ───────────────────────────────────────────────────────
	let hidden = $derived(data.hideSums);
	/** Колонка сумм — по самой длинной, чтобы проценты слева от неё стояли ровно. */
	const amountWidth = $derived(
		hidden ? 2.48 : Math.max(0, ...active.map((a) => money(a.balance).length)) * 0.62
	);
	function toggleHidden() {
		hidden = !hidden;
		document.cookie = `${HIDE_SUMS_COOKIE}=${hidden ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
	}

	// ── Перевод ────────────────────────────────────────────────────────────
	let transferOpen = $state(false);
	let transferPreset = $state<{ from?: string; to?: string }>({});
	function openTransfer(preset: { from?: string; to?: string } = {}) {
		transferPreset = preset;
		transferOpen = true;
	}

	/** У пустых накоплений вместо числа операций — «Отложить сумму». */
	const invitesSaving = (a: Acc) => a.type === 'SAVINGS' && a.balance <= 0 && active.length > 1;

	/** Подпись под названием: «124 операции · основной». */
	const subline = (a: Acc) =>
		[plural(a.txCount, OPS), a.isDefault ? 'основной' : ''].filter(Boolean).join(' · ');

	// ── Действия с «Отменить» ──────────────────────────────────────────────
	async function run(action: string, fields: Record<string, string>, fallback: string) {
		const result = await postAction(action, fields);
		if (result.type !== 'success') {
			toast.snack(actionError(result, fallback), { mark: 'warning' });
			return false;
		}
		await invalidateAll();
		return true;
	}

	async function undone(action: string, fields: Record<string, string>) {
		if (await run(action, fields, 'Не получилось отменить'))
			toast.snack('Отменено', { mark: 'check' });
	}

	async function setDefault(a: Acc) {
		const prev = main?.id;
		if (!(await run('setDefault', { id: a.id }, 'Не получилось'))) return;
		toast.snack(`Основной счёт: ${a.name}`, {
			mark: 'check',
			undo: prev ? () => undone('setDefault', { id: prev }) : undefined
		});
	}

	async function archive(a: Acc) {
		if (!(await run('archive', { id: a.id }, 'Не получилось'))) return;
		toast.snack(`Счёт «${a.name}» в архиве`, {
			mark: 'archive',
			undo: () => undone('restore', { id: a.id })
		});
	}

	async function restore(a: Acc, event: MouseEvent) {
		const done = markBusy(event.currentTarget as HTMLElement);
		try {
			if (!(await run('restore', { id: a.id }, 'Не получилось вернуть'))) return;
			toast.snack(`Счёт «${a.name}» снова в списке`, {
				mark: 'check',
				undo: () => undone('archive', { id: a.id })
			});
		} finally {
			done();
		}
	}

	/** Пустой счёт из архива удаляется сразу; «Отменить» заводит его заново. */
	async function remove(a: Acc, event: MouseEvent) {
		const done = markBusy(event.currentTarget as HTMLElement);
		const again = { ...fieldsOf(a), id: '' };
		try {
			if (!(await run('delete', { id: a.id }, 'Не получилось удалить'))) return;
			toast.snack(`Счёт «${a.name}» удалён`, {
				mark: 'trash',
				undo: async () => {
					const id = await saveAgain(again);
					if (id !== null) await undone('archive', { id });
				}
			});
		} finally {
			done();
		}
	}

	// ── Новый счёт и правка ────────────────────────────────────────────────
	const TYPES: { value: AccType; label: string; icon: string }[] = [
		{ value: 'CARD', label: 'Карта', icon: 'card' },
		{ value: 'CASH', label: 'Наличные', icon: 'cash' },
		{ value: 'SAVINGS', label: 'Накопления', icon: 'savings' },
		{ value: 'OTHER', label: 'Другое', icon: 'wallet' }
	];

	type Form = {
		id: string;
		name: string;
		icon: string;
		type: AccType;
		openingBalance: string;
		/** начальный остаток задан в другой стране — здесь его не правим */
		openingElsewhere: string | null;
	};

	let open = $state(false);
	let saving = $state(false);
	let error = $state('');
	let form = $state<Form>(blank());
	let before: Form | null = null;

	function blank(): Form {
		return {
			id: '',
			name: '',
			icon: 'card',
			type: 'CARD',
			openingBalance: '',
			openingElsewhere: null
		};
	}

	function fieldsOf(a: Acc): Form {
		return {
			id: a.id,
			name: a.name,
			icon: a.icon,
			type: a.type,
			openingBalance: a.openingBalance
				? `${a.openingBalance < 0 ? '-' : ''}${toInputAmount(Math.abs(a.openingBalance))}`
				: '',
			openingElsewhere: a.openingElsewhere
		};
	}

	function edit(a?: Acc) {
		form = a ? fieldsOf(a) : blank();
		before = a ? { ...form } : null;
		error = '';
		open = true;
	}

	/** Тип выбрали — иконка следом, пока её не меняли руками. */
	function setType(t: (typeof TYPES)[number]) {
		const auto = TYPES.some((x) => x.icon === form.icon);
		form.type = t.value;
		if (auto) form.icon = t.icon;
	}

	const payload = (f: Form) => ({
		...(f.id ? { id: f.id } : {}),
		name: f.name,
		icon: f.icon,
		type: f.type,
		...(f.openingElsewhere ? {} : { openingBalance: f.openingBalance })
	});

	/** Записать поля заново (отмена правки или удаления). Вернёт id счёта. */
	async function saveAgain(f: Form): Promise<string | null> {
		const result = await postAction('save', payload(f));
		if (result.type !== 'success') {
			toast.snack(actionError(result, 'Не получилось отменить'), { mark: 'warning' });
			return null;
		}
		return String(result.data?.id ?? '');
	}

	const canSave = $derived(form.name.trim().length > 0);
	let nameEl = $state<HTMLInputElement | null>(null);
</script>

<svelte:head><title>Счета · FinTrack</title></svelte:head>

<PageTitle title="Счета" />

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<!-- Главная цифра: целая часть яркая, копейки и значок приглушены -->
	<section class="flex flex-col gap-5 sm:gap-6" aria-label="Общий остаток">
		<div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
			<div class="flex min-w-0 flex-col gap-1">
				<div class="flex items-center gap-1">
					<span class="text-[14px] text-muted-foreground">Всего на счетах</span>
					<button
						type="button"
						aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'}
						aria-pressed={hidden}
						class="{iconButton} text-muted-foreground hover:text-foreground"
						onclick={toggleHidden}
					>
						{#if hidden}<EyeOff size={16} strokeWidth={1.75} />{:else}<Eye
								size={16}
								strokeWidth={1.75}
							/>{/if}
					</button>
				</div>
				<p
					class="text-[44px] leading-none font-semibold tracking-[-0.045em] whitespace-nowrap tabular-nums sm:text-[56px]"
				>
					{#if hidden}
						<span aria-label="Суммы скрыты">{MASK}</span>
					{:else}
						<span>{totalParts[0]}</span><span class="text-soft">{totalParts[1]}</span>
					{/if}
				</p>
			</div>
			<div class="flex gap-2 max-sm:w-full">
				<button type="button" class="{grayButton} max-sm:flex-1" onclick={() => edit()}>
					Добавить счёт
				</button>
				<button
					type="button"
					class="{primaryButton} max-sm:flex-1"
					disabled={active.length < 2}
					onclick={() => openTransfer()}
				>
					Перевести
				</button>
			</div>
		</div>

		<!-- Где лежат деньги: доли счетов цветом их типа -->
		{#if share.size}
			<div
				class="flex h-2 gap-1"
				role="img"
				aria-label="Распределение денег: {active
					.filter((a) => share.has(a.id))
					.map((a) => `${a.name} ${percentLabel(share.get(a.id) ?? 0)}`)
					.join(', ')}"
			>
				{#each active as a (a.id)}
					{@const part = share.get(a.id)}
					{#if part}
						<span
							class="min-w-1.5 basis-0 rounded-full"
							style:flex-grow={part}
							style:background-color={COLOR[a.type]}
							title="{a.name} · {percentLabel(part)}"
						></span>
					{/if}
				{/each}
			</div>
		{/if}
	</section>

	<section class="flex flex-col gap-3" aria-label="Список счетов">
		<ul class="divide-y divide-border overflow-hidden rounded-[12px] bg-block">
			{#each active as a (a.id)}
				{@const part = share.get(a.id)}
				<li class="flex min-h-14 items-center gap-2.5 py-2 pr-1.5 pl-3.5 leading-5 sm:pr-2">
					<span class="grid w-5 shrink-0 place-items-center text-foreground">
						<LineIcon icon={a.icon} size={18} />
					</span>
					<div class="flex min-w-0 flex-1 flex-col">
						<p class="flex min-w-0 items-center gap-2">
							<span class="truncate text-[14px] font-medium">{a.name}</span>
							{#if part}
								<span
									class="size-2 shrink-0 rounded-full"
									style:background-color={COLOR[a.type]}
									aria-hidden="true"
								></span>
							{/if}
						</p>
						{#if invitesSaving(a)}
							<button
								type="button"
								class="-my-3 min-h-11 w-fit text-left text-[12px] font-medium text-link hover:opacity-80 sm:-my-1.5 sm:min-h-7"
								onclick={() => openTransfer({ to: a.id })}
							>
								Отложить сумму
							</button>
						{:else}
							<a
								href="/transactions?m=all&acc={a.id}"
								class="w-fit truncate text-[12px] text-muted-foreground hover:text-foreground"
							>
								{subline(a)}
							</a>
						{/if}
					</div>
					<span
						class="hidden w-16 shrink-0 text-right text-[12px] text-muted-foreground tabular-nums sm:block"
					>
						{part ? percentLabel(part) : ''}
					</span>
					<span
						style:width="{amountWidth}em"
						class="min-w-18 shrink-0 text-right text-[14px] font-medium whitespace-nowrap tabular-nums {a.balance ===
							0 || hidden
							? 'text-muted-foreground'
							: ''}"
					>
						{hidden ? MASK : money(a.balance)}
					</span>

					<DropdownMenu.Root>
						<DropdownMenu.Trigger
							aria-label="Действия со счётом «{a.name}»"
							class="{iconButton} text-muted-foreground hover:text-foreground data-[state=open]:bg-fill data-[state=open]:text-foreground"
						>
							<Ellipsis size={16} strokeWidth={2} />
						</DropdownMenu.Trigger>
						<DropdownMenu.Portal>
							<DropdownMenu.Content align="end" sideOffset={6} class="{menuContent} w-60">
								{#if !a.isDefault}
									<DropdownMenu.Item class={menuItem} onSelect={() => setDefault(a)}>
										Сделать основным
									</DropdownMenu.Item>
								{/if}
								<DropdownMenu.Item class={menuItem} onSelect={() => edit(a)}
									>Изменить</DropdownMenu.Item
								>
								<DropdownMenu.Item
									class={menuItem}
									disabled={a.isDefault}
									onSelect={() => archive(a)}
								>
									<span class="flex flex-col py-1.5">
										Убрать в архив
										{#if a.isDefault}
											<span class="text-[12px] text-muted-foreground">
												Сначала сделай основным другой счёт
											</span>
										{/if}
									</span>
								</DropdownMenu.Item>
							</DropdownMenu.Content>
						</DropdownMenu.Portal>
					</DropdownMenu.Root>
				</li>
			{/each}
		</ul>

		<div class="flex flex-col px-1 text-[12px] text-muted-foreground">
			<p>Основной счёт подставляется в новые операции, в том числе из Telegram.</p>
			<details class="group">
				<summary
					class="inline-flex min-h-11 cursor-pointer list-none items-center text-link sm:min-h-8 [&::-webkit-details-marker]:hidden"
				>
					Как считается остаток
				</summary>
				<p>Начальный остаток + доходы − расходы ± переводы.</p>
			</details>
		</div>
	</section>

	{#if archived.length}
		<details class="group flex flex-col gap-2">
			<summary
				class="inline-flex min-h-11 w-fit cursor-pointer list-none items-center gap-1.5 px-1 text-[15px] font-semibold sm:min-h-8 [&::-webkit-details-marker]:hidden"
			>
				Архив <span class="font-normal text-muted-foreground">{archived.length}</span>
				<ChevronDown
					size={16}
					class="text-muted-foreground transition-transform group-open:rotate-180"
				/>
			</summary>
			<ul class="mt-1 divide-y divide-border overflow-hidden rounded-[12px] bg-block">
				{#each archived as a (a.id)}
					<li class="flex min-h-11 items-center gap-2.5 py-1 pr-1.5 pl-3.5">
						<span class="grid w-5 shrink-0 place-items-center text-muted-foreground">
							<LineIcon icon={a.icon} size={18} />
						</span>
						<span class="min-w-0 flex-1 truncate text-[14px] text-muted-foreground">{a.name}</span>
						<span class="text-[13px] text-muted-foreground tabular-nums">
							{hidden ? MASK : money(a.balance)}
						</span>
						<button
							type="button"
							class="inline-flex min-h-11 items-center px-2.5 text-[14px] text-link hover:opacity-80 sm:min-h-9"
							onclick={(e) => restore(a, e)}
						>
							Вернуть
						</button>
						{#if a.txTotal === 0}
							<button
								type="button"
								class="inline-flex min-h-11 items-center px-2.5 text-[14px] text-muted-foreground hover:text-foreground sm:min-h-9"
								onclick={(e) => remove(a, e)}
							>
								Удалить
							</button>
						{/if}
					</li>
				{/each}
			</ul>
		</details>
	{/if}
</div>

<TransferDialog bind:open={transferOpen} accounts={active} preset={transferPreset} />

<Dialog.Root bind:open>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			nameEl?.focus();
		}}
	>
		<div class="flex items-center justify-between">
			<Dialog.Title>{form.id ? 'Счёт' : 'Новый счёт'}</Dialog.Title>
			<Dialog.Close
				class="-mr-2.5 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:-mr-2 sm:size-8"
				aria-label="Закрыть"
			>
				<X size={16} strokeWidth={2} />
			</Dialog.Close>
		</div>

		<form
			method="POST"
			action="?/save"
			class="flex flex-col gap-3.5"
			use:enhance={({ cancel }) => {
				if (!canSave) return cancel();
				const prev = before;
				const name = form.name.trim();
				saving = true;
				error = '';
				return async ({ result, update }) => {
					saving = false;
					if (result.type === 'failure') {
						error = String(result.data?.message ?? 'Не удалось сохранить');
						return;
					}
					if (result.type === 'success') {
						open = false;
						await update();
						const id = String(result.data?.id ?? '');
						if (prev) {
							toast.snack('Изменения сохранены', {
								mark: 'check',
								undo: async () => {
									if ((await saveAgain(prev)) !== null) {
										await invalidateAll();
										toast.snack('Отменено', { mark: 'check' });
									}
								}
							});
						} else {
							toast.snack(`Счёт «${name}» добавлен`, {
								mark: 'check',
								undo: id ? () => undone('delete', { id }) : undefined
							});
						}
						return;
					}
					if (result.type === 'error') {
						error = 'Не удалось сохранить. Проверь интернет и попробуй ещё раз.';
						return;
					}
					await update();
				};
			}}
		>
			{#if form.id}<input type="hidden" name="id" value={form.id} />{/if}
			<input type="hidden" name="type" value={form.type} />

			<div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4" role="radiogroup" aria-label="Тип счёта">
				{#each TYPES as t (t.value)}
					<button
						type="button"
						role="radio"
						aria-checked={form.type === t.value}
						class="min-h-11 rounded-[8px] px-1 text-[13px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:min-h-9 {form.type ===
						t.value
							? 'bg-foreground text-popover'
							: 'bg-fill text-foreground hover:bg-fill-hover'}"
						onclick={() => setType(t)}
					>
						{t.label}
					</button>
				{/each}
			</div>

			<label class="flex flex-col gap-1.5 text-[12px] text-muted-foreground">
				Название
				<input
					bind:this={nameEl}
					name="name"
					bind:value={form.name}
					maxlength={40}
					autocomplete="off"
					required
					class={field}
				/>
			</label>

			<label class="flex flex-col gap-1.5 text-[12px] text-muted-foreground">
				Начальный остаток, {currencySymbol(currency())}
				<input
					name="openingBalance"
					bind:value={form.openingBalance}
					inputmode="decimal"
					autocomplete="off"
					placeholder="0"
					disabled={!!form.openingElsewhere}
					class="{field} tabular-nums"
				/>
				{#if form.openingElsewhere}
					<span class="text-[12px]">
						Задан в стране {flag(form.openingElsewhere)}
						{countryName(form.openingElsewhere)}. Меняй его, когда будешь там.
					</span>
				{/if}
			</label>

			<div class="flex flex-col gap-1.5">
				<span class="text-[12px] text-muted-foreground">Иконка</span>
				<IconPicker keys={ACCOUNT_ICONS} bind:value={form.icon} />
			</div>

			{#if error}<p class="-mt-2 text-center text-[12px] text-warn" role="alert">{error}</p>{/if}

			<button type="submit" disabled={!canSave || saving} class={dialogButton}>
				{form.id ? 'Сохранить' : 'Добавить счёт'}
			</button>
		</form>
	</Dialog.Content>
</Dialog.Root>
