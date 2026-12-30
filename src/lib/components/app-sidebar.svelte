<script lang="ts">
	/**
	 * Сайдбар как у ElevenLabs: белая колонка с линией справа. Выбранный раздел —
	 * синяя плашка (единственный акцентный цвет, --primary) с белым текстом.
	 *
	 * Сверху — логотип с названием и кнопка «свернуть». Под ними — переключатель
	 * страны учёта (на месте выбора проекта у ElevenLabs): весь сайт показывает
	 * записи только этой страны, в её валюте. Дальше «Новая операция», «Обзор» и
	 * разделы группами с подписью. Внизу — справка и настройки.
	 *
	 * Свёрнутый — узкая колонка из иконок с подсказками сбоку. Иконки стоят на
	 * том же месте в обоих видах, поэтому при сворачивании подписи просто
	 * уезжают под край. Состояние — в cookie, сервер сразу отдаёт нужную ширину.
	 * Ctrl/⌘ + B — свернуть или развернуть.
	 *
	 * На телефоне сайдбара нет — разделы в нижней панели (bottom-nav).
	 */
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { mergeProps } from 'bits-ui';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { NAV_GROUPS, NAV_SYSTEM, SIDEBAR_COOKIE, isActive, type NavItem } from '$lib/nav';
	import { useTxDialog } from '$lib/tx-dialog.svelte';
	import { countryName, currencyOf, currencySymbol } from '$lib/countries';
	import { enhance, markBusy } from '$lib/busy';
	import toast from '$lib/toast.svelte';
	import * as Tooltip from '$lib/components/ui/tooltip/index.js';
	import { Kbd, KbdGroup } from '$lib/components/ui/kbd/index.js';
	import CountryPicker from './country-picker.svelte';
	import Logo from './logo.svelte';
	import NavIcon from './nav-icon.svelte';
	import SidebarIcon from './sidebar-icon.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import ChevronsUpDown from '@lucide/svelte/icons/chevrons-up-down';

	let {
		collapsed: initial = false,
		country
	}: {
		/** свёрнут ли — из cookie */
		collapsed?: boolean;
		/** страна, где сейчас ведётся учёт */
		country: string;
	} = $props();

	const txDialog = useTxDialog();
	const pathname = $derived(page.url.pathname);

	// Настройки — окно поверх текущей страницы, а не раздел: пункт не
	// подсвечивается, выбранным остаётся раздел, где человек был.
	const activeFor = (href: string) => href !== '/settings' && isActive(pathname, href);

	let collapsed = $derived(initial);

	function toggle() {
		collapsed = !collapsed;
		document.cookie = `${SIDEBAR_COOKIE}=${collapsed ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`;
	}

	function shortcut(event: KeyboardEvent) {
		if (event.key.toLowerCase() !== 'b' || !(event.metaKey || event.ctrlKey)) return;
		if (event.altKey || event.shiftKey || event.defaultPrevented) return;
		if (event.target instanceof HTMLElement && event.target.isContentEditable) return;
		event.preventDefault();
		toggle();
	}

	// Клавиша-модификатор в подсказках: ⌘ на Mac, Ctrl везде ещё. Платформу
	// знаем только в браузере — до загрузки плашек нет.
	let mod = $state<string | null>(null);
	onMount(() => {
		mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
	});

	// ── Страна учёта ──────────────────────────────────────────────────────
	let picked = $derived(country);
	let form = $state<HTMLFormElement | null>(null);
	let badge = $state<HTMLElement | null>(null);

	const symbol = $derived(currencySymbol(currencyOf(picked)));

	async function onCountry() {
		await tick(); // скрытое поле формы получает новый код
		form?.requestSubmit();
	}

	/** Часовой пояс сервер ставит сам — столичный для выбранной страны. */
	const submitCountry: SubmitFunction = () => {
		const code = picked;
		const release = badge ? markBusy(badge) : undefined;
		return async ({ result, update }) => {
			try {
				if (result.type === 'success') {
					await update({ reset: false });
					toast.success(`Учёт — ${countryName(code)}`, {
						description: `Суммы в ${currencyOf(code)}, часовой пояс — столичный`
					});
				} else if (result.type === 'failure') {
					picked = country;
					toast.error(String(result.data?.message ?? 'Не получилось сменить страну'));
				} else if (result.type === 'error') {
					picked = country;
					toast.error('Ошибка сервера, попробуй ещё раз');
				} else {
					await update();
				}
			} finally {
				release?.();
			}
		};
	};

	// Пункты одной высоты; в узкой колонке пункт — квадрат 36 px, иконка в нём
	// по центру и на том же месте, что в широкой.
	const row =
		'flex h-9 w-full shrink-0 items-center overflow-hidden rounded-lg text-[14px] font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50';
	const idle = 'text-foreground/75 hover:bg-foreground/[0.045] hover:text-foreground';
	const iconButton =
		'grid place-items-center rounded-lg text-muted-foreground outline-none transition-colors hover:bg-foreground/[0.06] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50';
