<script lang="ts">
	/** Вход и безопасность: почта, пароль, устройства. */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import MonitorX from '@lucide/svelte/icons/monitor-x';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import { block, hint, label, submitter, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();

	const revokedText = (prefix: string) => (result: Record<string, unknown> | undefined) => {
		const revoked = Number(result?.revoked ?? 0);
		return revoked ? `${prefix}Вышли на других устройствах: ${revoked}` : 'Сохранено';
	};
</script>

<section class={block}>
	<div>
		<h3 class={title}>Почта и пароль</h3>
		<p class={hint}>После смены все остальные устройства выйдут из аккаунта.</p>
	</div>
	<form
		method="POST"
		action="/settings?/security"
		class="grid max-w-md gap-4"
		use:enhance={submitter(dialog, {
			success: revokedText('Сохранено. '),
			errorKey: 'securityError',
			reset: true
		})}
	>
		{#if data.security.knownPassword || data.security.demoEmail}
			<div
				class="flex gap-2.5 rounded-[10px] border border-destructive/40 bg-destructive/8 p-3 text-[13px]"
				role="alert"
			>
				<TriangleAlert size={16} class="mt-0.5 shrink-0 text-destructive" />
				<p>
					{#if data.security.knownPassword}
						<b>Пароль известен всем.</b> Он есть в открытом коде FinTrack или в списках самых частых паролей
						— смени его, чтобы никто, кроме тебя, не смог войти.
					{:else}
						<b>Почта для входа — демо-адрес из открытого кода.</b> Пароль у тебя уже свой, но почту лучше
						тоже поменять на свою: тогда для входа не известно ничего.
					{/if}
				</p>
			</div>
		{/if}
		<div>
			<label for="sec-email" class={label}>Почта для входа</label>
			<Input
				id="sec-email"
				name="email"
				type="email"
				autocomplete="username"
				value={data.profile.email}
				maxlength={200}
				required
			/>
		</div>
		<div class="grid gap-4 sm:grid-cols-2">
			<div>
				<label for="sec-new" class={label}>Новый пароль</label>
				<Input
					id="sec-new"
					name="newPassword"
					type="password"
					autocomplete="new-password"
					minlength={10}
					maxlength={200}
					placeholder="от 10 символов"
				/>
			</div>
			<div>
				<label for="sec-repeat" class={label}>Ещё раз</label>
				<Input
					id="sec-repeat"
					name="repeatPassword"
					type="password"
					autocomplete="new-password"
					maxlength={200}
				/>
			</div>
		</div>
		<div>
			<label for="sec-current" class={label}>Текущий пароль — для подтверждения</label>
			<Input
				id="sec-current"
				name="currentPassword"
				type="password"
				autocomplete="current-password"
				maxlength={200}
				required
			/>
		</div>
		<Button type="submit" size="sm" class="w-fit">Сохранить</Button>
	</form>
</section>

<section class={block}>
	<div>
		<h3 class={title}>Устройства</h3>
		<p class={hint}>
			Где сейчас открыт FinTrack: {data.security.sessions}
			{data.security.sessions === 1 ? 'устройство' : 'устройств(а)'}, включая это. Если среди них
			есть чужое — выйди везде.
		</p>
	</div>
	<form
		method="POST"
		action="/settings?/signOutOthers"
		use:enhance={submitter(dialog, { success: revokedText('') })}
	>
		<Button type="submit" variant="outline" size="sm" disabled={data.security.sessions <= 1}>
			<MonitorX /> Выйти на всех остальных
		</Button>
	</form>
</section>
