<script lang="ts">
	import { Collapsible } from 'bits-ui';
	import { cn } from '$lib/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		...restProps
	}: Collapsible.ContentProps = $props();
</script>

<!-- вложенные шаги — со сдвигом под значок строки-заголовка -->
<Collapsible.Content
	bind:ref
	data-slot="trace-collapsible-content"
	class={cn('flex min-w-0 flex-col gap-0.5 pt-1 pl-6', className)}
	{...restProps}
/>
