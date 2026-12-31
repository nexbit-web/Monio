<script lang="ts">
	/**
	 * Общие: тема (в этом браузере), где ты сейчас — страна и часовой пояс
	 * (сохраняются сразу, с «Отменить»), выгрузка всех операций и справка.
	 */
	import { onMount } from 'svelte';
	import { resetMode, setMode, userPrefersMode } from 'mode-watcher';
	import Segmented from '$lib/components/ds/segmented.svelte';
	import CountryPicker from '$lib/components/country-picker.svelte';
	import { countryName, currencyOf, currencySymbol, timezoneOf, timezonesOf } from '$lib/countries';
	import { timezoneLabel, utcOffset } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import {
		caption,
		group,
		linkAction,
		note,
		row,
		rowSub,
		rowText,
		rowTitle,
		save,
		section
	} from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();

	// ── Тема: хранится в браузере, на сервере её не знаем — отмечаем после загрузки
	let mounted = $state(false);
	onMount(() => (mounted = true));
	const theme = $derived(mounted ? (userPrefersMode.current ?? 'system') : '');
	const THEMES = [
		{ value: 'light', label: 'Светлая' },
		{ value: 'dark', label: 'Тёмная' },
		{ value: 'system', label: 'Как в системе' }
	];
	function pickTheme(value: string) {
		if (value === 'system') resetMode();
		else setMode(value as 'light' | 'dark');
	}

	// ── Страна и пояс
	const country = $derived(data.region.country);
	const timezone = $derived(data.region.timezone);
	const place = (code: string) => `${countryName(code)}, ${currencySymbol(currencyOf(code))}`;

	/** Пояса страны (столичный первым) и сохранённый, если он из другой страны. */
	const zones = $derived.by(() => {
		const now = new Date();
		const ids = [...new Set([...timezonesOf(country), timezone])];
		const minutes = (id: string) => {
			const m = utcOffset(id, now).match(/([+−])(\d+)(?::(\d+))?/);
			return m ? (m[1] === '−' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
		};
		const [main, ...rest] = ids;
		rest.sort((a, b) => minutes(a) - minutes(b) || a.localeCompare(b));
		return [main, ...rest].map((id) => ({ id, label: timezoneLabel(id, now) }));
	});

	/** Выбранная в меню страна; после сохранения — снова из данных. */
	let picking = $derived(country);

	/** Сменили страну — пояс становится её. «Отменить» возвращает обе. */
	function setCountry(code: string) {
		if (code === country) return;
		const prev = { country, timezone };
		const zone = timezoneOf(code);
		void save(
			dialog,
			'country',
			{ country: code, timezone: zone },
			{
				success:
					zone === prev.timezone
						? `Страна: ${countryName(code)}`
						: `Страна: ${countryName(code)}. Время тоже поменялось`,
				undo: () => save(dialog, 'country', prev, { success: `Снова ${countryName(prev.country)}` })
			}
		);
	}

	function setTimezone(zone: string) {
		if (zone === timezone) return;
		const prev = timezone;
		void save(
			dialog,
			'country',
			{ country, timezone: zone },
			{
				success: `Часовой пояс: ${timezoneLabel(zone)}`,
				undo: () =>
					save(dialog, 'country', { country, timezone: prev }, { success: 'Пояс вернули' })
			}
		);
	}

	const select =
		'min-h-11 max-w-full min-w-0 cursor-pointer appearance-none truncate bg-transparent pr-6 pl-1 text-right text-[14px] text-foreground outline-none [field-sizing:content] [text-align-last:right] focus-visible:underline';
</script>

<div class="flex flex-col gap-5">
	<section class={section}>
		<h3 class={caption}>Внешний вид</h3>
		<div class={group}>
			<div class={row}>
				<span class={rowTitle}>Тема</span>
				<div class="max-sm:w-full">
					<Segmented items={THEMES} value={theme} label="Тема" small onselect={pickTheme} stretch />
				</div>
			</div>
		</div>
	</section>

	<section class={section}>
		<h3 class={caption}>Где ты сейчас</h3>
		<div class={group}>
			<div class={row}>
				<span class={rowTitle} id="settings-country-label">Страна и валюта</span>
				<CountryPicker bind:value={picking} onchange={setCountry} contentClass="w-80">
					{#snippet trigger({ props })}
						<button
							{...props}
							type="button"
							aria-labelledby="settings-country-label"
							class="flex min-h-11 min-w-0 items-center gap-1.5 rounded-[8px] pl-1 text-[14px] text-foreground outline-none focus-visible:underline sm:min-h-8"
						>
							<span class="truncate">{place(country)}</span>
							<ChevronDown size={16} strokeWidth={2} class="shrink-0" />
						</button>
					{/snippet}
				</CountryPicker>
			</div>
			<label class={row}>
				<span class={rowTitle}>Часовой пояс</span>
				<span class="relative flex min-w-0 items-center">
					<select
						class={select}
						value={timezone}
						onchange={(e) => setTimezone(e.currentTarget.value)}
					>
						{#each zones as z (z.id)}
							<option value={z.id}>{z.label}</option>
						{/each}
					</select>
					<ChevronDown
						size={16}
						strokeWidth={2}
						class="pointer-events-none absolute right-0 text-foreground"
					/>
				</span>
			</label>
		</div>
		<p class={note}>
			Сайт и бот показывают записи только этой страны. По часовому поясу считаются дни, месяцы и
			время отчётов. В Telegram страну меняет команда «країна Польща». Сравнить страны можно в
			<a href="/reports" class="text-link hover:underline" onclick={() => (dialog.open = false)}
				>Аналитике</a
			>.
		</p>
	</section>

	<section class={section}>
		<h3 class={caption}>Данные</h3>
		<div class={group}>
			<div class={row}>
				<span class={rowText}>
					<span class={rowTitle}>Все операции: {countryName(country)}</span>
					<span class={rowSub}>Файл открывается в Excel и Google Таблицах</span>
				</span>
				<a href="/transactions/export?m=all" class={linkAction} data-sveltekit-reload download>
					Скачать CSV
				</a>
			</div>
			<div class={row}>
				<span class={rowText}>
					<span class={rowTitle}>Справка</span>
					<span class={rowSub}>Сайт, бот и Наставник — коротко и с примерами</span>
				</span>
				<a href="/help" class={linkAction} onclick={() => (dialog.open = false)}>Открыть</a>
			</div>
		</div>
	</section>
</div>