</script>

<svelte:window onkeydown={shortcut} />

<!-- Горячие клавиши — клавиши shadcn (Kbd): по одной плашке на клавишу. -->
{#snippet hotkey(keys: string[], className = '', keyClass = '')}
	<KbdGroup class={className}>
		{#each keys as key (key)}<Kbd class={keyClass}>{key}</Kbd>{/each}
	</KbdGroup>
{/snippet}

{#snippet link(item: NavItem)}
	{@const active = activeFor(item.href)}
	<Tooltip.Root disabled={!collapsed}>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<a
					{...props}
					href={item.href}
					aria-current={active ? 'page' : undefined}
					data-spin
					class="{row} gap-3 pr-2 pl-[9px] {active
						? 'bg-primary text-primary-foreground focus-visible:ring-offset-1 focus-visible:ring-offset-panel'
						: idle}"
				>
					<span data-spin-target class="relative grid size-[18px] shrink-0 place-items-center">
						<NavIcon name={item.glyph} size={18} />
					</span>
					<span class="truncate">{item.label}</span>
					{#if item.href === '/settings' && mod}
						{@render hotkey(
							[mod, ','],
							'ml-auto shrink-0',
							active ? 'bg-white/20 text-white' : 'bg-foreground/[0.06]'
						)}
					{/if}
				</a>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="right" sideOffset={10}>{item.label}</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

{#snippet switcher({ props, open }: { props: Record<string, unknown>; open: boolean })}
	<Tooltip.Root disabled={!collapsed || open}>
		<Tooltip.Trigger>
			{#snippet child({ props: tip })}
				<button
					{...mergeProps(tip, props)}
					type="button"
					aria-label="Страна учёта: {countryName(picked)}"
					class="flex h-8 w-full items-center gap-2 overflow-hidden rounded-lg border px-2 text-left whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 {collapsed
						? 'border-transparent hover:bg-foreground/[0.045]'
						: 'border-border bg-panel shadow-xs hover:bg-foreground/[0.03]'} {open && !collapsed
						? 'border-foreground/25'
						: ''}"
				>
					<!-- Значок валюты — как логотип проекта у ElevenLabs. -->
					<span
						bind:this={badge}
						class="grid size-5 shrink-0 place-items-center rounded-[5px] bg-foreground font-semibold text-background {symbol.length >
						2
							? 'text-[7px]'
							: symbol.length > 1
								? 'text-[9px]'
								: 'text-[11px]'}"
					>
						{symbol}
					</span>
					<span class="min-w-0 flex-1 truncate text-[14px] font-medium">{countryName(picked)}</span>
					<ChevronsUpDown size={15} class="shrink-0 text-muted-foreground" />
				</button>
			{/snippet}
		</Tooltip.Trigger>
		<Tooltip.Content side="right" sideOffset={10}>
			Страна учёта: {countryName(picked)}
		</Tooltip.Content>
	</Tooltip.Root>
{/snippet}

<Tooltip.Provider delayDuration={150}>
	<aside
		aria-label="Навигация FinTrack"
		class="hidden shrink-0 flex-col overflow-hidden border-r border-border bg-panel transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex {collapsed
			? 'w-14'
			: 'w-60'}"
	>
		<!-- Шапка: логотип с названием и «свернуть». В узкой колонке логотип сам —
		     кнопка «развернуть»: при наведении превращается в значок. -->
		<div class="flex h-14 shrink-0 items-center px-2.5">
			{#if collapsed}
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label="Развернуть меню"
								aria-expanded="false"
								class="group/toggle relative size-9 {iconButton}"
								onclick={toggle}
							>
								<Logo
									size={28}
									class="transition-opacity group-hover/toggle:opacity-0 group-focus-visible/toggle:opacity-0"
								/>
								<span
									class="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover/toggle:opacity-100 group-focus-visible/toggle:opacity-100"
								>
									<SidebarIcon collapsed />
								</span>
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="right" sideOffset={10}>
						Развернуть меню{#if mod}{@render hotkey([mod, 'B'], 'ml-1')}{/if}
					</Tooltip.Content>
				</Tooltip.Root>
			{:else}
				<a
					href="/"
					aria-label="FinTrack — обзор"
					class="flex min-w-0 items-center gap-1 rounded-lg pr-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
				>
					<span class="grid size-9 shrink-0 place-items-center"><Logo size={28} /></span>
					<span class="text-[17px] font-semibold tracking-[-0.02em] whitespace-nowrap"
						>FinTrack</span
					>
				</a>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label="Свернуть меню"
								aria-expanded="true"
								class="group/toggle ml-auto size-8 shrink-0 {iconButton}"
								onclick={toggle}
							>
								<SidebarIcon />
							</button>
						{/snippet}
					</Tooltip.Trigger>
					<Tooltip.Content side="right" sideOffset={8}>
						Свернуть меню{#if mod}{@render hotkey([mod, 'B'], 'ml-1')}{/if}
					</Tooltip.Content>
				</Tooltip.Root>
			{/if}
		</div>

		<div class="flex shrink-0 flex-col gap-0.5 px-2.5">
			<form
				bind:this={form}
				method="POST"
				action="/settings?/country"
				use:enhance={submitCountry}
				class="mb-2"
			>
				<CountryPicker
					bind:value={picked}
					onchange={onCountry}
					trigger={switcher}
					side={collapsed ? 'right' : 'bottom'}
					compact={!collapsed}
					contentClass={collapsed ? 'w-72' : undefined}
				/>
			</form>

			<Tooltip.Root disabled={!collapsed}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<button
							{...props}
							type="button"
							class="{row} gap-2.5 pr-2 pl-[7px] text-foreground hover:bg-foreground/[0.045]"
							onclick={() => txDialog.show()}
						>
							<span
								class="grid size-[22px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"
							>
								<Plus size={14} strokeWidth={2.5} />
							</span>
							<span class="truncate">Новая операция</span>
						</button>
					{/snippet}
				</Tooltip.Trigger>
				<Tooltip.Content side="right" sideOffset={10}>Новая операция</Tooltip.Content>
			</Tooltip.Root>
		</div>

		<nav
			aria-label="Разделы"
			class="scrollbar-none flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto px-2.5 pt-0.5 pb-2.5"
		>
			{#each NAV_GROUPS as group, g (g)}
				{#if group.label}
					<!-- В узкой колонке подпись гаснет, вместо неё — короткая черта:
					     высота та же, пункты не прыгают. -->
					<div
						class="relative mt-3 flex h-7 shrink-0 items-center px-[9px] text-[13px] whitespace-nowrap text-muted-foreground"
					>
						<span class="transition-opacity duration-200 {collapsed ? 'opacity-0' : ''}">
							{group.label}
						</span>
						<span
							aria-hidden="true"
							class="absolute top-1/2 left-1/2 h-px w-4 -translate-x-1/2 bg-border transition-opacity duration-200 {collapsed
								? ''
								: 'opacity-0'}"
						></span>
					</div>
				{/if}
				{#each group.items as item (item.href)}
					{@render link(item)}
				{/each}
			{/each}

			<div class="mt-auto flex flex-col gap-0.5 pt-4">
				{#each NAV_SYSTEM as item (item.href)}
					{@render link(item)}
				{/each}
			</div>
		</nav>
	</aside>
</Tooltip.Provider>
