import { fail } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { filtersQuery, filtersWhere, parseFilters } from '$lib/server/finance/filters';
import {
	deleteTransactionWithSnapshot,
	restoreTransaction,
	saveTransaction
} from '$lib/server/finance/transactions';
import { ledgerOf } from '$lib/countries';
import { dayKeyOf, dayRange } from '$lib/date';
import { isFlatSort, parseSort, sortBySum, totalsByDay } from '$lib/tx-list';
import type { Actions, PageServerLoad } from './$types';

/** Столько операций за раз: месяц обычно целиком, «весь период» — частями. */
const PAGE_SIZE = 200;
/** По сумме сортируем в памяти — столько строк самое большее (id, вид, сумма, дата). */
const SUM_SORT_LIMIT = 20_000;

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = locals.user!;
	const tz = user.timezone;
	const filters = parseFilters(url.searchParams, tz);
	const sort = parseSort(url.searchParams.get('sort'));
	const ledger = ledgerOf(user.country);
	const where = filtersWhere(user.id, filters, tz, ledger);
	const page = Math.max(1, Math.min(10_000, Number(url.searchParams.get('page')) || 1));
	const skip = (page - 1) * PAGE_SIZE;

	const ref = { select: { id: true, name: true, icon: true } };
	const include = { category: ref, account: ref, toAccount: ref };

	// Порядок. По времени — база сама сортирует и режет на порции. По сумме
	// знак зависит от вида (расход — минус), поэтому сортируем лёгкие строки
	// в памяти, а целиком грузим только нужную порцию.
	const listing = isFlatSort(sort)
		? (async () => {
				const light = await db.transaction.findMany({
					where,
					select: { id: true, type: true, amount: true, occurredAt: true },
					orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
					take: SUM_SORT_LIMIT
				});
				const ids = sortBySum(light, sort as 'big' | 'plus')
					.slice(skip, skip + PAGE_SIZE)
					.map((r) => r.id);
				const full = await db.transaction.findMany({
					where: { id: { in: ids }, userId: user.id },
					include
				});
				const byId = new Map(full.map((r) => [r.id, r]));
				return {
					rows: ids.flatMap((id) => byId.get(id) ?? []),
					count: light.length
				};
			})()
		: (async () => {
				const dir = sort === 'old' ? ('asc' as const) : ('desc' as const);
				const [rows, count] = await Promise.all([
					db.transaction.findMany({
						where,
						include,
						orderBy: [{ occurredAt: dir }, { createdAt: dir }],
						skip,
						take: PAGE_SIZE
					}),
					db.transaction.count({ where })
				]);
				return { rows, count };
			})();

	const [{ rows, count }, allCategories, allAccounts] = await Promise.all([
		listing,
		// в фильтрах нужны и архивные — по ним тоже бывают старые операции
		db.category.findMany({
			where: { userId: user.id },
			select: { id: true, name: true, icon: true, kind: true, archived: true },
			orderBy: [{ kind: 'asc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }]
		}),
		// удалённые — нет: их операции ушли вместе с ними
		db.account.findMany({
			where: { userId: user.id, deletedAt: null },
			select: { id: true, name: true, icon: true, archived: true },
			orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
		})
	]);

	// Итоги дней — по всем операциям этих дней под теми же фильтрами, а не
	// только по строкам порции: день, разрезанный порцией, считается целиком.
	let days: ReturnType<typeof totalsByDay> = {};
	if (rows.length && !isFlatSort(sort)) {
		const edges = [rows[0], rows[rows.length - 1]].map((r) =>
			dayRange(dayKeyOf(r.occurredAt, tz), tz)
		);
		const start = Math.min(...edges.map((e) => e.start.getTime()));
		const end = Math.max(...edges.map((e) => e.end.getTime()));
		const inDays = await db.transaction.findMany({
			where: { AND: [where, { occurredAt: { gte: new Date(start), lt: new Date(end) } }] },
			select: { type: true, amount: true, occurredAt: true }
		});
		days = totalsByDay(inDays, tz);
	}

	return {
		filters,
		sort,
		query: filtersQuery(filters),
		rows: rows.map((r) => ({
			id: r.id,
			type: r.type,
			amount: r.amount,
			occurredAt: r.occurredAt,
			note: r.note,
			source: r.source,
			category: r.category,
			account: r.account,
			toAccount: r.toAccount
		})),
		days,
		count,
		page,
		pages: Math.max(1, Math.ceil(count / PAGE_SIZE)),
		allCategories,
		allAccounts
	};
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const user = locals.user!;
		const raw = Object.fromEntries(await request.formData());
		const result = await saveTransaction(db, user.id, user.timezone, raw, ledgerOf(user.country));
		if (!result.ok) return fail(400, { message: result.message });
		return { id: result.id };
	},

	/** Удаляет без вопроса «Вы уверены?» — в ответе снимок для «Отменить». */
	delete: async ({ request, locals }) => {
		const id = String((await request.formData()).get('id') ?? '');
		const snapshot = id ? await deleteTransactionWithSnapshot(db, locals.user!.id, id) : null;
		if (!snapshot) return fail(404, { message: 'Операция не найдена' });
		return { deleted: id, snapshot };
	},

	/** «Отменить» после удаления: операция возвращается с тем же id. */
	restore: async ({ request, locals }) => {
		let raw: unknown;
		try {
			raw = JSON.parse(String((await request.formData()).get('snapshot') ?? ''));
		} catch {
			return fail(400, { message: 'Не получилось вернуть операцию' });
		}
		const result = await restoreTransaction(db, locals.user!.id, raw);
		if (!result.ok) return fail(400, { message: result.message });
		return { id: result.id };
	}
};
