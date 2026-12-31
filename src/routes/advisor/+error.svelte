<script lang="ts">
	/**
	 * Наставник не загрузился: заголовок на месте, вместо цифр — «Повторить».
	 * Курс недоступен (503) — так и говорим.
	 */
	import { page } from '$app/state';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LoadError from '$lib/components/ds/load-error.svelte';
</script>

<svelte:head><title>Наставник · FinTrack</title></svelte:head>

<PageTitle title="Наставник" />

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<div role="alert">
		{#if page.status === 503}
			<LoadError
				title="Курс валюты сейчас недоступен"
				text="Цель в долларах не перевести в валюту страны. Открой страницу через пару минут."
			/>
		{:else}
			<LoadError />
		{/if}
	</div>
</div>
