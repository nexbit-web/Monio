<script lang="ts">
	/**
	 * Сайдбар как у ElevenLabs: белая колонка с линией справа. Выбранный раздел —
	 * синяя плашка (единственный акцентный цвет в сайдбаре, --primary) с белым
	 * текстом; всё остальное, и кнопка «+», — чёрно-белое.
	 *
	 * Сверху — логотип с названием и кнопка «свернуть». Под ними — переключатель
	 * страны учёта (на месте выбора проекта у ElevenLabs): весь сайт показывает
	 * записи только этой страны, в её валюте. Дальше «Новая операция», «Обзор» и
	 * разделы группами с подписью. Внизу — справка и настройки.
	 *
	 * Свёрнутый — узкая колонка из иконок с подсказками сбоку: логотип, «+» и
	 * разделы. Переключателя страны в ней нет: при сворачивании он гаснет и
	 * сжимается, иконки плавно съезжают вверх; при разворачивании выезжает
	 * обратно. Подписи групп сжимаются до короткой черты. Состояние — в cookie,
	 * сервер сразу отдаёт нужную ширину. Ctrl/⌘ + B — свернуть или развернуть.
	 *
	 * Помощник рядом со страницей (от 900 px) — сайдбар на это время сворачивается
	 * сам, а когда чат закрыли, разворачивается обратно. Был свёрнут и до чата —
	 * так и остаётся. Это временно и в cookie не пишется; нажал «свернуть» или
	 * «развернуть», пока чат открыт, — значит, так и хотел, и после чата ничего
	 * не меняем.
	 *
	 * Плавность. Всё движется с одной скоростью и кривой (MOTION). Шапка и
	 * переключатель страны — в ширину широкой колонки: край наезжает на них, а
	 * не пересобирает их на каждом кадре; подписи без «…», чтобы обрезка не
	 * прыгала. Страницу справа на время анимации держит макет (ontoggle).
	 *
	 * На телефоне сайдбара нет — разделы в нижней панели (bottom-nav).
	 */
	import { onMount, tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import type { SubmitFunction } from '@sveltejs/kit';
	import { NAV_GROUPS, NAV_SYSTEM, SIDEBAR_COOKIE, isActive, type NavItem } from '$lib/nav';
	import { useTxDialog } from '$lib/tx-dialog.svelte';
	import { useAssistant } from '$lib/assistant.svelte';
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
		country,
		ontoggle
	}: {
		/** свёрнут ли — из cookie */
		collapsed?: boolean;
		/** страна, где сейчас ведётся учёт */
		country: string;
		/** сайдбар сейчас свернётся (true) или развернётся — до перемены ширины */
		ontoggle?: (collapsing: boolean) => void;
	} = $props();

	const txDialog = useTxDialog();
	const pathname = $derived(page.url.pathname);

	// Настройки — окно поверх текущей страницы, а не раздел: пункт не
	// подсвечивается, выбранным остаётся раздел, где человек был.
	const activeFor = (href: string) => href !== '/settings' && isActive(pathname, href);

	/** как человек сам поставил — то же, что в cookie */
	let preferred = $derived(initial);
	/** свернули на время, пока открыт Помощник */
	let forChat = $state(false);
	const collapsed = $derived(preferred || forChat);
	/** меню стран: при сворачивании закрываем — его кнопка прячется */
	let countryOpen = $state(false);

	function toggle() {
		const next = !collapsed;
		countryOpen = false;
		ontoggle?.(next);
		forChat = false;
		preferred = next;
		document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'expanded'}; path=/; max-age=31536000; samesite=lax`;
	}

	// Помощник открыли — освобождаем ему место, закрыли — возвращаем как было
	const assistant = useAssistant();
	let chatWasOpen = false;
	$effect(() => {
		const open = assistant?.open ?? false;
		if (open === chatWasOpen) return;
		chatWasOpen = open;
		untrack(() => {
			// уже 900 px чат и так на весь экран, а уже 768 px сайдбара нет вовсе
			const side = matchMedia('(min-width: 768px)').matches;
			if (open) {
				if (collapsed || !matchMedia('(min-width: 900px)').matches) return;
				countryOpen = false;
				ontoggle?.(true);
				forChat = true;
			} else if (forChat) {
				if (side) ontoggle?.(false);
				forChat = false;
			}
		});
	});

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

	/** Одна скорость и кривая на всё, что движется при сворачивании: ширина,
	 *  высоты, сдвиги и затухания — как SIDEBAR_MS в nav.ts. */
	const MOTION =
		'duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none';

	// Пункты одной высоты; в узкой колонке пункт — квадрат 36 px, иконка в нём
	// по центру и на том же месте, что в широкой.
	const row =
		'flex h-9 w-full shrink-0 items-center overflow-hidden rounded-lg text-[14px] font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50';
	// в тёмной теме пункты белые целиком, как в сайдбаре Claude
	const idle =
		'text-foreground/75 hover:bg-foreground/[0.045] hover:text-foreground dark:text-foreground';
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
					<!-- без «…»: подпись целиком, её обрезает край пункта — при сворачивании
					     многоточие не прыгает -->
					<span>{item.label}</span>
					{#if item.href === '/settings' && mod}
						{@render hotkey(
							[mod, ','],
							`ml-auto shrink-0 transition-opacity ${MOTION} ${collapsed ? 'opacity-0' : ''}`,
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
	<button
		{...props}
		type="button"
		aria-label="Страна учёта: {countryName(picked)}"
		class="flex h-8 w-full items-center gap-2 overflow-hidden rounded-lg border bg-panel px-2 text-left whitespace-nowrap shadow-xs transition-colors outline-none hover:bg-foreground/[0.03] focus-visible:ring-2 focus-visible:ring-ring/50 {open
			? 'border-foreground/25'
			: 'border-border'}"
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

<Tooltip.Provider delayDuration={150}>
	<aside
		aria-label="Навигация FinTrack"
		class="hidden shrink-0 flex-col overflow-hidden border-r border-border bg-panel transition-[width] {MOTION} md:flex {collapsed
			? 'w-14'
			: 'w-60'}"
	>
		<!-- Шапка: логотип с названием и «свернуть» — всегда на месте и в ширину
		     широкой колонки: край наезжает на них, название и кнопка гаснут, ничего
		     не исчезает рывком. В узкой колонке поверх логотипа — такой же логотип-
		     кнопка «развернуть»: при наведении превращается в значок. -->
		<div class="relative flex h-14 w-60 shrink-0 items-center px-2.5">
			<a
				href="/"
				aria-label="FinTrack — обзор"
				inert={collapsed}
				class="flex items-center gap-1 rounded-lg pr-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
			>
				<span class="grid size-9 shrink-0 place-items-center"><Logo size={28} /></span>
				<span
					class="text-[17px] font-semibold tracking-[-0.02em] whitespace-nowrap transition-opacity {MOTION} {collapsed
						? 'opacity-0'
						: ''}">FinTrack</span
				>
			</a>
			<span
				inert={collapsed}
				class="ml-auto transition-opacity {MOTION} {collapsed ? 'opacity-0' : ''}"
			>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label="Свернуть меню"
								aria-expanded="true"
								class="group/toggle size-8 {iconButton}"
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
			</span>
			{#if collapsed}
				<!-- Непрозрачная: закрывает логотип ссылки под собой, и при наведении
				     значок не накладывается на монету. -->
				<Tooltip.Root>
					<Tooltip.Trigger>
						{#snippet child({ props })}
							<button
								{...props}
								type="button"
								aria-label="Развернуть меню"
								aria-expanded="false"
								class="group/toggle absolute top-1/2 left-2.5 grid size-9 -translate-y-1/2 place-items-center rounded-lg bg-panel text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
								onclick={toggle}
							>
								<span
									class="absolute inset-0 rounded-lg transition-colors group-hover/toggle:bg-foreground/[0.06]"
								></span>
								<Logo
									size={28}
									class="relative transition-opacity group-hover/toggle:opacity-0 group-focus-visible/toggle:opacity-0"
								/>
								<span
									class="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover/toggle:text-foreground group-hover/toggle:opacity-100 group-focus-visible/toggle:opacity-100"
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
			{/if}
		</div>

		<div class="flex shrink-0 flex-col gap-0.5 px-2.5">
			<!-- Страна учёта — только в широком виде. Высота строки едет от нуля
			     (grid-rows 0fr → 1fr), переключатель гаснет и чуть выезжает вниз из-под
			     шапки; при сворачивании — наоборот, и иконки под ним съезжают вверх.
			     Ширина — всегда как в широкой колонке (220 px): название страны не
			     пересобирается на каждом кадре. Обёртка с полями -1/+1 — чтобы
			     обрезка не съела рамку фокуса и тень. -->
			<div
				inert={collapsed}
				class="country grid w-55 {collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr]'}"
			>
				<div class="-mx-1 -mt-1 min-h-0 overflow-hidden px-1 pt-1">
					<form
						bind:this={form}
						method="POST"
						action="/settings?/country"
						use:enhance={submitCountry}
						class="pb-2 transition-transform {MOTION} {collapsed ? '-translate-y-2' : ''}"
					>
						<CountryPicker
							bind:value={picked}
							bind:open={countryOpen}
							onchange={onCountry}
							trigger={switcher}
							compact
						/>
					</form>
				</div>
			</div>

			<Tooltip.Root disabled={!collapsed}>
				<Tooltip.Trigger>
					{#snippet child({ props })}
						<button
							{...props}
							type="button"
							class="{row} gap-2.5 pr-2 pl-[7px] text-foreground hover:bg-foreground/[0.045]"
							onclick={() => txDialog.show()}
						>
							<!-- Чёрно-белая: акцентный цвет в сайдбаре один — у выбранного раздела. -->
							<span
								class="grid size-[22px] shrink-0 place-items-center rounded-full bg-foreground text-background"
							>
								<Plus size={14} strokeWidth={2.5} />
							</span>
							<span>Новая операция</span>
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
					<!-- В узкой колонке подпись гаснет, а промежуток плавно сжимается до
					     короткой черты: иконки групп стоят плотнее. -->
					<div
						class="relative flex shrink-0 items-center overflow-hidden px-[9px] text-[13px] whitespace-nowrap text-muted-foreground transition-[height,margin-top] {MOTION} {collapsed
							? 'mt-1.5 h-4'
							: 'mt-3 h-7'}"
					>
						<span class="transition-opacity {MOTION} {collapsed ? 'opacity-0' : ''}">
							{group.label}
						</span>
						<span
							aria-hidden="true"
							class="absolute top-1/2 left-1/2 h-px w-4 -translate-x-1/2 bg-border transition-opacity {MOTION} {collapsed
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

<style>
	/* Высота — в такт ширине сайдбара (MOTION: 260 мс, та же кривая). Появляется,
	   когда колонка уже раздалась; гаснет сразу, чтобы не мелькать в сужающейся. */
	.country {
		transition:
			grid-template-rows 260ms cubic-bezier(0.32, 0.72, 0, 1),
			opacity 200ms ease-out 80ms;
	}
	.country[inert] {
		transition:
			grid-template-rows 260ms cubic-bezier(0.32, 0.72, 0, 1),
			opacity 120ms ease-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.country,
		.country[inert] {
			transition: none;
		}
	}
</style>
