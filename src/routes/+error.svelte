<script lang="ts">
	/** Страница ошибки в духе дизайна: серая карточка, крупный код, одна кнопка. */
	import { page } from '$app/state';
	import { grayButton } from '$lib/ui';

	const notFound = $derived(page.status === 404);
</script>

<svelte:head><title>{page.status} · FinTrack</title></svelte:head>

<div
	class="mt-6 flex flex-col items-center gap-1.5 rounded-[12px] bg-block px-4 py-10 text-center sm:mt-10"
	role="alert"
>
	<p
		class="text-[44px] leading-none font-semibold tracking-[-0.045em] text-soft tabular-nums sm:text-[56px]"
	>
		{page.status}
	</p>
	<h1 class="mt-2 text-[17px] font-semibold tracking-[-0.015em]">
		{notFound ? 'Такой страницы нет' : 'Что-то пошло не так'}
	</h1>
	<p class="mb-2 max-w-100 text-[14px] text-pretty text-muted-foreground">
		{notFound
			? 'Проверь адрес или вернись на главную.'
			: 'Записи на месте. Обнови страницу через пару секунд.'}
	</p>
	<a href="/" class={grayButton}>На главную</a>
</div>
