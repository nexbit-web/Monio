<script lang="ts">
	/**
	 * Trace из shadcn-svelte (docs/components/trace): шаги, которые сделал
	 * агент, — по строке на шаг: значок, что сделано и подробность. Строка
	 * может раскрываться. Стили cn-trace-* из реестра заменены на классы
	 * Tailwind в размерах FinTrack: 13 px, второстепенный цвет.
	 */
	import { cn, type WithElementRef } from '$lib/utils.js';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> = $props();
</script>

<div
	bind:this={ref}
	data-slot="trace"
	class={cn(
		'flex w-full min-w-0 flex-col gap-1 *:has-[>[data-slot=trace-line]]:flex *:has-[>[data-slot=trace-line]]:w-fit *:has-[>[data-slot=trace-line]]:max-w-full *:has-[>[data-slot=trace-line]]:min-w-0 *:has-[>[data-slot=trace-line]]:text-left *:has-[>[data-slot=trace-line]]:outline-none',
		className
	)}
	{...restProps}
>
	{@render children?.()}
</div>
