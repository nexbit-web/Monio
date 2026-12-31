<script lang="ts">
	/**
	 * Аккаунт: имя (сохраняется сразу, с «Отменить»), вход — почта и пароль
	 * раскрываются по «Изменить» и сохраняются кнопкой, с текущим паролем;
	 * устройства — выйти здесь или на всех остальных.
	 */
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { postAction } from '$lib/action';
	import { plural } from '$lib/accounts-view';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import toast from '$lib/toast.svelte';
	import {
		caption,
		group,
		input,
		linkAction,
		note,
		quietAction,
		row,
		rowSub,
		rowText,
		rowTitle,
		save,
		section
	} from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();

	// ── Имя
	const initial = $derived(
		(data.profile.name || data.profile.email).trim().charAt(0).toUpperCase()
	);

	function saveName(el: HTMLInputElement) {
		const name = el.value.trim();
		const prev = data.profile.name;
		if (name === prev) return;
		void save(
			dialog,
			'profile',
			{ name },
			{
				success: name ? `Имя: ${name}` : 'Имя убрано',
				undo: () => save(dialog, 'profile', { name: prev }, { success: 'Имя вернули' })
			}
		);
	}

	// ── Вход: раскрыта почта, пароль или ничего
	let editing = $state<'email' | 'password' | null>(null);
	let email = $state('');
	let current = $state('');
	let fresh = $state('');
	let reveal = $state(false);
	let error = $state('');
	let sending = $state(false);
	let firstField = $state<HTMLInputElement | null>(null);

	async function edit(what: 'email' | 'password') {
		editing = what;
		email = what === 'email' ? data.profile.email : '';
		current = '';
		fresh = '';
		reveal = false;
		error = '';
		await tick();
		firstField?.focus();
	}

	const ready = $derived(
		!!current &&
			(editing === 'email'
				? !!email.trim() && email.trim().toLowerCase() !== data.profile.email
				: fresh.length >= 10)
	);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!ready || sending) return;
		sending = true;
		error = '';
		const result = await postAction(
			'security',
			editing === 'email'
				? { email: email.trim(), currentPassword: current }
				: {
						email: data.profile.email,
						currentPassword: current,
						newPassword: fresh,
						repeatPassword: fresh
					},
			'/settings'
		);
		sending = false;
		if (result.type === 'success') {
			const revoked = Number(result.data?.revoked ?? 0);
			const what = editing === 'email' ? 'Почта изменена' : 'Пароль изменён';
			editing = null;
			await Promise.all([dialog.refresh(), invalidateAll()]);
			toast.snack(revoked ? `${what}. На других устройствах вышли: ${revoked}` : what, {
				mark: 'check'
			});
		} else if (result.type === 'failure') {
			error = String(result.data?.securityError ?? 'Не получилось сохранить');
		} else if (result.type === 'redirect') {
			location.href = result.location;
		} else {
			error = 'Не удалось сохранить. Проверь интернет и попробуй ещё раз.';
		}
	}

	// ── Устройства
	const others = $derived(Math.max(0, data.security.sessions - 1));
	function signOutOthers() {
		void save(
			dialog,
			'signOutOthers',
			{},
			{
				success: (r) => `Вышли на других устройствах: ${Number(r.revoked ?? 0)}`
			}
		);
	}

	const label = 'flex flex-[1_1_200px] flex-col gap-1.5 text-[12px] text-muted-foreground';
	const saveButton =
		'h-11 rounded-full px-4 text-[14px] font-semibold transition-colors outline-none sm:h-8 sm:px-3.5 focus-visible:ring-2 focus-visible:ring-ring/50';
</script>

