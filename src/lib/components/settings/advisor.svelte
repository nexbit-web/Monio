<script lang="ts">
	/** Наставник: цель в долларах в месяц и отчёты бота. */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import { block, hint, submitter, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();
</script>

<section class={block}>
	<div>
		<h3 class={title}>Цель и отчёты</h3>
		<p class={hint}>
			Цель — в долларах, в валюту страны переводим по курсу. Бот сам присылает отчёты и итог месяца:
			выполнена ли цель.
		</p>
	</div>
	<form
		method="POST"
		action="/settings?/reports"
		class="grid max-w-md gap-3 text-[13px]"
		use:enhance={submitter(dialog, { errorKey: 'goalError' })}
	>
		<div class="grid gap-1.5">
			<label for="settings-goal" class="font-medium">Откладывать в месяц, $</label>
			<Input
				id="settings-goal"
				name="goalUsd"
				value={String(data.reports.goalUsd)}
				inputmode="numeric"
				maxlength={7}
				class="w-28"
			/>
		</div>
		<label class="flex items-start gap-3">
			<input
				type="checkbox"
				name="weekly"
				checked={data.reports.weekly}
				class="mt-0.5 size-4 accent-primary"
			/>
			<span>
				<span class="font-medium">Отчёт за неделю</span>
				<span class="block text-muted-foreground">в воскресенье вечером, около 19–20 часов</span>
			</span>
		</label>
		<label class="flex items-start gap-3">
			<input
				type="checkbox"
				name="monthly"
				checked={data.reports.monthly}
				class="mt-0.5 size-4 accent-primary"
			/>
			<span>
				<span class="font-medium">Итоги месяца</span>
				<span class="block text-muted-foreground"
					>1-го числа: выполнена ли цель, а если нет — почему</span
				>
			</span>
		</label>
		{#if !data.telegram.links.length}
			<p class="text-muted-foreground">
				Отчёты приходят в Telegram — сначала
				<button
					type="button"
					class="font-medium text-link hover:underline"
					onclick={() => (dialog.section = 'telegram')}>подключи бота</button
				>.
			</p>
		{/if}
		<Button type="submit" size="sm" class="w-fit">Сохранить</Button>
	</form>
</section>
