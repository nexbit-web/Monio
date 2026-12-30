<script lang="ts">
	import '../app.css';
	import favicon from '$lib/assets/favicon.svg';
	import { ModeWatcher } from 'mode-watcher';
	import { navigating, page } from '$app/state';
	import Toaster from '$lib/components/toaster/toaster.svelte';
	import AppSidebar from '$lib/components/app-sidebar.svelte';
	import BottomNav from '$lib/components/bottom-nav.svelte';
	import NavProgress from '$lib/components/nav-progress.svelte';
	import TxDialog from '$lib/components/tx-dialog.svelte';
	import SettingsDialog from '$lib/components/settings-dialog.svelte';
	import { provideTxDialog } from '$lib/tx-dialog.svelte';
	import { provideSettingsDialog } from '$lib/settings-dialog.svelte';
	import { sectionFromHash } from '$lib/settings';
	import { provideCurrency } from '$lib/money-context';
	import Plus from '@lucide/svelte/icons/plus';

	let { children, data } = $props();

	// суммы везде — в валюте страны, где сейчас ведётся учёт
	provideCurrency(() => data.currency);

	const txDialog = provideTxDialog(() => ({
		tz: data.tz,
		defaultAccountId: (data.accounts.find((a) => a.isDefault) ?? data.accounts[0])?.id
	}));

	const settings = provideSettingsDialog();

	/** Ссылки «/settings#telegram» по всему сайту открывают окно настроек, а не
	 *  страницу. Ловим клик раньше роутера SvelteKit — он пропустит отменённый. */
	function openSettingsLink(event: MouseEvent) {
		if (!data.user || event.defaultPrevented || event.button !== 0) return;
		if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
		if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== '_self')) return;
		const url = new URL(link.href);
		if (url.origin !== location.origin || url.pathname !== '/settings') return;
		event.preventDefault();
		settings.show(sectionFromHash(url.hash));
	}

	/** Ctrl/⌘ + запятая — настройки, как в Claude и редакторах. */
	function settingsShortcut(event: KeyboardEvent) {
		if (!data.user || event.key !== ',' || !(event.metaKey || event.ctrlKey) || event.altKey)
			return;
		event.preventDefault();
		settings.show();
	}

	/** Страницы-формы — по центру, 1010 px. Остальные (списки, карточки, графики) —
	 *  на всю ширину панели, с узкими отступами, как таблицы в ClickUp. */
	const CENTERED = ['/help', '/advisor'];
	/** Страницы с карточками — на чёрной подложке в тёмной теме, чтобы карточки
	 *  #111 читались контрастно. */
	const CANVAS = ['/', '/reports', '/accounts'];

	// Пока грузится следующая страница, отступы уже как у неё — без прыжка.
	const shownPath = $derived(navigating.to?.url.pathname ?? page.url.pathname);
	const centered = $derived(CENTERED.some((p) => shownPath === p || shownPath.startsWith(`${p}/`)));
	const canvas = $derived(CANVAS.includes(shownPath));
</script>

<svelte:head>
	<!-- Монета, как в сайдбаре: SVG сам выбирает тёмную или светлую под тему
	     браузера; .ico — для Safari, который SVG-иконки не понимает. -->
	<link rel="icon" href="/favicon.ico" sizes="32x32" />
	<link rel="icon" href={favicon} type="image/svg+xml" />
	<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
</svelte:head>

<svelte:window onclickcapture={openSettingsLink} onkeydown={settingsShortcut} />

<ModeWatcher defaultMode="system" />
<NavProgress />

{#if data.user}
	<!-- Оболочка как у ElevenLabs: слева белый сайдбар с линией по краю, справа
	     рабочая панель. Шапки нет. -->
	<div class="flex h-svh bg-panel max-md:pb-19">
		<AppSidebar collapsed={data.sidebarCollapsed} country={data.country} />

		<div class="flex min-w-0 flex-1 flex-col overflow-hidden">
			<main
				class="min-h-0 flex-1 overflow-auto {centered ? 'p-4 md:p-6' : 'px-4 py-3.5'} {canvas
					? 'bg-canvas'
					: ''}"
			>
				<div class="w-full {centered ? 'mx-auto max-w-252.5' : ''}">
					{@render children()}
				</div>
			</main>
		</div>
	</div>

	<!-- телефон: навигация снизу и кнопка быстрого добавления -->
	<div class="md:hidden"><BottomNav /></div>
	<button
		class="fixed right-4 bottom-22 z-40 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg md:hidden"
		aria-label="Добавить операцию"
		onclick={() => txDialog.show()}
	>
		<Plus class="size-6" />
	</button>

	<TxDialog categories={data.categories} accounts={data.accounts} />
	<SettingsDialog />
{:else}
	{@render children()}
{/if}

<!-- Тосты — сверху посередине окна. -->
<Toaster class="top-3" />
