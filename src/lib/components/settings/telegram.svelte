<script lang="ts">
	/** Telegram-бот: подключённые аккаунты, одноразовая ссылка для нового. */
	import { enhance } from '$lib/busy';
	import { Button } from '$lib/components/ui/button';
	import ActionButton from '$lib/components/action-button.svelte';
	import TelegramLogo from '$lib/components/telegram-logo.svelte';
	import { formatDay } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import toast from '$lib/toast.svelte';
	import Send from '@lucide/svelte/icons/send';
	import Unlink from '@lucide/svelte/icons/unlink';
	import { block, hint, title } from './shared';

	let { data }: { data: SettingsData } = $props();

	const dialog = useSettingsDialog();

	type LinkCode = { code: string; url: string | null };
	/** Ссылка, которую только что выдали, — пока Telegram не подключился. */
	let pending = $state<LinkCode | null>(null);
	let linkedBefore = $state(0);

	// Подключился (нажал Start в боте и вернулся сюда) — ссылка больше не нужна.
	$effect(() => {
		if (pending && data.telegram.links.length > linkedBefore) pending = null;
	});
</script>

<!-- Вернулся из Telegram — смотрим, подключился ли. -->
<svelte:window onfocus={() => pending && dialog.refresh()} />

<section class={block}>
	<div>
		<h3 class="{title} flex items-center gap-2">
			<TelegramLogo size={18} /> Подключённые аккаунты
		</h3>
		<p class={hint}>С каждого из них бот принимает траты и доходы и присылает отчёты.</p>
	</div>

	<div class="grid max-w-xl gap-3 text-[13px]">
		{#if !data.telegram.configured}
			<div class="grid gap-2 rounded-[12px] bg-block p-4">
				<p class="font-medium">Бот ещё не настроен</p>
				<ol class="list-decimal space-y-1 pl-5 text-muted-foreground">
					<li>
						Открой <a
							href="https://t.me/BotFather"
							class="font-medium text-link hover:underline"
							target="_blank"
							rel="noreferrer">@BotFather</a
						>, отправь <code>/newbot</code> и придумай имя.
					</li>
					<li>Скопируй токен в файл <code>.env</code>: <code>TELEGRAM_BOT_TOKEN=…</code></li>
					<li>Перезапусти FinTrack и запусти бота: <code>npm run bot</code></li>
					<li>Вернись сюда и нажми «Подключить».</li>
				</ol>
			</div>
		{:else}
			{#if data.telegram.links.length}
				<ul class="grid gap-1.5">
					{#each data.telegram.links as l (l.telegramId)}
						<li class="flex items-center gap-3 rounded-[10px] bg-block px-3 py-2">
							<span class="size-2 shrink-0 rounded-full bg-[#34c759]"></span>
							<span class="min-w-0 flex-1">
								<span class="font-medium">{l.firstName ?? 'Telegram'}</span>{#if l.username}<span
										class="text-muted-foreground"
									>
										@{l.username}</span
									>{/if}
								<span class="block text-[12px] text-muted-foreground"
									>подключён {formatDay(new Date(l.createdAt), data.region.timezone)}</span
								>
							</span>
							<ActionButton
								action="/settings?/telegramUnlink"
								id={l.telegramId}
								label="Отвязать"
								size="icon-sm"
								confirmText="Отвязать этот Telegram? Бот перестанет принимать от него траты."
								success="Отвязано"
								ondone={() => dialog.refresh()}
							>
								<Unlink />
							</ActionButton>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-muted-foreground">Пока ни одного — подключи свой Telegram.</p>
			{/if}

			{#if pending}
				<div class="grid gap-3 rounded-[12px] border border-primary/30 bg-primary/5 p-4">
					{#if pending.url}
						<p>
							Нажми кнопку — откроется бот, там нажми <b>Start</b>. Ссылка одноразовая и действует
							15 минут.
						</p>
						<Button href={pending.url} target="_blank" rel="noreferrer" size="sm" class="w-fit">
							<Send /> Открыть @{data.telegram.username}
						</Button>
					{/if}
					<p class="text-muted-foreground">
						Или отправь боту команду:
						<code class="rounded bg-muted px-1.5 py-0.5 text-foreground select-all"
							>/start {pending.code}</code
						>
					</p>
				</div>
			{:else}
				<form
					method="POST"
					action="/settings?/telegramLink"
					use:enhance={() =>
						async ({ result, update }) => {
							if (result.type === 'success' && result.data?.link) {
								linkedBefore = data.telegram.links.length;
								pending = result.data.link as LinkCode;
							} else if (result.type === 'failure') {
								toast.error(String(result.data?.message ?? 'Не получилось'));
							} else if (result.type === 'redirect') {
								// сессия кончилась — на вход
								await update();
							} else if (result.type === 'error') {
								toast.error('Ошибка сервера, попробуй ещё раз');
							}
						}}
				>
					<Button type="submit" size="sm" class="w-fit">
						<Send />
						{data.telegram.links.length ? 'Подключить ещё один Telegram' : 'Подключить Telegram'}
					</Button>
				</form>
			{/if}
		{/if}
	</div>
</section>
