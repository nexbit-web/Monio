<script lang="ts">
	/**
	 * Страна и время. Выбрал страну — часовой пояс сразу становится её
	 * (для стран с несколькими поясами — столичный, остальные — в списке).
	 */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import CountryPicker from '$lib/components/country-picker.svelte';
	import NativeSelect from '$lib/components/native-select.svelte';
	import { timezoneOf, timezonesOf } from '$lib/countries';
	import { timezoneLabel, utcOffset } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import { block, hint, label, submitter, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();

	// выбранные, но ещё не сохранённые; после сохранения — снова из data
	let country = $derived(data.region.country);
	let timezone = $derived(data.region.timezone);

	/** Пояса страны (столичный первым) и сохранённый, если он из другой страны. */
	const zones = $derived.by(() => {
		const now = new Date();
		const ids = [...new Set([...timezonesOf(country), timezone])];
		const offsetMinutes = (id: string) => {
			const m = utcOffset(id, now).match(/([+−])(\d+)(?::(\d+))?/);
			return m ? (m[1] === '−' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
		};
		const [main, ...rest] = ids;
		rest.sort((a, b) => offsetMinutes(a) - offsetMinutes(b) || a.localeCompare(b));
		return [main, ...rest].map((id) => ({ id, label: timezoneLabel(id, now) }));
	});
</script>

<section class={block}>
	<div>
		<h3 class={title}>Где ты сейчас</h3>
		<p class={hint}>
			Сайт и бот показывают записи только этой страны — в её валюте. Приехал в другую страну —
			выбери её здесь или напиши боту «країна Польща». Сравнить страны — в
			<a
				href="/reports#countries"
				class="text-link hover:underline"
				onclick={() => (dialog.open = false)}>Аналитике</a
			>.
		</p>
	</div>
	<form
		method="POST"
		action="/settings?/country"
		class="grid max-w-md gap-4"
		use:enhance={submitter(dialog, { success: 'Страна и время сохранены' })}
	>
		<div>
			<label for="settings-country" class={label}>Страна</label>
			<CountryPicker
				id="settings-country"
				bind:value={country}
				onchange={(code) => (timezone = timezoneOf(code))}
			/>
		</div>
		<div>
			<label for="settings-timezone" class={label}>Часовой пояс</label>
			<NativeSelect id="settings-timezone" name="timezone" bind:value={timezone}>
				{#each zones as z (z.id)}
					<option value={z.id}>{z.label}</option>
				{/each}
			</NativeSelect>
			<p class="mt-1.5 text-[12px] leading-4 text-muted-foreground">
				По нему считаются границы дня и месяца и время отчётов бота.
			</p>
		</div>
		<Button type="submit" size="sm" class="w-fit">Сохранить</Button>
	</form>
</section>
