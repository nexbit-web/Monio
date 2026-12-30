<script lang="ts">
	/**
	 * «🇺🇦 Украина ₴» — в какой стране сейчас ведётся учёт: записи и суммы на
	 * странице — только её. Нажать — сменить страну в настройках.
	 */
	import { countryName, currencyOf, currencySymbol, flag } from '$lib/countries';
	import { pill } from '$lib/table';

	let { country }: { country: string } = $props();
</script>

<a
	href="/settings#country"
	class={pill}
	title="Записи и суммы — только этой страны. Нажми, чтобы сменить"
>
	<span aria-hidden="true">{flag(country)}</span>
	{countryName(country)}
	<span class="text-muted-foreground">{currencySymbol(currencyOf(country))}</span>
</a>
