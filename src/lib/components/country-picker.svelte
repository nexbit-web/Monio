<script lang="ts">
	/**
	 * Выбор страны: поле как NativeSelect, по клику — своё меню той же ширины и
	 * скругления, сверху поиск. Ищет по названию на русском, украинском и
	 * английском, по коду страны и валюты («eur» — все страны с евро).
	 * Стрелки — по списку, Enter — выбрать, Esc — закрыть.
	 *
	 * В форму уходит скрытое поле `name` с кодом страны.
	 *
	 * `trigger` — своя кнопка вместо поля (переключатель страны в сайдбаре);
	 * тогда ширину меню задаёт `contentClass` (по умолчанию — ширина кнопки), а
	 * сторону — `side`. `compact` — узкое меню в раскрытом сайдбаре: справа
	 * только код валюты, длинные названия обрезаются троеточием.
	 */
	import { Popover } from 'bits-ui';
	import { tick, type Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Search from '@lucide/svelte/icons/search';
	import {
		POPULAR_COUNTRIES,
		countriesSorted,
		countryName,
		currencyName,
		currencyOf,
		currencySymbol,
		flag,
		searchCountries
	} from '$lib/countries';
	import { cn } from '$lib/utils';

	let {
		value = $bindable(),
		open = $bindable(false),
		name = 'country',
		id,
		onchange,
		trigger,
		side = 'bottom',
		compact = false,
		contentClass = 'w-(--bits-popover-anchor-width)'
	}: {
		value: string;
		/** открыто ли меню: снаружи — чтобы закрыть, когда кнопка прячется */
		open?: boolean;
		name?: string;
		/** для <label for> — получает кнопка-поле */
		id?: string;
		/** выбрали другую страну */
		onchange?: (code: string) => void;
		/** своя кнопка: `props` от Popover нужно разложить на неё */
		trigger?: Snippet<[{ props: Record<string, unknown>; open: boolean }]>;
		side?: 'bottom' | 'right';
		/** узкое меню: справа только код валюты, без знака */
		compact?: boolean;
		contentClass?: string;
	} = $props();

	const uid = $props.id();
	const listId = `${uid}-list`;
	const optionId = (index: number) => `${uid}-opt-${index}`;

	const ALL = countriesSorted('ru');

	let query = $state('');
	let active = $state(0);
	let list = $state<HTMLElement | null>(null);

	type Section = { title: string | null; codes: readonly string[] };
	const sections = $derived<Section[]>(
		query.trim()
			? [{ title: null, codes: searchCountries(query) }]
			: [
					{ title: 'Часто', codes: POPULAR_COUNTRIES },
					{ title: 'Все страны', codes: ALL }
				]
	);
	/** Плоский список для стрелок; у каждого пункта — свой номер в нём. */
	const flat = $derived(sections.flatMap((s) => s.codes));
	const offsets = $derived(
		sections.map((_, i) => sections.slice(0, i).reduce((sum, s) => sum + s.codes.length, 0))
	);

	const moneyLabel = (code: string) => {
		const cur = currencyOf(code);
		return `${currencySymbol(cur)} ${currencyName(cur)}`;
	};

	async function reveal(index: number) {
		active = index;
		await tick();
		list?.querySelector(`#${CSS.escape(optionId(index))}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onOpenChange(next: boolean) {
		if (!next) return;
		query = '';
		// при открытии — сразу к выбранной стране
		void reveal(Math.max(0, flat.indexOf(value)));
	}

	function oninput() {
		void reveal(0);
	}

	function choose(code: string) {
		const changed = code !== value;
		value = code;
		open = false;
		if (changed) onchange?.(code);
	}

	function onkeydown(event: KeyboardEvent) {
		const count = flat.length;
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			if (!count) return;
			const step = event.key === 'ArrowDown' ? 1 : -1;
			void reveal((active + step + count) % count);
		} else if (event.key === 'Home' && count) {
			event.preventDefault();
			void reveal(0);
		} else if (event.key === 'End' && count) {
			event.preventDefault();
			void reveal(count - 1);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const code = flat[active];
			if (code) choose(code);
		}
	}
</script>

<input type="hidden" {name} {value} />

<Popover.Root bind:open {onOpenChange}>
	{#if trigger}
		<Popover.Trigger {id}>
			{#snippet child({ props })}
				{@render trigger({ props, open })}
			{/snippet}
		</Popover.Trigger>
	{:else}
		<Popover.Trigger
			{id}
			class="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border-[1.5px] border-input bg-transparent px-2 text-left text-base transition-colors outline-none focus-visible:border-primary data-[state=open]:border-primary md:text-sm dark:bg-input/30"
		>
			<span aria-hidden="true">{flag(value)}</span>
			<span class="truncate">{countryName(value)}</span>
			<span class="truncate text-muted-foreground">· {moneyLabel(value)}</span>
			<ChevronDown
				size={15}
				class="ml-auto shrink-0 text-muted-foreground transition-transform {open
					? 'rotate-180'
					: ''}"
			/>
		</Popover.Trigger>
	{/if}

	<Popover.Portal>
		<Popover.Content
			{side}
			align="start"
			sideOffset={side === 'right' ? 12 : 4}
			collisionPadding={8}
			class="z-50 flex max-h-(--bits-popover-content-available-height) {contentClass} origin-(--bits-popover-content-transform-origin) flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_8px_30px_-8px_rgba(0,0,0,0.18),0_1px_3px_rgba(0,0,0,0.06)] data-[side=bottom]:slide-in-from-top-1 data-[side=right]:slide-in-from-left-1 data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.98] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] dark:border-menu-line dark:bg-menu dark:shadow-[0_10px_34px_-8px_rgba(0,0,0,0.7)]"
		>
			<div
				class="flex shrink-0 items-center gap-2 border-b border-border px-2.5 dark:border-line-strong"
			>
				<Search size={14} class="shrink-0 text-muted-foreground" />
				<input
					bind:value={query}
					{oninput}
					{onkeydown}
					role="combobox"
					aria-label="Найти страну"
					aria-expanded="true"
					aria-controls={listId}
					aria-autocomplete="list"
					aria-activedescendant={flat.length ? optionId(active) : undefined}
					autocomplete="off"
					spellcheck="false"
					placeholder="Страна или валюта"
					class="h-9 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
				/>
			</div>

			<div
				bind:this={list}
				id={listId}
				role="listbox"
				aria-label="Страны"
				class="max-h-72 min-h-0 overflow-y-auto overscroll-contain p-1"
			>
				{#each sections as section, s (section.title ?? 'found')}
					{#if section.title}
						<p
							class="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground"
							aria-hidden="true"
						>
							{section.title}
						</p>
					{/if}
					{#each section.codes as code, i (code)}
						{@const index = offsets[s] + i}
						<div
							id={optionId(index)}
							role="option"
							tabindex="-1"
							aria-selected={code === value}
							data-active={index === active || undefined}
							class={cn(
								'flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-[13px] select-none',
								index === active && 'bg-foreground/6'
							)}
							onpointermove={() => (active = index)}
							onclick={() => choose(code)}
							onkeydown={(e) => e.key === 'Enter' && choose(code)}
						>
							<span aria-hidden="true">{flag(code)}</span>
							<span class="min-w-0 truncate {code === value ? 'font-semibold' : ''}">
								{countryName(code)}
							</span>
							<span class="ml-auto shrink-0 pl-1 text-[12px] text-muted-foreground">
								{#if !compact}{currencySymbol(currencyOf(code))}{/if}
								{currencyOf(code)}
							</span>
							<Check
								size={14}
								class="shrink-0 {code === value ? 'text-foreground' : 'invisible'}"
							/>
						</div>
					{/each}
				{/each}
				{#if flat.length === 0}
					<p class="px-2 py-6 text-center text-[13px] text-muted-foreground">Ничего не нашлось</p>
				{/if}
			</div>
		</Popover.Content>
	</Popover.Portal>
</Popover.Root>
