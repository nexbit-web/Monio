<script lang="ts" module>
	export type PillItem = {
		value: string;
		label: string;
		/** короче, когда странице меньше 860 px: «6 мес» */
		short?: string;
		/** ссылка: переключатель меняет адрес */
		href?: string;
		/** значок календаря перед подписью */
		calendar?: boolean;
		id?: string;
		/** пункт открывает окошко: aria-haspopup и aria-expanded */
		expanded?: boolean;
		onclick?: () => void;
	};
</script>

<script lang="ts">
	/**
	 * Белая капсула с тенью-обводкой по макету «Аналитика»: 28 px, пункт 22,
	 * текст 13/500, выбранный — серая плашка, которая переезжает к нажатому,
	 * как в остальных переключателях. На узкой странице (640 и меньше) — 36 и
	 * 30 px. `wide` — в хедере: на узкой странице во всю ширину.
	 */
	import { tick } from 'svelte';

	let {
		items,
		value,
		label,
		wide = false,
		onselect
	}: {
		items: PillItem[];
		/** выбранный пункт; null — ни один */
		value: string | null;
		/** что переключает — для экранного диктора */
		label: string;
		wide?: boolean;
		onselect?: (value: string) => void;
	} = $props();

	let els = $state<HTMLElement[]>([]);
	let knob = $state<{ left: number; width: number } | null>(null);
	/** До первого замера плашка не едет — иначе при загрузке выезжала бы слева. */
	let glide = $state(false);

	const index = $derived(items.findIndex((item) => item.value === value));

	function measure() {
		const el = els[index];
		knob = el ? { left: el.offsetLeft, width: el.offsetWidth } : null;
	}

	$effect(() => {
		void index;
		void items.map((i) => i.label).join();
		measure();
		if (!glide) tick().then(() => requestAnimationFrame(() => (glide = true)));
	});

	$effect(() => {
		const observer = new ResizeObserver(measure);
		for (const el of els) if (el) observer.observe(el);
		return () => observer.disconnect();
	});
</script>

<div class="switch" class:wide role="group" aria-label={label}>
	{#if knob}
		<span
			class="knob"
			class:glide
			aria-hidden="true"
			style:width="{knob.width}px"
			style:transform="translateX({knob.left}px)"
		></span>
	{/if}
	{#each items as item, i (item.value)}
		{@const on = i === index}
		{#if item.href}
			<a
				bind:this={els[i]}
				href={item.href}
				class:on
				class:still={on && !knob}
				aria-current={on ? 'page' : undefined}
				data-sveltekit-noscroll
				data-sveltekit-replacestate
				onclick={() => onselect?.(item.value)}>{@render body(item)}</a
			>
		{:else}
			<button
				bind:this={els[i]}
				id={item.id}
				type="button"
				class:on
				class:still={on && !knob}
				aria-pressed={on}
				aria-haspopup={item.expanded !== undefined ? 'dialog' : undefined}
				aria-expanded={item.expanded}
				onclick={() => (item.onclick ? item.onclick() : onselect?.(item.value))}
				>{@render body(item)}</button
			>
		{/if}
	{/each}
</div>

{#snippet body(item: PillItem)}
	{#if item.calendar}
		<svg class="i" width="14" height="14" viewBox="0 0 24 24" stroke-width="1.8" aria-hidden="true">
			<path
				d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 3v4M16 3v4"
			/>
		</svg>
	{/if}
	{#if item.short}
		<span class="full">{item.label}</span><span class="brief">{item.short}</span>
	{:else}
		{item.label}
	{/if}
{/snippet}

<style>
	.switch {
		position: relative;
		display: flex;
		gap: 2px;
		height: 28px;
		padding: 3px;
		border-radius: 14px;
		background: var(--pill);
		box-shadow: var(--pill-ring);
	}
	.knob {
		position: absolute;
		top: 3px;
		bottom: 3px;
		left: 0;
		border-radius: 11px;
		background: var(--pill-on);
	}
	.knob.glide {
		transition:
			transform 320ms cubic-bezier(0.32, 0.72, 0, 1),
			width 320ms cubic-bezier(0.32, 0.72, 0, 1);
	}
	a,
	button {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		height: 22px;
		padding: 0 11px;
		border: 0;
		border-radius: 11px;
		background: transparent;
		color: var(--foreground);
		font: inherit;
		font-size: 13px;
		line-height: 20px;
		font-weight: 500;
		white-space: nowrap;
		text-decoration: none;
		cursor: pointer;
		transition: background-color 150ms;
	}
	/* зона нажатия выше самой капсулы */
	a::after,
	button::after {
		content: '';
		position: absolute;
		inset: -6px 0;
	}
	a:focus-visible,
	button:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	@media (hover: hover) {
		a:not(.on):hover,
		button:not(.on):hover {
			background: rgb(0 0 0 / 0.038);
		}
		:global(.dark) a:not(.on):hover,
		:global(.dark) button:not(.on):hover {
			background: rgb(255 255 255 / 0.075);
		}
	}
	/* до замера плашки выбранный пункт закрашен сам */
	.still {
		background: var(--pill-on);
	}
	.i {
		flex: 0 0 auto;
		display: block;
		fill: none;
		stroke: currentColor;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.brief {
		display: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.knob.glide {
			transition: none;
		}
	}
	@container page (max-width: 860px) {
		.full {
			display: none;
		}
		.brief {
			display: inline;
		}
	}
	@container page (max-width: 640px) {
		.switch {
			height: 36px;
			border-radius: 18px;
		}
		.knob {
			border-radius: 15px;
		}
		a,
		button {
			height: 30px;
			border-radius: 15px;
		}
		.wide {
			width: 100%;
		}
		.wide a,
		.wide button {
			flex: 1 1 auto;
			padding: 0 6px;
		}
	}
</style>
