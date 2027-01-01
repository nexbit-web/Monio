<script lang="ts">
	/**
	 * Список не загрузился: сайдбар и заголовок на месте, вместо таблицы —
	 * спокойная надпись посередине и «Повторить», как в макете «Таблица
	 * операций». Данные никуда не делись.
	 */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { markBusy } from '$lib/busy';
	import PageTitle from '$lib/components/ds/page-title.svelte';

	async function retry(event: MouseEvent) {
		const done = markBusy(event.currentTarget as HTMLElement);
		try {
			await goto(page.url.href, { invalidateAll: true, noScroll: true, replaceState: true });
		} finally {
			done();
		}
	}
</script>

<svelte:head><title>Операции · FinTrack</title></svelte:head>

<PageTitle title="Операции" />

<div class="none" role="alert">
	<strong>Не удалось загрузить операции</strong>
	<span>Данные на месте. Проверь интернет и попробуй ещё раз.</span>
	<button type="button" onclick={retry}>Повторить</button>
</div>

<style>
	.none {
		padding: 92px 16px 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		text-align: center;
		color: var(--muted-foreground);
	}
	strong {
		font-size: 15px;
		line-height: 20px;
		font-weight: 600;
		color: var(--foreground);
	}
	button {
		margin-top: 12px;
		height: 32px;
		padding: 0 14px;
		border: 0;
		border-radius: 16px;
		background: var(--pill);
		box-shadow: var(--pill-ring);
		color: var(--foreground);
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
	}
	button:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	@media (hover: hover) {
		button:hover {
			background: var(--pill-on);
		}
	}
	@container page (max-width: 640px) {
		.none {
			padding-top: 88px;
		}
		button {
			height: 44px;
			border-radius: 22px;
			padding: 0 18px;
		}
	}
</style>
