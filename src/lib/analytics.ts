/**
 * Подписи и даты для «Аналитики»: периоды «3 / 6 /
 * 12 месяцев» и свои даты «23–31 декабря», сетка календаря, быстрые кнопки.
 * Чистые функции — без базы и браузера, чтобы проверять тестами.
 */
import {
	addDaysToKey,
	daysInMonth,
	isDayKey,
	monthGen,
	monthShort,
	monthsBetween,
	shiftMonth
} from './date.ts';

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
 * Самый ранний день, который можно выбрать: первое число месяца 11 месяцев
 * назад — последние 12 месяцев вместе с текущим, как листает календарь.
 */
export function earliestDay(today: string): string {
	return `${shiftMonth(monthOf(today), -11)}-01`;
}

/** Настоящий день: «2026-02-30» разбирается, но такого дня нет. */
const realDay = (s: string | null): s is string => isDayKey(s) && addDaysToKey(s, 0) === s;

export type PickedRange = { from: string; to: string };

/**
 * Свои даты из адреса (?from=…&to=…). Нет их — null, и страница показывает
 * месяцы. Есть — проверяем всерьёз: дни настоящие, начало не позже конца,
 * конец не позже сегодня, начало — в последних 12 месяцах. Что-то не так —
 * понятная ошибка вместо пустой страницы.
 */
export function checkRange(
	from: string | null,
	to: string | null,
	today: string
): PickedRange | { error: string } | null {
	if (!from && !to) return null;
	const again = ' Выбери даты в календаре.';
	if (!realDay(from) || !realDay(to)) return { error: `Таких дат нет.${again}` };
	if (from > to) return { error: `Начало периода позже конца.${again}` };
	if (to > today) return { error: `Этот день ещё не наступил.${again}` };
	if (from < earliestDay(today)) {
		return { error: `Аналитика считает последние 12 месяцев.${again}` };
	}
	return { from, to };
}

/**
 * Шкала графика: круглый шаг (1, 2, 2,5 или 5 с нулями), не больше пяти
 * шагов, всегда от нуля. top и всё на выходе — в центах.
 */
export function niceScale(top: number): { roof: number; ticks: number[] } {
	const peak = Math.max(top, 100) / 100;
	const power = 10 ** Math.floor(Math.log10(peak));
	const step =
		[0.2, 0.25, 0.5, 1, 2, 2.5, 5].map((k) => k * power).find((k) => Math.ceil(peak / k) <= 5) ??
		10 * power;
	const count = Math.ceil(peak / step);
	return {
		roof: Math.round(count * step * 100),
		ticks: Array.from({ length: count + 1 }, (_, i) => Math.round(i * step * 100))
	};
}

/** Доля строкой: «57 %», совсем немного — «<1 %», а не «0 %». */
export function shareLabel(part: number, whole: number): string {
	const x = whole > 0 ? part / whole : 0;
	return `${x > 0 && x < 0.005 ? '<1' : Math.round(x * 100)}\u00a0%`;
}

/**
 * «Больше обычного»: сумма месяца выше средней по категории на 15 %.
 * Сравниваем, только если у категории хотя бы три месяца с суммами.
 */
export function isHigh(values: readonly number[], v: number): boolean {
	const seen = values.filter(Boolean);
	if (seen.length < 3) return false;
	return v > (seen.reduce((s, x) => s + x, 0) / seen.length) * 1.15;
}

/** Столбик графика: месяц или день. from–to — что откроется в «Операциях». */
export type Bar = { key: string; from: string; to: string; income: number; expense: number };

export type ReportShape = {
	/** дней в периоде */
	length: number;
	/** график по дням, категории — долями */
	daily: boolean;
	/** «3 / 6 / 12 месяцев», но операции только в этом месяце — показаны его дни */
	solo: string | null;
	bars: Bar[];
	/** колонки таблицы категорий; по дням — пусто */
	months: Bar[];
	income: number;
	expense: number;
	/** средние расходы за закончившийся месяц с операциями; таких нет — null */
	perMonth: number | null;
	/** за свои даты: расходы, делённые на все дни периода; за один день — null */
	perDay: number | null;
};

/**
 * Что показать за период from–to по суммам дней (в центах): месяцы или дни,
 * итоги и средние. Даты до 31 дня — дни; 3/6/12 месяцев, но операции только
 * в одном — дни этого месяца, а не один столбик среди пустых.
 */
export function shapeReport(o: {
	from: string;
	to: string;
	/** свои даты, а не 3/6/12 месяцев */
	custom: boolean;
	/** текущий месяц: он не закончился и в среднее не входит */
	nowMonth: string;
	days: ReadonlyMap<string, { income: number; expense: number }>;
}): ReportShape {
	const dayBars: Bar[] = daysBetween(o.from, o.to).map((key) => ({
		key,
		from: key,
		to: key,
		income: o.days.get(key)?.income ?? 0,
		expense: o.days.get(key)?.expense ?? 0
	}));
	const months: Bar[] = monthsBetween(monthOf(o.from), monthOf(o.to)).map((key) => {
		const first = `${key}-01`;
		const last = `${key}-${String(daysInMonth(key)).padStart(2, '0')}`;
		const from = first < o.from ? o.from : first;
		const to = last > o.to ? o.to : last;
		const inside = dayBars.filter((d) => d.key >= from && d.key <= to);
		return {
			key,
			from,
			to,
			income: inside.reduce((s, d) => s + d.income, 0),
			expense: inside.reduce((s, d) => s + d.expense, 0)
		};
	});
	const used = months.filter((m) => m.income || m.expense);
	const solo = !o.custom && used.length === 1 ? used[0] : null;
	const daily = (o.custom && dayBars.length <= 31) || !!solo;
	const income = dayBars.reduce((s, d) => s + d.income, 0);
	const expense = dayBars.reduce((s, d) => s + d.expense, 0);
	const closed = o.custom ? [] : used.filter((m) => m.key !== o.nowMonth);
	return {
		length: dayBars.length,
		daily,
		solo: solo?.key ?? null,
		bars: !daily
			? months
			: solo
				? dayBars.filter((d) => d.key >= solo.from && d.key <= solo.to)
				: dayBars,
		months: daily ? [] : months,
		income,
		expense,
		perMonth: closed.length
			? Math.round(closed.reduce((s, m) => s + m.expense, 0) / closed.length)
			: null,
		perDay: o.custom && dayBars.length > 1 ? Math.round(expense / dayBars.length) : null
	};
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
		{ label: 'Месяц', from: `${monthOf(today)}-01`, to: today }
	];
}

/** Доля от целого в процентах, целым числом; при нуле — null. */
export function percentOf(part: number, whole: number): number | null {
	return whole > 0 ? Math.round((part / whole) * 100) : null;
}
