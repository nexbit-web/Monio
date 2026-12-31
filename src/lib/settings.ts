/**
 * Окно настроек: четыре раздела слева, раздел справа;
 * на телефоне — список разделов, потом раздел с «Назад». Данные окно берёт с
 * /settings/data при открытии, изменения уходят в действия /settings.
 */

export const SETTINGS_SECTIONS = [
	{ id: 'general', label: 'Общие' },
	{ id: 'account', label: 'Аккаунт' },
	{ id: 'telegram', label: 'Telegram' },
	{ id: 'applepay', label: 'Apple Pay' }
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];

export const DEFAULT_SECTION: SettingsSection = 'general';

/** Якоря ссылок (/settings#telegram), в том числе прежних разделов, → раздел окна. */
const ANCHORS: Record<string, SettingsSection> = {
	general: 'general',
	country: 'general',
	region: 'general',
	appearance: 'general',
	data: 'general',
	account: 'account',
	profile: 'account',
	security: 'account',
	telegram: 'telegram',
	reports: 'telegram',
	advisor: 'telegram',
	applepay: 'applepay',
	'apple-pay': 'applepay'
};

/** Раздел по якорю; без якоря — null: на телефоне тогда сначала список разделов. */
export function sectionFromHash(hash: string): SettingsSection | null {
	return ANCHORS[hash.replace(/^#/, '')] ?? null;
}

export type SettingsData = {
	profile: { name: string; email: string };
	region: { country: string; timezone: string };
	reports: { weekly: boolean; monthly: boolean };
	security: {
		sessions: number;
		/** пароль, который знают все (демо из открытого кода и т.п.) */
		knownPassword: boolean;
		/** почта демо-аккаунта опубликована в коде — половина входа уже известна */
		demoEmail: boolean;
	};
	telegram: {
		configured: boolean;
		username: string | null;
		links: {
			telegramId: string;
			username: string | null;
			firstName: string | null;
			createdAt: string;
		}[];
	};
	applePay: {
		/** когда выпущен действующий токен; null — не подключено */
		since: string | null;
		/** последняя записанная оплата */
		lastAt: string | null;
	};
};
