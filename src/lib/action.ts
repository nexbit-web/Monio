/**
 * Действие страницы (form action) без формы: из пункта меню или из «Отменить»
 * в тосте. Тот же запрос, что делает use:enhance, — ответ ActionResult.
 * `path` — чья это страница («/transactions»), если не текущая.
 */
import { deserialize } from '$app/forms';
import type { ActionResult } from '@sveltejs/kit';

export async function postAction(
	action: string,
	fields: Record<string, string>,
	path = ''
): Promise<ActionResult> {
	const body = new FormData();
	for (const [name, value] of Object.entries(fields)) body.set(name, value);
	try {
		const res = await fetch(`${path}?/${action}`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		});
		return deserialize(await res.text());
	} catch (error) {
		return { type: 'error', error };
	}
}

/** Текст ошибки действия для тоста. */
export function actionError(result: ActionResult, fallback: string): string {
	if (result.type === 'failure') return String(result.data?.message ?? fallback);
	return 'Ошибка сервера, попробуй ещё раз';
}
