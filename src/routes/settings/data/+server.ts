import { error, json } from '@sveltejs/kit';
import { loadSettings } from '$lib/server/settings';
import type { RequestHandler } from './$types';

/** Данные окна настроек. Без входа сюда не пустит hooks.server.ts. */
export const GET: RequestHandler = async ({ locals, setHeaders }) => {
	if (!locals.user) error(401, 'Нужно войти');
	setHeaders({ 'cache-control': 'private, no-store' });
	return json(await loadSettings(locals.user));
};
