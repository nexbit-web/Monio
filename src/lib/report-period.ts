/**
 * Отчёт Помощника за период: какие периоды он понимает, как их назвать и
 * какие это даты. Общее для браузера (шаг «Как посчитано») и сервера
 * (подсчёт по базе). Без базы и сети — проверяется тестами.
 *
 * Неделя — с понедельника. Текущий период («эта неделя», «этот месяц») —
 * с начала до сегодня, и сравниваем его с теми же днями периода раньше:
 * понедельник–четверг с понедельником–четвергом прошлой недели.
 */
import { plural } from './accounts-view.ts';
import {
	DAY_MS,
	addDaysToKey,
	daysInMonth,
	isDayKey,
	isMonthKey,
	monthGen,
	monthPrep,
	monthTitle,
	shiftMonth
} from './date.ts';

export const PERIODS = [
	'today',
	'yesterday',
	'this_week',
	'last_week',
	'this_month',
	'last_month',
	'month',
	'this_quarter',
	'last_quarter',
	'this_year',
	'last_year',
	'last_days',
	'custom'
] as const;
export type PeriodKind = (typeof PERIODS)[number];

/** Как период приходит от ИИ или из разбора вопроса — ещё не проверен. */
export type PeriodArgs = {
	period?: unknown;
	/** для last_days: сколько последних дней, 1–366 */
	days?: unknown;
	/** для month: «YYYY-MM» */
	month?: unknown;
	/** для custom: «YYYY-MM-DD», обе даты включительно */
	from?: unknown;
	to?: unknown;
};

/** Самый длинный отчёт — год с хвостиком. */
export const MAX_DAYS = 366;

export type Period = {
	kind: PeriodKind;
	/** первый и последний день, включительно: «2026-12-21» */
	from: string;
	to: string;
	/** такой же период раньше — для сравнения */
	prevFrom: string;
	prevTo: string;
	/** сколько дней */
	days: number;
	/** «за прошлую неделю», «в ноябре», «за 1–15 декабря» */
	title: string;
	/** «Неделей раньше» — подпись к сравнению */
	before: string;
	/** «21–27 декабря» */
	range: string;
};

const isKind = (v: unknown): v is PeriodKind =>
	typeof v === 'string' && (PERIODS as readonly string[]).includes(v);

const pad = (n: number) => String(n).padStart(2, '0');

/** День недели с понедельника: пн — 0, вс — 6. */
export function weekday(key: string): number {
	return (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
}

/** Сколько дней от a до b включительно. */
export function daysBetween(a: string, b: string): number {
	return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS) + 1;
}

const lastDayOf = (month: string) => `${month}-${pad(daysInMonth(month))}`;

/** Тот же день на n месяцев раньше или позже; 31 марта − 1 месяц = 28 (29) февраля. */
function shiftMonthsKey(key: string, n: number): string {
	const month = shiftMonth(key.slice(0, 7), n);
	return `${month}-${pad(Math.min(Number(key.slice(8)), daysInMonth(month)))}`;
}

function quarterStart(key: string): string {
	const m = Number(key.slice(5, 7));
	return `${key.slice(0, 4)}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`;
}

const dayNum = (key: string) => Number(key.slice(8));
const yearOf = (key: string) => Number(key.slice(0, 4));

/** «21 декабря», «21 декабря 2025» — год, только если не текущий. */
function dayText(key: string, year: number): string {
	const text = `${dayNum(key)} ${monthGen(key.slice(0, 7))}`;
	return yearOf(key) === year ? text : `${text} ${yearOf(key)}`;
}

/** «21–27 декабря», «28 ноября – 4 декабря», «28 декабря 2025 – 3 января 2026». */
export function rangeText(from: string, to: string, year: number): string {
	if (from === to) return dayText(from, year);
	const sameYear = yearOf(from) === yearOf(to);
	const tail = sameYear && yearOf(to) !== year ? ` ${yearOf(to)}` : '';
	if (from.slice(0, 7) === to.slice(0, 7))
		return `${dayNum(from)}–${dayNum(to)} ${monthGen(to.slice(0, 7))}${tail}`;
	if (sameYear)
		return `${dayNum(from)} ${monthGen(from.slice(0, 7))} – ${dayNum(to)} ${monthGen(to.slice(0, 7))}${tail}`;
	return `${dayText(from, NaN)} – ${dayText(to, NaN)}`;
}

/** «в ноябре», «в ноябре 2025» */
function inMonth(month: string, year: number): string {
	return `в ${monthPrep(month)}${yearOf(month) === year ? '' : ` ${yearOf(month)}`}`;
}

const nDays = (n: number) => plural(n, ['день', 'дня', 'дней']);

function lastDaysCount(value: unknown): number {
	const n = typeof value === 'number' ? value : Number(value);
	return Number.isFinite(n) ? Math.min(MAX_DAYS, Math.max(1, Math.round(n))) : 7;
}

