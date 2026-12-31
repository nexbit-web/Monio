import { json } from '@sveltejs/kit';
import { Api } from 'grammy';
import { z } from 'zod';
import { env } from '$env/dynamic/private';
import { db } from '$lib/server/db';
import { prismaStore } from '$lib/server/bot/store';
import { createLimiter } from '$lib/server/rate-limit';
import { paymentDate, paymentKey, recordPayment } from '$lib/server/payments/record';
import { bearerToken, hashToken } from '$lib/server/payments/token';
import type { RequestHandler } from './$types';

/**
 * Оплаты Apple Pay от команды на iPhone. Одна оплата — один запрос:
 *
 *   POST /api/transactions
 *   Authorization: Bearer ft_…            (токен из Настройки → Apple Pay)
 *   Content-Type: application/json
 *   { "id": "20261230142501123-4821", "amount": "75,00 ₴",
 *     "merchant": "ATB-MARKET", "card": "Приват", "date": "2026-12-30T14:25:01+02:00" }
 *
 * Ответ 200 { "ok": true, "id": …, "duplicate": false } — записано (или уже
 * было: та же операция второй раз не записывается). Только тогда команда
 * удаляет файл операции. Ошибки — { "error": "…" } без поля ok, файл остаётся
 * и уйдёт со следующей отправкой.
 *
 * Отказываем, только когда записать нечего: неверный токен, нет суммы или
 * номера. Дата не в ISO 8601 или номер не по образцу — не повод потерять
 * оплату (см. paymentDate, paymentKey): команду на iPhone собирают руками.
 */

/** Одна оплата — это несколько строк; больше — точно не она. */
const MAX_BODY = 4096;

/** Неверный токен: 10 раз за 15 минут с одного адреса — дальше ждать. */
const badTokens = createLimiter({ max: 10, windowMs: 15 * 60_000 });
/** С верным токеном: очередь из сотни оплат уйдёт за пару минут. */
const perUser = createLimiter({ max: 60, windowMs: 60_000 });

/**
 * Необязательное поле: строка или число; null или что-то другое — поля нет,
 * длинное — обрезаем. Не отказ: магазин или карта — не повод потерять оплату.
 */
const optionalText = (max: number) =>
	z
		.unknown()
		.transform((v) =>
			typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : undefined
		)
		.optional();

const paymentSchema = z.object({
	id: z.union([z.string().max(200), z.number()], { error: 'Нет id операции' }).transform(String),
	amount: z.union([z.string().trim().min(1, 'Нет суммы').max(60), z.number()], {
		error: 'Нет суммы'
	}),
	merchant: optionalText(200),
	card: optionalText(100),
	date: optionalText(80)
});

const NO_STORE = { 'cache-control': 'no-store' };
const problem = (status: number, error: string) => json({ error }, { status, headers: NO_STORE });

let telegram: Api | null | undefined;
/** Клиент Telegram для карточки оплаты; null — бот не настроен. */
function telegramApi(): Api | null {
	if (telegram === undefined) {
		const token = env.TELEGRAM_BOT_TOKEN;
		telegram = token ? new Api(token) : null;
	}
	return telegram;
}

export const POST: RequestHandler = async ({ request, getClientAddress }) => {
	if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY)
		return problem(413, 'Слишком большой запрос');

	const ip = getClientAddress();
	if (badTokens.blockedFor(ip)) return problem(429, 'Слишком много попыток, попробуй позже');

	const token = bearerToken(request.headers.get('authorization'));
	const user = token
		? await db.user.findUnique({
				where: { apiTokenHash: hashToken(token) },
				select: {
					id: true,
					timezone: true,
					country: true,
					telegramLinks: { select: { telegramId: true } }
				}
			})
		: null;
	if (!user) {
		badTokens.hit(ip);
		return problem(401, 'Неверный токен: выпусти новый в FinTrack → Настройки → Apple Pay');
	}

	if (perUser.blockedFor(user.id)) return problem(429, 'Слишком много запросов, попробуй позже');
	perUser.hit(user.id);

	const body = await request.text();
	if (body.length > MAX_BODY) return problem(413, 'Слишком большой запрос');
	let raw: unknown;
	try {
		raw = JSON.parse(body);
	} catch {
		return problem(400, 'Тело запроса — не JSON');
	}
	const parsed = paymentSchema.safeParse(raw);
	if (!parsed.success) return problem(422, parsed.error.issues[0]?.message ?? 'Проверь поля');
	const p = parsed.data;
	const key = paymentKey(p.id, p.amount, p.merchant);
	if (!key) return problem(422, 'Нет id операции');

	const result = await recordPayment(
		prismaStore(db),
		telegramApi(),
		{
			id: user.id,
			tz: user.timezone,
			country: user.country,
			telegramIds: user.telegramLinks.map((l) => l.telegramId)
		},
		{
			id: key,
			amount: p.amount,
			merchant: p.merchant,
			card: p.card,
			date: paymentDate(p.date, new Date())
		}
	);
	if (!result.ok) return problem(result.status, result.message);
	return json({ ok: true, id: result.tx.id, duplicate: result.duplicate }, { headers: NO_STORE });
};
