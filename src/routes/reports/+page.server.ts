import { db } from '$lib/server/db';
import {
	activeDayKeys,
	depositsTotal,
	inLedger,
	totalsByCategory,
	totalsByCategoryMonth,
	totalsByCountry,
	totalsByDayKey,
	totalsByMonth
} from '$lib/server/finance/stats';
import { convertWith, usdTable } from '$lib/server/rates';
import { ledgerOf } from '$lib/countries';
import {
	currentMonthKey,
	dayKeyOf,
	dayRange,
	monthRange,
	monthsBetween,
	shiftMonth
} from '$lib/date';
import { daysBetween, parseRange, PERIODS } from '$lib/analytics';
import type { CategoryKind } from '$lib/server/prisma/enums';
import type { PageServerLoad } from './$types';

type Cat = { id: string; name: string; icon: string };

/**
 * Аналитика: за последние 3 / 6 / 12 месяцев (?n=) или за свои даты
 * (?from=2026-12-23&to=2026-12-31). Всё — о стране, где сейчас ведётся
 * учёт; другие страны — в блоке «По странам».
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const tz = user.timezone;
	const ledger = ledgerOf(user.country);
	const today = dayKeyOf(new Date(), tz);
	const dates = parseRange(url.searchParams.get('from'), url.searchParams.get('to'), today);

	// точки в календаре — дни с операциями за последние 13 месяцев
	const since = monthRange(shiftMonth(currentMonthKey(tz), -12), tz).start;
	const [categories, active, anyTx] = await Promise.all([
		db.category.findMany({
			where: { userId: user.id },
			select: { id: true, name: true, icon: true }
		}),
		activeDayKeys(db, user.id, tz, since, ledger),
		db.transaction.findFirst({
			where: { userId: user.id, ...inLedger(ledger) },
			select: { id: true }
		})
	]);
	const catById = new Map<string, Cat>(categories.map((c) => [c.id, c]));
	const common = { today, activeDays: active, hasAny: !!anyTx, periods: PERIODS };

	if (dates) {
		const range = { start: dayRange(dates.from, tz).start, end: dayRange(dates.to, tz).end };
		const [byDay, expenseByCat, incomeByCat, deposits, byCountry] = await Promise.all([
			totalsByDayKey(db, user.id, tz, range, ledger),
			totalsByCategory(db, user.id, range, 'EXPENSE', ledger),
			totalsByCategory(db, user.id, range, 'INCOME', ledger),
			depositsTotal(db, user.id, range, ledger),
			totalsByCountry(db, user.id, range)
		]);
		const days = daysBetween(dates.from, dates.to).map((key) => ({
			key,
			income: byDay.get(key)?.income ?? 0,
			expense: byDay.get(key)?.expense ?? 0
		}));
		const income = days.reduce((s, d) => s + d.income, 0);
		const expense = days.reduce((s, d) => s + d.expense, 0);
		const list = (m: Map<string | null, number>, kind: CategoryKind) =>
			[...m]
				.filter(([, total]) => total > 0)
				.map(([id, total]) => category(id, catById, kind, [total]))
				.sort((a, b) => b.total - a.total);

		return {
			...common,
			mode: 'days' as const,
			n: null,
			from: dates.from,
			to: dates.to,
			months: [] as string[],
			series: [] as { month: string; income: number; expense: number }[],
			days,
			income,
			expense,
			deposits,
			avg: { months: 0, income: 0, expense: 0, dayExpense: Math.round(expense / days.length) },
			expenseCats: list(expenseByCat, 'EXPENSE'),
			incomeCats: list(incomeByCat, 'INCOME'),
			countries: await compareCountries(byCountry, ledger.currency)
		};
	}

	const requested = Number(url.searchParams.get('n'));
	const n = PERIODS.find((p) => p === requested) ?? 6;
	const last = currentMonthKey(tz);
	const first = shiftMonth(last, -(n - 1));
	const months = monthsBetween(first, last);
	const range = { start: monthRange(first, tz).start, end: monthRange(last, tz).end };

	const [byMonth, expenseCells, incomeCells, deposits, byCountry] = await Promise.all([
		totalsByMonth(db, user.id, tz, range, ledger),
		totalsByCategoryMonth(db, user.id, tz, range, 'EXPENSE', ledger),
		totalsByCategoryMonth(db, user.id, tz, range, 'INCOME', ledger),
		depositsTotal(db, user.id, range, ledger),
		totalsByCountry(db, user.id, range)
	]);

	const series = months.map((m) => ({
		month: m,
		income: byMonth.get(m)?.income ?? 0,
		expense: byMonth.get(m)?.expense ?? 0
	}));

	// Средние — по полным месяцам, в которых вообще вёлся учёт: текущий ещё не
	// закончился, а пустые месяцы до начала учёта занизили бы цифру.
	const counted = series.filter((s, i) => i < n - 1 && s.income + s.expense > 0);
	const avg = (pick: (s: (typeof series)[number]) => number) =>
		counted.length
			? Math.round(counted.reduce((sum, s) => sum + pick(s), 0) / counted.length / 100) * 100
			: 0;

	const pivot = (cells: typeof expenseCells, kind: CategoryKind) => {
		const rows = new Map<string | null, number[]>();
		for (const cell of cells) {
			const values = rows.get(cell.categoryId) ?? months.map(() => 0);
			const i = months.indexOf(cell.month);
			if (i >= 0) values[i] += cell.total;
			rows.set(cell.categoryId, values);
		}
		return [...rows]
			.map(([id, values]) => category(id, catById, kind, values))
			.filter((r) => r.total > 0)
			.sort((a, b) => b.total - a.total);
	};

	return {
		...common,
		mode: 'months' as const,
		n,
		from: null,
		to: null,
		months,
		series,
		days: [] as { key: string; income: number; expense: number }[],
		income: series.reduce((s, m) => s + m.income, 0),
		expense: series.reduce((s, m) => s + m.expense, 0),
		deposits,
		avg: {
			months: counted.length,
			income: avg((s) => s.income),
			expense: avg((s) => s.expense),
			dayExpense: 0
		},
		expenseCats: pivot(expenseCells, 'EXPENSE'),
		incomeCats: pivot(incomeCells, 'INCOME'),
		countries: await compareCountries(byCountry, ledger.currency)
	};
};

/** Строка таблицы «По категориям»: значения по месяцам (или одно — за даты). */
function category(
	id: string | null,
	catById: Map<string, Cat>,
	kind: CategoryKind,
	values: number[]
) {
	const c = id ? catById.get(id) : null;
	return {
		id,
		name: c?.name ?? 'Без категории',
		icon: c?.icon ?? null,
		kind,
		values,
		total: values.reduce((s, v) => s + v, 0)
	};
}

/**
 * Страны за период: каждая — в своей валюте, и для сравнения — в валюте
 * текущей страны по сегодняшнему курсу. Одна страна — сравнивать не с чем,
 * курс не запрашиваем.
 */
async function compareCountries(rows: Awaited<ReturnType<typeof totalsByCountry>>, to: string) {
	const foreign = rows.some((r) => r.currency !== to);
	const table = foreign ? await usdTable('latest') : null;
	return rows
		.map((r) => ({
			...r,
			inCurrent: {
				income: convertWith(table, r.income, r.currency, to),
				expense: convertWith(table, r.expense, r.currency, to)
			}
		}))
		.sort((a, b) => (b.inCurrent.expense ?? 0) - (a.inCurrent.expense ?? 0));
}
