/**
 * Классы и сохранение для разделов окна настроек:
 * подпись группы 13 px, серая группа со строками 44 px, пояснение 12 px.
 */
import { invalidateAll } from '$app/navigation';
import { actionError, postAction } from '$lib/action';
import toast from '$lib/toast.svelte';
import type { SettingsDialog } from '$lib/settings-dialog.svelte';

/** Раздел: подпись, группа, пояснение — с отступом 8 px. */
export const section = 'flex flex-col gap-2';
/** Подпись группы: «Внешний вид», «Вход». */
export const caption = 'px-1 text-[13px] font-medium text-muted-foreground';
/** Серая группа строк. */
export const group = 'divide-y divide-border overflow-clip rounded-[12px] bg-block';
/** Строка группы: 44 px, слева название, справа действие. */
export const row =
	'flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-1.5 pr-2 pl-3.5';
export const rowText = 'flex min-w-0 flex-1 flex-col';
export const rowTitle = 'text-[14px] leading-5 font-medium';
export const rowSub = 'text-[12px] leading-4 text-muted-foreground';
/** Пояснение под группой. */
export const note = 'px-1 text-[12px] text-pretty text-muted-foreground';

const action =
	'inline-flex min-h-11 shrink-0 items-center rounded-full px-2.5 text-[14px] transition-colors sm:min-h-8 outline-none hover:bg-fill focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50';
/** Действие в строке синим: «Изменить», «Скачать CSV». */
export const linkAction = `${action} text-link`;
/** Тихое действие: «Отключить», «Не менять». */
export const quietAction = `${action} text-muted-foreground hover:text-foreground`;

/** Поле в раскрытой строке (пароль, почта): 36 px (на телефоне 44), скругление 8. */
export const input =
	'h-11 w-full min-w-0 rounded-[8px] border-0 bg-fill px-2.5 text-[16px] text-foreground sm:h-9 sm:text-[14px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/60';

/**
 * Сохранить сразу, без кнопки: действие /settings, тост с «Отменить» (если
 * передан undo), затем данные окна и страницы под ним — заново. Ошибка —
 * тост «Не удалось сохранить · Повторить». Вернёт ответ действия или null.
 */
export async function save(
	dialog: SettingsDialog,
	name: string,
	fields: Record<string, string>,
	{
		success,
		undo
	}: {
		/** текст тоста; функция — из ответа действия */
		success?: string | ((data: Record<string, unknown>) => string);
		undo?: (data: Record<string, unknown>) => unknown;
	} = {}
): Promise<Record<string, unknown> | null> {
	const result = await postAction(name, fields, '/settings');
	if (result.type === 'redirect') {
		// сессия кончилась — на вход
		location.href = result.location;
		return null;
	}
	if (result.type !== 'success') {
		toast.snack(
			result.type === 'failure'
				? actionError(result, 'Не удалось сохранить')
				: 'Не удалось сохранить',
			{
				mark: 'warning',
				actions:
					result.type === 'failure'
						? undefined
						: [{ label: 'Повторить', run: () => save(dialog, name, fields, { success, undo }) }]
			}
		);
		return null;
	}
	const data = (result.data ?? {}) as Record<string, unknown>;
	await Promise.all([dialog.refresh(), invalidateAll()]);
	if (success)
		toast.snack(typeof success === 'function' ? success(data) : success, {
			mark: 'check',
			undo: undo ? () => undo(data) : undefined
		});
	return data;
}
