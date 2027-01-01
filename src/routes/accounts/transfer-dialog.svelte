<script lang="ts">
	/**
	 * Перевод между своими счетами — по макету дизайнера «Окно перевода».
	 *
	 * Сверху крупная сумма: ширину полю задаёт невидимый двойник, поэтому
	 * сумма всегда по центру. Под ней две быстрые суммы и «Всё». Ниже — откуда
	 * и куда: у каждого счёта «Было …» и каким станет остаток. Счёт выбирается
	 * в меню с остатками; выбрал тот, что стоит с другой стороны, — счета
	 * меняются местами. На кнопке — точная сумма или почему перевести нельзя.
	 *
	 * Всё проверяет сервер (finance/transfer.ts). Здесь — ключ попытки:
	 * «Повторить» шлёт тот же, и второй раз деньги не спишутся. Если связь
	 * оборвалась, сначала спрашиваем сервер, прошёл ли перевод, и только потом
	 * пишем «Деньги остались на месте».
	 *
	 * `preset` — с какими счетами открыть: «Отложить сумму» у накоплений
	 * открывает перевод сразу на них. Счёт один — кнопка «Добавить счёт»
	 * закрывает окно и зовёт `onaddaccount`.
	 */
	import { untrack } from 'svelte';
	import { cubicInOut } from 'svelte/easing';
	import type { AnimationConfig } from 'svelte/animate';
	import { Dialog, Select } from 'bits-ui';
	import { invalidateAll } from '$app/navigation';
	import { postAction } from '$lib/action';
	import toast from '$lib/toast.svelte';
	import LineIcon from '$lib/components/line-icon.svelte';
	import { toInputAmount } from '$lib/money';
	import { useCurrency, useMoney } from '$lib/money-context';
	import { currencySymbol } from '$lib/countries';
	import {
		amountCents,
		cleanAmountInput,
		transferLabel,
		transferQuick,
		transferSides
	} from '$lib/accounts-view';

	type Acc = { id: string; name: string; icon: string; balance: number; isDefault: boolean };
	type Side = 'from' | 'to';

	let {
		open = $bindable(false),
		accounts,
		preset = {},
		onaddaccount
	}: {
		open?: boolean;
		/** активные счета */
		accounts: Acc[];
		preset?: { from?: string; to?: string };
		onaddaccount?: () => void;
	} = $props();

	const money = useMoney();
	const currency = useCurrency();
	const symbol = $derived(currencySymbol(currency()));
	const noteId = $props.id();

	let amountText = $state('');
	let fromId = $state('');
	let toId = $state('');
	let busy = $state(false);
	let failed = $state(false);
	/** ответ сервера или что со связью — над кнопкой */
	let problem = $state('');
	let input = $state<HTMLInputElement | null>(null);
	let goButton = $state<HTMLButtonElement | null>(null);
	/** Ключ попытки: тот же при «Повторить», новый — если поменяли сумму или счета. */
	let attempt: { key: string; sig: string } | null = null;
	/** «Добавить счёт» — окно нового счёта откроется, когда это закроется. */
	let addAfterClose = false;

	/**
	 * При открытии — пустая сумма и счета по правилам макета (transferSides).
	 * Только при открытии: обновление данных страницы не сбивает набранное.
	 */
	$effect(() => {
		if (!open) return;
		untrack(() => {
			({ from: fromId, to: toId } = transferSides(accounts, preset));
			amountText = '';
			busy = false;
			failed = false;
			problem = '';
			attempt = null;
		});
	});

	const from = $derived(accounts.find((a) => a.id === fromId));
	const to = $derived(accounts.find((a) => a.id === toId));
	const alone = $derived(accounts.length < 2);
	const cents = $derived(amountCents(amountText));
	const over = $derived(!!from && cents > from.balance);
	/** остатки показываем «после перевода», только если он возможен */
	const moving = $derived(cents > 0 && !over);
	const ready = $derived(!!from && !!to && from.id !== to.id && cents > 0 && !over);
	const quick = $derived(transferQuick(from?.balance ?? 0));
	const label = $derived(
		transferLabel({ alone, busy, failed, cents, balance: from?.balance ?? 0 }, money)
	);
	const note = $derived(problem || (alone ? 'Для перевода нужен второй счёт' : ''));

	function edited() {
		failed = false;
		problem = '';
	}

	/** Только цифры и одна запятая; не та клавиша — поле остаётся как было. */
	function typed(e: Event & { currentTarget: HTMLInputElement }) {
		const el = e.currentTarget;
		const next = cleanAmountInput(el.value) ?? amountText;
		if (el.value !== next) el.value = next;
		if (next !== amountText) {
			amountText = next;
			edited();
		}
	}

	function setAmount(kop: number) {
		amountText = toInputAmount(kop);
		edited();
		input?.focus();
	}

	/** Выбрали счёт, который стоит с другой стороны, — меняем их местами. */
	function choose(side: Side, id: string) {
		const [current, other] = side === 'from' ? [fromId, toId] : [toId, fromId];
		if (!id || id === current) return;
		if (id === other) [fromId, toId] = [toId, fromId];
		else if (side === 'from') fromId = id;
		else toId = id;
		edited();
	}

	/** сколько раз нажали обмен — стрелка каждый раз делает пол-оборота */
	let turns = $state(0);

	function swap() {
		[fromId, toId] = [toId, fromId];
		turns += 1;
		edited();
	}

	/** Строки ключом по счёту: поменяли счета местами — строки переезжают, а не перерисовываются. */
	const rows = $derived([
		{ key: 'from' as Side, a: from },
		{ key: 'to' as Side, a: to }
	]);

	/**
	 * Смена мест: строки перетекают друг через друга. Та, что едет вверх,
	 * чуть уменьшается, тускнеет и ныряет под ту, что едет вниз; та
	 * приподнимается с тенью и проплывает поверх. Тот же ход — при выборе
	 * в меню счёта, который стоял с другой стороны.
	 */
	function cross(_node: Element, { from, to }: { from: DOMRect; to: DOMRect }): AnimationConfig {
		const dy = from.top - to.top;
		if (!dy || matchMedia('(prefers-reduced-motion: reduce)').matches) return { duration: 0 };
		const under = dy > 0;
		return {
			duration: 480,
			easing: cubicInOut,
			css: (t, u) => {
				const arc = Math.sin(Math.PI * t);
				const look = under
					? `scale(${1 - 0.06 * arc}); opacity: ${1 - 0.45 * arc}`
					: `scale(${1 + 0.02 * arc}); box-shadow: 0 ${6 * arc}px ${20 * arc}px rgb(0 0 0 / ${0.16 * arc})`;
				return `z-index: ${under ? 2 : 3}; background: var(--t-cell); transform: translateY(${dy * u}px) ${look}`;
			}
		};
	}

	const newKey = () =>
		globalThis.crypto?.randomUUID?.() ??
		`${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

	async function undo(id: string) {
		const result = await postAction('untransfer', { id });
		if (result.type !== 'success') {
			toast.snack(
				result.type === 'failure'
					? String(result.data?.message ?? 'Не удалось отменить')
					: 'Не удалось отменить. Попробуй ещё раз.',
				{ mark: 'warning' }
			);
			return;
		}
		await invalidateAll();
		toast.snack('Отменено', { mark: 'check' });
	}

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (busy) return;
		if (alone) {
			addAfterClose = true;
			open = false;
			return;
		}
		if (!ready || !from || !to) return;

		const sent = cents;
		const sig = `${from.id}>${to.id}:${sent}`;
		if (attempt?.sig !== sig) attempt = { key: newKey(), sig };
		const key = attempt.key;
		busy = true;
		edited();

		let result = await postAction('transfer', {
			from: from.id,
			to: to.id,
			amount: toInputAmount(sent),
			key
		});

		if (result.type === 'error') {
			// Связь оборвалась или сервер упал — прошёл ли перевод? Спросим по ключу.
			const check = await postAction('transferStatus', { key });
			const id = check.type === 'success' ? check.data?.transferId : null;
			if (id) result = { type: 'success', status: 200, data: { transferId: id } };
			else {
				busy = false;
				failed = true;
				problem =
					check.type === 'success'
						? 'Не удалось перевести. Деньги остались на месте, попробуй ещё раз.'
						: 'Нет связи с сервером. Нажми «Повторить»\u00a0— дважды деньги не спишутся.';
				goButton?.focus();
				return;
			}
		}

		if (result.type === 'redirect') {
			// сессия закончилась — на вход
			location.href = result.location;
			return;
		}
		if (result.type === 'failure') {
			busy = false;
			problem = String(result.data?.message ?? 'Не получилось перевести');
			// остаток мог измениться — покажем свежий
			await invalidateAll();
			return;
		}
		if (result.type !== 'success') return;

		// окно закрываем сразу: остатки на странице обновятся следом
		attempt = null;
		const id = String(result.data?.transferId ?? '');
		busy = false;
		open = false;
		toast.snack(`Переведено ${money(sent)}`, {
			mark: 'check',
			undo: id ? () => undo(id) : undefined
		});
		await invalidateAll();
	}

	/**
	 * На телефоне окно стоит над клавиатурой: её высоту даёт visualViewport.
	 * На компьютере она нулевая.
	 */
	let keyboard = $state(0);
	$effect(() => {
		const vv = open ? window.visualViewport : null;
		if (!vv) return;
		const measure = () => {
			keyboard = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
		};
		measure();
		vv.addEventListener('resize', measure);
		vv.addEventListener('scroll', measure);
		return () => {
			vv.removeEventListener('resize', measure);
			vv.removeEventListener('scroll', measure);
			keyboard = 0;
		};
	});
</script>

{#snippet arrows()}
	<svg width="11" height="11" viewBox="0 0 24 24" stroke-width="2.6" aria-hidden="true">
		<path d="M7 9.5l5-5 5 5M7 14.5l5 5 5-5" />
	</svg>
{/snippet}

{#snippet side(key: Side, a: Acc | undefined)}
	{@const title = key === 'from' ? 'Откуда' : 'Куда'}
	{@const after = a ? a.balance + (moving ? (key === 'from' ? -cents : cents) : 0) : 0}
	<Select.Root
		type="single"
		items={accounts.map((x) => ({ value: x.id, label: x.name }))}
		bind:value={() => (key === 'from' ? fromId : toId), (v) => choose(key, v)}
		disabled={busy || alone}
	>
		<Select.Trigger
			class="transfer-pick"
			aria-label="{title}: {a ? `${a.name}. Сменить счёт` : 'нет счёта'}"
		>
			{#if a}
				<LineIcon icon={a.icon} />
			{:else}
				<svg width="20" height="20" viewBox="0 0 24 24" stroke-width="1.6" aria-hidden="true">
					<path d="M12 5v14M5 12h14" />
				</svg>
			{/if}
			<span class="side-text">
				<span class="side-label">{title}</span>
				<span class="side-name"><span>{a?.name ?? 'Нет счёта'}</span>{@render arrows()}</span>
			</span>
		</Select.Trigger>
		<Select.Portal>
			<Select.Content
				class="transfer-menu"
				side="bottom"
				align="start"
				sideOffset={-4}
				alignOffset={8}
				collisionPadding={8}
			>
				{#each accounts as x (x.id)}
					<Select.Item class="transfer-menu-item" value={x.id} label={x.name}>
						{#snippet children({ selected })}
							<svg
								class="tick"
								class:on={selected}
								width="13"
								height="13"
								viewBox="0 0 24 24"
								stroke-width="2.8"
								aria-hidden="true"
							>
								<path d="M5 12.5l4.5 4.5L19 7.5" />
							</svg>
							<b>{x.name}</b>
							<i>{money(x.balance)}</i>
						{/snippet}
					</Select.Item>
				{/each}
			</Select.Content>
		</Select.Portal>
	</Select.Root>
	{#if a}
		<span class="side-sum">
			<span class="side-when" class:warn={key === 'from' && over}>
				{key === 'from' && over ? 'Доступно' : moving ? `Было ${money(a.balance)}` : 'Сейчас'}
			</span>
			<span>{money(after)}</span>
		</span>
	{/if}
{/snippet}

<Dialog.Root bind:open>
	<Dialog.Portal>
		<Dialog.Overlay class="transfer-scrim" />
		<Dialog.Content
			class="transfer {over ? 'is-over' : ''} {busy ? 'is-busy' : ''} {alone ? 'is-alone' : ''}"
			style="--keyboard: {keyboard}px"
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				input?.focus();
			}}
			onCloseAutoFocus={(e) => {
				if (!addAfterClose) return;
				e.preventDefault();
				addAfterClose = false;
				onaddaccount?.();
			}}
			onEscapeKeydown={(e) => busy && e.preventDefault()}
			onInteractOutside={(e) => busy && e.preventDefault()}
		>
			<form class="body" novalidate onsubmit={submit}>
				<div class="top">
					<Dialog.Title class="transfer-title">Перевод</Dialog.Title>
					<Dialog.Close type="button" class="transfer-close" aria-label="Закрыть" disabled={busy}>
						<svg width="12" height="12" viewBox="0 0 24 24" stroke-width="3" aria-hidden="true">
							<path d="M5 5l14 14M19 5L5 19" />
						</svg>
					</Dialog.Close>
				</div>

				<!-- Сумма: поле во всю ширину невидимого двойника — стоит ровно по центру -->
				<label class="amount" class:long={amountText.length > 10}>
					<span class="amount-box">
						<span class="ghost" aria-hidden="true">{amountText || '0'}</span>
						<input
							bind:this={input}
							value={amountText}
							oninput={typed}
							inputmode="decimal"
							autocomplete="off"
							placeholder="0"
							disabled={busy || alone}
							aria-label="Сумма перевода, {symbol}"
							aria-describedby={noteId}
						/>
					</span>
					<span class="unit">{symbol}</span>
				</label>

				<div class="quick" role="group" aria-label="Быстрая сумма">
					{#each [...quick.map((q) => [money(q), q] as const), ['Всё', from?.balance ?? 0] as const] as [text, kop] (text)}
						<button
							type="button"
							disabled={busy || alone || !from || kop <= 0 || kop > from.balance}
							onclick={() => setAmount(kop)}>{text}</button
						>
					{/each}
				</div>

				<div class="sides">
					<div class="hair" aria-hidden="true"></div>
					{#each rows as row (row.a?.id ?? row.key)}
						<div class="side" animate:cross>
							{@render side(row.key, row.a)}
						</div>
					{/each}
					{#if !alone}
						<button
							type="button"
							class="swap"
							aria-label="Поменять счета местами"
							title="Поменять местами"
							disabled={busy}
							onclick={swap}
						>
							<svg
								width="15"
								height="15"
								viewBox="0 0 24 24"
								stroke-width="2.2"
								aria-hidden="true"
								style="transform: rotate({turns * 180}deg)"
							>
								<path d="M8 4v16M4 16l4 4 4-4M16 20V4M12 8l4-4 4 4" />
							</svg>
						</button>
					{/if}
				</div>

				<p class="note" id={noteId} role="status">{note}</p>

				<button type="submit" class="go" bind:this={goButton} disabled={busy || (!alone && !ready)}>
					{label}
				</button>
			</form>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>

<style>
	/* Размеры, цвета и анимации — из transfer.css дизайнера. Цвета тёмной темы —
	   графитовые, как во всём приложении, вместо синеватых из макета. */
	:global(.transfer),
	:global(.transfer-menu),
	:global(.transfer-scrim) {
		--t-cell: #f2f2f5;
		--t-cell-hover: #e8e8ed;
		--t-hair: #dedee3;
		--t-split: #d3d3d9;
		--t-knob: #ffffff;
		--t-glass: rgb(252 252 253 / 0.9);
		--t-scrim: rgb(0 0 0 / 0.28);
		--t-lift: 0 0 0 0.5px rgb(0 0 0 / 0.12), 0 24px 64px rgb(0 0 0 / 0.24);
		--t-busy: #004a94;
		--t-ease: cubic-bezier(0.32, 0.72, 0, 1);
	}
	:global(.dark .transfer),
	:global(.dark .transfer-menu),
	:global(.dark .transfer-scrim) {
		--t-cell: #303030;
		--t-cell-hover: #3a3a3a;
		--t-hair: #454545;
		--t-split: #454545;
		--t-knob: #4b4b4b;
		--t-glass: rgb(58 58 58 / 0.92);
		--t-scrim: rgb(0 0 0 / 0.56);
		--t-lift: 0 0 0 0.5px rgb(255 255 255 / 0.16), 0 24px 64px rgb(0 0 0 / 0.6);
	}

	/* ---------- окно ---------- */
	:global(.transfer-scrim) {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: var(--t-scrim);
		animation: t-fade 0.2s ease-out;
	}
	:global(.transfer-scrim[data-state='closed']) {
		animation: t-fade-out 0.15s ease-in forwards;
	}
	:global(.transfer) {
		position: fixed;
		z-index: 50;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: 360px;
		max-width: calc(100vw - 32px);
		max-height: calc(100dvh - 32px);
		overflow-y: auto;
		scrollbar-width: none;
		box-sizing: border-box;
		padding: 16px;
		border-radius: 26px;
		background: var(--popover);
		color: var(--foreground);
		box-shadow: var(--t-lift);
		font-size: 14px;
		line-height: 20px;
		outline: none;
		animation: t-in 0.28s var(--t-ease);
	}
	:global(.transfer[data-state='closed']) {
		animation: t-fade-out 0.15s ease-in forwards;
	}
	@keyframes t-in {
		from {
			opacity: 0;
			transform: translate(-50%, -50%) scale(0.96);
		}
	}
	@keyframes t-up {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes t-fade {
		from {
			opacity: 0;
		}
	}
	@keyframes t-fade-out {
		to {
			opacity: 0;
		}
	}

	.body {
		display: flex;
		flex-direction: column;
	}
	.body :global(button) {
		font-family: inherit;
		cursor: pointer;
	}
	.body :global(button:disabled) {
		cursor: not-allowed;
	}
	:global(.transfer :focus-visible) {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	svg,
	:global(.transfer svg) {
		flex: 0 0 auto;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding-left: 4px;
	}
	:global(.transfer-title) {
		margin: 0;
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
	}
	:global(.transfer-close) {
		position: relative;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		padding: 0;
		border: 0;
		border-radius: 14px;
		background: var(--t-cell);
		color: var(--muted-foreground);
	}
	/* нажатие 44 × 44 */
	:global(.transfer-close)::after {
		content: '';
		position: absolute;
		inset: -8px;
	}

	/* ---------- сумма ---------- */
	.amount {
		display: flex;
		align-items: baseline;
		justify-content: center;
		gap: 7px;
		margin: 14px 0 12px;
		font-size: 44px;
		line-height: 52px;
		font-weight: 600;
		letter-spacing: -0.035em;
		font-variant-numeric: tabular-nums;
		cursor: text;
	}
	/* девять цифр с копейками в 44 px не влезают */
	.amount.long {
		font-size: 36px;
	}
	.amount-box {
		position: relative;
	}
	.ghost {
		visibility: hidden;
		white-space: pre;
		padding-right: 0.05em;
	}
	.amount input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--foreground);
		-webkit-text-fill-color: currentColor;
		opacity: 1;
		font: inherit;
		letter-spacing: inherit;
		font-variant-numeric: inherit;
		caret-color: var(--link);
		outline: none;
	}
	.amount input::placeholder {
		color: var(--soft);
		-webkit-text-fill-color: var(--soft);
		opacity: 1;
	}
	.unit {
		color: var(--soft);
	}
	:global(.transfer.is-over) .amount input {
		color: var(--warn);
	}

	.quick {
		align-self: center;
		display: flex;
		height: 28px;
		border-radius: 14px;
		background: var(--t-cell);
	}
	.quick button {
		position: relative;
		min-width: 58px;
		padding: 0 14px;
		border: 0;
		border-radius: 14px;
		background: transparent;
		color: var(--foreground);
		font-size: 13px;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.quick button + button::before {
		content: '';
		position: absolute;
		left: 0;
		top: 7px;
		bottom: 7px;
		width: 1px;
		background: var(--t-split);
	}
	.quick button:disabled {
		opacity: 0.4;
	}

	/* ---------- откуда и куда ---------- */
	.sides {
		position: relative;
		margin-top: 20px;
		border-radius: 14px;
		background: var(--t-cell);
		transition: opacity 0.2s;
	}
	:global(.transfer.is-busy) .sides {
		opacity: 0.5;
	}
	.hair {
		position: absolute;
		z-index: 1;
		left: 46px;
		right: 14px;
		top: 50%;
		height: 1px;
		margin-top: -0.5px;
		background: var(--t-hair);
	}
	.side {
		position: relative;
		border-radius: 14px;
		height: 56px;
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	:global(.transfer-pick) {
		align-self: stretch;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 0 4px 0 14px;
		border: 0;
		border-radius: 14px;
		background: transparent;
		color: var(--foreground);
		text-align: left;
	}
	:global(.transfer-pick[data-state='open']) {
		background: var(--t-cell-hover);
	}
	.side-text {
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.side-label {
		font-size: 12px;
		line-height: 16px;
		color: var(--muted-foreground);
	}
	.side-name {
		display: flex;
		align-items: center;
		gap: 5px;
		font-size: 14px;
		line-height: 20px;
		font-weight: 500;
	}
	.side-name span {
		max-width: 84px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.side-name svg {
		color: var(--muted-foreground);
	}
	:global(.transfer.is-alone) .side-name svg {
		opacity: 0;
	}
	.side-sum {
		flex: 0 0 auto;
		display: flex;
		flex-direction: column;
		padding-right: 14px;
		text-align: right;
		font-size: 14px;
		line-height: 20px;
		font-weight: 500;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.side-when {
		font-size: 12px;
		line-height: 16px;
		font-weight: 400;
		color: var(--muted-foreground);
	}
	.side-when.warn {
		color: var(--warn);
	}

	.swap {
		position: absolute;
		z-index: 4;
		left: 50%;
		top: 50%;
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		margin: -15px 0 0 -8px;
		padding: 0;
		border: 0;
		border-radius: 15px;
		background: var(--t-knob);
		box-shadow:
			0 0 0 0.5px rgb(0 0 0 / 0.08),
			0 2px 8px rgb(0 0 0 / 0.12);
		color: var(--link);
		transition: transform 0.2s var(--t-ease);
	}
	.swap::after {
		content: '';
		position: absolute;
		inset: -7px;
	}
	.swap:active {
		transform: scale(0.92);
	}
	.swap svg {
		transition: transform 0.48s cubic-bezier(0.65, 0, 0.35, 1);
	}

	/* ---------- меню счетов ---------- */
	:global(.transfer-menu) {
		z-index: 60;
		width: 236px;
		max-height: min(232px, var(--bits-select-content-available-height, 232px));
		overflow-y: auto;
		box-sizing: border-box;
		padding: 5px;
		border-radius: 14px;
		background: var(--t-glass);
		-webkit-backdrop-filter: blur(24px) saturate(180%);
		backdrop-filter: blur(24px) saturate(180%);
		box-shadow: var(--t-lift);
		color: var(--foreground);
		outline: none;
	}
	:global(.transfer-menu-item) {
		display: flex;
		align-items: center;
		gap: 7px;
		min-height: 28px;
		padding: 0 10px 0 7px;
		border-radius: 9px;
		font-size: 13px;
		cursor: pointer;
		user-select: none;
		outline: none;
	}
	.tick {
		opacity: 0;
	}
	.tick.on {
		opacity: 1;
	}
	:global(.transfer-menu-item) b {
		flex: 1 1 0;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 400;
	}
	:global(.transfer-menu-item) i {
		font-style: normal;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	/* синяя всегда одна строка: мышь и стрелки двигают одно и то же выделение */
	:global(.transfer-menu-item[data-highlighted]) {
		background: var(--primary);
		color: #ffffff;
	}
	:global(.transfer-menu-item[data-highlighted]) i {
		color: #ffffff;
	}

	/* ---------- сообщение и кнопка ---------- */
	.note {
		margin: 12px 4px 0;
		font-size: 13px;
		line-height: 18px;
		text-align: center;
		text-wrap: balance;
		color: var(--warn);
	}
	.note:empty {
		display: none;
	}
	.go {
		margin-top: 16px;
		height: 36px;
		border: 0;
		border-radius: 18px;
		background: var(--primary);
		color: #ffffff;
		font-size: 14px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.go:disabled {
		background: var(--t-cell);
		color: var(--muted-foreground);
	}
	:global(.transfer.is-busy) .go {
		background: var(--t-busy);
		color: #ffffff;
	}

	@media (hover: hover) {
		:global(.transfer-close:hover),
		.quick button:hover:not(:disabled),
		:global(.transfer-pick:hover:not(:disabled)) {
			background: var(--t-cell-hover);
		}
		.go:hover:not(:disabled) {
			background: var(--primary-hover);
		}
	}

	/* ---------- телефон ---------- */
	@media (max-width: 640px) {
		:global(.transfer) {
			top: auto;
			left: 0;
			right: 0;
			bottom: var(--keyboard, 0px);
			transform: none;
			width: 100%;
			max-width: 100%;
			max-height: calc(100dvh - var(--keyboard, 0px) - 16px);
			padding: 16px 16px max(24px, env(safe-area-inset-bottom));
			border-radius: 26px 26px 0 0;
			animation-name: t-up;
		}
		.quick {
			height: 36px;
			border-radius: 18px;
		}
		.quick button {
			min-width: 72px;
			border-radius: 18px;
		}
		.quick button + button::before {
			top: 10px;
			bottom: 10px;
		}
		.quick button::after {
			content: '';
			position: absolute;
			inset: -4px 0;
		}
		.side {
			height: 60px;
		}
		:global(.transfer-menu-item) {
			min-height: 44px;
			font-size: 14px;
		}
		.go {
			height: 44px;
			border-radius: 22px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.transfer),
		:global(.transfer-scrim) {
			animation: none !important;
		}
		.swap,
		.swap svg {
			transition: none;
		}
	}
</style>
