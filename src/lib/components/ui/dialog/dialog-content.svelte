<script lang="ts">
	import { Dialog as DialogPrimitive } from 'bits-ui';
	import XIcon from '@lucide/svelte/icons/x';
	import { cn, type WithoutChildrenOrChild } from '$lib/utils.js';
	import * as Dialog from './index.js';
	import DialogPortal from './dialog-portal.svelte';
	import type { Snippet } from 'svelte';
	import type { ComponentProps } from 'svelte';

	let {
		ref = $bindable(null),
		class: className,
		portalProps,
		children,
		showCloseButton = true,
		...restProps
	}: WithoutChildrenOrChild<DialogPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof DialogPortal>>;
		children: Snippet;
		showCloseButton?: boolean;
	} = $props();
</script>

<DialogPortal {...portalProps}>
	<Dialog.Overlay />
	<DialogPrimitive.Content
		bind:ref
		data-slot="dialog-content"
		class={cn(
			'fixed z-50 grid w-full [scrollbar-width:none] grid-cols-[minmax(0,1fr)] gap-3.5 overflow-y-auto overscroll-contain bg-popover px-4 pt-2.5 pb-4 text-[14px] leading-5 text-popover-foreground outline-none motion-reduce:animate-none max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[92dvh] max-sm:rounded-t-[16px] max-sm:pb-[calc(16px+env(safe-area-inset-bottom))] max-sm:duration-250 sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-32px)] sm:max-w-[360px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[16px] sm:shadow-[0_24px_80px_rgba(0,0,0,0.25)] sm:duration-200 dark:ring-1 dark:ring-white/6 max-sm:data-open:animate-in max-sm:data-open:slide-in-from-bottom sm:data-open:animate-in sm:data-open:fade-in-0 sm:data-open:zoom-in-95 max-sm:data-closed:animate-out max-sm:data-closed:slide-out-to-bottom sm:data-closed:animate-out sm:data-closed:fade-out-0 sm:data-closed:zoom-out-95',
			className
		)}
		{...restProps}
	>
		{@render children?.()}
		{#if showCloseButton}
			<DialogPrimitive.Close
				data-slot="dialog-close"
				class="absolute top-2 right-1 grid size-11 place-items-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-fill hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 sm:top-2.5 sm:right-2 sm:size-8"
			>
				<XIcon size={16} strokeWidth={2} />
				<span class="sr-only">Закрыть</span>
			</DialogPrimitive.Close>
		{/if}
	</DialogPrimitive.Content>
</DialogPortal>
