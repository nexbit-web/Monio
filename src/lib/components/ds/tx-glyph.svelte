<script lang="ts">
	/**
	 * Значок операции линией, цветом текста: категория, перевод (стрелки),
	 * внесение (стрелка вниз) или «без категории» (пунктирный круг, бледный).
	 */
	import LineIcon from '../line-icon.svelte';
	import ArrowDownToLine from '@lucide/svelte/icons/arrow-down-to-line';
	import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right';
	import CircleDashed from '@lucide/svelte/icons/circle-dashed';

	let {
		type,
		icon,
		size = 24
	}: {
		type: 'EXPENSE' | 'INCOME' | 'TRANSFER' | 'DEPOSIT';
		/** ключ иконки категории; null — без категории */
		icon: string | null | undefined;
		size?: number;
	} = $props();
</script>

{#if type === 'TRANSFER'}
	<ArrowLeftRight {size} strokeWidth={1.6} class="shrink-0" aria-hidden="true" />
{:else if type === 'DEPOSIT'}
	<ArrowDownToLine {size} strokeWidth={1.6} class="shrink-0" aria-hidden="true" />
{:else if icon}
	<LineIcon {icon} {size} />
{:else}
	<CircleDashed
		{size}
		strokeWidth={1.6}
		class="shrink-0 text-muted-foreground"
		aria-hidden="true"
	/>
{/if}
