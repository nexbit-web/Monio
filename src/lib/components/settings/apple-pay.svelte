<script lang="ts">
	/**
	 * Apple Pay: ключ для команд iPhone. Выпускаем — показываем один раз, в
	 * базе остаётся только хеш. Новый ключ отменяет прежний — это единственное
	 * место, где спрашиваем подтверждение: вернуть прежний нельзя.
	 * «Отключить» — с «Отменить».
	 */
	import { postAction } from '$lib/action';
	import * as Dialog from '$lib/components/ui/dialog';
	import { formatDay } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import toast from '$lib/toast.svelte';
	import { dialogButton } from '$lib/ui';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import {
		caption,
		group,
		linkAction,
		note,
		quietAction,
		row,
		rowSub,
		rowText,
		rowTitle,
		save,
		section
	} from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();
	const tz = $derived(data.region.timezone);
	const since = $derived(data.applePay.since ? new Date(data.applePay.since) : null);
	const lastAt = $derived(data.applePay.lastAt ? new Date(data.applePay.lastAt) : null);

	let confirming = $state(false);
	/** Только что выпущенный ключ — виден, пока окно ключа открыто. */
	let fresh = $state<{ token: string; endpoint: string } | null>(null);
	let showKey = $state(false);
	let issuing = $state(false);
	let howto = $state(false);

	async function issue() {
		if (issuing) return;
		issuing = true;
		const result = await postAction('applePayToken', {}, '/settings');
		issuing = false;
		confirming = false;
		if (result.type === 'success' && result.data?.applePay) {
			fresh = result.data.applePay as { token: string; endpoint: string };
			showKey = true;
			await dialog.refresh();
		} else if (result.type === 'redirect') {
			location.href = result.location;
		} else {
			toast.snack('Не удалось выпустить ключ', {
				mark: 'warning',
				actions: [{ label: 'Повторить', run: issue }]
			});
		}
	}

	function revoke() {
		void save(
			dialog,
			'applePayRevoke',
			{},
			{
				success: 'Apple Pay отключён',
				undo: (r) =>
					r.undo
						? save(
								dialog,
								'applePayRestore',
								{ undo: String(r.undo) },
								{
									success: 'Apple Pay снова подключён'
								}
							)
						: undefined
			}
		);
	}

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.snack(`${what} скопирован`, { mark: 'check' });
		} catch {
			toast.snack('Не получилось скопировать. Выдели и скопируй вручную', { mark: 'warning' });
		}
	}

	const STEPS = [
		'Выпусти ключ здесь и скопируй его.',
		'Собери в «Быстрых командах» команду «FinTrack: отправить». Она отправляет оплаты из очереди сюда и удаляет те, что дошли.',
		'Добавь автоматизации. «Транзакция» сохраняет каждую оплату в файл и запускает «отправить», а раз в день «отправить» досылает то, что не ушло без интернета.'
	];
	const small = 'gap-3 pt-4';
	const quiet =
		'-mt-1.5 -mb-2 min-h-11 rounded-full px-3 text-[13px] font-medium text-muted-foreground sm:min-h-8 transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50';
</script>

