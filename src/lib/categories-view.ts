/**
 * Раскладка страницы «Категории». Сверху то, на что уже ушли деньги в этом
 * месяце (по сумме), ниже — «пока без трат»: сперва те, где операций больше.
 * Длинный хвост прячется под «Ещё N категорий».
 */
import { CATEGORY_ICONS, iconKey, type IconKey } from './icon-keys.ts';

type Kind = 'EXPENSE' | 'INCOME';

/**
 * Раскладка списка: с тратами в этом месяце — сверху,
 * по сумме; «Были раньше» — где операции были, но не в этом месяце, по их
 * числу; остальные (операций ещё не было) — под «Остальные категории N».
 */
export function groupCategories<T extends { monthTotal: number; txCount: number }>(
	list: readonly T[]
): { busy: T[]; idle: T[]; rest: T[] } {
	const busy = list.filter((c) => c.monthTotal > 0).sort((a, b) => b.monthTotal - a.monthTotal);
	// sort стабильный: при равном числе операций остаётся порядок из базы
	const idle = list
		.filter((c) => !(c.monthTotal > 0) && c.txCount > 0)
		.sort((a, b) => b.txCount - a.txCount);
	const rest = list.filter((c) => !(c.monthTotal > 0) && !(c.txCount > 0));
	return { busy, idle, rest };
}

/**
 * Поиск по названию и ключевым словам: «атб» найдёт «Продукты», и «продукты»
 * тоже — по слову «продукт», которым запрос начинается.
 */
export function matchesQuery(c: { name: string; keywords: readonly string[] }, query: string) {
	const q = query.trim().toLowerCase();
	if (!q) return true;
	return (
		c.name.toLowerCase().includes(q) ||
		c.keywords.some((k) => k.includes(q) || (k.length >= 3 && q.startsWith(k)))
	);
}

/** «продукт, хлеб, молоко, супермаркет и ещё 16». Пять слов показываем целиком. */
export function keywordPreview(words: readonly string[], shown = 4): string {
	if (words.length <= shown + 1) return words.join(', ');
	return `${words.slice(0, shown).join(', ')} и ещё ${words.length - shown}`;
}

/** Самые частые значки для типа — в окне они идут первыми. */
const QUICK: Record<Kind, IconKey[]> = {
	EXPENSE: [
		'groceries',
		'cafe',
		'transport',
		'car',
		'home',
		'utilities',
		'mobile',
		'internet',
		'other'
	],
	INCOME: [
		'salary',
		'freelance',
		'sidejob',
		'cashback',
		'refund',
		'sale',
		'gifts',
		'growth',
		'other'
	]
};

/**
 * Значки, которые можно выбрать в окне категории: свободные в этом типе и свой.
 * Занятый другой категорией (в том числе архивной — её можно вернуть) не
 * предлагаем: два «Продукта» с одной тележкой только путают. Освобождается
 * значок, когда категорию удаляют. Свой — первым, дальше частые для типа.
 */
export function iconChoices(kind: Kind, taken: Iterable<string>, own?: string): IconKey[] {
	const busy = new Set([...taken].map((value) => iconKey(value)));
	const mine = own ? iconKey(own) : undefined;
	const quick = QUICK[kind];
	const ordered = [...quick, ...CATEGORY_ICONS.filter((key) => !quick.includes(key))];
	const free = ordered.filter((key) => !busy.has(key) && key !== mine);
	return mine ? [mine, ...free] : free;
}

/** Сколько значков в первом ряду окна; остальные — под «···». */
export const ICONS_VISIBLE = 8;

/** Сколько меток-слов видно в окне сразу; остальные — под «и ещё N». */
export const CHIPS_VISIBLE = 9;