{#snippet form()}
	<form class="flex flex-col gap-2.5 px-3.5 pt-1 pb-3.5" onsubmit={submit}>
		<div class="flex flex-wrap gap-3">
			{#if editing === 'email'}
				<label class={label}>
					Новая почта
					<input
						bind:this={firstField}
						bind:value={email}
						type="email"
						autocomplete="username"
						maxlength={200}
						class={input}
					/>
				</label>
			{/if}
			<label class={label}>
				Текущий пароль
				{#if editing === 'password'}
					<input
						bind:this={firstField}
						bind:value={current}
						type="password"
						autocomplete="current-password"
						maxlength={200}
						class={input}
					/>
				{:else}
					<input
						bind:value={current}
						type="password"
						autocomplete="current-password"
						maxlength={200}
						class={input}
					/>
				{/if}
			</label>
			{#if editing === 'password'}
				<label class={label}>
					Новый пароль, от 10 символов
					<input
						bind:value={fresh}
						type={reveal ? 'text' : 'password'}
						autocomplete="new-password"
						minlength={10}
						maxlength={200}
						class={input}
					/>
				</label>
			{/if}
		</div>
		{#if editing === 'password'}
			<button
				type="button"
				class="-my-1.5 -ml-2.5 min-h-11 self-start rounded-full px-2.5 text-[13px] text-link outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50 sm:min-h-8"
				onclick={() => (reveal = !reveal)}
			>
				{reveal ? 'Скрыть новый пароль' : 'Показать новый пароль'}
			</button>
		{/if}
		{#if error}
			<p class="text-[13px] text-warn" role="alert">{error}</p>
		{/if}
		<p class="text-[12px] text-muted-foreground">
			На остальных устройствах нужно будет войти заново.
		</p>
		<div class="flex gap-2">
			<button
				type="submit"
				class="{saveButton} {ready
					? 'bg-primary text-primary-foreground hover:bg-primary-hover'
					: 'pointer-events-none bg-fill text-muted-foreground'}"
				aria-disabled={!ready}
			>
				{sending ? 'Сохраняем…' : 'Сохранить'}
			</button>
			<button type="button" class={quietAction} onclick={() => (editing = null)}>Не менять</button>
		</div>
	</form>
{/snippet}

<div class="flex flex-col gap-5">
	<section class={section}>
		<div class={group}>
			<label class="{row} flex-nowrap">
				<span
					class="grid size-9 shrink-0 place-items-center rounded-full bg-fill text-[14px] font-semibold"
					aria-hidden="true"
				>
					{initial}
				</span>
				<span class={rowTitle}>Имя</span>
				<input
					value={data.profile.name}
					maxlength={60}
					autocomplete="name"
					placeholder="Как к тебе обращаться"
					class="h-11 min-w-0 flex-1 rounded-[8px] bg-transparent px-2 text-right text-[16px] outline-none placeholder:text-muted-foreground focus-visible:bg-fill sm:h-8 sm:text-[14px]"
					onchange={(e) => saveName(e.currentTarget)}
					onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				/>
			</label>
		</div>
		<p class={note}>Так к тебе обращаются сайт и бот.</p>
	</section>

	<section class={section}>
		<h3 class={caption}>Вход</h3>
		<div class={group}>
			<div>
				<div class={row}>
					<span class={rowText}>
						<span class={rowTitle}>Почта</span>
						<span class="{rowSub} truncate">{data.profile.email}</span>
					</span>
					{#if editing !== 'email'}
						<button type="button" class={linkAction} onclick={() => edit('email')}>Изменить</button>
					{/if}
				</div>
				{#if editing === 'email'}{@render form()}{/if}
			</div>
			<div>
				<div class={row}>
					<span class={rowTitle}>Пароль</span>
					{#if editing !== 'password'}
						<button type="button" class={linkAction} onclick={() => edit('password')}>
							Изменить
						</button>
					{/if}
				</div>
				{#if editing === 'password'}{@render form()}{/if}
			</div>
		</div>
		{#if data.security.knownPassword}
			<p class="px-1 text-[12px] text-pretty text-warn" role="alert">
				Пароль известен всем: он есть в открытом коде FinTrack или в списках самых частых паролей.
				Смени его, чтобы войти мог только ты.
			</p>
		{:else if data.security.demoEmail}
			<p class="px-1 text-[12px] text-pretty text-warn" role="alert">
				Почта для входа — демо-адрес из открытого кода. Пароль у тебя свой, но почту лучше тоже
				поменять на свою.
			</p>
		{/if}
	</section>

	<section class={section}>
		<h3 class={caption}>Устройства</h3>
		<div class={group}>
			<div class={row}>
				<span class={rowText}>
					<span class={rowTitle}>Этот браузер</span>
					<span class={rowSub}>Сейчас здесь</span>
				</span>
				<form method="POST" action="/logout">
					<button type="submit" class={linkAction}>Выйти</button>
				</form>
			</div>
			<div class={row}>
				{#if others}
					<span class={rowText}>
						<span class={rowTitle}>
							Ещё {plural(others, ['устройство', 'устройства', 'устройств'])}
						</span>
						<span class={rowSub}>Где ещё открыт FinTrack</span>
					</span>
					<button type="button" class={linkAction} onclick={signOutOthers}>Выйти на всех</button>
				{:else}
					<span class="text-[14px] text-muted-foreground">Других устройств нет</span>
				{/if}
			</div>
		</div>
	</section>
</div>
