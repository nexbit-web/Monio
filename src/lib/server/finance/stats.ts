/**
 * Суммы для обзора, аналитики, наставника и бота. Учёт ведётся по стране
 * (countries.ts): каждая функция считает только записи одной страны в её
 * валюте — ledger. Суммы разных валют не складываются; сравнить страны между
 * собой — totalsByCountry.
 */
import type { PrismaClient } from '../prisma/client.ts';
import type { CategoryKind } from '../prisma/enums.ts';
import type { Ledger } from '../../countries.ts';

export type Range = { start: Date; end: Date };
export type { Ledger };

const inRange = (r: Range) => ({ gte: r.start, lt: r.end });

/** Записи страны ledger — для where у Prisma. */
export const inLedger = (l: Ledger) => ({ country: l.country, currency: l.currency });

/**
 * Число операций по категории или счёту из groupBy по [ключ, country, currency]:
 * `here` — в стране учёта (это и показываем: «104 операции» — как в остальных
 * цифрах страницы), `all` — во всех странах (удаление затрагивает все).
 */
export function countsByLedger<T extends { country: string; currency: string }>(
	rows: readonly (T & { _count: { _all: number } })[],
	key: (row: T) => string | null,
	ledger: Ledger
): { here: Map<string, number>; all: Map<string, number> } {
	const here = new Map<string, number>();
	const all = new Map<string, number>();
	for (const row of rows) {
		const id = key(row);
		if (id === null) continue;
		const n = row._count._all;
		all.set(id, (all.get(id) ?? 0) + n);
		if (row.country === ledger.country && row.currency === ledger.currency) {
			here.set(id, (here.get(id) ?? 0) + n);
		}
	}
	return { here, all };
}

/** Сумма доходов и расходов за период (переводы и внесения не считаются). */
export async function totalsByType(
	db: PrismaClient,
	userId: string,
	range: Range,
	ledger: Ledger
): Promise<{ income: number; expense: number }> {
	const rows = await db.transaction.groupBy({
		by: ['type'],
		where: {
			userId,
			...inLedger(ledger),
			occurredAt: inRange(range),
			type: { in: ['INCOME', 'EXPENSE'] }
		},
		_sum: { amount: true }
	});
	const get = (t: string) => rows.find((r) => r.type === t)?._sum.amount ?? 0;
	return { income: get('INCOME'), expense: get('EXPENSE') };
}

/** categoryId → сумма за период. Ключ null — операции без категории. */
export async function totalsByCategory(
	db: PrismaClient,
	userId: string,
	range: Range,
	kind: CategoryKind,
	ledger: Ledger
): Promise<Map<string | null, number>> {
	const rows = await db.transaction.groupBy({
		by: ['categoryId'],
		where: { userId, ...inLedger(ledger), type: kind, occurredAt: inRange(range) },
		_sum: { amount: true }
	});
	return new Map(rows.map((r) => [r.categoryId, r._sum.amount ?? 0]));
}

/** «2026-11» → { income, expense } по месяцам в часовом поясе пользователя. */
export async function totalsByMonth(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	ledger: Ledger
): Promise<Map<string, { income: number; expense: number }>> {
	const rows = await db.$queryRaw<{ month: string; type: string; total: number }[]>`
		SELECT to_char("occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM') AS month,
		       "type"::text AS type,
		       SUM("amount")::float8 AS total
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${range.start} AND "occurredAt" < ${range.end}
		  AND "type" IN ('INCOME', 'EXPENSE')
		GROUP BY 1, 2`;

	const out = new Map<string, { income: number; expense: number }>();
	for (const r of rows) {
		const cell = out.get(r.month) ?? { income: 0, expense: 0 };
		if (r.type === 'INCOME') cell.income = Number(r.total);
		else cell.expense = Number(r.total);
		out.set(r.month, cell);
	}
	return out;
}

