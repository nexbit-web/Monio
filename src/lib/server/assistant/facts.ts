/**
 * Числа для ответов Помощника — из базы, только записи вошедшего человека
 * в стране, где сейчас ведётся учёт. Каждая функция — один «инструмент»:
 * ИИ выбирает, какой вызвать, а считает всегда сервер.
 */
import type { PrismaClient } from '../prisma/client.ts';
import type { Ledger } from '../../countries.ts';
import { dayKeyOf, dayRange, daysInMonth, monthRange, shiftMonth, zonedParts } from '../../date.ts';
import { loadAdvice } from '../../advisor.ts';
import { goalMoney } from '../../goal.ts';
import { prismaStore } from '../bot/store.ts';
import {
	depositsTotal,
	expenseByDay,
	inLedger,
	totalsByCategory,
	totalsByDayKey,
	totalsByType
} from '../finance/stats.ts';
import type { Period } from '../../report-period.ts';
import {
	dayWindow,
	type DayFacts,
	type LeftFacts,
	type MonthFacts,
	type ReportFacts,
	type SearchFacts,
	type TopFacts
} from './cards.ts';

export type FactsContext = {
	db: PrismaClient;
	userId: string;
	tz: string;
	ledger: Ledger;
	now: Date;
	/** текущий месяц в часовом поясе человека */
	thisMonth: string;
};

const NO_CATEGORY = 'Без категории';

async function categoryNames(ctx: FactsContext): Promise<Map<string | null, string>> {
	const rows = await ctx.db.category.findMany({
		where: { userId: ctx.userId },
		select: { id: true, name: true }
	});
	return new Map<string | null, string>(rows.map((c) => [c.id, c.name]));
}

export async function monthFacts(ctx: FactsContext, month: string): Promise<MonthFacts> {
	const { db, userId, ledger } = ctx;
	const range = monthRange(month, ctx.tz);
	const [totals, byCategory, count, deposits, prev, names] = await Promise.all([
		totalsByType(db, userId, range, ledger),
		totalsByCategory(db, userId, range, 'EXPENSE', ledger),
		db.transaction.count({
			where: {
				userId,
				...inLedger(ledger),
				occurredAt: { gte: range.start, lt: range.end },
				type: { in: ['INCOME', 'EXPENSE'] }
			}
		}),
		depositsTotal(db, userId, range, ledger),
		totalsByType(db, userId, monthRange(shiftMonth(month, -1), ctx.tz), ledger),
		categoryNames(ctx)
	]);
	return {
		month,
		income: totals.income,
		expense: totals.expense,
		count,
		deposits,
		categories: [...byCategory]
			.map(([id, amount]) => ({ name: names.get(id) ?? NO_CATEGORY, amount }))
			.sort((a, b) => b.amount - a.amount),
		prev
	};
}

export async function dayFacts(ctx: FactsContext, month: string): Promise<DayFacts> {
	const { db, userId, ledger, tz } = ctx;
	const range = monthRange(month, tz);
	const lastDay = month === ctx.thisMonth ? zonedParts(ctx.now, tz).day : daysInMonth(month);
	const [byDay, purchases] = await Promise.all([
		expenseByDay(db, userId, tz, range, ledger),
		db.transaction.count({
			where: {
				userId,
				...inLedger(ledger),
				type: 'EXPENSE',
				occurredAt: { gte: range.start, lt: range.end }
			}
		})
	]);

	// самый дорогой день того же окна, что на графике
	const days = dayWindow(byDay, lastDay);
	const peak = days.reduce(
		(best, d) => ((byDay.get(d) ?? 0) >= (byDay.get(best) ?? 0) ? d : best),
		days[0] ?? 0
	);
	let peakItems: DayFacts['peakItems'] = [];
	if (peak) {
		const key = `${month}-${String(peak).padStart(2, '0')}`;
		const day = dayRange(key, tz);
		const rows = await db.transaction.findMany({
			where: {
				userId,
				...inLedger(ledger),
				type: 'EXPENSE',
				occurredAt: { gte: day.start, lt: day.end }
			},
			select: { amount: true, note: true, category: { select: { name: true } } },
			orderBy: { amount: 'desc' },
			take: 5
		});
		peakItems = rows.map((r) => ({
			category: r.category?.name ?? NO_CATEGORY,
			note: r.note,
			amount: r.amount
		}));
	}
	return { month, byDay, lastDay, peakItems, purchases };
}

export async function topFacts(
	ctx: FactsContext,
	month: string,
	kind: 'EXPENSE' | 'INCOME'
): Promise<TopFacts> {
	const range = monthRange(month, ctx.tz);
	const [rows, names] = await Promise.all([
		ctx.db.transaction.groupBy({
			by: ['categoryId'],
			where: {
				userId: ctx.userId,
				...inLedger(ctx.ledger),
				type: kind,
				occurredAt: { gte: range.start, lt: range.end }
			},
			_sum: { amount: true },
			_count: { _all: true }
		}),
		categoryNames(ctx)
	]);
	return {
		month,
		kind,
		items: rows
			.map((r) => ({
				name: names.get(r.categoryId) ?? NO_CATEGORY,
				amount: r._sum.amount ?? 0,
				count: r._count._all
			}))
			.sort((a, b) => b.amount - a.amount)
	};
}

