<script lang="ts">
	/** Профиль: кто вошёл, имя для приветствия и выход с этого устройства. */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import LogOut from '@lucide/svelte/icons/log-out';
	import { block, hint, label, submitter, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();
	const initials = $derived(
		(data.profile.name || data.profile.email).trim().slice(0, 2).toUpperCase()
	);
</script>

<section class={block}>
	<div class="flex items-center gap-3.5">
		<span
			class="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-[17px] font-semibold text-primary-foreground"
		>
			{initials}
		</span>
		<div class="min-w-0">
			<p class="truncate text-[15px] font-semibold">{data.profile.name || 'Без имени'}</p>
			<p class="truncate text-[13px] text-muted-foreground">{data.profile.email}</p>
		</div>
	</div>
</section>

<section class={block}>
	<div>
		<h3 class={title}>Имя</h3>
		<p class={hint}>Так FinTrack и бот обращаются к тебе.</p>
	</div>
	<form
		method="POST"
		action="/settings?/profile"
		class="grid max-w-md gap-4"
		use:enhance={submitter(dialog)}
	>
		<div>
			<label for="settings-name" class={label}>Имя</label>
			<Input id="settings-name" name="name" value={data.profile.name} maxlength={60} />
		</div>
		<Button type="submit" size="sm" class="w-fit">Сохранить</Button>
	</form>
</section>

<section class={block}>
	<div>
		<h3 class={title}>Выход</h3>
		<p class={hint}>Завершить сессию на этом устройстве. Другие устройства останутся в системе.</p>
	</div>
	<form method="POST" action="/logout">
		<button
			type="submit"
			class="flex h-8 items-center gap-2 rounded-[8px] border border-destructive/40 px-3 text-[13px] font-medium text-destructive transition-colors hover:bg-destructive/10"
		>
			<LogOut size={15} />
			Выйти из аккаунта
		</button>
	</form>
</section>