/** «2026-12-23» → { income, expense } по дням в часовом поясе пользователя (Аналитика по датам). */
export async function totalsByDayKey(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	ledger: Ledger
): Promise<Map<string, { income: number; expense: number }>> {
	const rows = await db.$queryRaw<{ day: string; type: string; total: number }[]>`
		SELECT to_char("occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day,
		       "type"::text AS type,
		       SUM("amount")::float8 AS total
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${range.start} AND "occurredAt" < ${range.end}
		  AND "type" IN ('INCOME', 'EXPENSE')
		GROUP BY 1, 2`;

	const out = new Map<string, { income: number; expense: number }>();
	for (const r of rows) {
		const cell = out.get(r.day) ?? { income: 0, expense: 0 };
		if (r.type === 'INCOME') cell.income = Number(r.total);
		else cell.expense = Number(r.total);
		out.set(r.day, cell);
	}
	return out;
}

/** Дни с операциями (любыми) с даты since — точки в календаре выбора дат. */
export async function activeDayKeys(
	db: PrismaClient,
	userId: string,
	tz: string,
	since: Date,
	ledger: Ledger
): Promise<string[]> {
	const rows = await db.$queryRaw<{ day: string }[]>`
		SELECT DISTINCT to_char("occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${since}`;
	return rows.map((r) => r.day).sort();
}

/** Сумма внесений за период: остатки выросли, но в доходы это не идёт. */
export async function depositsTotal(
	db: PrismaClient,
	userId: string,
	range: Range,
	ledger: Ledger
): Promise<number> {
	const row = await db.transaction.aggregate({
		where: { userId, ...inLedger(ledger), occurredAt: inRange(range), type: 'DEPOSIT' },
		_sum: { amount: true }
	});
	return row._sum.amount ?? 0;
}

