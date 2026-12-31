<script lang="ts">
	/**
	 * Список не загрузился: сайдбар и заголовок на месте, вместо дней —
	 * спокойная карточка с «Повторить». Данные никуда не делись.
	 */
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import LoadError from '$lib/components/ds/load-error.svelte';
</script>

<svelte:head><title>Операции · FinTrack</title></svelte:head>

<PageTitle title="Операции" />

<div class="flex flex-col gap-8 pt-5 @max-[640px]/page:pt-4">
	<div role="alert">
		<LoadError
			title="Не удалось загрузить операции"
			text="Данные на месте. Проверь интернет и попробуй ещё раз."
		/>
	</div>
</div>
