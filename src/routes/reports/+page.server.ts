import { error } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import {
	activeDayKeys,
	categoryCells,
	depositsTotal,
	inLedger,
	totalsByCountry,
	totalsByDayKey,
	type Ledger
} from '$lib/server/finance/stats';
import { convertWith, usdTable } from '$lib/server/rates';
import { ledgerOf } from '$lib/countries';
import { dayKeyOf, dayRange, shiftMonth } from '$lib/date';
import { checkRange, earliestDay, PERIODS, shapeReport } from '$lib/analytics';
import type { PageServerLoad } from './$types';

/**
 * Аналитика по макету «FinTrack - Аналитика»: за последние 3 / 6 / 12
 * месяцев (?n=) или за свои даты (?from=2026-12-08&to=2026-12-17).
 *
 * Всё считает база, браузер получает готовые итоги — списка операций здесь
 * нет. Итог, график и категории — о стране, где сейчас ведётся учёт, в её
 * валюте; другие страны — только в «По странам». Владелец — из сессии.
 * Переводы между своими счетами и внесения не считаются, операции архивных
 * счетов — считаются. Границы дня и месяца — по часовому поясу из настроек.
 */
export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	// личные цифры: ни общему кешу, ни браузерному
	setHeaders({ 'cache-control': 'private, no-store' });

	const user = locals.user!;
	const tz = user.timezone;
	const ledger = ledgerOf(user.country);
	const today = dayKeyOf(new Date(), tz);
	const nowMonth = today.slice(0, 7);
	const earliest = earliestDay(today);

	const picked = checkRange(url.searchParams.get('from'), url.searchParams.get('to'), today);
	if (picked && 'error' in picked) error(400, picked.error);

	const requested = Number(url.searchParams.get('n'));
	const n = picked ? null : (PERIODS.find((p) => p === requested) ?? 6);
	const from = picked?.from ?? `${shiftMonth(nowMonth, -((n ?? 6) - 1))}-01`;
	const to = picked?.to ?? today;
	const range = { start: dayRange(from, tz).start, end: dayRange(to, tz).end };

	const [categories, activeDays, anyTx, byDay, cells, deposits, byCountry] = await Promise.all([
		db.category.findMany({
			where: { userId: user.id },
			select: { id: true, name: true, icon: true }
		}),
		// точки в календаре — дни с операциями за те же 12 месяцев, что листает календарь
		activeDayKeys(db, user.id, tz, dayRange(earliest, tz).start, ledger),
		db.transaction.findFirst({
			where: { userId: user.id, ...inLedger(ledger) },
			select: { id: true }
		}),
		totalsByDayKey(db, user.id, tz, range, ledger),
		categoryCells(db, user.id, tz, range, ledger),
		depositsTotal(db, user.id, range, ledger),
		totalsByCountry(db, user.id, range)
	]);

	const shape = shapeReport({ from, to, custom: !!picked, nowMonth, days: byDay });
	const catById = new Map(categories.map((c) => [c.id, c]));
	const column = new Map(shape.months.map((m, i) => [m.key, i]));

	/** Строки «По категориям»: сумма, число операций и — по месяцам — суммы месяцев. */
	const rows = (kind: 'INCOME' | 'EXPENSE') => {
		const out = new Map<string | null, { total: number; count: number; values: number[] }>();
		for (const cell of cells) {
			if (cell.type !== kind) continue;
			const row = out.get(cell.categoryId) ?? {
				total: 0,
				count: 0,
				values: shape.months.map(() => 0)
			};
			row.total += cell.total;
			row.count += cell.count;
			const i = column.get(cell.month);
			if (i !== undefined) row.values[i] += cell.total;
			out.set(cell.categoryId, row);
		}
		return [...out]
			.filter(([, row]) => row.total > 0)
			.map(([id, row]) => {
				const c = id ? catById.get(id) : null;
				return { id, name: c?.name ?? 'Без категории', icon: c?.icon ?? null, ...row };
			})
			.sort((a, b) => b.total - a.total);
	};

	return {
		today,
		earliest,
		activeDays,
		hasAny: !!anyTx,
		n,
		/** свои даты — null, если выбран период 3 / 6 / 12 месяцев */
		picked: picked ?? null,
		from,
		to,
		...shape,
		deposits,
		expenseCats: rows('EXPENSE'),
		incomeCats: rows('INCOME'),
		countries: await compareCountries(byCountry, ledger)
	};
};

/**
 * «По странам»: каждая страна в своей валюте и — для «≈» — в валюте страны
 * учёта по сегодняшнему курсу, один курс на весь ответ. Курса нет — суммы
 * в валюте учёта null: страны видны без «≈» и без «Вместе». Страна учёта —
 * последней, остальные — от больших расходов к меньшим.
 */
async function compareCountries(rows: Awaited<ReturnType<typeof totalsByCountry>>, ledger: Ledger) {
	const foreign = rows.some((r) => r.currency !== ledger.currency);
	const table = foreign ? await usdTable('latest').catch(() => null) : null;
	const here = (r: { country: string; currency: string }) =>
		r.country === ledger.country && r.currency === ledger.currency;
	return rows
		.map((r) => ({
			country: r.country,
			currency: r.currency,
			income: r.income,
			expense: r.expense,
			here: here(r),
			inCurrent: {
				income: convertWith(table, r.income, r.currency, ledger.currency),
				expense: convertWith(table, r.expense, r.currency, ledger.currency)
			}
		}))
		.sort(
			(a, b) =>
				Number(a.here) - Number(b.here) || (b.inCurrent.expense ?? 0) - (a.inCurrent.expense ?? 0)
		);
}
