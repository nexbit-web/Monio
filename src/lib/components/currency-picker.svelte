<script lang="ts">
	/**
	 * Выбор валюты — для цели Наставника. Своя кнопка (`trigger`), по клику —
	 * меню её ширины: сверху поиск, дальше «Часто» и «Все валюты». Ищет по коду
	 * и значку («chf», «€»), по названию на русском, украинском и английском
	 * («франк», «злот») и по стране («швейцария» → франк). Стрелки — по списку,
	 * Enter — выбрать, Esc — закрыть. Устроен как выбор страны (country-picker).
	 */
	import { Popover } from 'bits-ui';
	import { tick, type Snippet } from 'svelte';
	import Check from '@lucide/svelte/icons/check';
	import Search from '@lucide/svelte/icons/search';
	import {
		currenciesSorted,
		currencySymbol,
		currencyTitle,
		searchCurrencies
	} from '$lib/countries';
	import { cn } from '$lib/utils';

	let {
		value = $bindable(),
		open = $bindable(false),
		codes,
		popular,
		onchange,
		trigger
	}: {
		value: string;
		open?: boolean;
		/** из каких валют выбирать — те, у которых есть курс */
		codes: readonly string[];
		/** «Часто»: сверху списка, в этом порядке */
		popular: readonly string[];
		onchange?: (code: string) => void;
		/** кнопка: `props` от Popover нужно разложить на неё */
		trigger: Snippet<[{ props: Record<string, unknown>; open: boolean }]>;
	} = $props();

	const uid = $props.id();
	const listId = `${uid}-list`;
	const optionId = (index: number) => `${uid}-opt-${index}`;

	const all = $derived(currenciesSorted(codes));
	const often = $derived(popular.filter((c) => codes.includes(c)));

	let query = $state('');
	let active = $state(0);
	let list = $state<HTMLElement | null>(null);

	type Section = { title: string | null; codes: readonly string[] };
	const sections = $derived<Section[]>(
		query.trim()
			? [{ title: null, codes: searchCurrencies(query, codes) }]
			: [
					{ title: 'Часто', codes: often },
					{ title: 'Все валюты', codes: all }
				]
	);
	/** Плоский список для стрелок; у каждого пункта — свой номер в нём. */
	const flat = $derived(sections.flatMap((s) => s.codes));
	const offsets = $derived(
		sections.map((_, i) => sections.slice(0, i).reduce((sum, s) => sum + s.codes.length, 0))
	);

	async function reveal(index: number) {
		active = index;
		await tick();
		list?.querySelector(`#${CSS.escape(optionId(index))}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onOpenChange(next: boolean) {
		if (!next) return;
		query = '';
		void reveal(Math.max(0, flat.indexOf(value)));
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

<Popover.Root bind:open {onOpenChange}>
	<Popover.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props, open })}
		{/snippet}
	</Popover.Trigger>

	<Popover.Portal>
		<Popover.Content
			side="bottom"
			align="start"
			sideOffset={4}
			collisionPadding={8}
			class="z-50 flex max-h-(--bits-popover-content-available-height) w-(--bits-popover-anchor-width) origin-(--bits-popover-content-transform-origin) flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-[0_8px_30px_-8px_rgba(0,0,0,0.18),0_1px_3px_rgba(0,0,0,0.06)] data-[side=bottom]:slide-in-from-top-1 data-[side=top]:slide-in-from-bottom-1 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.98] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98] dark:border-menu-line dark:bg-menu dark:shadow-[0_10px_34px_-8px_rgba(0,0,0,0.7)]"
		>
			<div
				class="flex shrink-0 items-center gap-2 border-b border-border px-2.5 dark:border-line-strong"
			>
				<Search size={14} class="shrink-0 text-muted-foreground" />
				<input
					bind:value={query}
					oninput={() => void reveal(0)}
					{onkeydown}
					role="combobox"
					aria-label="Найти валюту"
					aria-expanded="true"
					aria-controls={listId}
					aria-autocomplete="list"
					aria-activedescendant={flat.length ? optionId(active) : undefined}
					autocomplete="off"
					spellcheck="false"
					placeholder="Валюта, код или страна"
					class="h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:h-9 md:text-sm"
				/>
			</div>

			<div
				bind:this={list}
				id={listId}
				role="listbox"
				aria-label="Валюты"
				class="max-h-72 min-h-0 overflow-y-auto overscroll-contain p-1"
			>
				{#each sections as section, s (section.title ?? 'found')}
					{#if section.title && section.codes.length}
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
							class={cn(
								'flex min-h-11 cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-[13px] select-none sm:min-h-0',
								index === active && 'bg-foreground/6'
							)}
							onpointermove={() => (active = index)}
							onclick={() => choose(code)}
							onkeydown={(e) => e.key === 'Enter' && choose(code)}
						>
							<span
								class="w-8 shrink-0 truncate text-center text-[12px] font-medium text-muted-foreground"
								aria-hidden="true">{currencySymbol(code) === code ? '' : currencySymbol(code)}</span
							>
							<span class="min-w-0 truncate {code === value ? 'font-semibold' : ''}">
								{currencyTitle(code)}
							</span>
							<span class="ml-auto shrink-0 pl-1 text-[12px] text-muted-foreground">{code}</span>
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
