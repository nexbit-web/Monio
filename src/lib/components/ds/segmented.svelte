<script lang="ts" module>
	import type { Component } from 'svelte';

	export type Segment = {
		value: string;
		label: string;
		/** короткая подпись для телефона: «6 мес» вместо «6 месяцев» */
		short?: string;
		/** ссылка — переключатель меняет адрес страницы */
		href?: string;
		/** число рядом, приглушённое: «Расходы 23» */
		count?: number | string;
		icon?: Component<{ size?: number; strokeWidth?: number; class?: string }>;
	};
</script>

<script lang="ts">
	/**
	 * Серый переключатель: дорожка цвета поля, выбранный пункт — белая плашка,
	 * которая переезжает к нажатому. Дорожка 32 px, пункт 26 px, 14 px текст,
	 * выбранный — 600. На телефоне — 44 и 38, чтобы попадать пальцем. Не
	 * влезает — листается вбок.
	 *
	 * `raised` — белая капсула с тенью-обводкой, выбранный пункт серый
	 * (страница «Операции»): пункт 26 px, 13/500; на узкой странице — 38 px,
	 * пункты делят ширину поровну.
	 */
	import { tick } from 'svelte';

	let {
		items,
		value,
		label,
		onselect,
		small = false,
		stretch = false,
		compact = false,
		raised = false
	}: {
		items: Segment[];
		value: string;
		/** что переключает — для экранного диктора */
		label: string;
		onselect?: (value: string) => void;
		/** 13 px, дорожка 28 px — внутри строки настроек */
		small?: boolean;
		/** во всю ширину, пункты поровну */
		stretch?: boolean;
		/**
		 * в центре хедера: дорожка 28 px, пункты 22 px и 13 px (зона нажатия 44);
		 * короткие подписи, когда странице меньше 860 px, во всю ширину — меньше 640
		 */
		compact?: boolean;
		/** белая капсула с тенью, выбранный пункт серый */
		raised?: boolean;
	} = $props();

	let els = $state<HTMLElement[]>([]);
	let thumb = $state<{ left: number; width: number } | null>(null);
	/** До первого замера плашка не едет — иначе при загрузке она выезжала бы слева. */
	let glide = $state(false);

	const index = $derived(
		Math.max(
			0,
			items.findIndex((item) => item.value === value)
		)
	);

	function measure() {
		const el = els[index];
		if (el) thumb = { left: el.offsetLeft, width: el.offsetWidth };
	}

	$effect(() => {
		void index;
		void items.length;
		measure();
		els[index]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
		if (!glide) tick().then(() => requestAnimationFrame(() => (glide = true)));
	});

	$effect(() => {
		const observer = new ResizeObserver(measure);
		for (const el of els) if (el) observer.observe(el);
		return () => observer.disconnect();
	});

	const item = $derived(
		`relative z-10 inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
			raised
				? 'min-h-[26px] px-3 text-[13px] leading-5 @max-[640px]/page:min-h-[38px] @max-[640px]/page:flex-1 @max-[640px]/page:px-1.5'
				: compact
					? 'h-[22px] px-2.5 text-[13px] leading-5 after:absolute after:inset-x-0 after:-inset-y-[11px] max-sm:h-[30px] max-sm:after:-inset-y-1.5 @max-[640px]/page:flex-1'
					: small
						? 'min-h-[22px] px-2.5 text-[13px] leading-5 max-sm:min-h-[30px]'
						: 'min-h-[26px] px-3 text-[14px] leading-5 max-sm:min-h-[38px] max-sm:px-3.5'
		} ${stretch ? 'flex-1' : ''}`
	);
</script>

<div
	class="max-w-full rounded-full {raised
		? '@max-[640px]/page:w-full'
		: 'scrollbar-none overflow-x-auto'} {stretch ? 'w-full' : ''} {compact
		? '@max-[640px]/page:w-full'
		: ''}"
>
	<!-- у белой капсулы листается сама дорожка: иначе обрезалась бы её тень -->
	<div
		role="tablist"
		aria-label={label}
		class="relative flex gap-0.5 rounded-full p-[3px] {raised
			? 'scrollbar-none max-w-full overflow-x-auto bg-pill shadow-pill @max-[640px]/page:w-full'
			: 'bg-fill'} {stretch ? 'w-full' : raised ? '' : 'w-max'} {compact
			? 'h-7 max-sm:h-9 @max-[640px]/page:w-full'
			: ''}"
	>
		{#if thumb}
			<span
				aria-hidden="true"
				class="absolute inset-y-[3px] left-0 rounded-full {raised
					? 'bg-pill-on'
					: 'bg-thumb shadow-[0_1px_3px_rgba(0,0,0,0.1)]'} {glide
					? 'transition-[transform,width] duration-250 ease-out motion-reduce:transition-none'
					: ''}"
				style:width="{thumb.width}px"
				style:transform="translateX({thumb.left}px)"
			></span>
		{/if}
		{#each items as seg, i (seg.value)}
			{@const active = i === index}
			{@const cls = `${item} ${active && !raised ? 'font-semibold' : 'font-medium'} ${active && !thumb ? (raised ? 'bg-pill-on' : 'bg-thumb') : ''}`}
			{#if seg.href}
				<a
					bind:this={els[i]}
					href={seg.href}
					role="tab"
					aria-selected={active}
					class={cls}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
					onclick={() => onselect?.(seg.value)}
				>
					{@render body(seg)}
				</a>
			{:else}
				<button
					bind:this={els[i]}
					type="button"
					role="tab"
					aria-selected={active}
					class={cls}
					onclick={() => onselect?.(seg.value)}
				>
					{@render body(seg)}
				</button>
			{/if}
		{/each}
	</div>
</div>

{#snippet body(seg: Segment)}
	{#if seg.icon}<seg.icon size={compact ? 14 : 16} strokeWidth={1.75} />{/if}
	{#if seg.short && compact}
		<span class="@min-[860px]/page:hidden">{seg.short}</span><span class="@max-[860px]/page:hidden"
			>{seg.label}</span
		>
	{:else if seg.short}
		<span class="sm:hidden">{seg.short}</span><span class="max-sm:hidden">{seg.label}</span>
	{:else}
		{seg.label}
	{/if}
	{#if seg.count !== undefined}
		<span class="font-normal text-muted-foreground tabular-nums">{seg.count}</span>
	{/if}
{/snippet}
