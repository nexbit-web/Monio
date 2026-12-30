import { db } from '$lib/server/db';
import { totalsByCategoryMonth, totalsByCountry, totalsByMonth } from '$lib/server/finance/stats';
import { convertWith, usdTable } from '$lib/server/rates';
import { ledgerOf } from '$lib/countries';
import { currentMonthKey, monthRange, monthsBetween, shiftMonth } from '$lib/date';
import type { CategoryKind } from '$lib/server/prisma/enums';
import type { PageServerLoad } from './$types';

const PERIODS = [3, 6, 12] as const;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const tz = user.timezone;
	const requested = Number(url.searchParams.get('n'));
	const n = PERIODS.find((p) => p === requested) ?? 6;

	const last = currentMonthKey(tz);
	const first = shiftMonth(last, -(n - 1));
	const months = monthsBetween(first, last);
	const range = { start: monthRange(first, tz).start, end: monthRange(last, tz).end };
	// всё на странице — о стране, где сейчас ведётся учёт; другие страны — в блоке «По странам»
	const ledger = ledgerOf(user.country);

	const [byMonth, expenseCells, incomeCells, categories, byCountry] = await Promise.all([
		totalsByMonth(db, user.id, tz, range, ledger),
		totalsByCategoryMonth(db, user.id, tz, range, 'EXPENSE', ledger),
		totalsByCategoryMonth(db, user.id, tz, range, 'INCOME', ledger),
		db.category.findMany({ where: { userId: user.id } }),
		totalsByCountry(db, user.id, range)
	]);
	const catById = new Map(categories.map((c) => [c.id, c]));

	// Среднее — по полным месяцам, в которых вообще велся учёт: текущий ещё не закончился,
	// а пустые месяцы до начала учёта занизили бы цифру. Округляем до гривны.
	const hasData = months.map((m) => {
		const t = byMonth.get(m);
		return !!t && t.income + t.expense > 0;
	});
	const counted = months.map((_, i) => i).filter((i) => hasData[i] && i < n - 1);
	const avg = (values: number[]) =>
		counted.length
			? Math.round(counted.reduce((s, i) => s + values[i], 0) / counted.length / 100) * 100
			: 0;

	const pivot = (cells: typeof expenseCells, kind: CategoryKind) => {
		const rows = new Map<string, { id: string | null; values: number[] }>();
		for (const cell of cells) {
			const key = cell.categoryId ?? 'none';
			const row = rows.get(key) ?? { id: cell.categoryId, values: months.map(() => 0) };
			const i = months.indexOf(cell.month);
			if (i >= 0) row.values[i] += cell.total;
			rows.set(key, row);
		}
		return [...rows.values()]
			.map((r) => {
				const c = r.id ? catById.get(r.id) : null;
				return {
					id: r.id,
					name: c?.name ?? 'Без категории',
					icon: c?.icon ?? null,
					kind,
					values: r.values,
					total: r.values.reduce((s, v) => s + v, 0),
					avg: avg(r.values)
				};
			})
			.sort((a, b) => b.total - a.total);
	};

	const series = months.map((m) => ({
		month: m,
		income: byMonth.get(m)?.income ?? 0,
		expense: byMonth.get(m)?.expense ?? 0
	}));

	const income = series.map((s) => s.income);
	const expense = series.map((s) => s.expense);
	const totalIncome = income.reduce((s, v) => s + v, 0);
	const totalExpense = expense.reduce((s, v) => s + v, 0);

	return {
		n,
		periods: PERIODS,
		months,
		series,
		summary: {
			countedMonths: counted.length,
			avgIncome: avg(income),
			avgExpense: avg(expense),
			totalIncome,
			totalExpense,
			savingsRate: totalIncome
				? Math.round(((totalIncome - totalExpense) / totalIncome) * 100)
				: null
		},
		expensePivot: pivot(expenseCells, 'EXPENSE'),
		incomePivot: pivot(incomeCells, 'INCOME'),
		countries: await compareCountries(byCountry, ledger.currency)
	};
};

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
