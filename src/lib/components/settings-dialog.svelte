<script lang="ts">
	/**
	 * Окно настроек по макету: 920 × 720, слева серая
	 * колонка из четырёх разделов, справа раздел. На телефоне — во весь экран:
	 * сначала список разделов, потом раздел со стрелкой «Назад».
	 */
	import type { Component } from 'svelte';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import { SETTINGS_SECTIONS, type SettingsSection } from '$lib/settings';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import { bone, grayButton } from '$lib/ui';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Nfc from '@lucide/svelte/icons/nfc';
	import Send from '@lucide/svelte/icons/send';
	import Settings2 from '@lucide/svelte/icons/settings-2';
	import UserRound from '@lucide/svelte/icons/user-round';
	import X from '@lucide/svelte/icons/x';
	import Account from './settings/account.svelte';
	import ApplePay from './settings/apple-pay.svelte';
	import General from './settings/general.svelte';
	import Telegram from './settings/telegram.svelte';

	const dialog = useSettingsDialog();

	const ICONS: Record<SettingsSection, Component<{ size?: number; strokeWidth?: number }>> = {
		general: Settings2,
		account: UserRound,
		telegram: Send,
		applepay: Nfc
	};

	const current = $derived(
		SETTINGS_SECTIONS.find((item) => item.id === dialog.section) ?? SETTINGS_SECTIONS[0]
	);

	let scroller = $state<HTMLElement | null>(null);

	function go(id: SettingsSection) {
		dialog.section = id;
		dialog.picked = true;
		scroller?.scrollTo({ top: 0 });
	}

	const close =
		'grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 md:size-8';
</script>

<Dialog.Root bind:open={dialog.open}>
	<Dialog.Content
		showCloseButton={false}
		onOpenAutoFocus={(e) => e.preventDefault()}
		class="flex gap-0 overflow-hidden p-0 max-sm:top-0 max-sm:max-h-none max-sm:rounded-none max-sm:pb-0 sm:h-[min(560px,calc(100dvh-48px))] sm:w-[min(760px,calc(100vw-48px))] sm:max-w-none"
	>
		<Dialog.Title class="sr-only">Настройки</Dialog.Title>
		<Dialog.Description class="sr-only">Общие, аккаунт, Telegram и Apple Pay.</Dialog.Description>

		<!-- Разделы: колонка слева, на телефоне — отдельный экран -->
		<nav
			aria-label="Разделы настроек"
			class="{dialog.picked
				? 'max-md:hidden'
				: ''} flex w-full shrink-0 flex-col gap-0.5 overflow-y-auto px-2 py-3 max-md:gap-2 max-md:px-4 max-md:pt-3 md:w-50 md:bg-block"
		>
			<div class="mb-1.5 flex min-h-11 items-center justify-between pl-2.5 max-md:mb-3 md:min-h-8">
				<p
					class="text-[15px] font-semibold max-md:text-[17px] max-md:tracking-[-0.015em]"
					aria-hidden="true"
				>
					Настройки
				</p>
				<Dialog.Close class="{close} md:hidden" aria-label="Закрыть настройки">
					<X size={16} strokeWidth={2} />
				</Dialog.Close>
			</div>
			{#each SETTINGS_SECTIONS as item (item.id)}
				{@const Icon = ICONS[item.id]}
				{@const active = item.id === dialog.section}
				<button
					type="button"
					class="flex min-h-8 items-center gap-2.5 rounded-[8px] px-2.5 text-left text-[14px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 max-md:min-h-11 max-md:rounded-[12px] max-md:bg-block max-md:px-3.5 max-md:font-medium {active
						? 'md:focus-visible:ring-offset-block font-semibold md:bg-primary md:text-primary-foreground md:focus-visible:ring-offset-1'
						: 'font-medium md:hover:bg-fill/60'}"
					aria-current={active ? 'page' : undefined}
					onclick={() => go(item.id)}
				>
					<Icon size={16} strokeWidth={1.75} />
					<span class="flex-1">{item.label}</span>
					<ChevronRight size={16} strokeWidth={2} class="text-muted-foreground md:hidden" />
				</button>
			{/each}
		</nav>

		<!-- Раздел -->
		<main class="{dialog.picked ? '' : 'max-md:hidden'} flex min-w-0 flex-1 flex-col bg-popover">
			<header
				class="flex shrink-0 items-center gap-2 pt-2.5 pr-2.5 pb-1.5 pl-5 max-md:pt-3 max-md:pr-3 max-md:pl-4"
			>
				<button
					type="button"
					class="-ml-3 grid size-11 shrink-0 place-items-center rounded-full text-link outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50 md:hidden"
					aria-label="Назад к разделам"
					onclick={() => (dialog.picked = false)}
				>
					<ChevronLeft size={18} strokeWidth={2} />
				</button>
				<h2 class="flex-1 text-[15px] leading-8 font-semibold max-md:text-[17px] max-md:leading-11">
					{current.label}
				</h2>
				<Dialog.Close class={close} aria-label="Закрыть настройки">
					<X size={16} strokeWidth={2} />
				</Dialog.Close>
			</header>

			<div
				bind:this={scroller}
				class="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-5 max-md:px-4 max-md:pb-[calc(32px+env(safe-area-inset-bottom))]"
			>
				{#if dialog.data}
					{@const data = dialog.data}
					{#if dialog.section === 'general'}
						<General {data} />
					{:else if dialog.section === 'account'}
						<Account {data} />
					{:else if dialog.section === 'telegram'}
						<Telegram {data} />
					{:else}
						<ApplePay {data} />
					{/if}
				{:else if dialog.failed}
					<div
						class="flex flex-col items-center gap-1.5 rounded-[12px] bg-block px-4 py-9 text-center"
						role="alert"
					>
						<h3 class="text-[15px] font-semibold">Не удалось загрузить настройки</h3>
						<p class="mb-2 text-[14px] text-muted-foreground">
							Проверь интернет и попробуй ещё раз.
						</p>
						<button type="button" class={grayButton} onclick={() => dialog.refresh()}>
							Повторить
						</button>
					</div>
				{:else}
					<div class="flex flex-col gap-5" aria-busy="true" aria-label="Загружаем настройки">
						<div class="{bone} h-11 rounded-[12px]"></div>
						<div class="{bone} h-22 rounded-[12px]"></div>
						<div class="{bone} h-11 rounded-[12px]"></div>
					</div>
				{/if}
			</div>
		</main>
	</Dialog.Content>
</Dialog.Root>
