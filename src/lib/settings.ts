/**
 * Окно настроек: разделы слева, страница раздела справа. Данные окно берёт с
 * /settings/data при открытии, формы отправляются в действия /settings.
 */

export const SETTINGS_SECTIONS = [
	{ id: 'profile', label: 'Профиль', hint: 'Имя для приветствия, почта и выход из аккаунта.' },
	{ id: 'appearance', label: 'Внешний вид', hint: 'Светлый, тёмный или как в системе.' },
	{
		id: 'region',
		label: 'Страна и время',
		hint: 'Где ты сейчас: от этого зависят валюта записей и часовой пояс.'
	},
	{
		id: 'telegram',
		label: 'Telegram-бот',
		hint: 'Записывай траты с телефона за пару секунд: «250 продукты», «+30000 зарплата».'
	},
	{
		id: 'applepay',
		label: 'Apple Pay',
		hint: 'Оплаты iPhone сами попадают в расходы — команда присылает сумму и магазин.'
	},
	{
		id: 'advisor',
		label: 'Наставник',
		hint: 'Сколько откладывать в месяц и какие отчёты присылает бот.'
	},
	{
		id: 'security',
		label: 'Безопасность',
		hint: 'Почта и пароль для входа и устройства, где открыт FinTrack.'
	},
	{ id: 'data', label: 'Данные', hint: 'Все операции одним файлом и справка.' }
] as const;

export type SettingsSection = (typeof SETTINGS_SECTIONS)[number]['id'];

export const DEFAULT_SECTION: SettingsSection = 'profile';

/** Якоря прежней страницы настроек (/settings#telegram) → раздел окна. */
const ANCHORS: Record<string, SettingsSection> = {
	country: 'region',
	region: 'region',
	reports: 'advisor',
	advisor: 'advisor',
	telegram: 'telegram',
	applepay: 'applepay',
	'apple-pay': 'applepay',
	security: 'security',
	profile: 'profile',
	appearance: 'appearance',
	data: 'data'
};

export function sectionFromHash(hash: string): SettingsSection {
	return ANCHORS[hash.replace(/^#/, '')] ?? DEFAULT_SECTION;
}

export type SettingsData = {
	profile: { name: string; email: string };
	region: { country: string; timezone: string };
	reports: { weekly: boolean; monthly: boolean; goalUsd: number };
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
