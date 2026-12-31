<script lang="ts">
	/**
	 * «Не удалось загрузить данные · Записи на месте. Проверь интернет и
	 * попробуй ещё раз · Повторить» — для страниц ошибки разделов.
	 */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { markBusy } from '$lib/busy';
	import { grayButton } from '$lib/ui';
	import StateCard from './state-card.svelte';

	let {
		title = 'Не удалось загрузить данные',
		text = 'Записи на месте. Проверь интернет и попробуй ещё раз.'
	}: { title?: string; text?: string } = $props();

	async function retry(event: MouseEvent) {
		const done = markBusy(event.currentTarget as HTMLElement);
		try {
			await goto(page.url.href, { invalidateAll: true, noScroll: true, replaceState: true });
		} finally {
			done();
		}
	}
</script>

<StateCard {title} {text}>
	<button type="button" class={grayButton} onclick={retry}>Повторить</button>
</StateCard>
