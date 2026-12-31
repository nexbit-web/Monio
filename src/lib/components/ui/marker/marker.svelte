<script lang="ts" module>
	/**
	 * Marker из shadcn-svelte (docs/components/marker): строка-пометка в
	 * разговоре — статус («Смотрю операции»), заметка («Ответ остановлен»)
	 * или подпись-разделитель. Стили cn-marker-* из реестра заменены на
	 * классы Tailwind в размерах FinTrack: 13 px, второстепенный цвет.
	 */
	import { tv, type VariantProps } from 'tailwind-variants';

	export const markerVariants = tv({
		base: 'group/marker relative flex w-full items-center gap-2 text-[13px] leading-5 text-muted-foreground',
		variants: {
			variant: {
				default: '',
				// подпись посередине, по бокам линии
				separator:
					'justify-center gap-3 text-center before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border',
				// строка с линией снизу
				border: 'border-b border-border pb-2'
			}
		},
		defaultVariants: {
			variant: 'default'
		}
	});

	export type MarkerVariant = VariantProps<typeof markerVariants>['variant'];
</script>

<script lang="ts">
	import { cn, type WithElementRef } from '$lib/utils.js';
	import type { Snippet } from 'svelte';
	import type { HTMLAttributes } from 'svelte/elements';

	let {
		ref = $bindable(null),
		class: className,
		variant = 'default',
		child,
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement>> & {
		variant?: MarkerVariant;
		child?: Snippet<[{ props: Record<string, unknown> }]>;
	} = $props();

	const mergedProps = $derived({
		class: cn(markerVariants({ variant }), className),
		'data-slot': 'marker',
		'data-variant': variant,
		...restProps
	});
</script>

{#if child}
	{@render child({ props: mergedProps })}
{:else}
	<div bind:this={ref} {...mergedProps}>
		{@render mergedProps.children?.()}
	</div>
{/if}
