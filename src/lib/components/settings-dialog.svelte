<script lang="ts">
	/**
	 * Окно настроек (блок shadcn sidebar-13): слева — разделы, справа — страница
	 * раздела с «хлебными крошками». Размером как настройки Claude: почти во
	 * весь экран, но с полями. На телефоне разделы — вкладками сверху.
	 */
	import type { Component } from 'svelte';
	import * as Breadcrumb from '$lib/components/ui/breadcrumb/index.js';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import * as Sidebar from '$lib/components/ui/sidebar/index.js';
	import { Button } from '$lib/components/ui/button';
	import { SETTINGS_SECTIONS, type SettingsSection } from '$lib/settings';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import Database from '@lucide/svelte/icons/database';
	import Globe from '@lucide/svelte/icons/globe';
	import Paintbrush from '@lucide/svelte/icons/paintbrush';
	import Send from '@lucide/svelte/icons/send';
	import SmartphoneNfc from '@lucide/svelte/icons/smartphone-nfc';
	import ShieldCheck from '@lucide/svelte/icons/shield-check';
	import Target from '@lucide/svelte/icons/target';
	import UserRound from '@lucide/svelte/icons/user-round';
	import X from '@lucide/svelte/icons/x';
	import Advisor from './settings/advisor.svelte';
	import ApplePay from './settings/apple-pay.svelte';
	import Appearance from './settings/appearance.svelte';
	import Data from './settings/data.svelte';
	import Profile from './settings/profile.svelte';
	import Region from './settings/region.svelte';
	import Security from './settings/security.svelte';
	import Telegram from './settings/telegram.svelte';

	const dialog = useSettingsDialog();

	const ICONS: Record<SettingsSection, Component<{ size?: number }>> = {
		profile: UserRound,
		appearance: Paintbrush,
		region: Globe,
		telegram: Send,
		applepay: SmartphoneNfc,
		advisor: Target,
		security: ShieldCheck,
		data: Database
	};

	const current = $derived(
		SETTINGS_SECTIONS.find((item) => item.id === dialog.section) ?? SETTINGS_SECTIONS[0]
	);

	let scroller = $state<HTMLElement | null>(null);

	function go(id: SettingsSection) {
		dialog.section = id;
		scroller?.scrollTo({ top: 0 });
	}
</script>

