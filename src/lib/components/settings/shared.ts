import type { SubmitFunction } from '@sveltejs/kit';
import toast from '$lib/toast.svelte';
import type { SettingsDialog } from '$lib/settings-dialog.svelte';

/** Блок страницы настроек: заголовок с пояснением, под ним — управление. */
export const block = 'grid gap-4 border-b border-border py-6 first:pt-1 last:border-b-0';
export const title = 'text-[15px] font-semibold tracking-tight';
export const hint = 'mt-0.5 text-[13px] leading-5 text-muted-foreground';
export const label = 'mb-1.5 block text-[12px] font-medium text-muted-foreground';

type Data = Record<string, unknown> | undefined;

/**
 * Отправка формы из окна: тост об успехе или ошибке, затем данные страницы
 * под окном (валюта, страна) и самого окна — заново.
 */
export function submitter(
	dialog: SettingsDialog,
	{
		success = 'Сохранено',
		errorKey = 'message',
		reset = false
	}: {
		success?: string | ((data: Data) => string);
		/** поле с текстом ошибки в ответе действия */
		errorKey?: string;
		/** очистить поля после успеха (пароли) */
		reset?: boolean;
	} = {}
): SubmitFunction {
	return () =>
		async ({ result, update }) => {
			if (result.type === 'success') {
				toast.success(typeof success === 'function' ? success(result.data) : success);
			} else if (result.type === 'failure') {
				toast.error(String(result.data?.[errorKey] ?? 'Не получилось'));
			} else if (result.type === 'error') {
				toast.error('Ошибка сервера, попробуй ещё раз');
				return;
			}
			await update({ reset: reset && result.type === 'success' });
			if (result.type === 'success') await dialog.refresh();
		};
}
