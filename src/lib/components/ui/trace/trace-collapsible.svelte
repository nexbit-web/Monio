<script lang="ts">
	import { Collapsible } from 'bits-ui';
	import { cn } from '$lib/utils.js';

	let {
		ref = $bindable(null),
		open = $bindable(false),
		class: className,
		...restProps
	}: Collapsible.RootProps = $props();
</script>

<Collapsible.Root
	bind:ref
	bind:open
	data-slot="trace-collapsible"
	class={cn('flex w-full min-w-0 flex-col', className)}
	{...restProps}
/>