<div class="flex flex-col gap-5">
	{#if since}
		<section class={section}>
			<h3 class={caption}>Подключение</h3>
			<div class={group}>
				<div class={row}>
					<span class={rowText}>
						<span class={rowTitle}>Подключено</span>
						<span class={rowSub}>
							{lastAt ? `Последняя оплата ${formatDay(lastAt, tz)}` : 'Оплат пока не было'}
						</span>
					</span>
					<button type="button" class={quietAction} onclick={revoke}>Отключить</button>
				</div>
				<div class={row}>
					<span class={rowText}>
						<span class={rowTitle}>Ключ для iPhone</span>
						<span class={rowSub}>Выпущен {formatDay(since, tz)}</span>
					</span>
					<button type="button" class={linkAction} onclick={() => (confirming = true)}>
						Выпустить новый
					</button>
				</div>
			</div>
			<p class={note}>
				Заплатил телефоном, и расход уже записан. Категорию подберёт FinTrack, а бот пришлёт
				карточку, где её можно поправить.
			</p>
		</section>
	{:else}
		<section
			class="flex flex-col items-center gap-1.5 rounded-[12px] bg-block px-4 py-7 text-center"
		>
			<h3 class="text-[15px] font-semibold">Оплаты запишутся сами</h3>
			<p class="mb-2 max-w-100 text-[14px] text-pretty text-muted-foreground">
				Заплатил телефоном, и расход уже в списке. Настроить нужно один раз, минут за десять.
				Подойдёт iOS 17 или новее.
			</p>
			<button
				type="button"
				class="inline-flex h-11 items-center rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-colors outline-none hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring/50 sm:h-9"
				onclick={issue}
				disabled={issuing}
			>
				Подключить
			</button>
		</section>
	{/if}

	<section class="overflow-clip rounded-[12px] bg-block">
		<button
			type="button"
			class="flex min-h-11 w-full items-center gap-2.5 px-3.5 py-1.5 text-left outline-none focus-visible:bg-fill"
			aria-expanded={howto}
			onclick={() => (howto = !howto)}
		>
			<span class={rowText}>
				<span class={rowTitle}>Как настроить iPhone</span>
				<span class={rowSub}>Один раз, минут десять. Нужен iOS 17 или новее</span>
			</span>
			<ChevronDown
				size={16}
				strokeWidth={2}
				class="shrink-0 text-muted-foreground transition-transform {howto ? 'rotate-180' : ''}"
			/>
		</button>
		{#if howto}
			<ol class="border-t border-border pt-1 pb-3">
				{#each STEPS as step, i (i)}
					<li class="flex gap-2.5 px-3.5 py-2 text-[14px]">
						<span class="w-4.5 shrink-0 text-muted-foreground tabular-nums">{i + 1}</span>
						<span class="text-pretty">{step}</span>
					</li>
				{/each}
				<li class="px-3.5 pt-0.5">
					<a
						href="/help#apple-pay"
						class="inline-flex min-h-11 items-center text-[14px] text-link hover:underline sm:min-h-8"
						onclick={() => (dialog.open = false)}
					>
						Пошаговая инструкция с каждым действием
					</a>
				</li>
			</ol>
		{/if}
	</section>
</div>

<!-- Новый ключ отменяет прежний — спрашиваем -->
<Dialog.Root bind:open={confirming}>
	<Dialog.Content showCloseButton={false} class={small}>
		<Dialog.Title class="text-[15px]">Выпустить новый ключ?</Dialog.Title>
		<Dialog.Description class="text-[14px]">
			Прежний сразу перестанет работать, и вернуть его нельзя. Команду на iPhone нужно будет
			обновить.
		</Dialog.Description>
		<button type="button" class={dialogButton} onclick={issue} disabled={issuing}>
			{issuing ? 'Выпускаем…' : 'Выпустить'}
		</button>
		<Dialog.Close class={quiet}>Оставить прежний</Dialog.Close>
	</Dialog.Content>
</Dialog.Root>

<!-- Ключ показываем один раз -->
<Dialog.Root
	bind:open={showKey}
	onOpenChange={(open) => {
		if (!open) fresh = null;
	}}
>
	<Dialog.Content showCloseButton={false} class={small}>
		<Dialog.Title class="text-[15px]">Скопируй ключ сейчас</Dialog.Title>
		<Dialog.Description class="text-[14px]">
			Больше мы его не покажем. Вставь его в команду «FinTrack: отправить» на iPhone.
		</Dialog.Description>
		{#if fresh}
			{@const key = fresh}
			<p class="rounded-[8px] bg-fill p-4 text-[14px] font-medium break-all select-all">
				{key.token}
			</p>
			<p class="-mt-1 text-[12px] text-pretty text-muted-foreground">
				Адрес для команды: <span class="break-all text-foreground select-all">{key.endpoint}</span>
				<button
					type="button"
					class="text-link hover:underline"
					onclick={() => copy(key.endpoint, 'Адрес')}>Скопировать адрес</button
				>
			</p>
			<button type="button" class={dialogButton} onclick={() => copy(key.token, 'Ключ')}>
				Скопировать
			</button>
		{/if}
		<Dialog.Close class={quiet}>Готово</Dialog.Close>
	</Dialog.Content>
</Dialog.Root>
