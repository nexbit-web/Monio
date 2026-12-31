/**
 * Вопрос Помощнику. Только для вошедшего человека (сессию и Origin проверяет
 * hooks.server.ts, здесь — ещё раз), только по его данным. Вопрос — до 500
 * символов; не больше 10 вопросов в минуту и 300 в сутки, чтобы ИИ не
 * разорил случайный цикл или чужой скрипт.
 *
 * Ответ — JSON { answer } (см. $lib/assistant: числа посчитаны здесь, по
 * базе) или { message } с понятной причиной.
 */
import { json } from '@sveltejs/kit';
import { z } from 'zod';
import { db } from '$lib/server/db';
import { askAssistant } from '$lib/server/assistant';
import { createLimiter, waitText } from '$lib/server/rate-limit';
import { FAILED, MAX_HISTORY, MAX_QUESTION } from '$lib/assistant';
import type { RequestHandler } from './$types';

/** ИИ может думать до ~25 с на запрос и звать подсчёты несколько раз. */
export const config = { maxDuration: 60 };

const perMinute = createLimiter({ max: 10, windowMs: 60_000 });
const perDay = createLimiter({ max: 300, windowMs: 24 * 60 * 60_000 });

const schema = z.object({
	question: z.string().trim().min(1).max(MAX_QUESTION),
	preset: z.enum(['summary', 'days', 'top', 'left', 'report']).optional(),
	month: z
		.string()
		.regex(/^\d{4}-\d{2}$/)
		.optional(),
	page: z.string().max(100).default('/'),
	history: z
		.array(z.object({ q: z.string().max(MAX_QUESTION), a: z.string().max(600) }))
		.max(MAX_HISTORY)
		.default([])
});

export const POST: RequestHandler = async ({ locals, request }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Войди, чтобы спросить' }, { status: 401 });

	const wait = Math.max(perMinute.blockedFor(user.id), perDay.blockedFor(user.id));
	if (wait)
		return json({ message: `Много вопросов подряд. Попробуй ${waitText(wait)}.` }, { status: 429 });

	const parsed = schema.safeParse(await request.json().catch(() => null));
	if (!parsed.success)
		return json({ message: `Вопрос — до ${MAX_QUESTION} символов` }, { status: 400 });

	perMinute.hit(user.id);
	perDay.hit(user.id);

	try {
		const answer = await askAssistant({ db, user }, parsed.data, request.signal);
		return json({ answer });
	} catch (err) {
		// человек нажал «Остановить» — отвечать некому
		if (request.signal.aborted) return new Response(null, { status: 499 });
		console.error('[assistant]', err);
		return json({ message: FAILED }, { status: 502 });
	}
};