/** Сводная таблица «категория × месяц»: `${categoryId}|${month}` → сумма. */
export async function totalsByCategoryMonth(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	kind: CategoryKind,
	ledger: Ledger
): Promise<{ categoryId: string | null; month: string; total: number }[]> {
	const rows = await db.$queryRaw<{ categoryId: string | null; month: string; total: number }[]>`
		SELECT "categoryId",
		       to_char("occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM') AS month,
		       SUM("amount")::float8 AS total
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${range.start} AND "occurredAt" < ${range.end}
		  AND "type" = CAST(${kind} AS "TxType")
		GROUP BY 1, 2`;
	return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

/** Доходы и расходы по месяцам и категориям одним запросом — для наставника. */
export async function cellsByMonth(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	ledger: Ledger
): Promise<
	{ month: string; type: 'INCOME' | 'EXPENSE'; categoryId: string | null; total: number }[]
> {
	const rows = await db.$queryRaw<
		{ month: string; type: 'INCOME' | 'EXPENSE'; categoryId: string | null; total: number }[]
	>`
		SELECT to_char("occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM') AS month,
		       "type"::text AS type,
		       "categoryId",
		       SUM("amount")::float8 AS total
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${range.start} AND "occurredAt" < ${range.end}
		  AND "type" IN ('INCOME', 'EXPENSE')
		GROUP BY 1, 2, 3`;
	return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

/**
 * Отложено по месяцам: переводы на счета «Накопления» минус переводы с них на
 * обычные счета. «2026-11» → сотые доли валюты. Это и считается к цели.
 */
export async function savedByMonth(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	ledger: Ledger
): Promise<Map<string, number>> {
	const rows = await db.$queryRaw<{ month: string; total: number }[]>`
		SELECT to_char(t."occurredAt" AT TIME ZONE ${tz}, 'YYYY-MM') AS month,
		       SUM(CASE WHEN dst."type" = 'SAVINGS' THEN t."amount" ELSE -t."amount" END)::float8 AS total
		FROM "Transaction" t
		JOIN "Account" src ON src."id" = t."accountId"
		JOIN "Account" dst ON dst."id" = t."toAccountId"
		WHERE t."userId" = ${userId}
		  AND t."country" = ${ledger.country} AND t."currency" = ${ledger.currency}
		  AND t."type" = 'TRANSFER'
		  AND t."occurredAt" >= ${range.start} AND t."occurredAt" < ${range.end}
		  AND (src."type" = 'SAVINGS') <> (dst."type" = 'SAVINGS')
		GROUP BY 1`;
	return new Map(rows.map((r) => [r.month, Number(r.total)]));
}

/** Когда в этой стране записана самая ранняя операция — с неё ведётся учёт. */
export async function firstTxAt(
	db: PrismaClient,
	userId: string,
	ledger: Ledger
): Promise<Date | null> {
	const row = await db.transaction.aggregate({
		where: { userId, ...inLedger(ledger), type: { in: ['INCOME', 'EXPENSE'] } },
		_min: { occurredAt: true }
	});
	return row._min.occurredAt;
}

/** День месяца (1…31) → сумма расходов. */
export async function expenseByDay(
	db: PrismaClient,
	userId: string,
	tz: string,
	range: Range,
	ledger: Ledger
): Promise<Map<number, number>> {
	const rows = await db.$queryRaw<{ day: number; total: number }[]>`
		SELECT EXTRACT(DAY FROM "occurredAt" AT TIME ZONE ${tz})::int AS day,
		       SUM("amount")::float8 AS total
		FROM "Transaction"
		WHERE "userId" = ${userId}
		  AND "country" = ${ledger.country} AND "currency" = ${ledger.currency}
		  AND "occurredAt" >= ${range.start} AND "occurredAt" < ${range.end}
		  AND "type" = 'EXPENSE'
		GROUP BY 1`;
	return new Map(rows.map((r) => [Number(r.day), Number(r.total)]));
}

/**
 * Остаток каждого счёта в стране ledger: начальный (если счёт заведён в этой
 * стране) + доходы и внесения − расходы ± переводы — только в её валюте. Тот же счёт
 * «Карта» в Польше и в Украине — два разных остатка.
 */
export async function accountBalances(
	db: PrismaClient,
	userId: string,
	ledger: Ledger
): Promise<Map<string, number>> {
	const [accounts, flows, incoming] = await Promise.all([
		db.account.findMany({
			where: { userId },
			select: { id: true, openingBalance: true, country: true, currency: true }
		}),
		db.transaction.groupBy({
			by: ['accountId', 'type'],
			where: { userId, ...inLedger(ledger) },
			_sum: { amount: true }
		}),
		db.transaction.groupBy({
			by: ['toAccountId'],
			where: { userId, ...inLedger(ledger), type: 'TRANSFER' },
			_sum: { amount: true }
		})
	]);

	const opening = (a: (typeof accounts)[number]) =>
		a.country === ledger.country && a.currency === ledger.currency ? a.openingBalance : 0;
	const balance = new Map(accounts.map((a) => [a.id, opening(a)]));
	for (const f of flows) {
		const sum = f._sum.amount ?? 0;
		// доход и внесение остаток увеличивают, расход и исходящий перевод — уменьшают
		const delta = f.type === 'INCOME' || f.type === 'DEPOSIT' ? sum : -sum;
		balance.set(f.accountId, (balance.get(f.accountId) ?? 0) + delta);
	}
	for (const t of incoming) {
		if (!t.toAccountId) continue;
		balance.set(t.toAccountId, (balance.get(t.toAccountId) ?? 0) + (t._sum.amount ?? 0));
	}
	return balance;
}

export type CountryTotals = Ledger & { income: number; expense: number; count: number };

/** Доходы и расходы по странам за период — каждая в своей валюте (для Аналитики). */
export async function totalsByCountry(
	db: PrismaClient,
	userId: string,
	range: Range
): Promise<CountryTotals[]> {
	const rows = await db.transaction.groupBy({
		by: ['country', 'currency', 'type'],
		where: { userId, occurredAt: inRange(range), type: { in: ['INCOME', 'EXPENSE'] } },
		_sum: { amount: true },
		_count: { _all: true }
	});
	const out = new Map<string, CountryTotals>();
	for (const r of rows) {
		const key = `${r.country}|${r.currency}`;
		const row = out.get(key) ?? {
			country: r.country,
			currency: r.currency,
			income: 0,
			expense: 0,
			count: 0
		};
		if (r.type === 'INCOME') row.income += r._sum.amount ?? 0;
		else row.expense += r._sum.amount ?? 0;
		row.count += r._count._all;
		out.set(key, row);
	}
	return [...out.values()];
}
