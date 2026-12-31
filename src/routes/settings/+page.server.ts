import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import { db } from '$lib/server/db';
import {
	checkPassword,
	hashPassword,
	loginLimits,
	passwordProblem,
	revokeOtherSessions,
	verifyPassword
} from '$lib/server/auth';
import { waitText } from '$lib/server/rate-limit';
import { botUsername, createLinkCode, isBotConfigured } from '$lib/server/telegram';
import { hashToken, newToken } from '$lib/server/payments/token';
import { readUndo, signUndo } from '$lib/server/undo';
import { isTimezone } from '$lib/date';
import { isCountry, timezoneOf } from '$lib/countries';
import type { Actions } from './$types';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const securitySchema = z.object({
	email: z.string().trim().toLowerCase().max(200).regex(EMAIL, 'Некорректная почта'),
	newPassword: z.string().max(200).default(''),
	repeatPassword: z.string().max(200).default(''),
	currentPassword: z.string().min(1, 'Введи текущий пароль').max(200)
});

const profileSchema = z.object({ name: z.string().trim().max(60) });

export const actions: Actions = {
	profile: async ({ request, locals }) => {
		const parsed = profileSchema.safeParse(Object.fromEntries(await request.formData()));
		if (!parsed.success)
			return fail(400, { message: parsed.error.issues[0]?.message ?? 'Проверь поля' });
		await db.user.update({
			where: { id: locals.user!.id },
			data: { name: parsed.data.name || null }
		});
		return { saved: true };
	},

	/** Смена почты и/или пароля. Нужен текущий пароль; после — остальные устройства выходят. */
	security: async (event) => {
		const user = event.locals.user!;
		const parsed = securitySchema.safeParse(Object.fromEntries(await event.request.formData()));
		if (!parsed.success)
			return fail(400, { securityError: parsed.error.issues[0]?.message ?? 'Проверь поля' });
		const f = parsed.data;

		const key = user.email;
		const wait = loginLimits.email.blockedFor(key);
		if (wait > 0)
			return fail(429, { securityError: `Слишком много попыток. Попробуй ${waitText(wait)}.` });
		if (!(await checkPassword(user.passwordHash, f.currentPassword))) {
			loginLimits.email.hit(key);
			return fail(400, { securityError: 'Текущий пароль не подходит' });
		}

		const emailChanged = f.email !== user.email;
		if (!emailChanged && !f.newPassword)
			return fail(400, { securityError: 'Нечего менять: впиши новую почту или новый пароль' });

		const data: { email?: string; passwordHash?: string } = {};
		if (f.newPassword) {
			const weak = passwordProblem(f.newPassword, f.email);
			if (weak) return fail(400, { securityError: weak });
			if (f.newPassword !== f.repeatPassword)
				return fail(400, { securityError: 'Новые пароли не совпадают' });
			if (await verifyPassword(user.passwordHash, f.newPassword))
				return fail(400, { securityError: 'Новый пароль совпадает со старым' });
			data.passwordHash = await hashPassword(f.newPassword);
		}
		if (emailChanged) {
			if (await db.user.findUnique({ where: { email: f.email }, select: { id: true } }))
				return fail(400, { securityError: 'Эта почта уже занята' });
			data.email = f.email;
		}

		await db.user.update({ where: { id: user.id }, data });
		loginLimits.email.reset(key);
		const revoked = await revokeOtherSessions(user.id, event);
		return { securitySaved: true, revoked };
	},

	/**
	 * Отчёты бота — за неделю в воскресенье вечером, итог месяца 1-го числа.
	 * Меняется только то, что прислали: переключатель шлёт одно поле
	 * («weekly=true»). Цель Наставника меняется на его странице.
	 */
	reports: async ({ request, locals }) => {
		const form = await request.formData();
		const data: { weeklyReport?: boolean; monthlyReport?: boolean } = {};
		const flag = (name: string) => {
			const v = form.get(name);
			return v === null ? undefined : v === 'true' || v === 'on';
		};
		if (flag('weekly') !== undefined) data.weeklyReport = flag('weekly');
		if (flag('monthly') !== undefined) data.monthlyReport = flag('monthly');
		if (!Object.keys(data).length) return fail(400, { message: 'Нечего сохранять' });
		await db.user.update({ where: { id: locals.user!.id }, data });
		return { reportsSaved: true };
	},

	/**
	 * Страна, где сейчас ведётся учёт (сайт и бот показывают только её записи),
	 * и часовой пояс. Пояс не прислали — ставим пояс страны.
	 */
	country: async ({ request, locals }) => {
		const form = await request.formData();
		const country = String(form.get('country') ?? '');
		if (!isCountry(country)) return fail(400, { message: 'Выбери страну из списка' });
		const timezone = String(form.get('timezone') ?? '').slice(0, 60) || timezoneOf(country);
		if (!isTimezone(timezone)) return fail(400, { message: 'Неизвестный часовой пояс' });
		await db.user.update({ where: { id: locals.user!.id }, data: { country, timezone } });
		return { countrySaved: true };
	},

	signOutOthers: async (event) => {
		const revoked = await revokeOtherSessions(event.locals.user!.id, event);
		return { revoked };
	},

	telegramLink: async ({ locals }) => {
		if (!isBotConfigured())
			return fail(400, { message: 'Бот не настроен: нет TELEGRAM_BOT_TOKEN' });
		const { code, expiresAt } = await createLinkCode(locals.user!.id);
		const username = await botUsername();
		return {
			link: {
				code,
				expiresAt,
				url: username ? `https://t.me/${username}?start=${code}` : null
			}
		};
	},

	/** Отключить Telegram. В ответе — квитанция для «Отменить» в тосте. */
	telegramUnlink: async ({ request, locals }) => {
		const raw = String((await request.formData()).get('id') ?? '');
		if (!/^\d{1,20}$/.test(raw)) return fail(400, { message: 'Некорректный id' });
		const userId = locals.user!.id;
		const link = await db.telegramLink.findFirst({
			where: { telegramId: BigInt(raw), userId },
			select: { telegramId: true, username: true, firstName: true, createdAt: true }
		});
		if (!link) return fail(404, { message: 'Этот Telegram уже отключён' });
		await db.telegramLink.deleteMany({ where: { telegramId: link.telegramId, userId } });
		return {
			unlinked: true,
			undo: signUndo(userId, {
				telegramId: link.telegramId.toString(),
				username: link.username,
				firstName: link.firstName,
				createdAt: link.createdAt.toISOString()
			})
		};
	},

	/** «Отменить» после отключения: тот же Telegram обратно, по квитанции. */
	telegramRelink: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const link = readUndo<{
			telegramId: string;
			username: string | null;
			firstName: string | null;
			createdAt: string;
		}>(userId, String((await request.formData()).get('undo') ?? ''));
		if (!link) return fail(400, { message: 'Отменить уже нельзя — подключи Telegram заново' });
		const telegramId = BigInt(link.telegramId);
		const taken = await db.telegramLink.findUnique({ where: { telegramId } });
		if (taken && taken.userId !== userId)
			return fail(400, { message: 'Этот Telegram уже подключён к другому аккаунту' });
		if (!taken)
			await db.telegramLink.create({
				data: {
					telegramId,
					userId,
					username: link.username,
					firstName: link.firstName,
					createdAt: new Date(link.createdAt)
				}
			});
		return { relinked: true };
	},

	/**
	 * Токен для команды iPhone (Apple Pay). Показываем один раз, в базе — только
	 * хеш; новый сразу отменяет прежний.
	 */
	applePayToken: async ({ locals, url }) => {
		const token = newToken();
		await db.user.update({
			where: { id: locals.user!.id },
			data: { apiTokenHash: hashToken(token), apiTokenAt: new Date() }
		});
		return { applePay: { token, endpoint: `${url.origin}/api/transactions` } };
	},

	/** Отключить Apple Pay: ключ перестаёт работать. Квитанция — для «Отменить». */
	applePayRevoke: async ({ locals }) => {
		const userId = locals.user!.id;
		const user = await db.user.findUnique({
			where: { id: userId },
			select: { apiTokenHash: true, apiTokenAt: true }
		});
		await db.user.update({
			where: { id: userId },
			data: { apiTokenHash: null, apiTokenAt: null }
		});
		return {
			revoked: true,
			undo: user?.apiTokenHash
				? signUndo(userId, {
						hash: user.apiTokenHash,
						at: user.apiTokenAt?.toISOString() ?? null
					})
				: null
		};
	},

	/** «Отменить» после отключения: прежний ключ снова работает, если нового не выпускали. */
	applePayRestore: async ({ request, locals }) => {
		const userId = locals.user!.id;
		const prev = readUndo<{ hash: string; at: string | null }>(
			userId,
			String((await request.formData()).get('undo') ?? '')
		);
		if (!prev) return fail(400, { message: 'Отменить уже нельзя — выпусти новый ключ' });
		const { count } = await db.user.updateMany({
			where: { id: userId, apiTokenHash: null },
			data: { apiTokenHash: prev.hash, apiTokenAt: prev.at ? new Date(prev.at) : new Date() }
		});
		if (!count) return fail(400, { message: 'Уже выпущен новый ключ' });
		return { restored: true };
	}
};
