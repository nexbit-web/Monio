import { db } from '$lib/server/db';
import { activeSessions, verifyPassword } from '$lib/server/auth';
import { KNOWN_PASSWORDS } from '$lib/server/password';
import { botUsername, isBotConfigured } from '$lib/server/telegram';
import type { SettingsData } from '$lib/settings';

type User = NonNullable<App.Locals['user']>;

export const DEMO_EMAIL = 'demo@moneta.local';

async function usesKnownPassword(hash: string): Promise<boolean> {
	// проверяем только самые вероятные, каждая проверка — scrypt (~50 мс)
	for (const p of KNOWN_PASSWORDS.slice(0, 2)) if (await verifyPassword(hash, p)) return true;
	return false;
}

/** Всё, что показывает окно настроек, — одним запросом при открытии. */
export async function loadSettings(user: User): Promise<SettingsData> {
	const [links, sessions, knownPassword, username, lastPayment] = await Promise.all([
		db.telegramLink.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } }),
		activeSessions(user.id),
		usesKnownPassword(user.passwordHash),
		botUsername(),
		db.transaction.findFirst({
			where: { userId: user.id, source: 'APPLE_PAY' },
			orderBy: { createdAt: 'desc' },
			select: { createdAt: true }
		})
	]);

	return {
		profile: { name: user.name ?? '', email: user.email },
		region: { country: user.country, timezone: user.timezone },
		reports: { weekly: user.weeklyReport, monthly: user.monthlyReport, goalUsd: user.goalUsd },
		security: { sessions, knownPassword, demoEmail: user.email === DEMO_EMAIL },
		telegram: {
			configured: isBotConfigured(),
			username,
			links: links.map((l) => ({
				// BigInt в JSON не бывает — отдаём строкой
				telegramId: l.telegramId.toString(),
				username: l.username,
				firstName: l.firstName,
				createdAt: l.createdAt.toISOString()
			}))
		},
		applePay: {
			since: user.apiTokenHash ? (user.apiTokenAt?.toISOString() ?? null) : null,
			lastAt: lastPayment?.createdAt.toISOString() ?? null
		}
	};
}
