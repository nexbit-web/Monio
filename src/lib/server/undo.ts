/**
 * «Отменить» для того, что удалено насовсем (отключённый Telegram, ключ
 * Apple Pay): сервер отдаёт подписанную квитанцию с удалёнными данными, и
 * вернуть их можно только по ней — своему пользователю и в течение 5 минут.
 * Без подписи кто угодно мог бы «вернуть» себе чужой Telegram.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';

const TTL_MS = 5 * 60_000;

/** Секрет подписи — любой серверный, которого нет в коде. */
const secret = () =>
	env.UNDO_SECRET || env.CRON_SECRET || env.TELEGRAM_WEBHOOK_SECRET || env.DATABASE_URL || '';

const mac = (body: string) => createHmac('sha256', secret()).update(body).digest('base64url');

export function signUndo(userId: string, data: Record<string, unknown>, now = Date.now()): string {
	const body = Buffer.from(JSON.stringify({ u: userId, e: now + TTL_MS, d: data })).toString(
		'base64url'
	);
	return `${body}.${mac(body)}`;
}

/** Данные квитанции или null: чужая, просрочена, подделана или секрета нет. */
export function readUndo<T>(userId: string, token: string, now = Date.now()): T | null {
	if (!secret()) return null;
	const [body, sig] = token.split('.');
	if (!body || !sig) return null;
	const want = Buffer.from(mac(body));
	const got = Buffer.from(sig);
	if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
	try {
		const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as {
			u: string;
			e: number;
			d: T;
		};
		return parsed.u === userId && parsed.e > now ? parsed.d : null;
	} catch {
		return null;
	}
}
