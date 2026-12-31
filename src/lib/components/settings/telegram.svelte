<script lang="ts">
	/**
	 * Telegram: подключённые аккаунты (отключить — с «Отменить»), одноразовая
	 * ссылка для нового и отчёты бота — переключатели сохраняются сразу.
	 */
	import { postAction } from '$lib/action';
	import { formatDay } from '$lib/date';
	import { useSettingsDialog } from '$lib/settings-dialog.svelte';
	import type { SettingsData } from '$lib/settings';
	import toast from '$lib/toast.svelte';
	import {
		caption,
		group,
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
	const linked = $derived(data.telegram.links.length > 0);

	type Link = SettingsData['telegram']['links'][number];
	const nameOf = (l: Link) => l.firstName ?? (l.username ? `@${l.username}` : 'Telegram');

	function unlink(l: Link) {
		void save(
			dialog,
			'telegramUnlink',
			{ id: l.telegramId },
			{
				success: 'Telegram отключён',
				undo: (r) =>
					save(
						dialog,
						'telegramRelink',
						{ undo: String(r.undo ?? '') },
						{
							success: 'Telegram снова подключён'
						}
					)
			}
		);
	}

	// ── Подключение: одноразовая ссылка, пока Telegram не подключился
	type LinkCode = { code: string; url: string | null };
	let pending = $state<LinkCode | null>(null);
	let linkedBefore = $state(0);
	let asking = $state(false);

	$effect(() => {
		if (pending && data.telegram.links.length > linkedBefore) {
			pending = null;
			toast.snack('Telegram подключён', { mark: 'check' });
		}
	});

	async function connect() {
		if (asking) return;
		asking = true;
		const result = await postAction('telegramLink', {}, '/settings');
		asking = false;
		if (result.type === 'success' && result.data?.link) {
			linkedBefore = data.telegram.links.length;
			pending = result.data.link as LinkCode;
		} else if (result.type === 'redirect') {
			location.href = result.location;
		} else {
			toast.snack(
				result.type === 'failure'
					? String(result.data?.message ?? 'Не получилось')
					: 'Не удалось получить ссылку',
				{ mark: 'warning' }
			);
		}
	}

	// ── Отчёты: показываем новое положение сразу, ошибка — возвращаем
	let weekly = $derived(data.reports.weekly);
	let monthly = $derived(data.reports.monthly);

	async function toggle(which: 'weekly' | 'monthly') {
		const next = which === 'weekly' ? !weekly : !monthly;
		if (which === 'weekly') weekly = next;
		else monthly = next;
		const what = which === 'weekly' ? 'Отчёт за неделю' : 'Итог месяца';
		const ok = await save(
			dialog,
			'reports',
			{ [which]: String(next) },
			{
				success: `${what} ${next ? 'включён' : 'выключен'}`,
				undo: () =>
					save(dialog, 'reports', { [which]: String(!next) }, { success: `${what}: как было` })
			}
		);
		if (!ok) {
			if (which === 'weekly') weekly = !next;
			else monthly = !next;
		}
	}
</script>

<!-- Вернулся из Telegram — смотрим, подключился ли. -->
<svelte:window onfocus={() => pending && dialog.refresh()} />

{#snippet switcher(on: boolean, label: string, onclick: () => void)}
	<button
		type="button"
		role="switch"
		aria-checked={on}
		aria-label={label}
		disabled={!linked}
		class="group -my-1 flex h-11 w-12 shrink-0 items-center justify-center rounded-full outline-none disabled:opacity-45 sm:h-8 sm:w-11"
		{onclick}
	>
		<span
			class="flex h-5 w-9 items-center rounded-full p-0.5 transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring/50 {on
				? 'bg-primary'
				: 'bg-soft'}"
		>
			<span
				class="size-4 rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-transform motion-reduce:transition-none {on
					? 'translate-x-4'
					: ''}"
			></span>
		</span>
	</button>
{/snippet}

<div class="flex flex-col gap-5">
	<section class={section}>
		<h3 class={caption}>Подключённые аккаунты</h3>
		{#if !data.telegram.configured}
			<div class="{group} px-3.5 py-3 text-[13px]">
				<p class="font-medium">Бот ещё не настроен</p>
				<ol class="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
					<li>
						Открой <a
							href="https://t.me/BotFather"
							class="text-link hover:underline"
							target="_blank"
							rel="noreferrer">@BotFather</a
						>, отправь <code>/newbot</code> и придумай имя.
					</li>
					<li>Скопируй токен в файл <code>.env</code>: <code>TELEGRAM_BOT_TOKEN=…</code></li>
					<li>Перезапусти FinTrack и запусти бота: <code>npm run bot</code></li>
				</ol>
			</div>
		{:else}
			<div class={group}>
				{#each data.telegram.links as l (l.telegramId)}
					<div class={row}>
						<span class={rowText}>
							<span class={rowTitle}>{nameOf(l)}</span>
							<span class={rowSub}>
								Подключён {formatDay(new Date(l.createdAt), data.region.timezone)}{l.username &&
								l.firstName
									? ` · @${l.username}`
									: ''}
							</span>
						</span>
						<button type="button" class={quietAction} onclick={() => unlink(l)}>Отключить</button>
					</div>
				{/each}
				{#if pending}
					<div class="flex flex-col gap-2.5 px-3.5 py-3">
						<p class="text-[14px]">
							Открой бота и нажми <b class="font-semibold">Start</b>. Ссылка одноразовая и действует
							15 минут.
						</p>
						<div class="flex flex-wrap items-center gap-x-4 gap-y-2">
							{#if pending.url}
								<a
									href={pending.url}
									target="_blank"
									rel="noreferrer"
									class="inline-flex h-11 items-center rounded-full bg-primary px-4 text-[14px] font-semibold text-primary-foreground transition-colors hover:bg-primary-hover sm:h-8 sm:px-3.5"
								>
									Открыть @{data.telegram.username}
								</a>
							{/if}
							<span class="text-[12px] text-muted-foreground">
								или отправь боту
								<code class="rounded-[6px] bg-fill px-1.5 py-0.5 text-foreground select-all"
									>/start {pending.code}</code
								>
							</span>
						</div>
					</div>
				{:else}
					<div class="flex min-h-11 items-center py-1 pr-2 pl-1.5">
						<button type="button" class={linkAction} onclick={connect} disabled={asking}>
							{linked ? 'Подключить ещё один' : 'Подключить Telegram'}
						</button>
					</div>
				{/if}
			</div>
		{/if}
		<p class={note}>Напиши боту «250 продукты» или «+30000 зарплата», и операция запишется.</p>
	</section>

	<section class={section}>
		<h3 class={caption}>Отчёты от бота</h3>
		<div class={group}>
			<div class={row}>
				<span class={rowText}>
					<span class={rowTitle}>За неделю</span>
					<span class={rowSub}>В воскресенье вечером, около 19–20 часов</span>
				</span>
				{@render switcher(weekly && linked, 'Отчёт за неделю', () => toggle('weekly'))}
			</div>
			<div class={row}>
				<span class={rowText}>
					<span class={rowTitle}>За месяц</span>
					<span class={rowSub}>1-го числа: выполнена ли цель, а если нет, то почему</span>
				</span>
				{@render switcher(monthly && linked, 'Отчёт за месяц', () => toggle('monthly'))}
			</div>
		</div>
		<p class={note}>
			{#if !linked}Чтобы получать отчёты, подключи Telegram.{/if}
			<a href="/advisor" class="text-link hover:underline" onclick={() => (dialog.open = false)}>
				Цель меняется в Наставнике
			</a>
		</p>
	</section>
</div>
