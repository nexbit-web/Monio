<script lang="ts">
	/**
	 * Apple Pay: токен для команд iPhone. Выпускаем — показываем один раз,
	 * в базе остаётся только хеш. Новый токен отменяет прежний.
	 */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import ActionButton from '$lib/components/action-button.svelte';
	import { formatDay } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import toast from '$lib/toast.svelte';
	import Copy from '@lucide/svelte/icons/copy';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import ApplePayLogo from '$lib/components/apple-pay-logo.svelte';
	import { block, hint, label, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();
	const tz = $derived(data.region.timezone);
	const since = $derived(data.applePay.since ? new Date(data.applePay.since) : null);
	const lastAt = $derived(data.applePay.lastAt ? new Date(data.applePay.lastAt) : null);

	/** Только что выпущенный токен — виден, пока окно открыто. */
	let fresh = $state<{ token: string; endpoint: string } | null>(null);

	async function copy(text: string, what: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(`${what} скопирован`);
		} catch {
			toast.error('Не получилось скопировать — выдели и скопируй вручную');
		}
	}
</script>

<section class={block}>
	<div>
		<h3 class="{title} flex items-center gap-2"><ApplePayLogo size={18} /> Оплаты iPhone</h3>
		<p class={hint}>
			Заплатил телефоном — расход уже записан. Команда на iPhone присылает сумму и магазин, FinTrack
			подбирает категорию, а бот присылает карточку, где её можно поправить.
		</p>
	</div>

	<div class="grid max-w-xl gap-3 text-[13px]">
		{#if fresh}
			<div class="grid gap-3 rounded-[12px] border border-primary/30 bg-primary/5 p-4">
				<p>
					Скопируй токен в команду «FinTrack: отправить». <b>Он показывается один раз</b> — потеряешь,
					выпусти новый.
				</p>
				{#each [{ name: 'Токен', value: fresh.token }, { name: 'Адрес', value: fresh.endpoint }] as row (row.name)}
					<div>
						<span class={label}>{row.name}</span>
						<div class="flex items-center gap-2">
							<code
								class="min-w-0 flex-1 rounded-[8px] bg-background px-2.5 py-1.5 font-mono text-[12px] break-all select-all"
								>{row.value}</code
							>
							<Button
								variant="outline"
								size="icon-sm"
								aria-label="Скопировать {row.name.toLowerCase()}"
								onclick={() => copy(row.value, row.name)}
							>
								<Copy />
							</Button>
						</div>
					</div>
				{/each}
			</div>
		{/if}

		{#if since}
			<div class="flex items-center gap-3 rounded-[10px] bg-block px-3 py-2">
				<span class="size-2 shrink-0 rounded-full bg-[#34c759]"></span>
				<span class="min-w-0 flex-1">
					<span class="font-medium">Подключено</span>
					<span class="text-muted-foreground"> · токен от {formatDay(since, tz)}</span>
					<span class="block text-[12px] text-muted-foreground">
						{lastAt ? `последняя оплата ${formatDay(lastAt, tz)}` : 'оплат пока не было'}
					</span>
				</span>
				<ActionButton
					action="/settings?/applePayRevoke"
					id="token"
					label="Отключить"
					variant="ghost"
					confirmText="Отключить Apple Pay? Токен перестанет работать, команда на iPhone будет получать ошибку, пока не вставишь новый."
					success="Отключено"
					ondone={() => {
						fresh = null;
						return dialog.refresh();
					}}
				>
					Отключить
				</ActionButton>
			</div>
		{:else}
			<p class="text-muted-foreground">Не подключено.</p>
		{/if}

		<form
			method="POST"
			action="/settings?/applePayToken"
			use:enhance={({ cancel }) => {
				if (
					since &&
					!confirm(
						'Выпустить новый токен? Старый сразу перестанет работать — его нужно будет заменить в команде на iPhone.'
					)
				)
					cancel();
				return async ({ result, update }) => {
					if (result.type === 'success' && result.data?.applePay) {
						fresh = result.data.applePay as { token: string; endpoint: string };
						await dialog.refresh();
					} else if (result.type === 'redirect') {
						await update();
					} else {
						toast.error('Не получилось выпустить токен, попробуй ещё раз');
					}
				};
			}}
		>
			<Button type="submit" size="sm" variant={since ? 'outline' : 'default'} class="w-fit">
				<KeyRound />
				{since ? 'Выпустить новый токен' : 'Выпустить токен'}
			</Button>
		</form>
	</div>
</section>

<section class={block}>
	<div>
		<h3 class={title}>Как настроить iPhone</h3>
		<p class={hint}>Один раз, минут десять. Нужен iOS 17 или новее.</p>
	</div>
	<ol class="grid max-w-xl list-decimal gap-1.5 pl-5 text-[13px]">
		<li>Выпусти токен здесь и скопируй его.</li>
		<li>
			Собери в «Быстрых командах» команду «FinTrack: отправить»: она отправляет оплаты из очереди
			сюда и удаляет те, что дошли.
		</li>
		<li>
			Добавь автоматизации: «Транзакция» сохраняет каждую оплату в файл и зовёт «отправить», а раз в
			день «отправить» досылает то, что не ушло без интернета.
		</li>
	</ol>
	<a href="/help#apple-pay" class="w-fit text-[13px] font-medium text-link hover:underline">
		Пошаговая инструкция с каждым действием →
	</a>
</section>
