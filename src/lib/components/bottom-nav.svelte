<script lang="ts">
	/**
	 * Разделы на телефоне — панель внизу экрана. Цвета те же, что у сайдбара:
	 * светлая подложка, выбранный раздел — синяя плитка с белой иконкой. Подписи короткие,
	 * по-английски: в ширину телефона помещаются только такие.
	 */
	import { page } from '$app/state';
	import { NAV, isActive } from '$lib/nav';
	import NavIcon from './nav-icon.svelte';

	const items = NAV.filter((item) => !item.desktopOnly);
	const pathname = $derived(page.url.pathname);

	// Настройки — окно поверх текущей страницы, а не раздел: пункт не
	// подсвечивается, выбранным остаётся раздел, где человек был.
	const activeFor = (href: string) => href !== '/settings' && isActive(pathname, href);
</script>

<nav
	aria-label="Навигация FinTrack"
	class="fixed inset-x-1.5 bottom-1.5 z-30 flex rounded-xl border border-border bg-popover/95 px-1 py-1.5 shadow-[0_8px_30px_-10px_rgba(0,0,0,0.25)] backdrop-blur-md"
>
	{#each items as item (item.href)}
		{@const active = activeFor(item.href)}
		<a
			href={item.href}
			aria-current={active ? 'page' : undefined}
			aria-label={item.label}
			data-spin
			class="flex min-w-0 flex-1 flex-col items-center gap-1 rounded-[10px] py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 {active
				? 'text-foreground'
				: 'text-foreground/60'}"
		>
			<span
				data-spin-target
				class="relative flex size-8 items-center justify-center rounded-[10px] transition-colors {active
					? 'bg-primary text-primary-foreground'
					: ''}"
			>
				<NavIcon name={item.glyph} size={21} />
			</span>
			<span
				class="max-w-full truncate text-[10px] leading-[13px] tracking-[-0.02em] {active
					? 'font-semibold'
					: ''}"
			>
				{item.short}
			</span>
		</a>
	{/each}
</nav>