/**
 * Даты периода по сегодняшнему дню человека (today — «YYYY-MM-DD» в его
 * часовом поясе). Непонятный период — последние 7 дней; будущее обрезаем
 * сегодняшним днём, слишком длинный — годом.
 */
export function resolvePeriod(args: PeriodArgs, today: string): Period {
	const year = yearOf(today);
	const thisMonth = today.slice(0, 7);
	let kind: PeriodKind = isKind(args.period) ? args.period : 'last_days';
	let from: string;
	let to: string;
	let prevFrom: string;
	let prevTo: string;
	let title: string;
	let before: string;

	// месяц: прошедший — целиком, текущий — до сегодня
	const monthSpan = (month: string) => {
		const current = month === thisMonth;
		const prev = shiftMonth(month, -1);
		return {
			from: `${month}-01`,
			to: current ? today : lastDayOf(month),
			prevFrom: `${prev}-01`,
			prevTo: current
				? `${prev}-${pad(Math.min(dayNum(today), daysInMonth(prev)))}`
				: lastDayOf(prev)
		};
	};

	if (kind === 'month' && !(typeof args.month === 'string' && isMonthKey(args.month)))
		kind = 'this_month';
	if (
		kind === 'custom' &&
		!(
			typeof args.from === 'string' &&
			isDayKey(args.from) &&
			typeof args.to === 'string' &&
			isDayKey(args.to)
		)
	)
		kind = 'last_days';

	switch (kind) {
		case 'today':
			from = to = today;
			prevFrom = prevTo = addDaysToKey(today, -1);
			title = 'сегодня';
			before = 'Вчера';
			break;
		case 'yesterday':
			from = to = addDaysToKey(today, -1);
			prevFrom = prevTo = addDaysToKey(today, -2);
			title = 'вчера';
			before = 'Позавчера';
			break;
		case 'this_week':
			from = addDaysToKey(today, -weekday(today));
			to = today;
			prevFrom = addDaysToKey(from, -7);
			prevTo = addDaysToKey(to, -7);
			title = 'на этой неделе';
			before = 'Неделей раньше';
			break;
		case 'last_week':
			from = addDaysToKey(today, -weekday(today) - 7);
			to = addDaysToKey(from, 6);
			prevFrom = addDaysToKey(from, -7);
			prevTo = addDaysToKey(to, -7);
			title = 'за прошлую неделю';
			before = 'Неделей раньше';
			break;
		case 'this_month':
		case 'last_month':
		case 'month': {
			const month =
				kind === 'this_month'
					? thisMonth
					: kind === 'last_month'
						? shiftMonth(thisMonth, -1)
						: (args.month as string) > thisMonth
							? thisMonth
							: (args.month as string);
			({ from, to, prevFrom, prevTo } = monthSpan(month));
			title = inMonth(month, year);
			before = 'Месяцем раньше';
			break;
		}
		case 'this_quarter':
			from = quarterStart(today);
			to = today;
			prevFrom = shiftMonthsKey(from, -3);
			prevTo = shiftMonthsKey(to, -3);
			title = 'в этом квартале';
			before = 'Кварталом раньше';
			break;
		case 'last_quarter':
			from = shiftMonthsKey(quarterStart(today), -3);
			to = lastDayOf(shiftMonth(from.slice(0, 7), 2));
			prevFrom = shiftMonthsKey(from, -3);
			prevTo = lastDayOf(shiftMonth(prevFrom.slice(0, 7), 2));
			title = 'в прошлом квартале';
			before = 'Кварталом раньше';
			break;
		case 'this_year':
			from = `${year}-01-01`;
			to = today;
			prevFrom = `${year - 1}-01-01`;
			prevTo = shiftMonthsKey(today, -12);
			title = 'в этом году';
			before = 'Годом раньше';
			break;
		case 'last_year':
			from = `${year - 1}-01-01`;
			to = `${year - 1}-12-31`;
			prevFrom = `${year - 2}-01-01`;
			prevTo = `${year - 2}-12-31`;
			title = `в ${year - 1} году`;
			before = 'Годом раньше';
			break;
		case 'custom': {
			let a = args.from as string;
			let b = args.to as string;
			if (a > b) [a, b] = [b, a];
			if (b > today) b = today;
			if (a > b) a = b;
			if (daysBetween(a, b) > MAX_DAYS) a = addDaysToKey(b, -(MAX_DAYS - 1));
			from = a;
			to = b;
			const n = daysBetween(from, to);
			prevTo = addDaysToKey(from, -1);
			prevFrom = addDaysToKey(from, -n);
			// целый год — «в 2025 году», а не «за 1 января – 31 декабря»
			const whole = from.endsWith('-01-01') && to === `${from.slice(0, 4)}-12-31`;
			title = whole ? `в ${from.slice(0, 4)} году` : `за ${rangeText(from, to, year)}`;
			before = whole ? 'Годом раньше' : `За ${nDays(n)} до этого`;
			break;
		}
		default: {
			kind = 'last_days';
			const n = lastDaysCount(args.days);
			to = today;
			from = addDaysToKey(today, -(n - 1));
			prevTo = addDaysToKey(from, -1);
			prevFrom = addDaysToKey(from, -n);
			title = `за ${nDays(n)}`;
			before = `За ${nDays(n)} до этого`;
		}
	}

	return {
		kind,
		from,
		to,
		prevFrom,
		prevTo,
		days: daysBetween(from, to),
		title,
		before,
		range: rangeText(from, to, year)
	};
}

