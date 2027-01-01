<script lang="ts">
	/**
	 * Счета по макету дизайнера «Счета» (размеры — из accounts.css, цвета —
	 * токены приложения, тёмная тема графитовая).
	 *
	 * Сверху «Всего на счетах» 32/600 и глазик: он прячет все суммы. Рядом
	 * «Добавить счёт» (белая капсула) и «Перевести» — синяя, одна на странице.
	 * Ниже таблица: счёт, доля (шкала и процент, у пустого — «Отложить сумму»),
	 * пришло и ушло в этом месяце, остаток, «···». Нажимается вся строка — она
	 * открывает «Операции» с фильтром по счёту. Под таблицей — архив.
	 *
	 * Всё применяется сразу и 8 секунд отменяется в тосте. Вопрос — только
	 * когда удаляют счёт с операциями: окно предлагает архив. Что на счёте
	 * есть операции, решает сервер: он мог узнать о записи из Telegram раньше.
	 *
	 * Вид — по ширине самой страницы (рядом может быть открыт Помощник):
	 * уже 760 — без шкалы и названия месяца, 600 и уже — строка в два этажа.
	 */
	import { invalidateAll } from '$app/navigation';
	import { AlertDialog, Dialog, DropdownMenu } from 'bits-ui';
	import { actionError, postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { toInputAmount } from '$lib/money';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { currencySymbol } from '$lib/countries';
	import { monthPrep } from '$lib/date';
	import {
		ACCOUNT_TYPES,
		cleanAmountInput,
		deleteDialog,
		nameTaken,
		opsLabel,
		percentLabel,
		shares
	} from '$lib/accounts-view';
	import { HIDE_SUMS_COOKIE } from './hide-sums';
	import TransferDialog from './transfer-dialog.svelte';

	let { data } = $props();
	const money = useMoney();
	const currency = useCurrency();

	type Acc = (typeof data.accounts)[number];
	type AccType = Acc['type'];

	const active = $derived(data.accounts.filter((a) => !a.archived));
	const archived = $derived(data.accounts.filter((a) => a.archived));
	const share = $derived(shares(active));
	const main = $derived(active.find((a) => a.isDefault));
	const monthWord = $derived(monthPrep(data.month));
	const symbol = $derived(currencySymbol(currency()));

	/** Иконки — из макета (Ionicons), толщина линии 32 на 512. */
	const TYPE_PATH: Partial<Record<AccType, string>> = {
		CARD: 'M48 144a56 56 0 0 1 56-56h304a56 56 0 0 1 56 56v224a56 56 0 0 1-56 56H104a56 56 0 0 1-56-56zM48 192h416M128 320h48v20h-48z',
		CASH: 'M85.3 128h341.3a42.7 42.7 0 0 1 42.7 42.7v170.7a42.7 42.7 0 0 1-42.7 42.7H85.3a42.7 42.7 0 0 1-42.7-42.7V170.7a42.7 42.7 0 0 1 42.7-42.7zM309.3 256a53.3 53.3 0 1 1-106.7 0a53.3 53.3 0 0 1 106.7 0M128 256h.2M384 256h.2',
		SAVINGS:
			'M234.7 362.7h64v42.7a21.3 21.3 0 0 0 21.3 21.3h42.7a21.3 21.3 0 0 0 21.3-21.3v-64a67.4 67.4 0 0 0 42.7-42.7h21.3a21.3 21.3 0 0 0 21.3-21.3v-42.7a21.3 21.3 0 0 0-21.3-21.3h-21.3a106.7 106.7 0 0 0-42.7-85.3V64a85.3 85.3 0 0 0-68.3 34.1l-6.4 8.5H234.7a128 128 0 0 0-128 128v21.3a106.7 106.7 0 0 0 42.7 85.3v64a21.3 21.3 0 0 0 21.3 21.3h42.7a21.3 21.3 0 0 0 21.3-21.3zM341.3 213.3h.2M42.7 170.7v21.3a42.7 42.7 0 0 0 42.7 42.7h21.3'
	};
	const EYE = 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0';

	// ── Скрыть суммы ───────────────────────────────────────────────────────
	const MASK = '•••';
	let hidden = $derived(data.hideSums);
	const hide = (text: string) => (hidden ? MASK : text);
	/** В таблице суммы всегда с двумя знаками: «370,00 €». */
	const full = (kop: number) => money(kop, { fixed: true });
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

	let archiveOpen = $state(false);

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
		removeOpen = false;
		if (!(await run('archive', { id: a.id }, 'Не получилось убрать в архив'))) return;
		toast.snack(`Счёт «${a.name}» в архиве`, {
			mark: 'archive',
			undo: () => undone('restore', { id: a.id, undo: '1' })
		});
	}

	async function restore(a: Acc) {
		if (!(await run('restore', { id: a.id }, 'Не получилось вернуть'))) return;
		toast.snack(`Счёт «${a.name}» снова в списке`, {
			mark: 'check',
			undo: () => undone('archive', { id: a.id })
		});
	}

	// ── Удаление ───────────────────────────────────────────────────────────
	let removeOpen = $state(false);
	let removeBusy = $state(false);
	let removing = $state<{ id: string; own: number; kept: number; was: Acc } | null>(null);
	/** Счёт в окне — свежий: после ответа сервера данные страницы обновились. */
	const removeAcc = $derived(
		removing ? (data.accounts.find((a) => a.id === removing!.id) ?? removing.was) : null
	);
	const removeText = $derived(
		removing && removeAcc
			? deleteDialog(removeAcc, removing, (k) => (hidden ? MASK : money(k)))
			: null
	);
	let safeButton = $state<HTMLButtonElement | null>(null);

	function openRemove(a: Acc, own: number, kept: number) {
		removing = { id: a.id, own, kept, was: a };
		removeOpen = true;
	}

	/** Счёт без операций удаляется сразу, с операциями — сначала окно. */
	function askRemove(a: Acc) {
		if (a.own + a.transfers) openRemove(a, a.own, a.transfers);
		else void erase(a, 0);
	}

	/** `seen` — сколько операций человек видел в окне; сервер нашёл больше — окно с его числами. */
	async function erase(a: Acc, seen: number) {
		if (removeBusy) return;
		removeBusy = true;
		const result = await postAction('delete', { id: a.id, seen: String(seen) });
		removeBusy = false;
		const confirm =
			result.type === 'failure'
				? (result.data?.confirm as { own: number; kept: number } | undefined)
				: undefined;
		if (confirm) {
			openRemove(a, confirm.own, confirm.kept);
			await invalidateAll();
			return;
		}
		if (result.type !== 'success') {
			toast.snack(actionError(result, 'Не получилось удалить'), { mark: 'warning' });
			return;
		}
		removeOpen = false;
		await invalidateAll();
		toast.snack(`Счёт «${a.name}» удалён`, {
			mark: 'trash',
			undo: () => undone('undelete', { id: a.id })
		});
	}

	// ── Новый счёт и изменение ─────────────────────────────────────────────
	type Draft = { id: string; name: string; type: AccType; opening: string };

	let editorOpen = $state(false);
	let draft = $state<Draft>({ id: '', name: '', type: 'CARD', opening: '' });
	/** Где стоит плашка переключателя типа; −1 — у «Другого», пункта для него нет. */
	const typeIndex = $derived(ACCOUNT_TYPES.findIndex((t) => t.value === draft.type));
	/** Каким счёт был до изменения — для «Отменить». */
	let before: Acc | null = null;
	let saving = $state(false);
	let saveError = $state('');
	let serverNameError = $state('');
	let nameEl = $state<HTMLInputElement | null>(null);

	const taken = $derived(editorOpen && nameTaken(draft.name, data.accounts, draft.id));
	const nameNote = $derived(taken ? 'Такой счёт уже есть' : serverNameError);
	const canSave = $derived(draft.name.trim().length > 0 && !taken);

	const balanceText = (kop: number) => `${kop < 0 ? '−' : ''}${toInputAmount(Math.abs(kop))}`;

	function edit(a?: Acc) {
		before = a ?? null;
		draft = a
			? { id: a.id, name: a.name, type: a.type, opening: hidden ? MASK : balanceText(a.balance) }
			: { id: '', name: '', type: 'CARD', opening: '' };
		saveError = '';
		serverNameError = '';
		editorOpen = true;
	}

	/** В поле остатка — только цифры и запятая, два знака после неё; лишнее не печатается. */
	function typedOpening(e: Event & { currentTarget: HTMLInputElement }) {
		const el = e.currentTarget;
		const v = cleanAmountInput(el.value);
		if (v === null) el.value = draft.opening;
		else draft.opening = el.value = v;
	}

	async function save(e: SubmitEvent) {
		e.preventDefault();
		if (!canSave || saving) return;
		const d = { ...draft, name: draft.name.trim() };
		const prev = before;
		// ничего не поменяли — просто закрываем, без запроса и без «Изменения сохранены»
		if (prev && d.name === prev.name && d.type === prev.type) {
			editorOpen = false;
			return;
		}
		const first = !active.length;
		saving = true;
		saveError = '';
		const result = await postAction('save', {
			...(d.id ? { id: d.id } : { openingBalance: d.opening }),
			name: d.name,
			type: d.type
		});
		saving = false;
		if (result.type === 'failure') {
			const message = String(result.data?.message ?? 'Не удалось сохранить');
			if (result.data?.field === 'name') serverNameError = message;
			else saveError = message;
			return;
		}
		if (result.type !== 'success') {
			saveError = 'Не удалось сохранить. Проверь интернет и попробуй ещё раз.';
			return;
		}
		editorOpen = false;
		await invalidateAll();
		if (prev) {
			toast.snack('Изменения сохранены', {
				mark: 'check',
				undo: () => undone('save', { id: prev.id, name: prev.name, type: prev.type })
			});
		} else {
			const id = String(result.data?.id ?? '');
			// первый счёт сразу основной, а основной не удаляется — его «Отменить» нет
			toast.snack(`Счёт «${d.name}» добавлен`, {
				mark: 'check',
				undo: id && !first ? () => undone('delete', { id, seen: '0' }) : undefined
			});
		}
	}
