<script lang="ts">
	/**
	 * Сетка иконок для категории или счёта:
	 * значки линией 22 px, кнопки 44 × 44, выбранный — в тёмной плитке.
	 */
	import { ICON_META, iconKey, type IconKey } from '$lib/icon-keys';
	import LineIcon from './line-icon.svelte';

	let {
		keys,
		value = $bindable(),
		name = 'icon'
	}: {
		keys: IconKey[];
		/** значение из базы; старое эмодзи тоже подсвечивается своей иконкой */
		value: string;
		name?: string;
	} = $props();

	const selected = $derived(iconKey(value, keys[0]));
</script>

<input type="hidden" {name} value={selected} />
<div
	class="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1"
	role="radiogroup"
	aria-label="Иконка"
>
	{#each keys as key (key)}
		<button
			type="button"
			role="radio"
			aria-checked={selected === key}
			aria-label={ICON_META[key].label}
			title={ICON_META[key].label}
			class="grid h-11 place-items-center rounded-[8px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/60 sm:h-9 {selected ===
			key
				? 'bg-foreground text-popover'
				: 'text-foreground hover:bg-fill'}"
			onclick={() => (value = key)}
		>
			<LineIcon icon={key} size={18} strokeWidth={1.75} />
		</button>
	{/each}
</div>
