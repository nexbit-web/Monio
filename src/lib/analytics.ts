/**
 * Подписи и даты для «Аналитики»: периоды «3 / 6 /
 * 12 месяцев» и свои даты «23–31 декабря», сетка календаря, быстрые кнопки.
 * Чистые функции — без базы и браузера, чтобы проверять тестами.
 */
import { addDaysToKey, isDayKey, monthGen, monthShort } from './date.ts';

export const PERIODS = [3, 6, 12] as const;
export type Period = (typeof PERIODS)[number];

/** Дольше года по дням не показываем: столбики стали бы нитками. */
export const MAX_RANGE_DAYS = 366;

function plural(n: number, forms: readonly [string, string, string]): string {
	const a = Math.abs(n) % 100;
	const b = a % 10;
	const form =
		a > 10 && a < 20 ? forms[2] : b === 1 ? forms[0] : b > 1 && b < 5 ? forms[1] : forms[2];
	return `${n} ${form}`;
}

/** «3 месяца», «6 месяцев», «12 месяцев». */
export const periodLabel = (n: number) => plural(n, ['месяц', 'месяца', 'месяцев']);

/** «9 дней», «1 день», «3 дня». */
export const dayCount = (n: number) => plural(n, ['день', 'дня', 'дней']);

const WEEKDAYS = [
	'Воскресенье',
	'Понедельник',
	'Вторник',
	'Среда',
	'Четверг',
	'Пятница',
	'Суббота'
];

const parts = (key: string) => key.split('-').map(Number) as [number, number, number];
const monthOf = (key: string) => key.slice(0, 7);

type MonthWord = (month: string) => string;

/** «24 декабря», с годом, если он не текущий. */
function dayLabel(
	key: string,
	currentYear: number,
	withYear = false,
	word: MonthWord = monthGen
): string {
	const [y, , d] = parts(key);
	return `${d} ${word(monthOf(key))}${withYear || y !== currentYear ? ` ${y}` : ''}`;
}

/**
 * Свои даты коротко: «24 декабря», «23–31 декабря», «28 ноября – 3 декабря»,
 * через год — с годами: «28 декабря 2025 – 3 января 2026». `short` — для
 * переключателя на телефоне: «23–31 дек».
 */
export function rangeLabel(from: string, to: string, currentYear: number, short = false): string {
	const word: MonthWord = short ? (m) => monthShort(m) : monthGen;
	if (from === to) return dayLabel(from, currentYear, false, word);
	const [fy, fm, fd] = parts(from);
	const [ty, tm] = parts(to);
	if (fy === ty && fm === tm) {
		const year = fy !== currentYear ? ` ${fy}` : '';
		return `${fd}–${parts(to)[2]} ${word(monthOf(to))}${year}`;
	}
	if (fy === ty) {
		const year = fy !== currentYear ? ` ${fy}` : '';
		return `${dayLabel(from, fy, false, word)} – ${dayLabel(to, ty, false, word)}${year}`;
	}
	return `${dayLabel(from, currentYear, true, word)} – ${dayLabel(to, currentYear, true, word)}`;
}

/** «Четверг, 31 декабря» — для таблицы по дням (без «Сегодня»: рядом другие дни недели). */
export function dayTitle(key: string, currentYear: number): string {
	const [y, m, d] = parts(key);
	const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
	return `${WEEKDAYS[wd]}, ${dayLabel(key, currentYear)}`;
}

/** Все дни от from до to включительно. */
export function daysBetween(from: string, to: string): string[] {
	const out: string[] = [];
	for (let k = from; k <= to && out.length <= MAX_RANGE_DAYS; k = addDaysToKey(k, 1)) out.push(k);
	return out;
}

/**
 * Даты из адреса: обе — дни, не позже сегодня, не длиннее года. Перепутаны
 * местами — меняем. Что-то не так — null, и страница показывает месяцы.
 */
export function parseRange(
	from: string | null,
	to: string | null,
	today: string
): { from: string; to: string } | null {
	if (!isDayKey(from) || !isDayKey(to)) return null;
	let [a, b] = from <= to ? [from, to] : [to, from];
	if (a > today) return null;
	if (b > today) b = today;
	if (daysBetween(a, b).length > MAX_RANGE_DAYS) a = addDaysToKey(b, -(MAX_RANGE_DAYS - 1));
	return { from: a, to: b };
}

/** Месяц для календаря: недели с понедельника, пустые клетки — null. */
export function monthGrid(month: string): (string | null)[][] {
	const [y, m] = month.split('-').map(Number);
	const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
	const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
	const cells: (string | null)[] = Array(lead).fill(null);
	for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
	while (cells.length % 7) cells.push(null);
	const weeks: (string | null)[][] = [];
	for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
	return weeks;
}

/** Быстрые кнопки над календарём. */
export function quickRanges(today: string): { label: string; from: string; to: string }[] {
	const yesterday = addDaysToKey(today, -1);
	return [
		{ label: 'Сегодня', from: today, to: today },
		{ label: 'Вчера', from: yesterday, to: yesterday },
		{ label: '7 дней', from: addDaysToKey(today, -6), to: today },
		{ label: 'Этот месяц', from: `${monthOf(today)}-01`, to: today }
	];
}

/** Доля от целого в процентах, целым числом; при нуле — null. */
export function percentOf(part: number, whole: number): number | null {
	return whole > 0 ? Math.round((part / whole) * 100) : null;
}