</script>

<svelte:head><title>Счета · FinTrack</title></svelte:head>

<PageTitle title="Счета" />

{#snippet accIcon(a: Acc)}
	{#if TYPE_PATH[a.type]}
		<svg
			class="i"
			width="20"
			height="20"
			viewBox="0 0 512 512"
			stroke-width="32"
			aria-hidden="true"
		>
			<path d={TYPE_PATH[a.type]} />
		</svg>
	{:else}
		<LineIcon icon={a.icon} size={20} />
	{/if}
{/snippet}

{#snippet dotsIcon()}
	<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
		<g fill="currentColor"
			><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle
				cx="19"
				cy="12"
				r="1.9"
			/></g
		>
	</svg>
{/snippet}

{#snippet closeIcon()}
	<svg class="i" width="12" height="12" viewBox="0 0 24 24" stroke-width="3" aria-hidden="true">
		<path d="M5 5l14 14M19 5L5 19" />
	</svg>
{/snippet}

{#snippet menu(a: Acc, old: boolean)}
	<DropdownMenu.Root>
		<DropdownMenu.Trigger class="dots" aria-label="Действия со счётом «{a.name}»">
			{@render dotsIcon()}
		</DropdownMenu.Trigger>
		<DropdownMenu.Portal>
			<DropdownMenu.Content class="acc-menu" align="end" sideOffset={2} collisionPadding={12}>
				{#if old}
					<DropdownMenu.Item class="acc-menu-item" onSelect={() => restore(a)}>
						Вернуть из архива
					</DropdownMenu.Item>
				{:else}
					<DropdownMenu.Item class="acc-menu-item" onSelect={() => openTransfer({ to: a.id })}>
						Перевести сюда
					</DropdownMenu.Item>
					{#if !a.isDefault}
						<DropdownMenu.Item class="acc-menu-item" onSelect={() => setDefault(a)}>
							Сделать основным
						</DropdownMenu.Item>
					{/if}
					<DropdownMenu.Item class="acc-menu-item" onSelect={() => edit(a)}
						>Изменить</DropdownMenu.Item
					>
					{#if !a.isDefault}
						<DropdownMenu.Item class="acc-menu-item" onSelect={() => archive(a)}>
							Убрать в архив
						</DropdownMenu.Item>
					{/if}
				{/if}
				<DropdownMenu.Separator class="acc-menu-line" />
				<!-- основной подставляется в новые операции: его нельзя ни убрать, ни удалить -->
				{#if a.isDefault}
					<p class="acc-menu-note">Основной счёт нельзя удалить. Сначала сделай основным другой.</p>
				{:else}
					<DropdownMenu.Item class="acc-menu-item danger" onSelect={() => askRemove(a)}>
						Удалить счёт
					</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Portal>
	</DropdownMenu.Root>
{/snippet}

{#snippet row(a: Acc, i: number, old: boolean)}
	{@const part = old ? undefined : share.get(a.id)}
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<tr class="row" class:gray={i % 2 === 0} class:old class:zero={!a.balance} role="row">
		<th scope="row" role="rowheader" class="c-op">
			<a
				class="open"
				href="/transactions?m=all&acc={a.id}"
				aria-label="{a.name}{hidden ? '' : `, ${full(a.balance)}`}. Открыть операции по счёту"
			>
				{@render accIcon(a)}
				<span class="what">
					<span class="line">
						<span class="name">{a.name}</span>
						{#if a.isDefault}<span class="note">основной</span>{/if}
					</span>
					<span class="sub">{a.isDefault ? 'Основной · ' : ''}{opsLabel(a.ops)}</span>
				</span>
			</a>
		</th>
		<td class="c-share" role="cell">
			{#if part}
				<span class="share">
					<span class="track"><span style:width="{part * 100}%"></span></span>
					{percentLabel(part)}
				</span>
			{:else if !old && !a.balance && active.length > 1}
				<button type="button" class="fund" onclick={() => openTransfer({ to: a.id })}>
					Отложить сумму
				</button>
			{/if}
		</td>
		<td class="c-flow" role="cell">
			{old ? '' : a.came ? hide(money(a.came, { sign: true, fixed: true })) : '–'}
		</td>
		<td class="c-flow" role="cell">
			{old ? '' : a.gone ? hide(`−${full(a.gone)}`) : '–'}
		</td>
		<td class="c-sum" role="cell">
			<span class="sum">{hide(full(a.balance))}</span>
			<span class="sub">{part ? percentLabel(part) : ''}</span>
		</td>
		<td class="c-menu" role="cell">{@render menu(a, old)}</td>
	</tr>
{/snippet}

<div class="accounts">
	{#if active.length}
		<section class="top" aria-label="Общий остаток">
			<div>
				<div class="label">
					Всего на счетах
					<button
						type="button"
						class="eye"
						aria-label={hidden ? 'Показать суммы' : 'Скрыть суммы'}
						title={hidden ? 'Показать суммы' : 'Скрыть суммы'}
						aria-pressed={hidden}
						onclick={toggleHidden}
					>
						<svg
							class="i"
							width="16"
							height="16"
							viewBox="0 0 24 24"
							stroke-width="1.7"
							aria-hidden="true"
						>
							<path d={hidden ? `${EYE}M4 4l16 16` : EYE} />
						</svg>
					</button>
				</div>
				<p class="total">{hide(full(data.total))}</p>
			</div>
			<div class="acts">
				<button type="button" class="white" onclick={() => edit()}>
					<svg
						class="i"
						width="14"
						height="14"
						viewBox="0 0 24 24"
						stroke-width="2"
						aria-hidden="true"
					>
						<path d="M12 5v14M5 12h14" />
					</svg>
					Добавить счёт
				</button>
				<button type="button" class="blue" onclick={() => openTransfer()}>
					<svg
						class="i"
						width="15"
						height="15"
						viewBox="0 0 24 24"
						stroke-width="2"
						aria-hidden="true"
					>
						<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />
					</svg>
					Перевести
				</button>
			</div>
		</section>

		<!-- роли — явно: на телефоне таблица display:block, и без них читалка
		     теряет строки (так просит макет) -->
		<!-- svelte-ignore a11y_no_redundant_roles -->
		<table class="list" role="table" aria-label="Счета">
			<!-- svelte-ignore a11y_no_redundant_roles -->
			<thead role="rowgroup">
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<tr role="row">
					<th scope="col" role="columnheader" class="c-op">Счёт</th>
					<th scope="col" role="columnheader" class="c-share">Доля</th>
					<th scope="col" role="columnheader" class="c-flow">
						Пришло<span class="wide">{' '}в {monthWord}</span>
					</th>
					<th scope="col" role="columnheader" class="c-flow">
						Ушло<span class="wide">{' '}в {monthWord}</span>
					</th>
					<th scope="col" role="columnheader" class="c-sum">Остаток</th>
					<th scope="col" role="columnheader" class="c-menu"><span class="sr">Действия</span></th>
				</tr>
			</thead>
			<!-- svelte-ignore a11y_no_redundant_roles -->
			<tbody role="rowgroup">
				{#each active as a, i (a.id)}{@render row(a, i, false)}{/each}
			</tbody>
		</table>
		<p class="foot">Основной счёт подставляется в новые операции, в том числе из Telegram.</p>
	{:else}
		<div class="none" role="status">
			<strong>Счетов пока нет</strong>
			<span>Добавь карту, наличные или накопления, и здесь появятся остатки.</span>
			<button type="button" class="blue" onclick={() => edit()}>Добавить счёт</button>
		</div>
	{/if}

	{#if archived.length}
		<section class="archive" aria-label="Архив">
			<button
				type="button"
				class="archive-toggle"
				aria-expanded={archiveOpen}
				aria-controls="old-accounts"
				onclick={() => (archiveOpen = !archiveOpen)}
			>
				<svg
					class="i"
					width="12"
					height="12"
					viewBox="0 0 24 24"
					stroke-width="2.4"
					aria-hidden="true"
				>
					<path d="M9 5l7 7-7 7" />
				</svg>
				Архив<span>{archived.length}</span>
			</button>
			{#if archiveOpen}
				<!-- svelte-ignore a11y_no_redundant_roles -->
				<table class="list" id="old-accounts" role="table" aria-label="Счета в архиве">
					<colgroup>
						<col />
						<col class="c-share" />
						<col class="c-flow" />
						<col class="c-flow" />
						<col class="c-sum" />
						<col class="c-menu" />
					</colgroup>
					<!-- svelte-ignore a11y_no_redundant_roles -->
					<tbody role="rowgroup">
						{#each archived as a, i (a.id)}{@render row(a, i, true)}{/each}
					</tbody>
				</table>
				<p class="foot">
					Эти деньги не входят в общую сумму, а счета не предлагаются в новых операциях.
				</p>
			{/if}
		</section>
	{/if}
</div>

<TransferDialog
	bind:open={transferOpen}
	accounts={active}
	preset={transferPreset}
	onaddaccount={() => edit()}
/>

<!-- Новый счёт и изменение -->
<Dialog.Root bind:open={editorOpen}>
	<Dialog.Portal>
		<Dialog.Overlay class="acc-scrim" />
		<Dialog.Content
			class="acc-sheet"
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				nameEl?.focus();
			}}
		>
			<form class="sheet-body" novalidate onsubmit={save}>
				<div class="sheet-top">
					<Dialog.Title class="acc-sheet-title">
						{draft.id ? 'Изменить счёт' : 'Новый счёт'}
					</Dialog.Title>
					<Dialog.Close type="button" class="acc-sheet-close" aria-label="Закрыть"
						>{@render closeIcon()}</Dialog.Close
					>
				</div>

				<div class="types" role="group" aria-label="Тип счёта">
					<!-- плашка переезжает к нажатому, как в окне операции; у «Другого» её нет -->
					{#if typeIndex >= 0}
						<span class="knob" aria-hidden="true" style:transform="translateX({typeIndex * 100}%)"
						></span>
					{/if}
					{#each ACCOUNT_TYPES as t (t.value)}
						<button
							type="button"
							aria-pressed={draft.type === t.value}
							onclick={() => (draft.type = t.value)}>{t.label}</button
						>
					{/each}
				</div>

				<label class="field">
					Название
					<input
						bind:this={nameEl}
						bind:value={draft.name}
						oninput={() => (serverNameError = '')}
						maxlength={40}
						autocomplete="off"
						aria-invalid={nameNote ? true : undefined}
						aria-describedby="acc-name-note"
					/>
					<small id="acc-name-note" role="status">{nameNote}</small>
				</label>

				<label class="field">
					<span>
						{draft.id
							? `Остаток, ${symbol} (меняется через операции)`
							: `Начальный остаток, ${symbol}`}
					</span>
					<input
						value={draft.opening}
						oninput={typedOpening}
						inputmode="decimal"
						autocomplete="off"
						placeholder="0"
						disabled={!!draft.id}
					/>
				</label>

				{#if saveError}<p class="sheet-error" role="alert">{saveError}</p>{/if}

				<button type="submit" class="go" disabled={!canSave || saving}>
					{draft.id ? 'Сохранить' : 'Добавить счёт'}
				</button>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<!-- Удалить счёт с операциями: безопасный вариант — синий, фокус на нём -->
<AlertDialog.Root bind:open={removeOpen}>
	<AlertDialog.Portal>
		<AlertDialog.Overlay class="acc-scrim" />
		<AlertDialog.Content
			class="acc-sheet"
			interactOutsideBehavior="close"
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				safeButton?.focus();
			}}
		>
			{#if removeText && removeAcc}
				<div class="sheet-top remove-top">
					<AlertDialog.Title class="acc-sheet-title">{removeText.title}</AlertDialog.Title>
					<AlertDialog.Cancel class="acc-sheet-close" aria-label="Закрыть">
						{@render closeIcon()}
					</AlertDialog.Cancel>
				</div>
				<AlertDialog.Description class="remove-text">
					{#if removeText.text}<span class="remove-lead">{removeText.text}</span>{/if}
					<span class="remove-hint">{removeText.hint}</span>
				</AlertDialog.Description>
				<div class="sheet-acts">
					<button
						type="button"
						class="go"
						bind:this={safeButton}
						disabled={removeBusy}
						onclick={() => (removeAcc.archived ? (removeOpen = false) : archive(removeAcc))}
					>
						{removeText.safe}
					</button>
					<button
						type="button"
						class="danger"
						disabled={removeBusy}
						onclick={() => removing && erase(removeAcc, removing.own + removing.kept)}
					>
						{removeText.danger}
					</button>
				</div>
			{/if}
		</AlertDialog.Content>
	</AlertDialog.Portal>
</AlertDialog.Root>

<style>
	/* Размеры — из accounts.css дизайнера. Цвета — токены приложения;
	   полосы, наведение и красный — как в макете, тёмные — графитовые. */
	.accounts {
		--stripe: rgb(0 0 0 / 0.038);
		--hover: rgb(0 0 0 / 0.085);
		padding-top: 20px;
	}
	:global(.dark) .accounts {
		--stripe: rgb(255 255 255 / 0.075);
		--hover: rgb(255 255 255 / 0.14);
	}
	.accounts button {
		font: inherit;
		color: inherit;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}
	.accounts :focus-visible,
	.accounts :global(.dots:focus-visible) {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.i {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}

	/* ---------- сумма и кнопки ---------- */
	.top {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 16px;
		margin-bottom: 24px;
	}
	.label {
		display: flex;
		align-items: center;
		gap: 4px;
		height: 24px;
		font-size: 13px;
		color: var(--muted-foreground);
	}
	.accounts .eye {
		position: relative;
		width: 24px;
		height: 24px;
		border-radius: 12px;
		display: grid;
		place-items: center;
	}
	.eye::after {
		content: '';
		position: absolute;
		inset: -10px;
	}
	.accounts .eye:hover {
		background: var(--pill-on);
		color: var(--foreground);
	}
	.total {
		margin: 0;
		font-size: 32px;
		line-height: 38px;
		font-weight: 600;
		letter-spacing: -0.03em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.acts {
		display: flex;
		gap: 8px;
	}
	.accounts .white,
	.accounts .blue {
		height: 32px;
		padding: 0 14px 0 12px;
		border-radius: 16px;
		font-size: 13px;
		font-weight: 500;
		white-space: nowrap;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		transition: background-color 0.15s;
	}
	.accounts .white {
		background: var(--pill);
		box-shadow: var(--pill-ring);
	}
	.accounts .white:hover {
		background: var(--pill-on);
	}
	.accounts .blue {
		background: var(--primary);
		color: #fff;
	}
	.accounts .blue:hover {
		background: var(--primary-hover);
	}

	/* ---------- таблица ---------- */
	.list {
		width: 100%;
		table-layout: fixed;
		border-collapse: separate;
		border-spacing: 0;
		font-size: 14px;
		line-height: 20px;
	}
	th,
	td {
		padding: 0;
		text-align: left;
		font-weight: 400;
	}
	/* остальное — название */
	.c-share {
		width: 19%;
	}
	.c-flow {
		width: 16%;
	}
	.c-sum {
		width: 15%;
	}
	.c-menu {
		width: 44px;
	}
	/* ширина 16 % и ещё отступ 20, как на листе размеров */
	th.c-flow,
	td.c-flow {
		box-sizing: content-box;
		text-align: right;
		padding-right: 20px;
	}
	th.c-sum,
	td.c-sum {
		text-align: right;
	}
	/* названия колонок прилипают под хедером (44) */
	thead th {
		position: sticky;
		top: 44px;
		z-index: 3;
		height: 28px;
		background: var(--background);
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
		box-shadow: 0 1px 0 var(--border);
	}
	/* фон шире колонок на 12 — под ним не просвечивают полосы строк */
	thead th:first-child {
		box-shadow:
			0 1px 0 var(--border),
			-12px 0 0 var(--background);
	}
	thead th:last-child {
		box-shadow:
			0 1px 0 var(--border),
			12px 0 0 var(--background);
	}
	thead th + th:not(.c-menu)::before {
		content: '';
		position: absolute;
		left: -10px;
		top: 7px;
		height: 14px;
		width: 1px;
		background: var(--line-strong);
	}
	.list tbody::before {
		content: '';
		display: block;
		height: 6px;
	}

	/* строка: серая, белая, серая… Нажимается вся */
	.row {
		position: relative;
	}
	.row td {
		height: 44px;
		color: var(--muted-foreground);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.open {
		width: 100%;
		min-height: 44px;
		display: flex;
		align-items: center;
		gap: 12px;
		color: var(--foreground);
		text-decoration: none;
		outline: none;
	}
	.open::after {
		content: '';
		position: absolute;
		inset: 0 -12px;
		border-radius: 8px;
	}
	.row.gray .open::after {
		background: var(--stripe);
	}
	.row:hover .open::after {
		background: var(--hover);
	}
	.accounts .open:focus-visible {
		outline: none;
	}
	.open:focus-visible::after {
		outline: 2px solid var(--link);
		outline-offset: -2px;
	}
	.what {
		flex: 1 1 0;
		min-width: 0;
		padding-right: 20px;
	}
	.line {
		display: flex;
		gap: 10px;
		min-width: 0;
		white-space: nowrap;
	}
	.name {
		flex: 0 0 auto;
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
		font-weight: 500;
	}
	.note {
		flex: 0 1 auto;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--muted-foreground);
	}
	.sub {
		display: none;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	.sum {
		display: flex;
		justify-content: flex-end;
		font-weight: 500;
		color: var(--foreground);
	}
	.row.zero .sum,
	.row.old .sum,
	.row.old .open {
		color: var(--muted-foreground);
	}
	.share {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.track {
		width: 72px;
		height: 4px;
		border-radius: 2px;
		background: var(--line-strong);
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		border-radius: 2px;
		background: var(--primary);
	}
	.accounts .fund {
		position: relative;
		z-index: 1;
		height: 28px;
		margin-left: -10px;
		padding: 0 10px;
		border-radius: 14px;
		white-space: nowrap;
		color: var(--link);
		font-size: 13px;
		font-weight: 500;
	}
	.accounts .fund:hover {
		background: var(--hover);
	}

	/* ---------- «···» ---------- */
	.row .c-menu {
		position: relative;
		z-index: 1;
		text-align: right;
	}
	.accounts :global(.dots) {
		position: relative;
		width: 28px;
		height: 28px;
		margin-right: -6px;
		padding: 0;
		border: 0;
		border-radius: 14px;
		background: transparent;
		color: inherit;
		display: inline-grid;
		place-items: center;
		vertical-align: middle;
		cursor: pointer;
	}
	.accounts :global(.dots:hover),
	.accounts :global(.dots[data-state='open']) {
		background: var(--hover);
		color: var(--foreground);
	}

	.foot {
		margin: 12px 0 0;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}

	/* ---------- архив ---------- */
	.archive {
		margin-top: 28px;
	}
	.accounts .archive-toggle {
		position: relative;
		height: 28px;
		margin-left: -8px;
		padding: 0 10px 0 8px;
		border-radius: 14px;
		font-size: 13px;
		font-weight: 500;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.archive-toggle::after {
		content: '';
		position: absolute;
		inset: -8px 0;
	}
	.accounts .archive-toggle:hover {
		background: var(--stripe);
	}
	.archive-toggle span {
		color: var(--muted-foreground);
		font-weight: 400;
	}
	.archive-toggle .i {
		transition: transform 0.2s;
	}
	.archive-toggle[aria-expanded='true'] .i {
		transform: rotate(90deg);
	}

	/* ---------- счетов нет ---------- */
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
	.accounts .none button {
		margin-top: 12px;
		padding: 0 14px;
	}

	/* ---------- узкая страница: рядом открыт Помощник ---------- */
	@container page (max-width: 760px) {
		.wide,
		.track {
			display: none;
		}
		.c-share {
			width: 9%;
		}
		.c-flow {
			width: 15%;
		}
		.c-sum {
			width: 14%;
		}
		.what {
			padding-right: 12px;
		}
	}
	/* хедер уже 640 — второй строкой нет, но кнопка Помощника опускает его до 46 */
	@container page (max-width: 640px) {
		thead th {
			top: 46px;
		}
	}
	/* ---------- телефон: строка в два этажа ---------- */
	@container page (max-width: 600px) {
		.accounts {
			padding-top: 16px;
		}
		.acts {
			width: 100%;
		}
		.accounts .acts button {
			flex: 1 1 0;
			height: 44px;
			border-radius: 22px;
			font-size: 14px;
		}
		.list,
		.list tbody {
			display: block;
		}
		.list tbody::before,
		.list thead,
		.c-share,
		.c-flow,
		.note {
			display: none;
		}
		.row {
			display: flex;
		}
		.row .c-op {
			flex: 1 1 0;
			min-width: 0;
		}
		.row .c-sum {
			flex: 0 0 auto;
			width: auto;
			height: 52px;
			display: flex;
			flex-direction: column;
			justify-content: center;
		}
		.row .c-menu {
			flex: 0 0 40px;
			width: 40px;
			height: 52px;
			display: grid;
			place-items: center end;
		}
		.open {
			height: 52px;
		}
		.open::after {
			inset: 0 -8px;
		}
		.what {
			padding-right: 8px;
		}
		.sub {
			display: block;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.accounts :global(.dots)::after {
			content: '';
			position: absolute;
			inset: -8px;
		}
		.accounts .none button {
			height: 44px;
			border-radius: 22px;
			padding: 0 18px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.archive-toggle .i {
			transition: none;
		}
	}

	/* ---------- меню счёта (в портале) ---------- */
	:global(.acc-menu) {
		--danger: #c9252d;
		z-index: 50;
		width: 212px;
		box-sizing: border-box;
		padding: 5px;
		border-radius: 14px;
		background: var(--menu);
		color: var(--foreground);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.12),
			0 24px 64px rgb(0 0 0 / 0.24);
		outline: none;
		transform-origin: var(--bits-dropdown-menu-content-transform-origin);
		animation: acc-menu-in 0.16s cubic-bezier(0.32, 0.72, 0, 1);
	}
	:global(.dark .acc-menu) {
		--danger: #ff6961;
		box-shadow:
			0 0 0 0.5px rgb(255 255 255 / 0.16),
			0 24px 64px rgb(0 0 0 / 0.6);
	}
	@keyframes acc-menu-in {
		from {
			opacity: 0;
			transform: scale(0.96);
		}
	}
	:global(.acc-menu-item) {
		display: flex;
		align-items: center;
		min-height: 28px;
		padding: 0 10px;
		border-radius: 9px;
		font-size: 13px;
		line-height: 18px;
		cursor: default;
		user-select: none;
		outline: none;
	}
	:global(.acc-menu-item[data-highlighted]) {
		background: var(--primary);
		color: #fff;
	}
	:global(.acc-menu-item.danger) {
		color: var(--danger);
	}
	:global(.acc-menu-item.danger[data-highlighted]) {
		background: #d92d35;
		color: #fff;
	}
	:global(.acc-menu-line) {
		height: 0;
		margin: 5px 10px;
		border-top: 0.5px solid var(--line-strong);
	}
	:global(.acc-menu-note) {
		margin: 0;
		padding: 5px 10px 7px;
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	@media (max-width: 640px) {
		:global(.acc-menu-item) {
			min-height: 44px;
			font-size: 14px;
		}
	}

	/* ---------- окна: новый счёт и удаление ---------- */
	:global(.acc-sheet),
	:global(.acc-scrim) {
		--s-cell: #f2f2f5;
		--s-cell-hover: #e8e8ed;
		--s-knob: #ffffff;
		--s-scrim: rgb(0 0 0 / 0.28);
		--s-lift: 0 0 0 0.5px rgb(0 0 0 / 0.12), 0 24px 64px rgb(0 0 0 / 0.24);
		--danger: #c9252d;
	}
	:global(.dark .acc-sheet),
	:global(.dark .acc-scrim) {
		--s-cell: #303030;
		--s-cell-hover: #3a3a3a;
		--s-knob: #4b4b4b;
		--s-scrim: rgb(0 0 0 / 0.56);
		--s-lift: 0 0 0 0.5px rgb(255 255 255 / 0.16), 0 24px 64px rgb(0 0 0 / 0.6);
		--danger: #ff6961;
	}
	:global(.acc-scrim) {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: var(--s-scrim);
		animation: acc-fade 0.2s ease-out;
	}
	:global(.acc-scrim[data-state='closed']) {
		animation: acc-fade-out 0.15s ease-in forwards;
	}
	:global(.acc-sheet) {
		position: fixed;
		z-index: 50;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: 360px;
		max-width: calc(100vw - 32px);
		max-height: calc(100dvh - 32px);
		overflow-y: auto;
		box-sizing: border-box;
		padding: 16px;
		border-radius: 26px;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: var(--s-lift);
		font-size: 14px;
		line-height: 20px;
		outline: none;
		animation: acc-in 0.28s cubic-bezier(0.32, 0.72, 0, 1);
	}
	:global(.acc-sheet[data-state='closed']) {
		animation: acc-fade-out 0.15s ease-in forwards;
	}
	@keyframes acc-in {
		from {
			opacity: 0;
			transform: translate(-50%, -50%) scale(0.96);
		}
	}
	@keyframes acc-up {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes acc-fade {
		from {
			opacity: 0;
		}
	}
	@keyframes acc-fade-out {
		to {
			opacity: 0;
		}
	}
	/* :where — чтобы размер и жирность кнопок окна не перебивались */
	:global(.acc-sheet) :where(button) {
		font-family: inherit;
		cursor: pointer;
		border: 0;
		padding: 0;
	}
	:global(.acc-sheet) :where(button:disabled) {
		cursor: not-allowed;
	}
	:global(.acc-sheet :focus-visible) {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.sheet-body {
		display: flex;
		flex-direction: column;
	}
	.sheet-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	:global(.acc-sheet-title) {
		margin: 4px 0 0;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	:global(.acc-sheet-close) {
		position: relative;
		flex: 0 0 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 14px;
		display: grid;
		place-items: center;
		background: var(--s-cell);
		color: var(--muted-foreground);
		cursor: pointer;
	}
	/* нажатие 44 × 44 */
	:global(.acc-sheet-close)::after {
		content: '';
		position: absolute;
		inset: -8px;
	}
	:global(.acc-sheet-close:hover) {
		background: var(--s-cell-hover);
	}
	.types {
		position: relative;
		display: flex;
		margin-top: 14px;
		padding: 3px;
		border-radius: 18px;
		background: var(--s-cell);
	}
	.types button {
		position: relative;
		flex: 1 1 0;
		min-height: 30px;
		border-radius: 15px;
		background: transparent;
		color: var(--foreground);
		font-size: 13px;
		font-weight: 500;
	}
	/* пункты равной ширины — плашка в треть дорожки едет на свою ширину за шаг */
	.types .knob {
		position: absolute;
		top: 3px;
		bottom: 3px;
		left: 3px;
		width: calc((100% - 6px) / 3);
		border-radius: 15px;
		background: var(--s-knob);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.08),
			0 1px 4px rgb(0 0 0 / 0.12);
		transition: transform 320ms cubic-bezier(0.32, 0.72, 0, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		.types .knob {
			transition: none;
		}
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin-top: 14px;
		font-size: 12px;
		line-height: 20px;
		color: var(--muted-foreground);
	}
	.field input {
		height: 36px;
		box-sizing: border-box;
		padding: 0 12px;
		border: 0;
		border-radius: 10px;
		background: var(--s-cell);
		color: var(--foreground);
		font: inherit;
		font-size: 14px;
		line-height: 20px;
		outline: none;
	}
	.field input::placeholder {
		color: var(--muted-foreground);
	}
	.field input:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	.field input:disabled {
		opacity: 0.6;
	}
	.field small {
		font-size: 12px;
		line-height: 16px;
		color: var(--danger);
	}
	.field small:empty {
		display: none;
	}
	.sheet-error {
		margin: 12px 4px 0;
		font-size: 12px;
		line-height: 16px;
		color: var(--danger);
		text-align: center;
	}
	.go,
	.danger {
		height: 36px;
		border-radius: 18px;
		font-size: 14px;
		font-weight: 600;
		transition: background-color 0.15s;
	}
	.go {
		background: var(--primary);
		color: #fff;
	}
	.go:hover:not(:disabled) {
		background: var(--primary-hover);
	}
	.go:disabled {
		background: var(--pill-on);
		color: var(--muted-foreground);
	}
	.sheet-body .go {
		margin-top: 14px;
	}
	.danger {
		background: var(--s-cell);
		color: var(--danger);
	}
	.danger:hover:not(:disabled) {
		background: var(--s-cell-hover);
	}
	.danger:disabled {
		opacity: 0.6;
	}
	.remove-top {
		padding-left: 4px;
	}
	:global(.remove-text) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 8px 4px 0 0;
		padding-left: 4px;
		text-wrap: pretty;
	}
	.remove-hint {
		color: var(--muted-foreground);
	}
	.sheet-acts {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 18px;
	}

	@media (max-width: 640px) {
		:global(.acc-sheet) {
			top: auto;
			bottom: 0;
			left: 0;
			transform: none;
			width: 100%;
			max-width: 100%;
			padding: 16px 16px max(24px, env(safe-area-inset-bottom));
			border-radius: 26px 26px 0 0;
			animation-name: acc-up;
		}
		.go,
		.danger {
			height: 44px;
			border-radius: 22px;
		}
		.types {
			border-radius: 22px;
		}
		.types button,
		.types .knob {
			min-height: 38px;
			border-radius: 19px;
		}
		/* мельче нельзя: iPhone приблизит страницу */
		.field input {
			height: 44px;
			font-size: 16px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		:global(.acc-sheet),
		:global(.acc-scrim),
		:global(.acc-menu) {
			animation: none;
		}
	}
</style>
