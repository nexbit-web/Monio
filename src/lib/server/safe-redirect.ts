/**
 * Куда вернуть после входа — только на свой сайт. Адрес приходит из ссылки
 * (?redirectTo=…), то есть его может подставить кто угодно. Проверка по
 * первым символам не годится: «//evil.com», «/\evil.com» и «/<Tab>/evil.com»
 * браузер прочтёт как чужой сайт. Поэтому адрес разбираем так же, как
 * браузер, и оставляем путь, только если сайт тот же.
 */
export function safeRedirect(target: string, origin: string): string {
	if (!target.startsWith('/')) return '/';
	try {
		const url = new URL(target, origin);
		if (url.origin === origin) return url.pathname + url.search + url.hash;
	} catch {
		// не адрес — на главную
	}
	return '/';
}