/** Название периода для шага «Как посчитано» — без сегодняшней даты: «прошлая неделя». */
export function periodName(args: PeriodArgs): string {
	switch (isKind(args.period) ? args.period : 'last_days') {
		case 'today':
			return 'сегодня';
		case 'yesterday':
			return 'вчера';
		case 'this_week':
			return 'эта неделя';
		case 'last_week':
			return 'прошлая неделя';
		case 'this_month':
			return 'этот месяц';
		case 'last_month':
			return 'прошлый месяц';
		case 'month':
			return typeof args.month === 'string' && isMonthKey(args.month)
				? monthTitle(args.month)
				: 'этот месяц';
		case 'this_quarter':
			return 'этот квартал';
		case 'last_quarter':
			return 'прошлый квартал';
		case 'this_year':
			return 'этот год';
		case 'last_year':
			return 'прошлый год';
		case 'custom':
			return typeof args.from === 'string' &&
				isDayKey(args.from) &&
				typeof args.to === 'string' &&
				isDayKey(args.to)
				? args.from <= args.to
					? rangeText(args.from, args.to, NaN)
					: rangeText(args.to, args.from, NaN)
				: 'свои даты';
		default: {
			const n = lastDaysCount(args.days);
			return n === 1 ? 'последний день' : `последние ${nDays(n)}`;
		}
	}
}

/** Основы названий месяцев — с границей слова, чтобы «смартфон» не стал мартом. */
const MONTH_WORDS = [
	'январ',
	'феврал',
	'март',
	'апрел',
	'ма[йя]',
	'июн',
	'июл',
	'август',
	'сентябр',
	'октябр',
	'ноябр',
	'декабр'
];

/** Слово целиком или основа: «прошл» → прошлую, прошлой, прошлый. */
const has = (q: string, re: string) => new RegExp(`(^|[^а-я])${re}`).test(q);

/**
 * Просьба об отчёте без ИИ: «Отчёт за прошлую неделю», «сводка за ноябрь»,
 * «отчёт за 14 дней». Нужны оба: слово «отчёт» (или «сводка») и понятный
 * период; иначе null — вопрос разберёт ИИ.
 */
export function matchReport(text: string, thisMonth: string): PeriodArgs | null {
	const q = text.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
	if (!has(q, 'отчет') && !has(q, 'сводк')) return null;

	if (has(q, 'позавчера')) return null;
	if (has(q, 'вчера')) return { period: 'yesterday' };
	if (has(q, 'сегодня')) return { period: 'today' };

	const days = /(^|[^0-9])(\d{1,3}) ?(дн|день|дня|дней)/.exec(q);
	if (days) return { period: 'last_days', days: Number(days[2]) };
	if (has(q, '(две|2) ?недел')) return { period: 'last_days', days: 14 };
	if (has(q, '(прошл|прошедш)[а-я]* недел')) return { period: 'last_week' };
	if (has(q, '(эт|текущ)[а-я]* недел')) return { period: 'this_week' };
	if (has(q, 'недел')) return { period: 'last_days', days: 7 };

	// месяц по названию: «за ноябрь», «за ноябрь 2025»
	const index = MONTH_WORDS.findIndex((w) => has(q, w));
	const yearMatch = /(^|[^0-9])(20\d\d)([^0-9]|$)/.exec(q);
	if (index >= 0) {
		const mm = pad(index + 1);
		let month = yearMatch ? `${yearMatch[2]}-${mm}` : thisMonth;
		if (!yearMatch) while (month.slice(5) !== mm) month = shiftMonth(month, -1);
		return month > thisMonth ? null : { period: 'month', month };
	}

	if (has(q, '(прошл|прошедш)[а-я]* месяц')) return { period: 'last_month' };
	if (has(q, 'месяц')) return { period: 'this_month' };
	if (has(q, 'прошл[а-я]* квартал')) return { period: 'last_quarter' };
	if (has(q, 'квартал')) return { period: 'this_quarter' };
	if (has(q, 'прошл[а-я]* год')) return { period: 'last_year' };
	if (yearMatch) {
		const y = Number(yearMatch[2]);
		const current = Number(thisMonth.slice(0, 4));
		if (y === current) return { period: 'this_year' };
		if (y < current) return { period: 'custom', from: `${y}-01-01`, to: `${y}-12-31` };
		return null;
	}
	if (has(q, '(эт|текущ)[а-я]* год') || has(q, 'год')) return { period: 'this_year' };
	return null;
}
