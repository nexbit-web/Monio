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
	import AssistantPanel from '$lib/components/assistant/assistant-panel.svelte';
	import { clampWidth, provideAssistant } from '$lib/assistant.svelte';
	import { currentMonthKey, isMonthKey } from '$lib/date';
	import { provideTxDialog } from '$lib/tx-dialog.svelte';
	import { provideSettingsDialog } from '$lib/settings-dialog.svelte';
	import { sectionFromHash } from '$lib/settings';
	import { provideCurrency } from '$lib/money-context';
	import { SIDEBAR_MS, SIDEBAR_SHIFT } from '$lib/nav';
	import Plus from '@lucide/svelte/icons/plus';

	let { children, data } = $props();

	// суммы везде — в валюте страны, где сейчас ведётся учёт
	provideCurrency(() => data.currency);

	const txDialog = provideTxDialog(() => ({
		tz: data.tz,
		defaultAccountId: (data.accounts.find((a) => a.isDefault) ?? data.accounts[0])?.id
	}));

	const settings = provideSettingsDialog();

	/** Месяц, открытый на странице (?m=), — для «Подведи итог декабря». */
	const shownMonth = $derived.by(() => {
		const now = currentMonthKey(data.tz);
		const m = page.url.searchParams.get('m');
		return isMonthKey(m) && m <= now ? m : now;
	});
	const assistant = provideAssistant(() => ({ path: page.url.pathname, month: shownMonth }));
	const firstName = $derived(data.user?.name?.trim().split(/\s+/)[0] || null);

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

	/** Справки в макете нет — она остаётся шириной 1010 px. Остальные страницы
	 *  по макету: до 960 px, по бокам 32 px (на телефоне 16); сверху — хедер страницы. */
	const HELP = ['/help'];

	/**
	 * Пока сайдбар меняет ширину, содержимое страницы сразу держит конечную
	 * ширину: раскладывается один раз и едет целиком, а не пересобирается на
	 * каждом кадре — на таблицах и графиках это и давало рывки. Лишнее справа
	 * на это время обрезаем, после анимации ширина снова «вся».
	 */
	let main = $state<HTMLElement | null>(null);
	let held = $state<number | null>(null);
	let release: ReturnType<typeof setTimeout> | undefined;

	function holdPage(shift: number) {
		if (!main || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		// второе нажатие посреди анимации — от уже обещанной ширины, а не от текущей
		let from = held;
		if (from === null) {
			const style = getComputedStyle(main);
			from = main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
		}
		held = Math.max(0, from + shift);
		clearTimeout(release);
		release = setTimeout(() => (held = null), Math.max(SIDEBAR_MS, ASSISTANT_MS) + 40);
	}

	/** Помощник справа забирает у страницы свою ширину — 380 px или сколько вытянули (уже 900 px он поверх, на весь экран). */
	const ASSISTANT_MS = 420;
	let assistantWasOpen = false;
	$effect(() => {
		const open = assistant.open;
		if (open === assistantWasOpen) return;
		assistantWasOpen = open;
		if (!matchMedia('(min-width: 900px)').matches) return;
		const width = clampWidth(assistant.width, window.innerWidth);
		holdPage(open ? -width : width);
	});

	// Пока грузится следующая страница, отступы уже как у неё — без прыжка.
	const shownPath = $derived(navigating.to?.url.pathname ?? page.url.pathname);
	const help = $derived(HELP.some((p) => shownPath === p || shownPath.startsWith(`${p}/`)));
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
	     рабочая панель. Хедер у каждой страницы свой (ds/page-title), справа —
	     Помощник. У сайдбара свои цвета (.legacy-tokens):
	     в светлой теме прежние, в тёмной — палитра сайдбара Claude. -->
	<div class="flex h-svh bg-panel max-md:pb-19">
		<div class="legacy-tokens contents">
			<AppSidebar
				collapsed={data.sidebarCollapsed}
				country={data.country}
				ontoggle={(collapsing) => holdPage(collapsing ? SIDEBAR_SHIFT : -SIDEBAR_SHIFT)}
			/>
		</div>

		<!-- страница и Помощник рядом: открытый чат сдвигает страницу.
		     Место под полосу прокрутки занято всегда: вкладка с коротким
		     списком (без полосы) не шире вкладки с длинным — не прыгает. -->
		<div class="flex min-w-0 flex-1 overflow-hidden">
			<main
				bind:this={main}
				class="@container/page min-h-0 min-w-0 flex-1 scrollbar-gutter-stable bg-background {held ===
				null
					? 'overflow-auto'
					: 'overflow-x-hidden overflow-y-auto'} {help ? 'p-4 md:p-6' : ''}"
			>
				<div
					class="mx-auto w-full {help
						? 'max-w-252.5'
						: 'max-w-240 px-4 pb-18 text-[14px] leading-5 sm:px-8'}"
					style:width={held === null ? null : `${held}px`}
				>
					{@render children()}
				</div>
			</main>

			<AssistantPanel name={firstName} month={shownMonth} />
		</div>
	</div>

	<!-- телефон: навигация снизу (цвета сайдбара) и кнопка быстрого добавления -->
	<div class="legacy-tokens md:hidden"><BottomNav /></div>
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

<!-- Тостер — тёмная пилюля снизу, одна за раз. -->
<Toaster />
