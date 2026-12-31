<script lang="ts">
	/** Аналитика не загрузилась: заголовок на месте, вместо цифр — «Повторить». */
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LoadError from '$lib/components/ds/load-error.svelte';
</script>

<svelte:head><title>Аналитика · FinTrack</title></svelte:head>

<PageTitle title="Аналитика" />

<div class="flex flex-col gap-6 pt-5 sm:gap-8 @max-[640px]/page:pt-4">
	<div role="alert">
		<LoadError
			title="Не удалось загрузить аналитику"
			text="Операции на месте. Проверь интернет и попробуй ещё раз."
		/>
	</div>
</div>
