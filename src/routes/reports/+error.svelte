<script lang="ts">
	/**
	 * Аналитика не загрузилась: заголовок и период на месте, вместо цифр —
	 * спокойная надпись посередине и «Повторить», как в макете. Неподходящие
	 * даты в адресе (чужие, будущие, старше 12 месяцев) — понятная причина и
	 * ссылка на обычный период, а не пустая страница.
	 */
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { markBusy } from '$lib/busy';
	import PageTitle from '$lib/components/ds/page-title.svelte';
	import { periodLabel, PERIODS } from '$lib/analytics';
	import PillSwitch from './pill-switch.svelte';

	const badDates = $derived(page.status === 400);

	async function retry(event: MouseEvent) {
		const done = markBusy(event.currentTarget as HTMLElement);
		try {
			await goto(page.url.href, { invalidateAll: true, noScroll: true, replaceState: true });
		} finally {
			done();
		}
	}
</script>

<svelte:head><title>Аналитика · FinTrack</title></svelte:head>

<PageTitle title="Аналитика">
	{#snippet center()}
		<PillSwitch
			items={PERIODS.map((p) => ({
				value: String(p),
				label: periodLabel(p),
				short: `${p}\u00a0мес`,
				href: `/reports?n=${p}`
			}))}
			value={badDates ? null : String(Number(page.url.searchParams.get('n')) || 6)}
			label="Период"
			wide
		/>
	{/snippet}
</PageTitle>

<div class="none" role="alert">
	{#if badDates}
		<strong>Эти даты не подходят</strong>
		<span>{page.error?.message}</span>
		<a href="/reports?n=6">Показать 6 месяцев</a>
	{:else}
		<strong>Не удалось загрузить аналитику</strong>
		<span>Операции на месте. Проверь интернет и попробуй ещё раз.</span>
		<button type="button" onclick={retry}>Повторить</button>
	{/if}
</div>

<style>
	.none {
		padding: 72px 16px 0;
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
	span {
		max-width: 420px;
		text-wrap: balance;
	}
	button,
	a {
		display: inline-flex;
		align-items: center;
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
		text-decoration: none;
		cursor: pointer;
	}
	button:focus-visible,
	a:focus-visible {
		outline: 2px solid var(--link);
		outline-offset: 2px;
	}
	@media (hover: hover) {
		button:hover,
		a:hover {
			background: var(--pill-on);
		}
	}
	@container page (max-width: 640px) {
		.none {
			padding-top: 88px;
		}
		button,
		a {
			height: 44px;
			border-radius: 22px;
			padding: 0 18px;
		}
	}
</style>
