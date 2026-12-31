<script lang="ts">
	import { Collapsible } from 'bits-ui';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import { cn, type WithoutChild } from '$lib/utils.js';
	import TraceIcon from './trace-icon.svelte';

	let {
		ref = $bindable(null),
		class: className,
		children,
		...restProps
	}: WithoutChild<Collapsible.TriggerProps> = $props();
</script>

<Collapsible.Trigger
	bind:ref
	data-slot="trace-collapsible-trigger"
	class={cn(
		'group/trace-collapsible-trigger flex w-fit max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-md text-left text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 has-[[data-status=error]]:text-destructive',
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<TraceIcon
		class="transition-transform group-aria-expanded/trace-collapsible-trigger:rotate-90 motion-reduce:transition-none [&_svg]:size-3.5"
	>
		<ChevronRight strokeWidth={2} />
	</TraceIcon>
</Collapsible.Trigger>