<Dialog.Root bind:open={dialog.open}>
	<Dialog.Content
		showCloseButton={false}
		class="flex h-[min(800px,calc(100dvh-1rem))] w-[min(1120px,calc(100vw-1rem))] max-w-none gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-none md:h-[min(800px,calc(100dvh-4rem))] md:w-[min(1120px,calc(100vw-4rem))]"
	>
		<Dialog.Title class="sr-only">Настройки</Dialog.Title>
		<Dialog.Description class="sr-only">
			Профиль, внешний вид, страна и время, Telegram-бот, Apple Pay, наставник, безопасность и
			данные.
		</Dialog.Description>

		<Sidebar.Provider
			class="settings-nav h-full min-h-0 items-stretch"
			style="--sidebar-width: 15rem"
		>
			<Sidebar.Root collapsible="none" class="hidden border-r border-border md:flex">
				<Sidebar.Header class="px-4 pt-5 pb-1">
					<p class="text-[17px] font-semibold tracking-tight">Настройки</p>
				</Sidebar.Header>
				<Sidebar.Content>
					<Sidebar.Group>
						<Sidebar.GroupContent>
							<Sidebar.Menu class="gap-0.5">
								{#each SETTINGS_SECTIONS as item (item.id)}
									{@const Icon = ICONS[item.id]}
									{@const active = item.id === dialog.section}
									<Sidebar.MenuItem>
										<!-- data-active только у выбранного: сайдбар shadcn ставит его
										     всем пунктам, а стиль срабатывает на само наличие. -->
										<Sidebar.MenuButton
											data-active={active || undefined}
											aria-current={active ? 'page' : undefined}
											class="h-9 px-2.5 text-[13.5px] data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary data-active:hover:text-primary-foreground"
											onclick={() => go(item.id)}
										>
											<Icon />
											<span>{item.label}</span>
										</Sidebar.MenuButton>
									</Sidebar.MenuItem>
								{/each}
							</Sidebar.Menu>
						</Sidebar.GroupContent>
					</Sidebar.Group>
				</Sidebar.Content>
			</Sidebar.Root>

			<main class="flex min-w-0 flex-1 flex-col overflow-hidden bg-popover">
				<header class="flex h-14 shrink-0 items-center gap-2 pr-3 pl-5 md:pl-8">
					<Breadcrumb.Root>
						<Breadcrumb.List>
							<Breadcrumb.Item class="hidden md:block">
								<Breadcrumb.Link
									href="#settings"
									onclick={(e) => (e.preventDefault(), go('profile'))}
								>
									Настройки
								</Breadcrumb.Link>
							</Breadcrumb.Item>
							<Breadcrumb.Separator class="hidden md:block" />
							<Breadcrumb.Item>
								<Breadcrumb.Page>{current.label}</Breadcrumb.Page>
							</Breadcrumb.Item>
						</Breadcrumb.List>
					</Breadcrumb.Root>
					<Dialog.Close>
						{#snippet child({ props })}
							<Button
								{...props}
								variant="ghost"
								size="icon-sm"
								class="ml-auto"
								aria-label="Закрыть"
							>
								<X />
							</Button>
						{/snippet}
					</Dialog.Close>
				</header>

				<!-- телефон: разделы вкладками -->
				<nav
					class="scrollbar-none flex shrink-0 gap-1 overflow-x-auto border-b border-border px-4 pb-2 md:hidden"
					aria-label="Разделы настроек"
				>
					{#each SETTINGS_SECTIONS as item (item.id)}
						<button
							type="button"
							class="h-8 shrink-0 rounded-[8px] px-3 text-[13px] font-medium whitespace-nowrap transition-colors {item.id ===
							dialog.section
								? 'bg-primary text-primary-foreground'
								: 'text-muted-foreground hover:text-foreground'}"
							aria-current={item.id === dialog.section ? 'page' : undefined}
							onclick={() => go(item.id)}
						>
							{item.label}
						</button>
					{/each}
				</nav>

				<div bind:this={scroller} class="min-h-0 flex-1 overflow-y-auto">
					<div class="mx-auto max-w-2xl px-5 pt-4 pb-12 md:px-8 md:pt-2">
						<h2 class="text-[22px] font-semibold tracking-tight">{current.label}</h2>
						<p class="mt-1 text-[13px] leading-5 text-muted-foreground">{current.hint}</p>
						<div class="mt-6">
							{#if dialog.section === 'appearance'}
								<Appearance />
							{:else if dialog.section === 'data'}
								<Data />
							{:else if dialog.data}
								{@const data = dialog.data}
								{#if dialog.section === 'profile'}
									<Profile {data} />
								{:else if dialog.section === 'region'}
									<Region {data} />
								{:else if dialog.section === 'telegram'}
									<Telegram {data} />
								{:else if dialog.section === 'applepay'}
									<ApplePay {data} />
								{:else if dialog.section === 'advisor'}
									<Advisor {data} />
								{:else if dialog.section === 'security'}
									<Security {data} />
								{/if}
							{:else if dialog.failed}
								<div class="grid justify-items-start gap-3 rounded-[12px] bg-block p-4 text-[13px]">
									<p>Не получилось загрузить настройки. Проверь интернет.</p>
									<Button size="sm" variant="outline" onclick={() => dialog.refresh()}>
										Попробовать ещё раз
									</Button>
								</div>
							{:else}
								<div class="grid max-w-md gap-4" aria-busy="true" aria-label="Загрузка">
									<span class="h-5 w-40 skeleton rounded-md"></span>
									<span class="h-4 w-72 skeleton rounded-md"></span>
									<span class="h-8 w-full skeleton rounded-lg"></span>
									<span class="h-8 w-full skeleton rounded-lg"></span>
									<span class="h-8 w-24 skeleton rounded-lg"></span>
								</div>
							{/if}
						</div>
					</div>
				</div>
			</main>
		</Sidebar.Provider>
	</Dialog.Content>
</Dialog.Root>