export async function leftFacts(ctx: FactsContext): Promise<LeftFacts> {
	const month = ctx.thisMonth;
	const [totals, advice] = await Promise.all([
		totalsByType(ctx.db, ctx.userId, monthRange(month, ctx.tz), ctx.ledger),
		// как на Обзоре: курса нет — считаем без цели, но отвечаем
		loadAdvice(
			prismaStore(ctx.db),
			{ id: ctx.userId, tz: ctx.tz, ledger: ctx.ledger },
			ctx.now
		).catch((err) => {
			console.error('[assistant] наставник:', err);
			return null;
		})
	]);
	return {
		month,
		income: totals.income,
		expense: totals.expense,
		saved: advice?.month.saved ?? 0,
		goal: advice?.goal.amount ?? 0,
		goalTarget: advice ? goalMoney(advice.goal) : null,
		day: zonedParts(ctx.now, ctx.tz).day
	};
}

export async function searchFacts(
	ctx: FactsContext,
	text: string,
	month: string | null
): Promise<SearchFacts> {
	const range = month ? monthRange(month, ctx.tz) : null;
	const rows = await ctx.db.transaction.findMany({
		where: {
			userId: ctx.userId,
			...inLedger(ctx.ledger),
			type: { in: ['EXPENSE', 'INCOME'] },
			...(range ? { occurredAt: { gte: range.start, lt: range.end } } : {}),
			OR: [
				{ note: { contains: text, mode: 'insensitive' } },
				{ category: { name: { contains: text, mode: 'insensitive' } } }
			]
		},
		select: {
			amount: true,
			type: true,
			note: true,
			occurredAt: true,
			category: { select: { name: true } }
		},
		orderBy: { occurredAt: 'desc' },
		take: 500
	});
	const sum = (type: string) =>
		rows.filter((r) => r.type === type).reduce((s, r) => s + r.amount, 0);
	return {
		text,
		month,
		items: rows.slice(0, 8).map((r) => ({
			day: dayKeyOf(r.occurredAt, ctx.tz),
			category: r.category?.name ?? NO_CATEGORY,
			note: r.note,
			amount: r.amount,
			type: r.type === 'INCOME' ? 'INCOME' : 'EXPENSE'
		})),
		count: rows.length,
		expense: sum('EXPENSE'),
		income: sum('INCOME')
	};
}

/** [начало первого дня, конец последнего) — моменты в UTC для запроса. */
function spanRange(from: string, to: string, tz: string) {
	return { start: dayRange(from, tz).start, end: dayRange(to, tz).end };
}

export async function reportFacts(ctx: FactsContext, period: Period): Promise<ReportFacts> {
	const { db, userId, ledger, tz } = ctx;
	const range = spanRange(period.from, period.to, tz);
	const where = {
		userId,
		...inLedger(ledger),
		occurredAt: { gte: range.start, lt: range.end }
	};
	const [totals, prev, byDayKey, groups, count, biggest, names] = await Promise.all([
		totalsByType(db, userId, range, ledger),
		totalsByType(db, userId, spanRange(period.prevFrom, period.prevTo, tz), ledger),
		totalsByDayKey(db, userId, tz, range, ledger),
		db.transaction.groupBy({
			by: ['categoryId'],
			where: { ...where, type: 'EXPENSE' },
			_sum: { amount: true },
			_count: { _all: true }
		}),
		db.transaction.count({ where: { ...where, type: { in: ['INCOME', 'EXPENSE'] } } }),
		db.transaction.findFirst({
			where: { ...where, type: 'EXPENSE' },
			select: { amount: true, note: true, occurredAt: true, category: { select: { name: true } } },
			orderBy: [{ amount: 'desc' }, { occurredAt: 'desc' }]
		}),
		categoryNames(ctx)
	]);
	return {
		period,
		income: totals.income,
		expense: totals.expense,
		count,
		prev,
		byDay: new Map([...byDayKey].map(([key, v]) => [key, v.expense])),
		categories: groups
			.map((g) => ({
				name: names.get(g.categoryId) ?? NO_CATEGORY,
				amount: g._sum.amount ?? 0,
				count: g._count._all
			}))
			.sort((a, b) => b.amount - a.amount),
		biggest: biggest
			? {
					day: dayKeyOf(biggest.occurredAt, tz),
					category: biggest.category?.name ?? NO_CATEGORY,
					note: biggest.note,
					amount: biggest.amount
				}
			: null
	};
}
