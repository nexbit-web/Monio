<script lang="ts">
	/** Откуда операция: Telegram — бумажный самолётик, сайт — глобус, Apple Pay — знак. */
	import ApplePayLogo from '../apple-pay-logo.svelte';
	import Globe from '@lucide/svelte/icons/globe';
	import Send from '@lucide/svelte/icons/send';

	let { source, size = 15 }: { source: 'WEB' | 'TELEGRAM' | 'APPLE_PAY'; size?: number } = $props();
</script>

{#if source === 'TELEGRAM'}
	<Send {size} strokeWidth={1.75} class="shrink-0" aria-hidden="true" />
{:else if source === 'APPLE_PAY'}
	<ApplePayLogo size={size - 1} />
{:else}
	<Globe {size} strokeWidth={1.75} class="shrink-0" aria-hidden="true" />
{/if}
