/**
 * Разделы приложения — общий список для сайдбара и нижней панели на телефоне.
 *
 * `label` — название в сайдбаре. `short` — подпись под иконкой в нижней
 * панели телефона, по-английски: там тесно, а английские слова короче.
 */

export type NavGlyph =
	| 'overview'
	| 'advisor'
	| 'transactions'
	| 'stats'
	| 'categories'
	| 'accounts'
	| 'help'
	| 'settings';

export type NavItem = {
	href: string;
	label: string;
	short: string;
	glyph: NavGlyph;
	/** служебное — прижато к низу колонки */
	system?: boolean;
	/** на телефоне в нижней панели не помещается — открывается из настроек */
	desktopOnly?: boolean;
};

export const NAV: NavItem[] = [
	{ href: '/', label: 'Обзор', short: 'Home', glyph: 'overview' },
	// Финансовый наставник: сколько откладывать, подушка безопасности, советы.
	{ href: '/advisor', label: 'Наставник', short: 'Coach', glyph: 'advisor' },
	{ href: '/transactions', label: 'Операции', short: 'Activity', glyph: 'transactions' },
	{ href: '/reports', label: 'Аналитика', short: 'Stats', glyph: 'stats' },
	{ href: '/categories', label: 'Категории', short: 'Tags', glyph: 'categories' },
	{ href: '/accounts', label: 'Счета', short: 'Wallets', glyph: 'accounts' },
	// Как пользоваться: CRM, бот и как он выбирает категорию — на трёх языках.
	{
		href: '/help',
		label: 'Как пользоваться',
		short: 'Help',
		glyph: 'help',
		system: true,
		desktopOnly: true
	},
	// Шапки нет: профиль, тема, Telegram-бот, выход и экспорт — в настройках.
	{ href: '/settings', label: 'Настройки', short: 'Settings', glyph: 'settings', system: true }
];

/** Сайдбар: «Обзор» сверху отдельно, разделы — группами с подписью, служебное — внизу. */
export type NavGroup = { label: string | null; items: NavItem[] };

const byHref = (href: string): NavItem => {
	const item = NAV.find((entry) => entry.href === href);
	if (!item) throw new Error(`Нет раздела ${href}`);
	return item;
};

export const NAV_GROUPS: NavGroup[] = [
	{ label: null, items: [byHref('/')] },
	{ label: 'Учёт', items: ['/transactions', '/categories', '/accounts'].map(byHref) },
	{ label: 'Анализ', items: ['/reports', '/advisor'].map(byHref) }
];

export const NAV_SYSTEM: NavItem[] = NAV.filter((item) => item.system);

/** Cookie со свёрнутым сайдбаром — сервер сразу отдаёт страницу нужной ширины. */
export const SIDEBAR_COOKIE = 'fintrack-sidebar';

/** На сколько px сдвигается страница при сворачивании: w-60 − w-14 в app-sidebar. */
export const SIDEBAR_SHIFT = 240 - 56;
/** Сколько длится сворачивание, мс — как MOTION (duration-[260ms]) в app-sidebar. */
export const SIDEBAR_MS = 260;

export function isActive(pathname: string, href: string): boolean {
	if (href === '/') return pathname === '/';
	return pathname === href || pathname.startsWith(`${href}/`);
}
